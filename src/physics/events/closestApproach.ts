import type {
  CelestialBody,
  ClosestApproachResult,
  ManeuverNode,
  StateVector,
} from '../types';
import {
  propagateWithResolvedSeeds,
  resolveLedgerSeeds,
} from '../maneuvers/ledger';
import { propagateUniversal } from '../kepler/universal';
import { distance, norm, sub } from '../math/vec3';

const INV_PHI = (Math.sqrt(5) - 1) / 2;

/**
 * Finds the minimum Euclidean separation (Closest Approach) between a maneuvered chaser
 * and a moving target spacecraft over [startEpochSec, startEpochSec + horizonSec].
 * Uses coarse scan + golden-section refinement to < 0.1 s accuracy.
 */
export function computeClosestApproach(
  chaserInitial: StateVector,
  chaserLedger: readonly ManeuverNode[],
  targetInitial: StateVector,
  startEpochSec: number,
  horizonSec: number,
  body: CelestialBody,
  coarseSamples = 160
): ClosestApproachResult {
  const safeHorizon = Math.max(1, horizonSec);
  const steps = Math.max(16, coarseSamples);
  const ledgerSeeds =
    chaserLedger.length > 0 ? resolveLedgerSeeds(chaserInitial, chaserLedger, body) : null;

  const evalSep = (t: number) => {
    const c = ledgerSeeds
      ? propagateWithResolvedSeeds(ledgerSeeds, t, body.mu).state
      : propagateUniversal(chaserInitial, t - chaserInitial.epochSec, body.mu);
    const tgt = propagateUniversal(targetInitial, t - targetInitial.epochSec, body.mu);
    const d = distance(c.r, tgt.r);
    return { t, d, c, tgt };
  };

  let bestIdx = 0;
  let best = evalSep(startEpochSec);
  const dt = safeHorizon / steps;

  for (let i = 1; i <= steps; i++) {
    const cand = evalSep(startEpochSec + i * dt);
    if (cand.d < best.d) {
      best = cand;
      bestIdx = i;
    }
  }

  // Golden-section refinement on [bestIdx - 1, bestIdx + 1]
  let a = startEpochSec + Math.max(0, bestIdx - 1) * dt;
  let b = startEpochSec + Math.min(steps, bestIdx + 1) * dt;
  let cPt = b - INV_PHI * (b - a);
  let dPt = a + INV_PHI * (b - a);
  let fc = evalSep(cPt);
  let fd = evalSep(dPt);

  for (let iter = 0; iter < 36 && b - a > 0.05; iter++) {
    if (fc.d < fd.d) {
      b = dPt;
      dPt = cPt;
      fd = fc;
      cPt = b - INV_PHI * (b - a);
      fc = evalSep(cPt);
    } else {
      a = cPt;
      cPt = dPt;
      fc = fd;
      dPt = a + INV_PHI * (b - a);
      fd = evalSep(dPt);
    }
  }

  const refined = fc.d < fd.d ? fc : fd;
  const winner = refined.d < best.d ? refined : best;

  return {
    epochSec: winner.t,
    distanceMeters: winner.d,
    chaserPos: winner.c.r,
    targetPos: winner.tgt.r,
    relativeSpeedMps: norm(sub(winner.c.v, winner.tgt.v)),
  };
}
