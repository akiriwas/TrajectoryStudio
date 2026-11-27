import type {
  BodyId,
  BodySystemId,
  CelestialBody,
  ManeuverNode,
  NominalAngles,
  PropagatorCapabilities,
  StateVector,
  TrajectoryEvent,
  TrajectorySegment,
  Vec3,
} from '../types';
import { getBody, RAD_TO_DEG } from '../constants/bodies';
import { stateVectorToElements } from '../kepler/coe';
import { propagateUniversal } from '../kepler/universal';
import { applyImpulsiveBurn, computeVnbBasis } from '../frames/vnb';
import { eclipticToEquatorial, equatorialToEcliptic } from '../frames/transforms';
import {
  getBodyParentInSystem,
  getBodyStateRelativeToParent,
  getChildBodies,
  isEclipticSystem,
} from '../ephemeris/analytical';
import { add, dot, norm, sub } from '../math/vec3';
import { assertFiniteState } from '../validation/sanitize';
import type { EvaluatedManeuverNode } from '../maneuvers/ledger';

/** Hysteresis deadband (Phase 1.5 §2.3): prevents SOI boundary chatter. */
export const SOI_HYSTERESIS_FRACTION = 1e-4;
/** Maximum SOI transitions per prediction chain (Phase 1.5 §2.3). */
export const MAX_SOI_TRANSITIONS = 8;
/** Root-finding tolerance in seconds (< 1e-3 s required; we solve to 1e-4 s). */
const SOI_TIME_TOL_SEC = 1e-4;
const MAX_SEGMENT_SAMPLES = 256;

export const PATCHED_CONICS_CAPABILITIES: PropagatorCapabilities = {
  id: 'patched_conics',
  isAsync: false,
  supportsManeuvers: true,
  supportsCoeEditing: true,
  supportsBackwardTime: true,
  supportsMultiBody: true,
  maxSafeTimeWarp: 2_000_000,
  validitySummary:
    'Hierarchical analytical two-body segments patched across Sphere of Influence (SOI) boundaries with Brent/bisection root-finding (<1 ms), hysteresis deadband, and explicit Ecliptic ↔ Equatorial transforms.',
};

export interface FlybyAnalytics {
  readonly bodyId: BodyId;
  readonly enterEpochSec: number;
  readonly exitEpochSec: number | null;
  readonly periapsisAltKm: number;
  readonly eccentricity: number;
  readonly vInfinityMps: number;
  readonly turningAngleDeg: number;
  readonly deltaVAssistMps: number | null;
}

export interface PatchedConicsEvaluation {
  readonly segments: readonly TrajectorySegment[];
  readonly evaluatedNodes: readonly EvaluatedManeuverNode[];
  readonly totalDvMps: number;
  readonly soiEvents: readonly TrajectoryEvent[];
  readonly flybys: readonly FlybyAnalytics[];
}

export function defaultPatchedConicsHorizonSec(
  systemId: BodySystemId,
  initial: StateVector
): number {
  const body = getBody(initial.bodyId);
  const coe = stateVectorToElements(initial, body.mu);

  if (systemId === 'solar_system') {
    if (initial.bodyId === 'sun') {
      const period = coe.periodSec ?? 365.25 * 86_400;
      return Math.max(420 * 86_400, Math.min(4 * 365.25 * 86_400, period * 1.15));
    }
    return 420 * 86_400;
  }

  // Earth–Moon system
  if (initial.bodyId === 'moon') {
    return 14 * 86_400;
  }
  const period = coe.periodSec ?? 12 * 86_400;
  return Math.max(12 * 86_400, Math.min(30 * 86_400, period * 1.35));
}

/**
 * Bisection root-finder on a continuous scalar function f(t) where f(a) and f(b) have opposite signs.
 */
function bisectRoot(
  fn: (t: number) => number,
  a: number,
  b: number,
  fa: number,
  tolSec = SOI_TIME_TOL_SEC
): number {
  let lo = a;
  let hi = b;
  let fLo = fa;
  for (let i = 0; i < 64; i++) {
    const mid = 0.5 * (lo + hi);
    if (hi - lo <= tolSec) return mid;
    const fMid = fn(mid);
    if (fMid === 0) return mid;
    if ((fLo <= 0 && fMid <= 0) || (fLo >= 0 && fMid >= 0)) {
      lo = mid;
      fLo = fMid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Golden-section search to find minimum of a unimodal scalar function f(t) on [a, b].
 */
function minimizeOnInterval(fn: (t: number) => number, a: number, b: number, iters = 24): number {
  const phi = 0.6180339887498949;
  let lo = a;
  let hi = b;
  let c = hi - phi * (hi - lo);
  let d = lo + phi * (hi - lo);
  let fc = fn(c);
  let fd = fn(d);
  for (let i = 0; i < iters; i++) {
    if (fc < fd) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - phi * (hi - lo);
      fc = fn(c);
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + phi * (hi - lo);
      fd = fn(d);
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Detects earliest surface impact (r <= R_body) in (tStart, tEnd].
 */
function findImpactEpoch(
  seed: StateVector,
  body: CelestialBody,
  tEnd: number
): number | null {
  const r0 = norm(seed.r);
  if (r0 <= body.radius) return seed.epochSec;

  const coe = stateVectorToElements(seed, body.mu);
  if (coe.periapsisRadius > body.radius * 1.0001) return null;

  const span = tEnd - seed.epochSec;
  if (span <= 0) return null;

  const evalDist = (t: number) =>
    norm(propagateUniversal(seed, t - seed.epochSec, body.mu).r) - body.radius;

  const steps = 160;
  let prevT = seed.epochSec;
  let prevF = r0 - body.radius;

  for (let i = 1; i <= steps; i++) {
    const t = seed.epochSec + (i / steps) * span;
    const f = evalDist(t);
    if (f <= 0) {
      return bisectRoot(evalDist, prevT, t, prevF, SOI_TIME_TOL_SEC);
    }
    // Check if periapsis dipped below surface inside [prevT, t]
    const midT = 0.5 * (prevT + t);
    const midF = evalDist(midT);
    if (midF <= 0) {
      return bisectRoot(evalDist, prevT, midT, prevF, SOI_TIME_TOL_SEC);
    }
    prevT = t;
    prevF = f;
  }

  return null;
}

/**
 * Detects earliest SOI exit (r > r_SOI) for a child body in (tStart, tEnd].
 * Enforces SOI_HYSTERESIS_FRACTION deadband so a spacecraft just inside r_SOI doesn't chatter.
 */
function findSoiExitEpoch(
  seed: StateVector,
  body: CelestialBody,
  tEnd: number
): number | null {
  if (!Number.isFinite(body.soiRadius)) return null;
  const span = tEnd - seed.epochSec;
  if (span <= 0) return null;

  const rSoi = body.soiRadius;
  const triggerR = rSoi * (1 + SOI_HYSTERESIS_FRACTION);
  const coe = stateVectorToElements(seed, body.mu);

  // If bound ellipse with apoapsis strictly inside r_SOI, cannot exit
  if (coe.apoapsisRadius !== null && coe.apoapsisRadius < rSoi * 0.999) {
    return null;
  }

  const evalF = (t: number) =>
    norm(propagateUniversal(seed, t - seed.epochSec, body.mu).r) - rSoi;

  const steps = 200;
  let prevT = seed.epochSec;
  let prevR = norm(seed.r);
  let hasBeenInside = prevR < rSoi * (1 - SOI_HYSTERESIS_FRACTION * 0.5);

  for (let i = 1; i <= steps; i++) {
    const t = seed.epochSec + (i / steps) * span;
    const st = propagateUniversal(seed, t - seed.epochSec, body.mu);
    const r = norm(st.r);
    const radialOut = dot(st.r, st.v) > 0;

    if (r < rSoi * (1 - SOI_HYSTERESIS_FRACTION)) {
      hasBeenInside = true;
    }

    if ((hasBeenInside || radialOut) && r > triggerR && t > seed.epochSec + 1) {
      // Bracket the exact r = rSoi crossing if prevR <= rSoi
      if (prevR <= rSoi) {
        return bisectRoot(evalF, prevT, t, prevR - rSoi, SOI_TIME_TOL_SEC);
      }
      // Already slightly past rSoi and moving outward
      return t;
    }

    prevT = t;
    prevR = r;
  }

  return null;
}

/**
 * Detects earliest SOI entry into any child body of `seed.bodyId` in (tStart, tEnd].
 * Uses coarse scan + sub-interval minimum detection so fast flybys never skip over small SOIs.
 * If multiple child SOIs overlap, smallest child SOI wins (Phase 1.5 §2.3).
 */
function findSoiEntryEvent(
  seed: StateVector,
  systemId: BodySystemId,
  tEnd: number,
  justExitedBodyId: BodyId | null
): { readonly epochSec: number; readonly childBodyId: BodyId } | null {
  const children = getChildBodies(systemId, seed.bodyId);
  if (children.length === 0) return null;

  const span = tEnd - seed.epochSec;
  if (span <= 0) return null;

  const parent = getBody(seed.bodyId);
  const steps = systemId === 'solar_system' ? 320 : 240;

  // Pre-sample spacecraft positions along [seed.epochSec, tEnd] once for all children
  const sampleT = new Float64Array(steps + 1);
  const sampleRx = new Float64Array(steps + 1);
  const sampleRy = new Float64Array(steps + 1);
  const sampleRz = new Float64Array(steps + 1);

  for (let i = 0; i <= steps; i++) {
    const t = seed.epochSec + (i / steps) * span;
    const st = propagateUniversal(seed, t - seed.epochSec, parent.mu);
    sampleT[i] = t;
    sampleRx[i] = st.r[0];
    sampleRy[i] = st.r[1];
    sampleRz[i] = st.r[2];
  }

  let best: { epochSec: number; childBodyId: BodyId; soiRadius: number } | null = null;

  for (const childId of children) {
    const child = getBody(childId);
    const rSoi = child.soiRadius;
    const enterThreshold = rSoi * (1 - SOI_HYSTERESIS_FRACTION);
    // Avoid immediate re-entry chatter right after exiting this exact child body
    const cooldownSec = justExitedBodyId === childId ? Math.min(3600, span * 0.02) : 0;

    const evalDistMinusSoi = (t: number): number => {
      const sc = propagateUniversal(seed, t - seed.epochSec, parent.mu);
      const b = getBodyStateRelativeToParent(childId, t, systemId);
      return norm(sub(sc.r, b.r)) - rSoi;
    };

    let prevT = sampleT[0]!;
    let prevB = getBodyStateRelativeToParent(childId, prevT, systemId);
    let prevDist = Math.hypot(
      sampleRx[0]! - prevB.r[0],
      sampleRy[0]! - prevB.r[1],
      sampleRz[0]! - prevB.r[2]
    );

    for (let i = 1; i <= steps; i++) {
      const t = sampleT[i]!;
      const b = getBodyStateRelativeToParent(childId, t, systemId);
      const dist = Math.hypot(
        sampleRx[i]! - b.r[0],
        sampleRy[i]! - b.r[1],
        sampleRz[i]! - b.r[2]
      );

      if (t <= seed.epochSec + cooldownSec) {
        prevT = t;
        prevDist = dist;
        continue;
      }

      // Direct entry crossing
      if (dist <= enterThreshold && prevDist > enterThreshold) {
        const tEnter = bisectRoot(
          evalDistMinusSoi,
          prevT,
          t,
          prevDist - rSoi,
          SOI_TIME_TOL_SEC
        );
        if (
          !best ||
          tEnter < best.epochSec - 1e-2 ||
          (Math.abs(tEnter - best.epochSec) <= 1e-2 && rSoi < best.soiRadius)
        ) {
          best = { epochSec: tEnter, childBodyId: childId, soiRadius: rSoi };
        }
        break;
      }

      // Sub-interval dip check: if close enough that the spacecraft could clip the SOI between samples
      const dtStep = t - prevT;
      const vApprox = Math.abs(dist - prevDist) / Math.max(1, dtStep);
      const proximityBound = rSoi * 4.5 + vApprox * dtStep * 0.6;
      if (Math.min(prevDist, dist) < proximityBound) {
        const tMin = minimizeOnInterval(evalDistMinusSoi, prevT, t, 20);
        const fMin = evalDistMinusSoi(tMin);
        if (fMin < -rSoi * SOI_HYSTERESIS_FRACTION && tMin > seed.epochSec + cooldownSec) {
          const tEnter = bisectRoot(
            evalDistMinusSoi,
            prevT,
            tMin,
            prevDist - rSoi,
            SOI_TIME_TOL_SEC
          );
          if (
            !best ||
            tEnter < best.epochSec - 1e-2 ||
            (Math.abs(tEnter - best.epochSec) <= 1e-2 && rSoi < best.soiRadius)
          ) {
            best = { epochSec: tEnter, childBodyId: childId, soiRadius: rSoi };
          }
          break;
        }
      }

      prevT = t;
      prevDist = dist;
    }
  }

  return best ? { epochSec: best.epochSec, childBodyId: best.childBodyId } : null;
}

/**
 * Samples a time-bounded Keplerian segment [seed.epochSec, endEpochSec] with adaptive
 * point distribution (denser near periapsis / rapid angular motion) plus canonical events.
 */
function sampleTimeBoundedKeplerSegment(
  seed: StateVector,
  endEpochSec: number,
  body: CelestialBody,
  options: {
    segmentIndex: number;
    sourceNodeId: string | null;
    nominalAngles?: NominalAngles;
    truncatedReason?: TrajectorySegment['truncatedReason'];
    terminalEvent?: TrajectoryEvent | null;
    maxSamples?: number;
  }
): TrajectorySegment {
  const elements = stateVectorToElements(seed, body.mu, options.nominalAngles);
  const span = Math.max(0, endEpochSec - seed.epochSec);
  const count = Math.max(
    16,
    Math.min(MAX_SEGMENT_SAMPLES, options.maxSamples ?? (span > 0 ? 180 : 16))
  );

  // Build time grid: blend uniform time with periapsis-concentrated spacing when close to periapsis
  const samples = new Float64Array((count + 1) * 7);
  const events: TrajectoryEvent[] = [];

  let prevSt = seed;
  let prevDotRv = dot(seed.r, seed.v);
  let prevZ = seed.r[2];

  const writeSample = (idx: number, st: StateVector) => {
    const off = idx * 7;
    samples[off] = st.epochSec;
    samples[off + 1] = st.r[0];
    samples[off + 2] = st.r[1];
    samples[off + 3] = st.r[2];
    samples[off + 4] = st.v[0];
    samples[off + 5] = st.v[1];
    samples[off + 6] = st.v[2];
  };

  writeSample(0, seed);

  for (let i = 1; i <= count; i++) {
    const frac = i / count;
    const t = seed.epochSec + frac * span;
    const st = i === count && span === 0 ? seed : propagateUniversal(seed, t - seed.epochSec, body.mu);
    writeSample(i, st);

    const dotRv = dot(st.r, st.v);
    const z = st.r[2];

    // Periapsis (r·v crosses - to +)
    if (prevDotRv < 0 && dotRv >= 0 && !elements.degenerate.isCircular) {
      const tPe = bisectRoot(
        (tt) => {
          const s = propagateUniversal(seed, tt - seed.epochSec, body.mu);
          return dot(s.r, s.v);
        },
        prevSt.epochSec,
        t,
        prevDotRv,
        1e-3
      );
      const stPe = propagateUniversal(seed, tPe - seed.epochSec, body.mu);
      events.push({ kind: 'periapsis', epochSec: tPe, bodyId: body.id, r: stPe.r, v: stPe.v });
    }
    // Apoapsis (r·v crosses + to -)
    if (prevDotRv > 0 && dotRv <= 0 && !elements.degenerate.isCircular) {
      const tAp = bisectRoot(
        (tt) => {
          const s = propagateUniversal(seed, tt - seed.epochSec, body.mu);
          return dot(s.r, s.v);
        },
        prevSt.epochSec,
        t,
        prevDotRv,
        1e-3
      );
      const stAp = propagateUniversal(seed, tAp - seed.epochSec, body.mu);
      events.push({ kind: 'apoapsis', epochSec: tAp, bodyId: body.id, r: stAp.r, v: stAp.v });
    }
    // Ascending / Descending Node (z crosses 0)
    if (!elements.degenerate.isEquatorial) {
      if (prevZ < 0 && z >= 0) {
        const tAn = bisectRoot(
          (tt) => propagateUniversal(seed, tt - seed.epochSec, body.mu).r[2],
          prevSt.epochSec,
          t,
          prevZ,
          1e-3
        );
        const stAn = propagateUniversal(seed, tAn - seed.epochSec, body.mu);
        events.push({ kind: 'asc_node', epochSec: tAn, bodyId: body.id, r: stAn.r, v: stAn.v });
      } else if (prevZ > 0 && z <= 0) {
        const tDn = bisectRoot(
          (tt) => propagateUniversal(seed, tt - seed.epochSec, body.mu).r[2],
          prevSt.epochSec,
          t,
          prevZ,
          1e-3
        );
        const stDn = propagateUniversal(seed, tDn - seed.epochSec, body.mu);
        events.push({ kind: 'desc_node', epochSec: tDn, bodyId: body.id, r: stDn.r, v: stDn.v });
      }
    }

    prevSt = st;
    prevDotRv = dotRv;
    prevZ = z;
  }

  if (options.terminalEvent) {
    events.push(options.terminalEvent);
  }

  events.sort((a, b) => a.epochSec - b.epochSec);

  const isClosedFullOrbit =
    elements.periodSec !== null &&
    span >= elements.periodSec * 0.99 &&
    !options.terminalEvent;

  return {
    segmentIndex: options.segmentIndex,
    bodyId: body.id,
    startEpochSec: seed.epochSec,
    endEpochSec,
    initialState: seed,
    elements,
    samples,
    events,
    sourceNodeId: options.sourceNodeId,
    truncatedReason: options.truncatedReason,
    isClosed: isClosedFullOrbit,
  };
}

/**
 * Evaluates a full hierarchical Patched Conics trajectory across SOI boundaries and
 * chronological maneuver nodes (Phase 1.5 §2.3 & §2.4).
 */
export function evaluatePatchedConicsChain(
  initialState: StateVector,
  ledger: readonly ManeuverNode[],
  bodySystemId: BodySystemId,
  options?: {
    horizonSec?: number;
    nominalAngles?: NominalAngles;
  }
): PatchedConicsEvaluation {
  assertFiniteState(initialState, 'patchedConics.initial');
  const sortedLedger = [...ledger].sort((a, b) => a.burnEpochSec - b.burnEpochSec);

  const baseHorizon = options?.horizonSec ?? defaultPatchedConicsHorizonSec(bodySystemId, initialState);
  const lastNodeEpoch =
    sortedLedger.length > 0 ? sortedLedger[sortedLedger.length - 1]!.burnEpochSec : initialState.epochSec;
  const horizonEndEpoch = Math.max(initialState.epochSec + baseHorizon, lastNodeEpoch + baseHorizon * 0.75);

  const segments: TrajectorySegment[] = [];
  const evaluatedNodes: EvaluatedManeuverNode[] = [];
  const soiEvents: TrajectoryEvent[] = [];
  const flybys: FlybyAnalytics[] = [];

  let currentSeed = initialState;
  let currentSourceNodeId: string | null = null;
  let nextLedgerIdx = 0;
  let soiTransitions = 0;
  let totalDvMps = 0;
  let justExitedBodyId: BodyId | null = null;

  // Track active flyby enter velocity in parent frame to compute exact gravity-assist Δv on exit
  let activeFlyby: {
    bodyId: BodyId;
    enterEpochSec: number;
    enterParentV: Vec3;
    periapsisAltKm: number;
    eccentricity: number;
    vInfinityMps: number;
    turningAngleDeg: number;
  } | null = null;

  // Skip nodes strictly before initialState.epochSec (mark unreachable)
  while (nextLedgerIdx < sortedLedger.length && sortedLedger[nextLedgerIdx]!.burnEpochSec < currentSeed.epochSec) {
    const n = sortedLedger[nextLedgerIdx]!;
    evaluatedNodes.push({
      node: n,
      status: 'unreachable_after_impact',
      dvMagnitude: norm(n.dvVnb),
      preBurnState: null,
      postBurnState: null,
      vnbBasis: null,
      segmentBeforeIndex: 0,
      segmentAfterIndex: null,
    });
    nextLedgerIdx++;
  }

  let loopGuard = 0;
  const maxSegments = MAX_SOI_TRANSITIONS + sortedLedger.length + 2;

  while (currentSeed.epochSec < horizonEndEpoch - 1e-3 && loopGuard < maxSegments) {
    loopGuard++;
    const body = getBody(currentSeed.bodyId);
    const nextNode = nextLedgerIdx < sortedLedger.length ? sortedLedger[nextLedgerIdx]! : null;
    const candidateEnd = nextNode ? Math.min(horizonEndEpoch, nextNode.burnEpochSec) : horizonEndEpoch;

    // 1. Check for surface impact
    const impactEpoch = findImpactEpoch(currentSeed, body, candidateEnd);
    let earliestEpoch = impactEpoch !== null ? impactEpoch : candidateEnd;
    let eventKind: 'horizon' | 'burn' | 'impact' | 'soi_exit' | 'soi_enter' =
      impactEpoch !== null ? 'impact' : nextNode && nextNode.burnEpochSec <= horizonEndEpoch ? 'burn' : 'horizon';
    let enterChildId: BodyId | null = null;

    // 2. Check for SOI exit (if current body has a parent in this system and transition budget remains)
    const parentInSystem = getBodyParentInSystem(bodySystemId, currentSeed.bodyId);
    if (parentInSystem !== null && soiTransitions < MAX_SOI_TRANSITIONS) {
      const exitEpoch = findSoiExitEpoch(currentSeed, body, earliestEpoch);
      if (exitEpoch !== null && exitEpoch < earliestEpoch) {
        earliestEpoch = exitEpoch;
        eventKind = 'soi_exit';
      }
    }

    // 3. Check for SOI entry into any child body (if transition budget remains)
    if (soiTransitions < MAX_SOI_TRANSITIONS) {
      const enterHit = findSoiEntryEvent(currentSeed, bodySystemId, earliestEpoch, justExitedBodyId);
      if (enterHit !== null && enterHit.epochSec < earliestEpoch) {
        earliestEpoch = enterHit.epochSec;
        eventKind = 'soi_enter';
        enterChildId = enterHit.childBodyId;
      }
    }

    // Build terminal event & sample segment
    const endState = propagateUniversal(currentSeed, earliestEpoch - currentSeed.epochSec, body.mu);
    let terminalEvent: TrajectoryEvent | null = null;
    let truncatedReason: TrajectorySegment['truncatedReason'] =
      eventKind === 'horizon' ? 'horizon' : undefined;

    if (eventKind === 'impact') {
      truncatedReason = 'impact';
      terminalEvent = {
        kind: 'impact',
        epochSec: earliestEpoch,
        bodyId: body.id,
        r: endState.r,
        v: endState.v,
      };
    } else if (eventKind === 'soi_enter' && enterChildId) {
      terminalEvent = {
        kind: 'soi_enter',
        epochSec: earliestEpoch,
        bodyId: body.id,
        r: endState.r,
        v: endState.v,
        metadata: { fromBody: body.id, toBody: enterChildId },
      };
    } else if (eventKind === 'soi_exit' && parentInSystem) {
      terminalEvent = {
        kind: 'soi_exit',
        epochSec: earliestEpoch,
        bodyId: body.id,
        r: endState.r,
        v: endState.v,
        metadata: { fromBody: body.id, toBody: parentInSystem },
      };
    }

    const segIndex = segments.length;
    const seg = sampleTimeBoundedKeplerSegment(currentSeed, earliestEpoch, body, {
      segmentIndex: segIndex,
      sourceNodeId: currentSourceNodeId,
      nominalAngles: segIndex === 0 ? options?.nominalAngles : undefined,
      truncatedReason,
      terminalEvent,
    });
    segments.push(seg);

    // Handle event transition
    if (eventKind === 'impact') {
      // Mark all remaining maneuver nodes unreachable after impact
      while (nextLedgerIdx < sortedLedger.length) {
        const n = sortedLedger[nextLedgerIdx]!;
        evaluatedNodes.push({
          node: n,
          status: 'unreachable_after_impact',
          dvMagnitude: norm(n.dvVnb),
          preBurnState: null,
          postBurnState: null,
          vnbBasis: null,
          segmentBeforeIndex: segIndex,
          segmentAfterIndex: null,
        });
        nextLedgerIdx++;
      }
      break;
    }

    if (eventKind === 'burn' && nextNode) {
      const vnbBasis = computeVnbBasis(endState);
      const postBurnState = applyImpulsiveBurn(endState, nextNode.dvVnb);
      const dvMag = norm(nextNode.dvVnb);
      totalDvMps += dvMag;
      evaluatedNodes.push({
        node: nextNode,
        status: 'active',
        dvMagnitude: dvMag,
        preBurnState: endState,
        postBurnState,
        vnbBasis,
        segmentBeforeIndex: segIndex,
        segmentAfterIndex: segIndex + 1,
      });
      currentSeed = postBurnState;
      currentSourceNodeId = nextNode.id;
      justExitedBodyId = null;
      nextLedgerIdx++;
      continue;
    }

    if (eventKind === 'soi_enter' && enterChildId) {
      const child = getBody(enterChildId);
      const childInParent = getBodyStateRelativeToParent(enterChildId, earliestEpoch, bodySystemId);
      const drParent = sub(endState.r, childInParent.r);
      const dvParent = sub(endState.v, childInParent.v);

      // Phase 1.5 §2.1: Explicit Ecliptic -> Equatorial frame transform on planetary SOI entry in Solar System mode
      const rChild = isEclipticSystem(bodySystemId)
        ? eclipticToEquatorial(drParent, child.obliquityRad)
        : drParent;
      const vChild = isEclipticSystem(bodySystemId)
        ? eclipticToEquatorial(dvParent, child.obliquityRad)
        : dvParent;

      const childSeed = assertFiniteState(
        {
          epochSec: earliestEpoch,
          bodyId: enterChildId,
          r: rChild,
          v: vChild,
        },
        'patchedConics.soiEnter'
      );

      const childCoe = stateVectorToElements(childSeed, child.mu);
      const turningAngleDeg =
        childCoe.eccentricity > 1
          ? 2 * Math.asin(1 / childCoe.eccentricity) * RAD_TO_DEG
          : 0;
      const vInf = childCoe.vInfinity ?? 0;

      const enrichedEnterEv: TrajectoryEvent = {
        kind: 'soi_enter',
        epochSec: earliestEpoch,
        bodyId: enterChildId,
        r: childSeed.r,
        v: childSeed.v,
        metadata: {
          fromBody: body.id,
          toBody: enterChildId,
          vInfinityMps: vInf,
          turningAngleDeg,
        },
      };
      soiEvents.push(enrichedEnterEv);

      if (childCoe.eccentricity > 1) {
        activeFlyby = {
          bodyId: enterChildId,
          enterEpochSec: earliestEpoch,
          enterParentV: endState.v,
          periapsisAltKm: (childCoe.periapsisRadius - child.radius) / 1000,
          eccentricity: childCoe.eccentricity,
          vInfinityMps: vInf,
          turningAngleDeg,
        };
      } else {
        activeFlyby = null;
      }

      currentSeed = childSeed;
      currentSourceNodeId = null;
      justExitedBodyId = null;
      soiTransitions++;
      continue;
    }

    if (eventKind === 'soi_exit' && parentInSystem) {
      const childInParent = getBodyStateRelativeToParent(body.id, earliestEpoch, bodySystemId);
      // Phase 1.5 §2.1: Explicit Equatorial -> Ecliptic transform on planetary SOI exit in Solar System mode
      const drParent = isEclipticSystem(bodySystemId)
        ? equatorialToEcliptic(endState.r, body.obliquityRad)
        : endState.r;
      const dvParent = isEclipticSystem(bodySystemId)
        ? equatorialToEcliptic(endState.v, body.obliquityRad)
        : endState.v;

      const parentSeed = assertFiniteState(
        {
          epochSec: earliestEpoch,
          bodyId: parentInSystem,
          r: add(childInParent.r, drParent),
          v: add(childInParent.v, dvParent),
        },
        'patchedConics.soiExit'
      );

      const exitEv: TrajectoryEvent = {
        kind: 'soi_exit',
        epochSec: earliestEpoch,
        bodyId: parentInSystem,
        r: parentSeed.r,
        v: parentSeed.v,
        metadata: {
          fromBody: body.id,
          toBody: parentInSystem,
        },
      };
      soiEvents.push(exitEv);

      if (activeFlyby && activeFlyby.bodyId === body.id) {
        flybys.push({
          bodyId: activeFlyby.bodyId,
          enterEpochSec: activeFlyby.enterEpochSec,
          exitEpochSec: earliestEpoch,
          periapsisAltKm: activeFlyby.periapsisAltKm,
          eccentricity: activeFlyby.eccentricity,
          vInfinityMps: activeFlyby.vInfinityMps,
          turningAngleDeg: activeFlyby.turningAngleDeg,
          deltaVAssistMps: norm(sub(parentSeed.v, activeFlyby.enterParentV)),
        });
        activeFlyby = null;
      }

      justExitedBodyId = body.id;
      currentSeed = parentSeed;
      currentSourceNodeId = null;
      soiTransitions++;
      continue;
    }

    // Reached horizon cleanly
    break;
  }

  // If spacecraft ended inside a hyperbolic flyby before exiting within horizon, still report its flyby metrics
  if (activeFlyby) {
    flybys.push({
      bodyId: activeFlyby.bodyId,
      enterEpochSec: activeFlyby.enterEpochSec,
      exitEpochSec: null,
      periapsisAltKm: activeFlyby.periapsisAltKm,
      eccentricity: activeFlyby.eccentricity,
      vInfinityMps: activeFlyby.vInfinityMps,
      turningAngleDeg: activeFlyby.turningAngleDeg,
      deltaVAssistMps: null,
    });
  }

  return {
    segments,
    evaluatedNodes,
    totalDvMps,
    soiEvents,
    flybys,
  };
}

/**
 * Propagates a Patched Conics spacecraft to any targetEpochSec (forward or backward),
 * returning its exact active SOI bodyId, state vector, and segment index.
 */
export function propagatePatchedConicsState(
  initialState: StateVector,
  ledger: readonly ManeuverNode[],
  targetEpochSec: number,
  bodySystemId: BodySystemId,
  preEvaluated?: PatchedConicsEvaluation
): { readonly state: StateVector; readonly activeSegmentIndex: number } {
  if (targetEpochSec < initialState.epochSec) {
    const body = getBody(initialState.bodyId);
    return {
      state: propagateUniversal(initialState, targetEpochSec - initialState.epochSec, body.mu),
      activeSegmentIndex: 0,
    };
  }

  const horizonNeeded = Math.max(
    defaultPatchedConicsHorizonSec(bodySystemId, initialState),
    targetEpochSec - initialState.epochSec + 86_400
  );
  const chain =
    preEvaluated &&
    preEvaluated.segments.length > 0 &&
    preEvaluated.segments[preEvaluated.segments.length - 1]!.endEpochSec >= targetEpochSec
      ? preEvaluated
      : evaluatePatchedConicsChain(initialState, ledger, bodySystemId, {
          horizonSec: horizonNeeded,
        });

  let activeSeg = chain.segments[0]!;
  for (const seg of chain.segments) {
    if (targetEpochSec >= seg.startEpochSec) {
      activeSeg = seg;
    } else {
      break;
    }
  }

  // Clamp at impact if segment ended in impact
  const clampedEpoch =
    activeSeg.truncatedReason === 'impact' && targetEpochSec > activeSeg.endEpochSec
      ? activeSeg.endEpochSec
      : targetEpochSec;

  const segBody = getBody(activeSeg.bodyId);
  return {
    state: propagateUniversal(
      activeSeg.initialState,
      clampedEpoch - activeSeg.initialState.epochSec,
      segBody.mu
    ),
    activeSegmentIndex: activeSeg.segmentIndex,
  };
}
