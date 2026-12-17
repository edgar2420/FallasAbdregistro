import { Router } from 'express';
import { sql, rows, row, ahora, transaccion } from '../db.js';
import { HttpError, wrap } from '../errors.js';
import { p, texto, unoDe, entero, fecha, busqueda } from '../utils.js';
import { admin, registrarFalla } from '../auth.js';
import { ABIERTAS, ABIERTAS_SQL, SEVERIDADES, ESTADOS_FALLA, TURNOS } from '../catalogos.js';
import { sincronizarMaquina, siguienteCodigoFalla } from '../estado.js';
import { normalizarSolucion } from './soluciones.js';
import { LIMITES, limitar } from '../limites.js';
import { archivosDe, borrarArchivos, listarAdjuntos } from './adjuntos.js';

export const fallasRouter = Router();

const COLUMNAS_FALLA = `
  f.*, m.codigo AS maquina_codigo, m.nombre AS maquina_nombre, m.area AS maquina_area,
  t.nombre AS maquina_tipo,
  (SELECT COUNT(*) FROM soluciones s WHERE s.falla_id = f.id) AS soluciones,
  (SELECT s.descripcion FROM soluciones s WHERE s.falla_id = f.id
     ORDER BY s.efectiva DESC, s.fecha DESC, s.id DESC LIMIT 1) AS ultima_solucion,
  (SELECT COUNT(*) FROM adjuntos a WHERE a.falla_id = f.id) AS adjuntos`;

export const SELECT_FALLAS = `
  SELECT ${COLUMNAS_FALLA}
  FROM fallas f
  JOIN maquinas m ON m.id = f.maquina_id
  LEFT JOIN tipos_maquina t ON t.id = m.tipo_id
`;
const ORDEN = 'ORDER BY f.fecha_deteccion DESC, f.id DESC';
const obtener = sql(`${SELECT_FALLAS} WHERE f.id = ?`);
const listarSoluciones = sql('SELECT * FROM soluciones WHERE falla_id = ? ORDER BY fecha DESC, id DESC');

// Primero elige los id de la página (recorriendo el índice de fecha) y sólo después
// calcula las subconsultas de soluciones y adjuntos para esas filas.
const pagina = (desdeFallas, where, limite) => `
  WITH ids AS MATERIALIZED (
    SELECT f.id ${desdeFallas} ${where}
    ${ORDEN} LIMIT ${limite ? '? OFFSET ?' : '-1'}
  )
  SELECT ${COLUMNAS_FALLA}
  FROM ids
  CROSS JOIN fallas f ON f.id = ids.id
  JOIN maquinas m ON m.id = f.maquina_id
  LEFT JOIN tipos_maquina t ON t.id = m.tipo_id
  ${ORDEN}`;

fallasRouter.get('/', wrap((req, res) => {
  const { q, maquina_id, tipo_id, categoria, severidad, estado, desde, hasta } = req.query;
  const cond = [];
  const args = [];
  if (q) {
    const b = busqueda(['f.codigo', 'f.codigo_alarma', 'f.titulo', 'f.descripcion', 'f.sintomas', 'f.causa_raiz',
      'm.codigo', 'm.nombre', 'm.poe'], q);
    const s = busqueda(['s.descripcion', 's.repuestos'], q);
    cond.push(`(${b.sql} OR EXISTS (SELECT 1 FROM soluciones s WHERE s.falla_id = f.id AND ${s.sql}))`);
    args.push(...b.args, ...s.args);
  }
  if (maquina_id) { cond.push('f.maquina_id = ?'); args.push(Number(maquina_id) || 0); }
  if (tipo_id) { cond.push('m.tipo_id = ?'); args.push(Number(tipo_id) || 0); }
  if (categoria) { cond.push('f.categoria = ?'); args.push(String(categoria)); }
  if (severidad) { cond.push('f.severidad = ?'); args.push(String(severidad)); }
  // fecha() devuelve 'AAAA-MM-DD 00:00:00'; la comparación de texto usa el índice de fecha.
  if (desde) { cond.push('f.fecha_deteccion >= ?'); args.push(fecha(desde, 'desde')); }
  if (hasta) { cond.push("f.fecha_deteccion < date(?, '+1 day')"); args.push(fecha(hasta, 'hasta')); }
  const whereBase = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  // El JOIN con máquinas sólo hace falta si se filtra por columnas de la máquina.
  const desdeFallas = `FROM fallas f ${q || tipo_id ? 'JOIN maquinas m ON m.id = f.maquina_id' : ''}`;
  const argsBase = [...args];
  if (estado === 'abiertas') cond.push(`f.estado IN ${ABIERTAS_SQL}`);
  else if (estado) { cond.push('f.estado = ?'); args.push(String(estado)); }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const limite = entero(req.query.limite, 'limite', { min: 1, max: 200 });
  if (!limite) return res.json(rows(sql(pagina(desdeFallas, where, false)), ...args));

  const numPagina = entero(req.query.pagina, 'pagina', { min: 1 }) ?? 1;
  // Un solo recorrido (por el índice de estado) da los conteos de los segmentos y el total filtrado.
  const porEstado = new Map(rows(sql(`SELECT f.estado, COUNT(*) AS n ${desdeFallas} ${whereBase} GROUP BY f.estado`),
    ...argsBase).map((r) => [r.estado, r.n]));
  const suma = (estados) => estados.reduce((t, e) => t + (porEstado.get(e) ?? 0), 0);
  const conteo = { todas: suma([...porEstado.keys()]), con: suma(['Resuelta']), sin: suma(ABIERTAS) };
  conteo.total = estado === 'abiertas' ? conteo.sin : estado ? suma([String(estado)]) : conteo.todas;
  res.setHeader('X-Total-Count', String(conteo.total));
  res.setHeader('X-Conteo', `todas=${conteo.todas};con=${conteo.con};sin=${conteo.sin}`);
  res.json(rows(sql(pagina(desdeFallas, where, true)), ...args, limite, (numPagina - 1) * limite));
}));

fallasRouter.get('/:id', wrap((req, res) => {
  const falla = row(obtener, Number(req.params.id));
  if (!falla) throw new HttpError(404, 'Falla no encontrada');
  falla.soluciones_lista = rows(listarSoluciones, falla.id);
  falla.adjuntos_lista = listarAdjuntos('falla_id', falla.id);
  res.json(falla);
}));

const CAMPOS = ['maquina_id', 'titulo', 'descripcion', 'sintomas', 'categoria', 'severidad', 'estado',
  'causa_raiz', 'codigo_alarma', 'reportado_por', 'responsable', 'turno', 'fecha_deteccion', 'fecha_resolucion',
  'paro_minutos'];

const normalizar = (v) => {
  const d = {
    maquina_id: entero(v.maquina_id, 'maquina_id', { min: 1 }),
    titulo: texto(v.titulo),
    descripcion: texto(v.descripcion),
    sintomas: texto(v.sintomas),
    categoria: texto(v.categoria) || 'Sin categoría',
    severidad: unoDe(v.severidad, SEVERIDADES, 'severidad') || 'Media',
    estado: unoDe(v.estado, ESTADOS_FALLA, 'estado') || 'Abierta',
    causa_raiz: texto(v.causa_raiz),
    codigo_alarma: texto(v.codigo_alarma),
    reportado_por: texto(v.reportado_por),
    responsable: texto(v.responsable),
    turno: unoDe(v.turno, TURNOS, 'turno'),
    fecha_deteccion: fecha(v.fecha_deteccion, 'fecha_deteccion') || ahora(),
    fecha_resolucion: fecha(v.fecha_resolucion, 'fecha_resolucion'),
    paro_minutos: entero(v.paro_minutos, 'paro_minutos', { max: 525600 }) ?? 0,
  };
  if (!d.titulo) throw new HttpError(400, 'El campo "titulo" es obligatorio');
  limitar(d, LIMITES.falla);
  if (!d.maquina_id) throw new HttpError(400, 'El campo "maquina_id" es obligatorio');
  if (!row(sql('SELECT id FROM maquinas WHERE id = ?'), d.maquina_id)) {
    throw new HttpError(400, 'La máquina indicada no existe');
  }
  if (d.estado === 'Resuelta') d.fecha_resolucion ||= ahora();
  else d.fecha_resolucion = null;
  if (d.fecha_resolucion && d.fecha_resolucion < d.fecha_deteccion) {
    throw new HttpError(400, 'La fecha de resolución no puede ser anterior a la de detección');
  }
  return d;
};

const codigoFalla = (valor, id = 0) => {
  const codigo = limitar({ codigo: texto(valor) }, LIMITES.falla).codigo || siguienteCodigoFalla();
  if (row(sql('SELECT id FROM fallas WHERE codigo = ? COLLATE NOCASE AND id <> ?'), codigo, id)) {
    throw new HttpError(409, `Ya existe otra falla con el código "${codigo}"`);
  }
  return codigo;
};

const insertarSolucion = (fallaId, s) => sql(`
  INSERT INTO soluciones (falla_id, descripcion, repuestos, herramientas, tiempo_minutos, costo,
                          tecnico, efectiva, preventivo, fecha)
  VALUES (?,?,?,?,?,?,?,?,?,?)
`).run(fallaId, s.descripcion, p(s.repuestos), p(s.herramientas), s.tiempo_minutos, s.costo,
  p(s.tecnico), s.efectiva, p(s.preventivo), s.fecha);

const solucionesNuevas = (body) => {
  if (body.soluciones === undefined) {
    return texto(body.solucion?.descripcion) ? [normalizarSolucion(body.solucion)] : [];
  }
  if (!Array.isArray(body.soluciones)) throw new HttpError(400, 'Indica una lista de soluciones');
  return body.soluciones.map((solucion) => normalizarSolucion(solucion));
};

const aplicarSoluciones = (datos, soluciones) => {
  if (datos.estado === 'Anulada') return;
  const efectiva = soluciones.find((solucion) => solucion.efectiva);
  if (efectiva && datos.estado !== 'Resuelta') {
    datos.estado = 'Resuelta';
    datos.fecha_resolucion = efectiva.fecha > datos.fecha_deteccion ? efectiva.fecha : datos.fecha_deteccion;
  } else if (soluciones.length && datos.estado === 'Abierta') {
    datos.estado = 'En proceso';
  }
};

fallasRouter.post('/', registrarFalla, wrap((req, res) => {
  const soluciones = solucionesNuevas(req.body);
  const datos = normalizar(req.body);
  aplicarSoluciones(datos, soluciones);
  const id = transaccion(() => {
    const codigo = codigoFalla(req.body.codigo);
    const { lastInsertRowid } = sql(
      `INSERT INTO fallas (codigo, ${CAMPOS.join(',')}) VALUES (${Array(CAMPOS.length + 1).fill('?').join(',')})`,
    ).run(codigo, ...CAMPOS.map((c) => p(datos[c])));
    for (const solucion of soluciones) insertarSolucion(lastInsertRowid, solucion);
    sincronizarMaquina(datos.maquina_id);
    return lastInsertRowid;
  });
  res.status(201).json(row(obtener, id));
}));

fallasRouter.put('/:id', admin, wrap((req, res) => {
  const actual = row(obtener, Number(req.params.id));
  if (!actual) throw new HttpError(404, 'Falla no encontrada');
  const soluciones = solucionesNuevas(req.body);
  const datos = normalizar({ ...actual, ...req.body });
  aplicarSoluciones(datos, soluciones);
  const codigo = codigoFalla(req.body.codigo ?? actual.codigo, actual.id);
  transaccion(() => {
    sql(`UPDATE fallas SET codigo = ?, ${CAMPOS.map((c) => `${c} = ?`).join(', ')}, actualizado_en = ? WHERE id = ?`)
      .run(codigo, ...CAMPOS.map((c) => p(datos[c])), ahora(), actual.id);
    for (const solucion of soluciones) insertarSolucion(actual.id, solucion);
    if (datos.maquina_id !== actual.maquina_id) {
      sql('UPDATE adjuntos SET maquina_id = ? WHERE falla_id = ?').run(datos.maquina_id, actual.id);
      sincronizarMaquina(actual.maquina_id);
    }
    sincronizarMaquina(datos.maquina_id);
  });
  res.json(row(obtener, actual.id));
}));

fallasRouter.delete('/:id', admin, wrap((req, res) => {
  const actual = row(obtener, Number(req.params.id));
  if (!actual) throw new HttpError(404, 'Falla no encontrada');
  const archivos = archivosDe('falla_id', actual.id);
  transaccion(() => {
    sql('DELETE FROM fallas WHERE id = ?').run(actual.id);
    sincronizarMaquina(actual.maquina_id);
  });
  borrarArchivos(archivos);
  res.json({ ok: true });
}));

fallasRouter.get('/:id/soluciones', wrap((req, res) => {
  res.json(rows(listarSoluciones, Number(req.params.id)));
}));

fallasRouter.post('/:id/soluciones', admin, wrap((req, res) => {
  const falla = row(obtener, Number(req.params.id));
  if (!falla) throw new HttpError(404, 'Falla no encontrada');
  const s = normalizarSolucion(req.body);
  const id = transaccion(() => {
    const { lastInsertRowid } = insertarSolucion(falla.id, s);
    if (s.efectiva && !['Resuelta', 'Anulada'].includes(falla.estado)) {
      const cierre = s.fecha > falla.fecha_deteccion ? s.fecha : ahora();
      sql('UPDATE fallas SET estado = ?, fecha_resolucion = ?, actualizado_en = ? WHERE id = ?')
        .run('Resuelta', cierre, ahora(), falla.id);
    } else if (!s.efectiva && falla.estado === 'Abierta') {
      sql('UPDATE fallas SET estado = ?, actualizado_en = ? WHERE id = ?').run('En proceso', ahora(), falla.id);
    }
    sincronizarMaquina(falla.maquina_id);
    return lastInsertRowid;
  });
  res.status(201).json(row(sql('SELECT * FROM soluciones WHERE id = ?'), id));
}));
