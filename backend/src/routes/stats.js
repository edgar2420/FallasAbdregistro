import { Router } from 'express';
import { sql, rows, row } from '../db.js';
import { wrap } from '../errors.js';
import { ABIERTAS_SQL as ABIERTAS } from '../catalogos.js';

export const statsRouter = Router();

statsRouter.get('/', wrap((req, res) => {
  const dias = Math.min(Math.max(Math.trunc(Number(req.query.dias)) || 30, 1), 3650);
  const desde = `-${dias} days`;

  // Un recorrido de máquinas y otro de fallas en lugar de una subconsulta por indicador.
  const maquinas = row(sql(`
    SELECT COUNT(*) AS maquinas,
           IFNULL(SUM(estado = 'Operativa'), 0) AS maquinas_operativas,
           IFNULL(SUM(estado = 'En falla'), 0) AS maquinas_en_falla
    FROM maquinas`));
  const fallas = row(sql(`
    SELECT COUNT(*) AS fallas_total,
           IFNULL(SUM(estado IN ${ABIERTAS}), 0) AS fallas_abiertas,
           IFNULL(SUM(estado IN ${ABIERTAS} AND severidad = 'Crítica'), 0) AS fallas_criticas,
           IFNULL(SUM(estado = 'Resuelta'), 0) AS fallas_resueltas,
           IFNULL(SUM(CASE WHEN fecha_deteccion >= date('now', 'localtime', ?1) THEN paro_minutos END), 0)
             AS paro_minutos_periodo,
           IFNULL(SUM(fecha_deteccion >= date('now', 'localtime', ?1)), 0) AS fallas_periodo,
           ROUND(AVG(CASE WHEN estado = 'Resuelta' AND fecha_resolucion IS NOT NULL
             THEN (julianday(fecha_resolucion) - julianday(fecha_deteccion)) * 24 END), 2) AS mttr_horas
    FROM fallas`), desde);
  const { soluciones } = row(sql('SELECT COUNT(*) AS soluciones FROM soluciones'));
  const resumen = { ...maquinas, ...fallas, soluciones, mttr_horas: fallas.mttr_horas ?? 0 };

  res.json({
    dias,
    resumen,
    por_categoria: rows(sql(`
      SELECT categoria AS etiqueta, COUNT(*) AS total,
             SUM(CASE WHEN estado IN ${ABIERTAS} THEN 1 ELSE 0 END) AS abiertas
      FROM fallas GROUP BY categoria ORDER BY total DESC
    `)),
    por_severidad: rows(sql(`
      SELECT severidad AS etiqueta, COUNT(*) AS total FROM fallas
      GROUP BY severidad
      ORDER BY CASE severidad WHEN 'Crítica' THEN 1 WHEN 'Alta' THEN 2 WHEN 'Media' THEN 3 ELSE 4 END
    `)),
    por_estado: rows(sql(
      'SELECT estado AS etiqueta, COUNT(*) AS total FROM fallas GROUP BY estado ORDER BY total DESC',
    )),
    por_tipo: rows(sql(`
      SELECT IFNULL(t.nombre, 'Sin tipo') AS etiqueta, COUNT(f.id) AS total,
             IFNULL(SUM(f.paro_minutos), 0) AS paro_minutos
      FROM maquinas m
      LEFT JOIN tipos_maquina t ON t.id = m.tipo_id
      LEFT JOIN fallas f ON f.maquina_id = m.id
      GROUP BY etiqueta ORDER BY total DESC
    `)),
    top_maquinas: rows(sql(`
      SELECT m.id, m.codigo, m.nombre, COUNT(f.id) AS fallas,
             IFNULL(SUM(f.paro_minutos), 0) AS paro_minutos
      FROM maquinas m JOIN fallas f ON f.maquina_id = m.id
      GROUP BY m.id ORDER BY fallas DESC, paro_minutos DESC LIMIT 8
    `)),
    tendencia: rows(sql(`
      SELECT strftime('%Y-%m', fecha_deteccion) AS mes, COUNT(*) AS total,
             IFNULL(SUM(paro_minutos), 0) AS paro_minutos
      FROM fallas GROUP BY mes ORDER BY mes DESC LIMIT 12
    `)).reverse(),
    recientes: rows(sql(`
      SELECT f.id, f.codigo, f.titulo, f.severidad, f.estado, f.fecha_deteccion,
             m.codigo AS maquina_codigo, m.nombre AS maquina_nombre
      FROM fallas f JOIN maquinas m ON m.id = f.maquina_id
      ORDER BY f.fecha_deteccion DESC, f.id DESC LIMIT 8
    `)),
  });
}));
