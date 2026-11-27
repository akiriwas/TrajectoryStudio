import type { CelestialBody, OrbitalElements } from '../types';
import { RAD_TO_DEG } from '../constants/bodies';

export interface HohmannTransferResult {
  readonly dv1Mps: number;
  readonly dv2Mps: number;
  readonly totalDvMps: number;
  readonly transferTimeSec: number;
  readonly transferSemiMajorAxis: number;
  readonly transferEccentricity: number;
}

/**
 * Closed-form coplanar circular-to-circular Hohmann transfer benchmark calculator.
 */
export function computeHohmannTransfer(
  r1Meters: number,
  r2Meters: number,
  mu: number
): HohmannTransferResult {
  const vCirc1 = Math.sqrt(mu / r1Meters);
  const vCirc2 = Math.sqrt(mu / r2Meters);
  const aTrans = 0.5 * (r1Meters + r2Meters);
  const eTrans = Math.abs(r2Meters - r1Meters) / (r1Meters + r2Meters);

  const vTrans1 = Math.sqrt(mu * (2 / r1Meters - 1 / aTrans));
  const vTrans2 = Math.sqrt(mu * (2 / r2Meters - 1 / aTrans));

  // Signed prograde/retrograde burns (+ for raising, - for lowering)
  const dv1Mps = vTrans1 - vCirc1;
  const dv2Mps = vCirc2 - vTrans2;
  const totalDvMps = Math.abs(dv1Mps) + Math.abs(dv2Mps);
  const transferTimeSec = Math.PI * Math.sqrt((aTrans * aTrans * aTrans) / mu);

  return {
    dv1Mps,
    dv2Mps,
    totalDvMps,
    transferTimeSec,
    transferSemiMajorAxis: aTrans,
    transferEccentricity: eTrans,
  };
}

/**
 * Exact pure plane-change delta-v magnitude: dv = 2 * v * sin(|delta_i| / 2).
 * Note: in VNB frame, pure inclination rotation without speed change requires both
 * normal (+v * sin(di)) and slight retrograde (v * (cos(di) - 1)) components!
 */
export function computePurePlaneChangeVnb(
  speedMps: number,
  deltaIncRad: number
): { prograde: number; normal: number; radialOut: number; totalDv: number } {
  const prograde = speedMps * (Math.cos(deltaIncRad) - 1);
  const normal = speedMps * Math.sin(deltaIncRad);
  const totalDv = 2 * speedMps * Math.sin(Math.abs(deltaIncRad) / 2);
  return { prograde, normal, radialOut: 0, totalDv };
}

export interface OrbitComparisonDeltas {
  readonly deltaPeKm: number;
  readonly deltaApKm: number | null;
  readonly deltaPeriodSec: number | null;
  readonly deltaIncDeg: number;
  readonly deltaEcc: number;
  readonly deltaEnergyMjPerKg: number;
}

export function computeOrbitDeltas(
  baseline: OrbitalElements,
  current: OrbitalElements,
  body: CelestialBody
): OrbitComparisonDeltas {
  const basePeKm = (baseline.periapsisRadius - body.radius) / 1000;
  const curPeKm = (current.periapsisRadius - body.radius) / 1000;
  const deltaApKm =
    baseline.apoapsisRadius !== null && current.apoapsisRadius !== null
      ? (current.apoapsisRadius - baseline.apoapsisRadius) / 1000
      : null;
  const deltaPeriodSec =
    baseline.periodSec !== null && current.periodSec !== null
      ? current.periodSec - baseline.periodSec
      : null;

  return {
    deltaPeKm: curPeKm - basePeKm,
    deltaApKm,
    deltaPeriodSec,
    deltaIncDeg: (current.inclination - baseline.inclination) * RAD_TO_DEG,
    deltaEcc: current.eccentricity - baseline.eccentricity,
    deltaEnergyMjPerKg: (current.specificEnergy - baseline.specificEnergy) / 1e6,
  };
}
