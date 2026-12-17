import { Router } from 'express';
import { sql, rows, row, ahora, transaccion } from '../db.js';
import { HttpError, wrap } from '../errors.js';
import { p, texto, unoDe, entero, busqueda, SIN_CODIGO } from '../utils.js';
import { admin } from '../auth.js';
import { ABIERTAS_SQL, ESTADOS_MAQUINA } from '../catalogos.js';
import { sincronizarMaquina } from '../estado.js';
import { LIMITES, limitar } from '../limites.js';
import { archivosDe, borrarArchivos, listarAdjuntos } from './adjuntos.js';

export const maquinasRouter = Router();

const SELECT_BASE = `
  SELECT m.*, t.nombre AS tipo,
         (SELECT COUNT(*) FROM fallas f WHERE f.maquina_id = m.id) AS total_fallas,
         (SELECT COUNT(*) FROM fallas f WHERE f.maquina_id = m.id AND f.estado IN ${ABIERTAS_SQL}) AS fallas_abiertas,
         (SELECT COUNT(*) FROM adjuntos a WHERE a.maquina_id = m.id) AS total_adjuntos,
         (SELECT a.id FROM adjuntos a WHERE a.maquina_id = m.id AND a.mime LIKE 'image/%'
            ORDER BY (a.categoria = 'Ficha técnica') DESC, a.id ASC LIMIT 1) AS foto_id
  FROM maquinas m LEFT JOIN tipos_maquina t ON t.id = m.tipo_id
`;

const obtener = sql(`${SELECT_BASE} WHERE m.id = ?`);

maquinasRouter.get('/', wrap((req, res) => {
  // Los no administradores y los desplegables (?resumen=1) sólo necesitan id y nombre.
  if (req.usuario.rol !== 'admin' || req.query.resumen) {
    return res.json(rows(sql('SELECT id, nombre FROM maquinas ORDER BY nombre COLLATE NOCASE, id')));
  }
  const { q, tipo_id, estado, area, departamento } = req.query;
  const cond = [];
  const args = [];
  if (q) {
    const b = busqueda(['m.codigo', 'm.nombre', 'm.departamento', 'm.marca', 'm.modelo', 'm.area', 'm.poe', 'm.num_serie'], q);
    cond.push(b.sql);
    args.push(...b.args);
  }
  if (tipo_id) { cond.push('m.tipo_id = ?'); args.push(Number(tipo_id) || 0); }
  if (estado) { cond.push('m.estado = ?'); args.push(String(estado)); }
  if (area) { cond.push('m.area = ?'); args.push(String(area)); }
  if (departamento) { cond.push('m.departamento = ?'); args.push(String(departamento)); }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const limite = entero(req.query.limite, 'limite', { min: 1, max: 200 });
  if (!limite) {
    return res.json(rows(sql(`${SELECT_BASE} ${where} ORDER BY m.codigo IS NULL, m.codigo, m.nombre`), ...args));
  }
  const pagina = entero(req.query.pagina, 'pagina', { min: 1 }) ?? 1;
  const { total } = row(sql(`SELECT COUNT(*) AS total FROM maquinas m ${where}`), ...args);
  res.setHeader('X-Total-Count', String(total));
  res.json(rows(sql(`${SELECT_BASE} ${where} ORDER BY m.codigo IS NULL, m.codigo, m.nombre LIMIT ? OFFSET ?`),
    ...args, limite, (pagina - 1) * limite));
}));

maquinasRouter.get('/filtros', admin, wrap((_req, res) => {
  const distintos = (columna) => rows(sql(
    `SELECT DISTINCT ${columna} AS v FROM maquinas WHERE ${columna} IS NOT NULL AND ${columna} <> '' ORDER BY v`,
  )).map((f) => f.v);
  res.json({ areas: distintos('area'), departamentos: distintos('departamento') });
}));

maquinasRouter.get('/:id', admin, wrap((req, res) => {
  const maquina = row(obtener, Number(req.params.id));
  if (!maquina) throw new HttpError(404, 'Máquina no encontrada');
  maquina.fallas = rows(sql(`
    SELECT f.*,
           (SELECT COUNT(*) FROM soluciones s WHERE s.falla_id = f.id) AS soluciones,
           (SELECT s.descripcion FROM soluciones s WHERE s.falla_id = f.id
              ORDER BY s.efectiva DESC, s.fecha DESC, s.id DESC LIMIT 1) AS ultima_solucion,
           (SELECT COUNT(*) FROM adjuntos a WHERE a.falla_id = f.id) AS adjuntos
    FROM fallas f WHERE f.maquina_id = ? ORDER BY f.fecha_deteccion DESC, f.id DESC
  `), maquina.id);
  maquina.adjuntos = listarAdjuntos('maquina_id', maquina.id);
  res.json(maquina);
}));

const TEXTOS = ['codigo', 'nombre', 'departamento', 'marca', 'modelo', 'num_serie', 'capacidad', 'area', 'poe',
  'tension', 'tension_mando', 'corriente', 'potencia', 'presion_aire', 'presion_vapor', 'presion_hidraulica', 'notas'];
const CAMPOS = [...TEXTOS, 'tipo_id', 'anio', 'estado'];

const normalizar = (v) => {
  const d = Object.fromEntries(TEXTOS.map((c) => [c, texto(v[c])]));
  // El código es opcional (hay equipos sin código); "N.A", "NO APLICA"… equivalen a no tener.
  if (d.codigo && SIN_CODIGO.test(d.codigo)) d.codigo = null;
  if (!d.nombre) throw new HttpError(400, 'El campo "nombre" es obligatorio');
  limitar(d, LIMITES.maquina);
  d.codigo = d.codigo?.toUpperCase() ?? null;
  d.tipo_id = entero(v.tipo_id, 'tipo_id', { min: 1 });
  if (d.tipo_id && !row(sql('SELECT id FROM tipos_maquina WHERE id = ?'), d.tipo_id)) {
    throw new HttpError(400, 'El tipo de maquinaria indicado no existe');
  }
  d.anio = entero(v.anio, 'anio', { min: 1900, max: new Date().getFullYear() + 1 });
  d.estado = unoDe(v.estado, ESTADOS_MAQUINA, 'estado') || 'Operativa';
  return d;
};

const codigoDuplicado = (codigo, id = 0) => codigo &&
  row(sql('SELECT id FROM maquinas WHERE codigo = ? COLLATE NOCASE AND id <> ?'), codigo, id);

maquinasRouter.post('/', admin, wrap((req, res) => {
  const d = normalizar(req.body);
  if (codigoDuplicado(d.codigo)) throw new HttpError(409, `Ya existe una máquina con el código "${d.codigo}"`);
  const { lastInsertRowid } = sql(
    `INSERT INTO maquinas (${CAMPOS.join(',')}) VALUES (${CAMPOS.map(() => '?').join(',')})`,
  ).run(...CAMPOS.map((c) => p(d[c])));
  res.status(201).json(row(obtener, lastInsertRowid));
}));

maquinasRouter.put('/:id', admin, wrap((req, res) => {
  const actual = row(obtener, Number(req.params.id));
  if (!actual) throw new HttpError(404, 'Máquina no encontrada');
  const d = normalizar({ ...actual, ...req.body });
  if (codigoDuplicado(d.codigo, actual.id)) throw new HttpError(409, `Ya existe otra máquina con el código "${d.codigo}"`);
  transaccion(() => {
    sql(`UPDATE maquinas SET ${CAMPOS.map((c) => `${c} = ?`).join(', ')}, actualizado_en = ? WHERE id = ?`)
      .run(...CAMPOS.map((c) => p(d[c])), ahora(), actual.id);
    if (d.estado !== actual.estado) sincronizarMaquina(actual.id);
  });
  res.json(row(obtener, actual.id));
}));

maquinasRouter.delete('/:id', admin, wrap((req, res) => {
  const actual = row(obtener, Number(req.params.id));
  if (!actual) throw new HttpError(404, 'Máquina no encontrada');
  // Se confirma escribiendo el código o, si la máquina no tiene, su nombre.
  const clave = (actual.codigo ?? actual.nombre).trim().toUpperCase();
  if (String(req.query.confirmar || '').trim().toUpperCase() !== clave) {
    const que = actual.codigo ? 'su código' : 'su nombre';
    throw new HttpError(400, `Para borrar la máquina y sus ${actual.total_fallas} fallas confirma escribiendo ${que}`);
  }
  const archivos = archivosDe('maquina_id', actual.id);
  sql('DELETE FROM maquinas WHERE id = ?').run(actual.id);
  borrarArchivos(archivos);
  res.json({ ok: true, fallas_eliminadas: actual.total_fallas });
}));
