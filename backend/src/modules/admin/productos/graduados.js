// Graduados según las tesis registradas (decisión del usuario, 2026-12-08).
// Estado de los estudiantes de una promoción según sus tesis: con tesis → 'graduado'; 'graduado' sin tesis
// (p. ej. se quitó o eliminó la tesis) → 'egresado'.
const sincronizarGraduados = async (cliente, idCohorte) => {
  const conTesis = `EXISTS (SELECT 1 FROM producto_estudiantes pe JOIN productos_investigacion p USING (id_producto)
                            WHERE p.tipo = 'Tesis' AND p.id_cohorte = ce.id_cohorte AND pe.id_estudiante = ce.id_estudiante)`;
  await cliente.query(`UPDATE cohorte_estudiantes ce SET estado = 'graduado'
                       WHERE ce.id_cohorte = $1 AND ce.estado <> 'graduado' AND ${conTesis}`, [idCohorte]);
  await cliente.query(`UPDATE cohorte_estudiantes ce SET estado = 'egresado'
                       WHERE ce.id_cohorte = $1 AND ce.estado = 'graduado' AND NOT ${conTesis}`, [idCohorte]);
};

module.exports = { sincronizarGraduados };
