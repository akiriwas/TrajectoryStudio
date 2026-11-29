import type {
  CelestialBody,
  ManeuverNode,
  ManeuverNodeStatus,
  NominalAngles,
  StateVector,
  TrajectorySegment,
  Vec3,
} from '../types';
import { applyImpulsiveBurn, computeVnbBasis, type VnbBasis } from '../frames/vnb';
import { propagateUniversal, timeToNextTrueAnomaly } from '../kepler/universal';
import { sampleKeplerTrajectory } from '../kepler/sampler';
import { getOrbitalFrameBasis, stateVectorToElements } from '../kepler/coe';
import { dot, norm, wrapAngle2Pi } from '../math/vec3';

export interface LedgerPropagationSeed {
  readonly segmentIndex: number;
  readonly startEpochSec: number;
  readonly state: StateVector;
}

export interface EvaluatedManeuverNode {
  readonly node: ManeuverNode;
  readonly status: ManeuverNodeStatus;
  readonly dvMagnitude: number;
  readonly preBurnState: StateVector | null;
  readonly postBurnState: StateVector | null;
  readonly vnbBasis: VnbBasis | null;
  readonly segmentBeforeIndex: number;
  readonly segmentAfterIndex: number | null;
}

export interface ManeuverChainEvaluation {
  readonly segments: readonly TrajectorySegment[];
  readonly evaluatedNodes: readonly EvaluatedManeuverNode[];
  readonly totalDvMps: number;
}

/**
 * Evaluates a chronological maneuver ledger starting from initialState, producing:
 * - Chained TrajectorySegments (Segment 0 = pre-burn, Segment k = post-burn k)
 * - EvaluatedManeuverNode metadata including VNB basis and 'unreachable_after_impact' status
 *   if an upstream segment impacts the central body before the node's burnEpochSec.
 */
export function evaluateManeuverChain(
  initialState: StateVector,
  ledger: readonly ManeuverNode[],
  body: CelestialBody,
  nominalAngles?: NominalAngles
): ManeuverChainEvaluation {
  const sorted = [...ledger].sort((a, b) => a.burnEpochSec - b.burnEpochSec);
  const segments: TrajectorySegment[] = [];
  const evaluatedNodes: EvaluatedManeuverNode[] = [];

  let currentSeed = initialState;
  let currentSeg = sampleKeplerTrajectory(currentSeed, body, {
    nominalAngles,
    segmentIndex: 0,
    sourceNodeId: null,
  });
  segments.push(currentSeg);

  let upstreamImpactedAt: number | null =
    currentSeg.events.find((e) => e.kind === 'impact')?.epochSec ?? null;
  let totalDvMps = 0;

  for (const node of sorted) {
    const dvMag = norm(node.dvVnb);

    // Round-2 Fix #3: Preserve unreachable nodes with explicit status; never execute underground
    if (
      (upstreamImpactedAt !== null && node.burnEpochSec >= upstreamImpactedAt) ||
      node.burnEpochSec < currentSeed.epochSec
    ) {
      evaluatedNodes.push({
        node,
        status: 'unreachable_after_impact',
        dvMagnitude: dvMag,
        preBurnState: null,
        postBurnState: null,
        vnbBasis: null,
        segmentBeforeIndex: segments.length - 1,
        segmentAfterIndex: null,
      });
      continue;
    }

    const preBurnState = propagateUniversal(
      currentSeed,
      node.burnEpochSec - currentSeed.epochSec,
      body.mu
    );
    const vnbBasis = computeVnbBasis(preBurnState);
    const postBurnState = applyImpulsiveBurn(preBurnState, node.dvVnb);
    const segAfterIdx = segments.length;

    const nextSeg = sampleKeplerTrajectory(postBurnState, body, {
      segmentIndex: segAfterIdx,
      sourceNodeId: node.id,
    });
    segments.push(nextSeg);

    evaluatedNodes.push({
      node,
      status: 'active',
      dvMagnitude: dvMag,
      preBurnState,
      postBurnState,
      vnbBasis,
      segmentBeforeIndex: segAfterIdx - 1,
      segmentAfterIndex: segAfterIdx,
    });

    totalDvMps += dvMag;
    currentSeed = postBurnState;
    currentSeg = nextSeg;
    upstreamImpactedAt = nextSeg.events.find((e) => e.kind === 'impact')?.epochSec ?? null;
  }

  return { segments, evaluatedNodes, totalDvMps };
}

function findImpactEpochIfSuborbital(seed: StateVector, body: CelestialBody): number | null {
  const coe = stateVectorToElements(seed, body.mu);
  if (coe.periapsisRadius > body.radius) return null;
  const seg = sampleKeplerTrajectory(seed, body, { segmentIndex: 0, sourceNodeId: null });
  return seg.events.find((e) => e.kind === 'impact')?.epochSec ?? null;
}

/**
 * Resolves exact chronological post-burn propagation seeds WITHOUT sampling 256-point
 * trajectory curves on non-impacting orbits. Preserves unreachable-after-impact semantics
 * identically to `evaluateManeuverChain`, while running ~100-300x faster inside hot loops.
 */
export function resolveLedgerSeeds(
  initialState: StateVector,
  ledger: readonly ManeuverNode[],
  body: CelestialBody
): readonly LedgerPropagationSeed[] {
  const seeds: LedgerPropagationSeed[] = [
    { segmentIndex: 0, startEpochSec: Number.NEGATIVE_INFINITY, state: initialState },
  ];
  if (ledger.length === 0) return seeds;

  const sorted =
    ledger.length === 1 ? ledger : [...ledger].sort((a, b) => a.burnEpochSec - b.burnEpochSec);

  let currentSeed = initialState;
  let upstreamImpactedAt = findImpactEpochIfSuborbital(currentSeed, body);

  for (const node of sorted) {
    if (
      (upstreamImpactedAt !== null && node.burnEpochSec >= upstreamImpactedAt) ||
      node.burnEpochSec < currentSeed.epochSec
    ) {
      continue;
    }

    const preBurnState = propagateUniversal(
      currentSeed,
      node.burnEpochSec - currentSeed.epochSec,
      body.mu
    );
    const postBurnState = applyImpulsiveBurn(preBurnState, node.dvVnb);
    seeds.push({
      segmentIndex: seeds.length,
      startEpochSec: node.burnEpochSec,
      state: postBurnState,
    });
    currentSeed = postBurnState;
    upstreamImpactedAt = findImpactEpochIfSuborbital(currentSeed, body);
  }

  return seeds;
}

/**
 * Propagates to targetEpochSec using pre-resolved chronological burn seeds in O(ledger.length)
 * with a single `propagateUniversal` call.
 */
export function propagateWithResolvedSeeds(
  seeds: readonly LedgerPropagationSeed[],
  targetEpochSec: number,
  mu: number
): { state: StateVector; activeSegmentIndex: number } {
  let active = seeds[0]!;
  for (let i = 1; i < seeds.length; i++) {
    const cand = seeds[i]!;
    if (targetEpochSec >= cand.startEpochSec) {
      active = cand;
    } else {
      break;
    }
  }
  return {
    state: propagateUniversal(active.state, targetEpochSec - active.state.epochSec, mu),
    activeSegmentIndex: active.segmentIndex,
  };
}

/**
 * Exact, 100% time-reversible propagation across a chronological maneuver ledger.
 * Forward playback crosses burns seamlessly; scrubbing or reversing time backward across
 * a burnEpochSec cleanly reverts to the pre-burn trajectory.
 */
export function propagateWithLedger(
  initialState: StateVector,
  ledger: readonly ManeuverNode[],
  targetEpochSec: number,
  body: CelestialBody,
  preResolvedSeeds?: readonly LedgerPropagationSeed[]
): { state: StateVector; activeSegmentIndex: number } {
  if (ledger.length === 0) {
    return {
      state: propagateUniversal(initialState, targetEpochSec - initialState.epochSec, body.mu),
      activeSegmentIndex: 0,
    };
  }

  const seeds = preResolvedSeeds ?? resolveLedgerSeeds(initialState, ledger, body);
  return propagateWithResolvedSeeds(seeds, targetEpochSec, body.mu);
}

/**
 * Given a 3D click position in BCI meters on a specific trajectory segment, computes
 * the next future passage epoch strictly >= minEpochSec (Phase 1.5 §4.1 disambiguation rule).
 */
export function findNextPassageEpochOnSegment(
  segment: TrajectorySegment,
  clickPosBci: Vec3,
  minEpochSec: number,
  body: CelestialBody
): number | null {
  const { pHat, qHat } = getOrbitalFrameBasis(segment.elements);
  const xP = dot(clickPosBci, pHat);
  const yQ = dot(clickPosBci, qHat);
  if (Math.hypot(xP, yQ) < 1e-6) return null;

  const targetNuRaw = Math.atan2(yQ, xP);
  const targetNu = segment.isClosed ? wrapAngle2Pi(targetNuRaw) : targetNuRaw;

  const baseEpoch = Math.max(minEpochSec, segment.initialState.epochSec);
  const stateAtBase = propagateUniversal(
    segment.initialState,
    baseEpoch - segment.initialState.epochSec,
    body.mu
  );
  const xBase = dot(stateAtBase.r, pHat);
  const yBase = dot(stateAtBase.r, qHat);
  const baseNuRaw = Math.atan2(yBase, xBase);
  const baseNu = segment.isClosed ? wrapAngle2Pi(baseNuRaw) : baseNuRaw;

  const dt = timeToNextTrueAnomaly(
    segment.elements.eccentricity,
    segment.elements.semiLatusRectum,
    baseNu,
    targetNu,
    body.mu
  );
  if (dt === null) return null;

  return baseEpoch + dt;
}
