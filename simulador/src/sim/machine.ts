/**
 * B.I.C.H.O. — datos de la máquina (CAD Ensamble 2 Copy.step del 11-dic-2026).
 *
 * Sistema de coordenadas de la máquina (metros): +Z hacia adelante (frente de excavación),
 * +Y arriba (cáncamos de izaje). z = 0 es la cara trasera de la pila de casing plegable
 * (Y_CAD = -1135 mm). Relación con CAD: z = Y_CAD + 1.135 m.
 */

export type ModuleId = 'cabezal' | 'direccion' | 'propulsion' | 'casing' | 'muck';

/** Rangos axiales (z) de cada módulo en metros, medidos directamente desde Ensamble 2 Copy.step. */
export const LAYOUT = {
  rear: { z0: 0.0, z1: 0.265 },
  rearMotors: { z0: 0.273, z1: 0.385 },
  propulsor: { z0: 0.385, z1: 1.885 },
  steeringBase: { z0: 1.885, z1: 2.266 }, // anillo de rodadura delantero (z=1.885..1.997) + base fija M1 (z=1.997..2.266)
  wedge1Length: 0.405, // plano M1 (z=2.266) → centro exacto de la junta oblicua 10° M2 (z=2.671)
  wedge2Length: 0.200, // junta oblicua M2 (z=2.671) → brida plana delantera al cabezal (z=2.871)
  wedgeLength: 0.29, // referencia media para geometría procedural de respaldo
  cutterDriveLength: 0.565, // z=2.871 → 3.436
  cutterheadLength: 0.1, // z=3.436 → 3.536
  /** Radio exterior de corte (Ø500). */
  cutRadius: 0.25,
  /** Radio del cuerpo rígido (Ø500 según Ensamble 2 Copy.step). */
  bodyRadius: 0.25,
  /** Radio interior de estructura del propulsor (Ø350). */
  innerRadius: 0.175,
  /** Tubo central de aluminio del propulsor (Ø172). */
  spineRadius: 0.086,
} as const;

/** Ángulo de la junta oblicua del Director en Ensamble 2 Copy.step (10°). */
export const OBLIQUE_JOINT_DEG = 10;
