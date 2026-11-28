import type { CelestialBody, StateVector, TrajectorySegment, Vec3 } from '../types';
import { norm } from '../math/vec3';

export interface DragConfig {
  readonly enabled: boolean;
  /** Ballistic area-to-mass factor C_D * A / m in m^2/kg (typical LEO satellite ~0.022) */
  readonly cdAreaOverMass: number;
}

export interface DragDiagnostics {
  readonly densityKgPerM3: number;
  readonly dragAccelMps2: number;
  readonly approxDecayKmPerDay: number;
  readonly willReenterInSegment: boolean;
  readonly reentryEpochSec: number | null;
}

export const DEFAULT_DRAG_CONFIG: DragConfig = {
  enabled: false,
  cdAreaOverMass: 0.022,
};

/**
 * Piecewise Exponential US Standard Atmosphere 1976 / Vallado Table 8-4 (0 to 1,000+ km).
 * Each band: [baseAltKm, baseDensityKgM3, scaleHeightKm].
 */
const ATMOSPHERE_BANDS: readonly (readonly [number, number, number])[] = [
  [0, 1.225, 7.249],
  [25, 3.899e-2, 6.349],
  [50, 1.057e-3, 7.982],
  [75, 4.335e-5, 5.79],
  [100, 5.297e-7, 5.877],
  [110, 9.661e-8, 7.263],
  [120, 2.438e-8, 9.473],
  [130, 8.484e-9, 12.636],
  [140, 3.845e-9, 16.149],
  [150, 2.07e-9, 22.523],
  [180, 5.464e-10, 29.74],
  [200, 2.789e-10, 37.105],
  [250, 7.248e-11, 45.546],
  [300, 2.418e-11, 53.628],
  [350, 9.518e-12, 53.298],
  [400, 3.725e-12, 58.515],
  [450, 1.585e-12, 60.828],
  [500, 6.967e-13, 63.822],
  [600, 1.454e-13, 71.835],
  [700, 3.614e-14, 88.667],
  [800, 1.17e-14, 124.64],
  [900, 5.245e-15, 181.05],
  [1000, 3.019e-15, 268.0],
];

/**
 * Computes atmospheric density rho(h) in kg/m^3 at geometric altitude `altMeters` above Earth.
 * Returns 0 above 1,400 km where aerodynamic drag is negligible.
 */
export function earthAtmosphericDensity(altMeters: number): number {
  const altKm = altMeters / 1000;
  if (altKm > 1400) return 0;
  const clampedKm = Math.max(0, altKm);

  let band = ATMOSPHERE_BANDS[0]!;
  for (let i = ATMOSPHERE_BANDS.length - 1; i >= 0; i--) {
    if (clampedKm >= ATMOSPHERE_BANDS[i]![0]) {
      band = ATMOSPHERE_BANDS[i]!;
      break;
    }
  }
  const [h0, rho0, scaleH] = band;
  return rho0 * Math.exp(-(clampedKm - h0) / scaleH);
}

/**
 * Computes atmospheric drag acceleration (m/s^2) in Earth Equatorial BCI frame,
 * accounting for Earth's co-rotating atmosphere: v_rel = v - omega_Earth x r.
 */
export function computeDragAcceleration(
  r: Vec3,
  v: Vec3,
  body: CelestialBody,
  dragConfig?: DragConfig
): Vec3 {
  if (!dragConfig?.enabled || body.id !== 'earth' || dragConfig.cdAreaOverMass <= 0) {
    return [0, 0, 0];
  }

  const rMag = Math.hypot(r[0], r[1], r[2]);
  const altMeters = rMag - body.radius;
  const rho = earthAtmosphericDensity(altMeters);
  if (rho <= 0) return [0, 0, 0];

  // Co-rotating atmosphere velocity: omega x r = (-w*y, w*x, 0)
  const w = body.rotationRate;
  const vxRel = v[0] + w * r[1];
  const vyRel = v[1] - w * r[0];
  const vzRel = v[2];
  const vRelMag = Math.hypot(vxRel, vyRel, vzRel);
  if (vRelMag <= 1e-6) return [0, 0, 0];

  const factor = -0.5 * rho * dragConfig.cdAreaOverMass * vRelMag;
  return [factor * vxRel, factor * vyRel, factor * vzRel];
}

/**
 * Computes live educational drag diagnostics (density, drag deceleration, circular decay rate km/day,
 * and predicted atmospheric re-entry epoch if the numerical segment impacts Earth).
 */
export function computeDragDiagnostics(
  state: StateVector,
  body: CelestialBody,
  dragConfig: DragConfig | undefined,
  segment: TrajectorySegment | null
): DragDiagnostics | null {
  if (!dragConfig?.enabled || body.id !== 'earth') return null;

  const rMag = norm(state.r);
  const altMeters = rMag - body.radius;
  const densityKgPerM3 = earthAtmosphericDensity(altMeters);
  const aDrag = computeDragAcceleration(state.r, state.v, body, dragConfig);
  const dragAccelMps2 = norm(aDrag);

  // Near-circular analytical orbital decay rate: da/dt = -2 * a^2 * v * a_drag / mu ≈ -2 * a_drag / n
  const n = Math.sqrt(body.mu / (rMag * rMag * rMag));
  const decayMetersPerSec = n > 0 ? (2 * dragAccelMps2) / n : 0;
  const approxDecayKmPerDay = (decayMetersPerSec * 86_400) / 1000;

  const impactEv = segment?.events.find((e) => e.kind === 'impact') ?? null;
  const willReenterInSegment =
    segment?.truncatedReason === 'impact' || impactEv !== null;

  return {
    densityKgPerM3,
    dragAccelMps2,
    approxDecayKmPerDay,
    willReenterInSegment,
    reentryEpochSec: impactEv ? impactEv.epochSec : willReenterInSegment && segment ? segment.endEpochSec : null,
  };
}
