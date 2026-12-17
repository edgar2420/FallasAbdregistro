import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SIN_CODIGO } from './utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
export const adjuntosDir = path.join(dataDir, 'adjuntos');
fs.mkdirSync(adjuntosDir, { recursive: true });

export const db = new DatabaseSync(path.join(dataDir, 'fallas.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// Caché de sentencias preparadas: compilar el SQL en cada petición cuesta más que ejecutarlo.
const sentencias = new Map();
export const sql = (texto) => {
  let st = sentencias.get(texto);
  if (!st) {
    if (sentencias.size > 500) sentencias.clear();
    st = db.prepare(texto);
    sentencias.set(texto, st);
  }
  return st;
};

export const rows = (stmt, ...params) => stmt.all(...params).map((r) => ({ ...r }));
export const row = (stmt, ...params) => {
  const r = stmt.get(...params);
  return r ? { ...r } : null;
};

export const ahora = () => new Date().toLocaleString('sv-SE').replace('T', ' ');

export const transaccion = (fn) => {
  db.exec('BEGIN');
  try {
    const resultado = fn();
    db.exec('COMMIT');
    return resultado;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
};

const agregarColumnas = (tabla, columnas) => {
  const existentes = new Set(rows(db.prepare(`PRAGMA table_info(${tabla})`)).map((c) => c.name));
  for (const [nombre, definicion] of Object.entries(columnas)) {
    if (!existentes.has(nombre)) db.exec(`ALTER TABLE ${tabla} ADD COLUMN ${nombre} ${definicion}`);
  }
};

agregarColumnas('usuarios', { debe_cambiar: 'INTEGER NOT NULL DEFAULT 0 CHECK (debe_cambiar IN (0,1))' });
agregarColumnas('maquinas', {
  departamento: 'TEXT',
  capacidad: 'TEXT',
  poe: 'TEXT',
  tension: 'TEXT',
  tension_mando: 'TEXT',
  corriente: 'TEXT',
  potencia: 'TEXT',
  presion_aire: 'TEXT',
  consumo_aire: 'TEXT',
  presion_vapor: 'TEXT',
  consumo_vapor: 'TEXT',
  presion_hidraulica: 'TEXT',
});
agregarColumnas('fallas', { codigo_alarma: 'TEXT' });
agregarColumnas('adjuntos', { orden: 'INTEGER' });

const { sql: usuariosSql } = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'usuarios'").get();
if (!usuariosSql.includes("'tecnico'")) {
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaccion(() => {
      db.exec(usuariosSql.replace(/CREATE TABLE (?:IF NOT EXISTS )?usuarios/i, 'CREATE TABLE usuarios_nueva')
        .replace("'admin','operador'", "'admin','operador','tecnico'"));
      const columnas = rows(db.prepare('PRAGMA table_info(usuarios)')).map((c) => c.name).join(',');
      db.exec(`INSERT INTO usuarios_nueva (${columnas}) SELECT ${columnas} FROM usuarios;
        DROP TABLE usuarios;
        ALTER TABLE usuarios_nueva RENAME TO usuarios;`);
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}

// Hay máquinas sin código asignado: la columna pasa de NOT NULL a opcional (sigue siendo única).
const { sql: maquinasSql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'maquinas'").get();
if (/codigo\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(maquinasSql)) {
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaccion(() => {
      db.exec(maquinasSql
        .replace(/CREATE TABLE (?:IF NOT EXISTS )?"?maquinas"?/i, 'CREATE TABLE maquinas_nueva')
        .replace(/codigo(\s+)TEXT\s+NOT\s+NULL\s+UNIQUE/i, 'codigo$1TEXT UNIQUE'));
      const columnas = rows(db.prepare('PRAGMA table_info(maquinas)')).map((c) => c.name).join(',');
      db.exec(`INSERT INTO maquinas_nueva (${columnas}) SELECT ${columnas} FROM maquinas;
        DROP TABLE maquinas;
        ALTER TABLE maquinas_nueva RENAME TO maquinas;`);
      if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Referencias inválidas tras migrar maquinas');
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}
// Los códigos de relleno ("N.A", "N.A.", "NO APLICA"…) se usaban porque el código era obligatorio.
for (const { id, codigo } of rows(db.prepare('SELECT id, codigo FROM maquinas WHERE codigo IS NOT NULL'))) {
  if (SIN_CODIGO.test(codigo)) {
    db.prepare('UPDATE maquinas SET codigo = NULL WHERE id = ?').run(id);
  }
}

// La categoría de falla dejó de tener una lista fija: reconstruye la tabla si todavía
// trae el CHECK antiguo (SQLite no permite quitar un CHECK con ALTER TABLE).
const tablaFallas = row(db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'fallas'"));
if (tablaFallas?.sql && /CHECK\s*\(\s*categoria/i.test(tablaFallas.sql)) {
  const columnas = rows(db.prepare('PRAGMA table_info(fallas)')).map((c) => c.name).join(',');
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('PRAGMA legacy_alter_table = ON; BEGIN');
  try {
    db.exec('ALTER TABLE fallas RENAME TO fallas_migracion_categoria');
    // Los índices se quedan atados a la tabla renombrada: se sueltan para que el
    // schema.sql de abajo los vuelva a crear sobre la tabla "fallas" nueva.
    db.exec('DROP INDEX IF EXISTS idx_fallas_maquina');
    db.exec('DROP INDEX IF EXISTS idx_fallas_estado');
    db.exec('DROP INDEX IF EXISTS idx_fallas_fecha');
    db.exec('DROP INDEX IF EXISTS idx_fallas_maquina_estado');
    db.exec('DROP INDEX IF EXISTS idx_fallas_fecha_id');
    db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    db.exec(`INSERT INTO fallas (${columnas}) SELECT ${columnas} FROM fallas_migracion_categoria`);
    db.exec('DROP TABLE fallas_migracion_categoria');
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  db.exec('PRAGMA legacy_alter_table = OFF; PRAGMA foreign_keys = ON');
}

// Algunas bases existentes conservan referencias al nombre temporal de la tabla.
const referenciasAntiguas = rows(db.prepare(`
  SELECT name, sql FROM sqlite_master
  WHERE type = 'table' AND name IN ('adjuntos', 'soluciones')
    AND sql LIKE '%fallas_migracion_categoria%'
`));
if (referenciasAntiguas.length) {
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaccion(() => {
      for (const { name, sql } of referenciasAntiguas) {
        const temporal = `${name}_reparada`;
        const columnas = rows(db.prepare(`PRAGMA table_info(${name})`)).map((c) => c.name).join(',');
        db.exec(sql.replace(/^CREATE TABLE (?:IF NOT EXISTS )?"?\w+"?/i, `CREATE TABLE ${temporal}`)
          .replace(/REFERENCES\s+"?fallas_migracion_categoria"?/gi, 'REFERENCES fallas'));
        db.exec(`INSERT INTO ${temporal} (${columnas}) SELECT ${columnas} FROM ${name};
          DROP TABLE ${name};
          ALTER TABLE ${temporal} RENAME TO ${name};`);
        if (db.prepare(`PRAGMA foreign_key_check(${name})`).all().length) {
          throw new Error(`Hay referencias inválidas en ${name}`);
        }
      }
      db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}

db.exec(`
  UPDATE fallas SET categoria = CASE categoria
    WHEN 'Electrónica / Control' THEN 'Electrónica'
    WHEN 'Software / HMI' THEN 'HMI'
    WHEN 'Calidad de producto' THEN 'Otra'
  END WHERE categoria IN ('Electrónica / Control', 'Software / HMI', 'Calidad de producto');
`);

// Las fechas se guardan como 'AAAA-MM-DD HH:MM:SS' para poder ordenar y filtrar por la
// columna directamente (con índice) en lugar de pasar cada fila por datetime().
db.exec(`
  UPDATE fallas SET fecha_deteccion = datetime(fecha_deteccion)
    WHERE datetime(fecha_deteccion) IS NOT NULL AND fecha_deteccion <> datetime(fecha_deteccion);
  UPDATE fallas SET fecha_resolucion = datetime(fecha_resolucion)
    WHERE datetime(fecha_resolucion) IS NOT NULL AND fecha_resolucion <> datetime(fecha_resolucion);
  UPDATE soluciones SET fecha = datetime(fecha)
    WHERE datetime(fecha) IS NOT NULL AND fecha <> datetime(fecha);
  DROP INDEX IF EXISTS idx_fallas_fecha;
  DROP INDEX IF EXISTS idx_fallas_maquina;
  DROP INDEX IF EXISTS idx_soluciones_falla;
  CREATE INDEX IF NOT EXISTS idx_fallas_fecha_id ON fallas(fecha_deteccion, id);
  CREATE INDEX IF NOT EXISTS idx_fallas_maquina_estado ON fallas(maquina_id, estado);
  CREATE INDEX IF NOT EXISTS idx_soluciones_falla_orden ON soluciones(falla_id, efectiva, fecha, id);
  CREATE INDEX IF NOT EXISTS idx_adjuntos_maquina_falla ON adjuntos(maquina_id, falla_id);
`);
db.exec('PRAGMA optimize');
