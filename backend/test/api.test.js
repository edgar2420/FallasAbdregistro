import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fallas-test-'));
process.env.DATA_DIR = dir;
process.env.FRONTEND_DIST = path.join(dir, 'sin-frontend');

const { app } = await import('../src/app.js');
const { asegurarAdmin } = await import('../src/auth.js');
const { db } = await import('../src/db.js');

let server;
let base;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const api = async (metodo, ruta, { token, body, crudo } = {}) => {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined || crudo ? { 'Content-Type': 'application/json' } : {}),
    },
    body: crudo ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const tipo = r.headers.get('content-type') || '';
  return { status: r.status, datos: tipo.includes('json') ? await r.json() : await r.text(), headers: r.headers };
};

const login = async (usuario, password) => (await api('POST', '/api/auth/login', { body: { email: usuario, password } })).datos.token;

let adminToken;
let operadorToken;
let maquina;

before(async () => {
  asegurarAdmin();
  server = app.listen(0);
  await new Promise((ok) => server.once('listening', ok));
  base = `http://127.0.0.1:${server.address().port}`;

  const t = await login('admin', 'Admin1234!');
  await api('POST', '/api/auth/cambiar-password', { token: t, body: { actual: 'Admin1234!', nueva: 'ClaveNueva2026' } });
  adminToken = t;
  await api('POST', '/api/auth/usuarios', {
    token: adminToken, body: { nombre: 'Op', email: 'op1', password: 'Inicial123', rol: 'operador' },
  });
  const to = await login('op1', 'Inicial123');
  await api('POST', '/api/auth/cambiar-password', { token: to, body: { actual: 'Inicial123', nueva: 'Operador2026' } });
  operadorToken = to;

  maquina = (await api('POST', '/api/maquinas', {
    token: adminToken,
    body: { codigo: 'osm-01', nombre: 'Ósmosis', area: 'Ósmosis', poe: 'POE-080', tension: '380 V', corriente: '32 A' },
  })).datos;
});

after(() => {
  server?.close();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('el administrador inicial debe cambiar su contraseña antes de usar la API', async () => {
  db.exec("INSERT INTO usuarios (nombre, email, password_hash, rol, debe_cambiar) SELECT 'Nuevo', 'nuevo', password_hash, 'operador', 1 FROM usuarios WHERE email = 'op1'");
  const t = await login('nuevo', 'Operador2026');
  const r = await api('GET', '/api/fallas', { token: t });
  assert.equal(r.status, 403);
  assert.equal(r.datos.codigo, 'DEBE_CAMBIAR_PASSWORD');
  assert.equal((await api('GET', '/api/auth/me', { token: t })).status, 200);
});

test('el operador sólo consulta: no crea tipos, máquinas, fallas ni soluciones', async () => {
  assert.equal((await api('POST', '/api/tipos', { token: operadorToken, body: { nombre: 'X' } })).status, 403);
  assert.equal((await api('POST', '/api/maquinas', { token: operadorToken, body: { codigo: 'X', nombre: 'X' } })).status, 403);
  assert.equal((await api('POST', '/api/fallas', { token: operadorToken, body: { maquina_id: maquina.id, titulo: 'x' } })).status, 403);
  await api('POST', '/api/fallas', { token: adminToken, body: { maquina_id: maquina.id, titulo: 'Consulta del operador' } });
  const lista = await api('GET', `/api/fallas?q=${encodeURIComponent('OSM-01')}`, { token: operadorToken });
  assert.equal(lista.status, 200);
  assert.ok(lista.datos.length > 0);
});

test('la ficha técnica se guarda y el código se normaliza', async () => {
  assert.equal(maquina.codigo, 'OSM-01');
  assert.equal(maquina.poe, 'POE-080');
  assert.equal(maquina.corriente, '32 A');
  const dup = await api('POST', '/api/maquinas', { token: adminToken, body: { codigo: 'OSM-01', nombre: 'otra' } });
  assert.equal(dup.status, 409);
});

test('JSON malformado y valores fuera de catálogo devuelven 400', async () => {
  assert.equal((await api('POST', '/api/auth/login', { crudo: '{mal' })).status, 400);
  const r = await api('POST', '/api/fallas', { token: adminToken, body: { maquina_id: maquina.id, titulo: 'x', severidad: 'Grave' } });
  assert.equal(r.status, 400);
  assert.match(r.datos.error, /severidad/);
});

test('una solución efectiva cierra la falla y la máquina; al desmarcarla se reabre', async () => {
  const falla = (await api('POST', '/api/fallas', {
    token: adminToken, body: { maquina_id: maquina.id, titulo: 'Membrana', severidad: 'Crítica' },
  })).datos;
  let m = (await api('GET', `/api/maquinas/${maquina.id}`, { token: adminToken })).datos;
  assert.equal(m.estado, 'En falla');

  const sol = (await api('POST', `/api/fallas/${falla.id}/soluciones`, {
    token: adminToken, body: { descripcion: 'Cambio de membrana', efectiva: true },
  })).datos;
  assert.equal((await api('GET', `/api/fallas/${falla.id}`, { token: adminToken })).datos.estado, 'Resuelta');
  m = (await api('GET', `/api/maquinas/${maquina.id}`, { token: adminToken })).datos;
  assert.equal(m.estado, 'Operativa');

  await api('PUT', `/api/soluciones/${sol.id}`, { token: adminToken, body: { efectiva: false } });
  assert.equal((await api('GET', `/api/fallas/${falla.id}`, { token: adminToken })).datos.estado, 'En proceso');
  m = (await api('GET', `/api/maquinas/${maquina.id}`, { token: adminToken })).datos;
  assert.equal(m.estado, 'En falla');
});

test('fotos: se suben, se descargan con sesión y se rechaza lo que no es imagen o PDF', async () => {
  const subida = await api('POST', '/api/adjuntos', {
    token: adminToken,
    body: { maquina_id: maquina.id, categoria: 'Eléctrica', nombre: 'tablero.png', datos: `data:image/png;base64,${PNG.toString('base64')}` },
  });
  assert.equal(subida.status, 201);
  assert.equal(subida.datos.mime, 'image/png');

  assert.equal((await api('GET', `/api/adjuntos/${subida.datos.id}/archivo`)).status, 401);
  const archivo = await fetch(`${base}/api/adjuntos/${subida.datos.id}/archivo`, { headers: { Authorization: `Bearer ${operadorToken}` } });
  assert.equal(archivo.status, 200);
  assert.equal(Buffer.from(await archivo.arrayBuffer()).length, PNG.length);

  const html = await api('POST', '/api/adjuntos', {
    token: adminToken, body: { maquina_id: maquina.id, datos: Buffer.from('<script>alert(1)</script>').toString('base64') },
  });
  assert.equal(html.status, 415);
  const operador = await api('POST', '/api/adjuntos', {
    token: operadorToken, body: { maquina_id: maquina.id, datos: PNG.toString('base64') },
  });
  assert.equal(operador.status, 403);
});

test('borrar una máquina exige confirmar su código', async () => {
  const m = (await api('POST', '/api/maquinas', { token: adminToken, body: { codigo: 'TMP-1', nombre: 'Temporal' } })).datos;
  assert.equal((await api('DELETE', `/api/maquinas/${m.id}`, { token: adminToken })).status, 400);
  assert.equal((await api('DELETE', `/api/maquinas/${m.id}?confirmar=tmp-1`, { token: adminToken })).status, 200);
});

test('un administrador no puede quitarse el rol ni desactivarse', async () => {
  const yo = (await api('GET', '/api/auth/me', { token: adminToken })).datos.usuario;
  const r = await api('PATCH', `/api/auth/usuarios/${yo.id}`, { token: adminToken, body: { activo: false } });
  assert.equal(r.status, 400);
});

test('el técnico registra fallas y el operador encuentra el código de alarma', async () => {
  const usuario = await api('POST', '/api/auth/usuarios', {
    token: adminToken,
    body: { nombre: 'Técnico', email: 'tec1', password: 'Inicial123', rol: 'tecnico' },
  });
  assert.equal(usuario.status, 201);
  const token = await login('tec1', 'Inicial123');
  const cambio = await api('POST', '/api/auth/cambiar-password', {
    token, body: { actual: 'Inicial123', nueva: 'Tecnico2026' },
  });
  assert.equal(cambio.status, 200);
  for (const codigo of ['3205', 'N.A.', 'N.A.']) {
    const falla = await api('POST', '/api/fallas', {
      token, body: { maquina_id: maquina.id, titulo: 'Alarma de prueba', codigo_alarma: codigo },
    });
    assert.equal(falla.status, 201);
    assert.equal(falla.datos.codigo_alarma, codigo);
    assert.equal((await api('PUT', `/api/fallas/${falla.datos.id}`, { token, body: {} })).status, 403);
  }
  const resultado = await api('GET', '/api/fallas?q=3205', { token: operadorToken });
  assert.equal(resultado.status, 200);
  assert.deepEqual(resultado.datos.map((falla) => falla.codigo_alarma), ['3205']);
  assert.equal((await api('GET', `/api/maquinas/${maquina.id}`, { token: operadorToken })).status, 403);
});

test('restablecer la contraseña cierra las sesiones del usuario', async () => {
  const lista = (await api('GET', '/api/auth/usuarios', { token: adminToken })).datos;
  const op = lista.find((u) => u.email === 'op1');
  const r = await api('PATCH', `/api/auth/usuarios/${op.id}`, { token: adminToken, body: { password: 'corta' } });
  assert.equal(r.status, 400);
  await api('PATCH', `/api/auth/usuarios/${op.id}`, { token: adminToken, body: { password: 'Temporal2026' } });
  assert.equal((await api('GET', '/api/fallas', { token: operadorToken })).status, 401);
});

test('tras 5 intentos fallidos el acceso se bloquea temporalmente', async () => {
  const estados = [];
  for (let i = 0; i < 6; i += 1) {
    estados.push((await api('POST', '/api/auth/login', { body: { email: 'admin', password: 'mala' } })).status);
  }
  assert.deepEqual(estados, [401, 401, 401, 401, 401, 429]);
});

test('una falla se registra junto con su solución en un solo paso', async () => {
  const r = await api('POST', '/api/fallas', {
    token: adminToken,
    body: {
      maquina_id: maquina.id, titulo: 'Baja presión en bomba', categoria: 'Mecánica', departamento: 'x',
      solucion: { descripcion: 'Cambio de sello mecánico', repuestos: 'Sello 1"', tecnico: 'Mantenimiento' },
    },
  });
  assert.equal(r.status, 201);
  assert.equal(r.datos.estado, 'Resuelta');
  assert.equal(r.datos.soluciones, 1);
  assert.equal(r.datos.ultima_solucion, 'Cambio de sello mecánico');
  const sin = await api('POST', '/api/fallas', { token: adminToken, body: { maquina_id: maquina.id, titulo: 'Sin solución aún' } });
  assert.equal(sin.datos.estado, 'Abierta');
  assert.equal(sin.datos.soluciones, 0);
});

test('la máquina guarda departamento y capacidad de la placa', async () => {
  const m = (await api('POST', '/api/maquinas', {
    token: adminToken,
    body: { codigo: 'AM-015-01', nombre: 'Osmosis inversa IPA', departamento: 'Servicios de apoyo', area: 'Osmosis',
      marca: 'N.A', modelo: 'DP-050-SV', num_serie: 'N.A', capacidad: '1400 L/H', poe: 'ASA-POE-003' },
  })).datos;
  assert.equal(m.departamento, 'Servicios de apoyo');
  assert.equal(m.capacidad, '1400 L/H');
  const lista = (await api('GET', `/api/maquinas?departamento=${encodeURIComponent('Servicios de apoyo')}`, { token: adminToken })).datos;
  assert.ok(lista.some((x) => x.codigo === 'AM-015-01'));
});

test('límites: caracteres por campo, paginación de fallas y fotos por falla', async () => {
  const largo = await api('POST', '/api/fallas', { token: adminToken, body: { maquina_id: maquina.id, titulo: 'x'.repeat(151) } });
  assert.equal(largo.status, 400);
  assert.match(largo.datos.error, /como máximo 150/);

  const pagina = await api('GET', '/api/fallas?limite=2&pagina=1', { token: adminToken });
  assert.equal(pagina.datos.length, 2);
  assert.ok(Number(pagina.headers.get('x-total-count')) > 2);

  const f = (await api('POST', '/api/fallas', { token: adminToken, body: { maquina_id: maquina.id, titulo: 'Fotos' } })).datos;
  for (let i = 0; i < 10; i += 1) {
    const r = await api('POST', '/api/adjuntos', { token: adminToken, body: { falla_id: f.id, datos: PNG.toString('base64') } });
    assert.equal(r.status, 201);
  }
  const extra = await api('POST', '/api/adjuntos', { token: adminToken, body: { falla_id: f.id, datos: PNG.toString('base64') } });
  assert.equal(extra.status, 409);

  const cat = (await api('GET', '/api/catalogos')).datos;
  assert.equal(cat.limites.adjunto.por_falla, 10);
});

test('máquinas: la lista se pagina y los filtros llegan aparte', async () => {
  for (let i = 0; i < 3; i += 1) {
    const r = await api('POST', '/api/maquinas', {
      token: adminToken,
      body: { codigo: `PAG-${i}`, nombre: `Equipo paginado ${i}`, area: 'Envasado', departamento: 'Producción' },
    });
    assert.equal(r.status, 201);
  }

  const todas = await api('GET', '/api/maquinas', { token: adminToken });
  assert.ok(todas.datos.length >= 4);

  const pagina = await api('GET', '/api/maquinas?limite=2&pagina=1', { token: adminToken });
  assert.equal(pagina.datos.length, 2);
  const total = Number(pagina.headers.get('x-total-count'));
  assert.equal(total, todas.datos.length);

  const segunda = await api('GET', '/api/maquinas?limite=2&pagina=2', { token: adminToken });
  assert.notEqual(segunda.datos[0].id, pagina.datos[0].id);

  const filtrada = await api('GET', '/api/maquinas?departamento=Producción&limite=2&pagina=1', { token: adminToken });
  assert.ok(Number(filtrada.headers.get('x-total-count')) >= 3);
  assert.ok(filtrada.datos.every((m) => m.departamento === 'Producción'));

  const filtros = await api('GET', '/api/maquinas/filtros', { token: adminToken });
  assert.equal(filtros.status, 200);
  assert.ok(filtros.datos.areas.includes('Envasado'));
  assert.ok(filtros.datos.departamentos.includes('Producción'));
});

test('seguridad: cabeceras CSP y salud de la base', async () => {
  const r = await api('GET', '/api/salud');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
});

test('respaldo: copia la base y los adjuntos', async () => {
  const { respaldar } = await import('../src/respaldo.js');
  const destino = respaldar();
  assert.ok(fs.existsSync(path.join(destino, 'fallas.db')));
  assert.ok(fs.existsSync(path.join(destino, 'adjuntos')));
  const { DatabaseSync } = await import('node:sqlite');
  const copia = new DatabaseSync(path.join(destino, 'fallas.db'));
  assert.ok(copia.prepare('SELECT COUNT(*) AS n FROM maquinas').get().n > 0);
  copia.close();
});

test('las cuatro fotos del equipo se pueden reordenar y dejan cupo para planos PDF', async () => {
  const equipo = await api('POST', '/api/maquinas', {
    token: adminToken, body: { codigo: 'PRUEBA-PDF', nombre: 'Equipo con plano' },
  });
  const ruta = `/api/adjuntos?maquina_id=${equipo.datos.id}`;
  const subir = (datos, nombre) => api('POST', '/api/adjuntos', {
    token: adminToken, body: { maquina_id: equipo.datos.id, datos, nombre },
  });
  const ids = [];
  for (let i = 0; i < 4; i++) {
    const foto = await subir(PNG.toString('base64'), `foto-${i}.png`);
    assert.equal(foto.status, 201);
    ids.push(foto.datos.id);
  }
  assert.equal((await subir(PNG.toString('base64'), 'extra.png')).status, 409);
  const plano = await subir(Buffer.from('%PDF-1.7\n').toString('base64'), 'plano.pdf');
  assert.equal(plano.status, 201);
  assert.equal((await api('PATCH', `/api/adjuntos/${ids[3]}/orden`, {
    token: adminToken, body: { direccion: 'abajo' },
  })).status, 200);
  const adjuntos = await api('GET', ruta, { token: adminToken });
  assert.deepEqual(adjuntos.datos.filter((a) => a.mime.startsWith('image/')).map((a) => a.id),
    [ids[2], ids[3], ids[1], ids[0]]);
});

test('se guardan varias soluciones en una sola operación de alta o edición', async () => {
  const nueva = await api('POST', '/api/fallas', {
    token: adminToken,
    body: {
      maquina_id: maquina.id,
      titulo: 'Prueba de varias soluciones',
      causa_raiz: 'Sensor sucio\nCable flojo',
      soluciones: [
        { descripcion: 'Limpiar sensor', efectiva: false },
        { descripcion: 'Ajustar cable', efectiva: true },
      ],
    },
  });
  assert.equal(nueva.status, 201);
  assert.equal(nueva.datos.estado, 'Resuelta');
  const ruta = `/api/fallas/${nueva.datos.id}`;
  const actualizada = await api('PUT', ruta, {
    token: adminToken,
    body: { soluciones: [{ descripcion: 'Verificar conexión' }, { descripcion: 'Probar ciclo' }] },
  });
  assert.equal(actualizada.status, 200);
  const detalle = await api('GET', ruta, { token: adminToken });
  assert.equal(detalle.datos.causa_raiz, 'Sensor sucio\nCable flojo');
  assert.equal(detalle.datos.soluciones_lista.length, 4);
});

test('listado de fallas: orden, conteos por segmento, rango de fechas inclusivo y paginación', async () => {
  const m = (await api('POST', '/api/maquinas', { token: adminToken, body: { codigo: 'ORD-01', nombre: 'Orden' } })).datos;
  const alta = (titulo, fecha, estado) => api('POST', '/api/fallas', {
    token: adminToken, body: { maquina_id: m.id, titulo, fecha_deteccion: fecha, estado },
  });
  await alta('Primera', '2025-02-10 08:00', 'Abierta');
  await alta('Segunda', '2025-02-11 23:59', 'Resuelta');
  await alta('Tercera', '2025-02-12 07:00', 'En proceso');
  await alta('Anulada', '2025-02-11 10:00', 'Anulada');

  const todas = await api('GET', `/api/fallas?maquina_id=${m.id}&limite=10`, { token: adminToken });
  assert.deepEqual(todas.datos.map((f) => f.titulo), ['Tercera', 'Segunda', 'Anulada', 'Primera']);
  assert.equal(todas.headers.get('x-total-count'), '4');
  assert.equal(todas.headers.get('x-conteo'), 'todas=4;con=1;sin=2');

  const abiertas = await api('GET', `/api/fallas?maquina_id=${m.id}&estado=abiertas&limite=1&pagina=2`, { token: adminToken });
  assert.equal(abiertas.headers.get('x-total-count'), '2');
  assert.equal(abiertas.headers.get('x-conteo'), 'todas=4;con=1;sin=2');
  assert.deepEqual(abiertas.datos.map((f) => f.titulo), ['Primera']);

  // "hasta" incluye todo el día indicado, hasta las 23:59.
  const rango = await api('GET', `/api/fallas?maquina_id=${m.id}&desde=2025-02-11&hasta=2025-02-11&limite=10`, { token: adminToken });
  assert.deepEqual(rango.datos.map((f) => f.titulo), ['Segunda', 'Anulada']);

  const sinLimite = await api('GET', `/api/fallas?maquina_id=${m.id}&q=Tercera`, { token: adminToken });
  assert.deepEqual(sinLimite.datos.map((f) => f.titulo), ['Tercera']);
  assert.equal(sinLimite.datos[0].maquina_codigo, 'ORD-01');
});

test('máquinas: ?resumen=1 sólo devuelve id y nombre para los desplegables', async () => {
  const r = await api('GET', '/api/maquinas?resumen=1', { token: adminToken });
  assert.equal(r.status, 200);
  assert.ok(r.datos.length > 0);
  assert.deepEqual(Object.keys(r.datos[0]).sort(), ['id', 'nombre']);
});

test('máquinas sin código: se guardan varias, "N.A" equivale a sin código y los códigos reales no se repiten', async () => {
  const a = await api('POST', '/api/maquinas', { token: adminToken, body: { nombre: 'Sin código A' } });
  const b = await api('POST', '/api/maquinas', { token: adminToken, body: { codigo: 'N.A.', nombre: 'Sin código B' } });
  const c = await api('POST', '/api/maquinas', { token: adminToken, body: { codigo: 'no aplica', nombre: 'Sin código C' } });
  assert.deepEqual([a.status, b.status, c.status], [201, 201, 201]);
  assert.deepEqual([a.datos.codigo, b.datos.codigo, c.datos.codigo], [null, null, null]);
  const dup = await api('POST', '/api/maquinas', { token: adminToken, body: { codigo: 'osm-01', nombre: 'Repetida' } });
  assert.equal(dup.status, 409);
  // Sin código se confirma el borrado escribiendo el nombre.
  assert.equal((await api('DELETE', `/api/maquinas/${a.datos.id}?confirmar=X`, { token: adminToken })).status, 400);
  assert.equal((await api('DELETE', `/api/maquinas/${a.datos.id}?confirmar=sin%20c%C3%B3digo%20a`, { token: adminToken })).status, 200);
});

test('migración: una base antigua con código obligatorio pasa a código opcional sin perder fallas', async () => {
  const { execFileSync } = await import('node:child_process');
  const viejo = fs.mkdtempSync(path.join(os.tmpdir(), 'fallas-migra-'));
  const { DatabaseSync } = await import('node:sqlite');
  const v = new DatabaseSync(path.join(viejo, 'fallas.db'));
  v.exec(`PRAGMA foreign_keys = ON;
    CREATE TABLE maquinas (id INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL,
      tipo_id INTEGER, estado TEXT NOT NULL DEFAULT 'Operativa', creado_en TEXT NOT NULL DEFAULT (datetime('now','localtime')));
    INSERT INTO maquinas (codigo, nombre) VALUES ('N.A', 'Vieja 1'), ('N.A..', 'Vieja 2'), ('PI-001', 'Vieja 3');`);
  v.close();
  const salida = execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', `
    const { db } = await import(${JSON.stringify(new URL('../src/db.js', import.meta.url).href)});
    db.exec("INSERT INTO fallas (maquina_id, titulo) VALUES (1, 'Falla vieja')");
    console.log(JSON.stringify({
      maquinas: db.prepare('SELECT codigo FROM maquinas ORDER BY id').all().map((r) => r.codigo),
      fallas: db.prepare('SELECT COUNT(*) AS n FROM fallas').get().n,
      fk: db.prepare('PRAGMA foreign_key_check').all().length,
    }));`], { env: { ...process.env, DATA_DIR: viejo } }).toString();
  assert.deepEqual(JSON.parse(salida), { maquinas: [null, null, 'PI-001'], fallas: 1, fk: 0 });
  fs.rmSync(viejo, { recursive: true, force: true });
});
