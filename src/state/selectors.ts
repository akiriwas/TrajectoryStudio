import type { CelestialBody, StateVector, TrajectorySegment } from '../physics/types';
import type { DerivedSimulationView, OrbitSnapshot, SimulationDocument } from './types';
import { getBody } from '../physics/constants/bodies';
import { stateVectorToElements } from '../physics/kepler/coe';
import { keplerianPropagator } from '../physics/propagators/keplerian';
import { evaluateManeuverChain, propagateWithLedger } from '../physics/maneuvers/ledger';
import { computeClosestApproach } from '../physics/events/closestApproach';
import { propagateUniversal } from '../physics/kepler/universal';
import { propagateSgp4State, sampleSgp4Trajectory } from '../physics/propagators/sgp4Adapter';
import {
  computeAnalyticalJ2Rates,
  interpolateTrajectorySegment,
  propagateJ2State,
  sampleJ2Trajectory,
} from '../physics/propagators/j2';
import { isTleStale, parseTleText } from '../physics/validation/tleParser';
import { norm } from '../physics/math/vec3';

/**
 * Computes the authoritative instantaneous spacecraft StateVector at simTimeSec,
 * dispatching cleanly across Keplerian, SGP4 (TLE), and J2 RK45 numerical models.
 */
export function computeCurrentState(
  doc: SimulationDocument,
  simTimeSec: number,
  numericalCache?: TrajectorySegment | null
): StateVector {
  const body = getBody(doc.primaryBodyId);

  if (doc.physicsModelId === 'sgp4' && doc.tleRecord) {
    return propagateSgp4State(doc.tleRecord, simTimeSec);
  }

  if (doc.physicsModelId === 'j2_rk45') {
    if (numericalCache && numericalCache.bodyId === doc.primaryBodyId) {
      const interp = interpolateTrajectorySegment(numericalCache, simTimeSec);
      if (interp) return interp;
    }
    // Bounded fallback if scrubbing outside pre-computed worker cache
    const dt = simTimeSec - doc.initialState.epochSec;
    if (Math.abs(dt) <= 10 * 86_400) {
      return propagateJ2State(doc.initialState, simTimeSec, body, 8_000);
    }
  }

  return propagateWithLedger(doc.initialState, doc.maneuverLedger, simTimeSec, body).state;
}

/**
 * Pure derived simulation view consumed by the 3D viewport, 2D ground track,
 * COE panel, Maneuver panel, and Math/Intuition bridge.
 */
export function computeDerivedView(
  doc: SimulationDocument,
  simTimeSec: number,
  editingBaselineGhost: OrbitSnapshot | null,
  numericalCache: TrajectorySegment | null = null
): DerivedSimulationView {
  const body: CelestialBody = getBody(doc.primaryBodyId);

  const baselineGhostSegment = editingBaselineGhost
    ? keplerianPropagator.sampleTrajectory(
        editingBaselineGhost.state,
        getBody(editingBaselineGhost.state.bodyId)
      )
    : null;

  const pinnedGhostSegments = doc.pinnedGhosts.map((snapshot) => ({
    snapshot,
    segment: keplerianPropagator.sampleTrajectory(
      snapshot.state,
      getBody(snapshot.state.bodyId)
    ),
  }));

  // 1. SGP4 TLE Mode (Dedicated propagator per ADR-10)
  if (doc.physicsModelId === 'sgp4' && doc.tleRecord) {
    const currentState = propagateSgp4State(doc.tleRecord, simTimeSec);
    const elements = stateVectorToElements(currentState, body.mu);
    const seg = sampleSgp4Trajectory(doc.tleRecord, simTimeSec, body, 200);
    const parsed = parseTleText(
      `${doc.tleRecord.name}\n${doc.tleRecord.line1}\n${doc.tleRecord.line2}`
    );
    const stale = parsed.ok ? isTleStale(parsed.record.epochSec, simTimeSec) : false;

    return {
      currentState,
      elements,
      activeSegmentIndex: 0,
      activeSegment: seg,
      segments: [seg],
      evaluatedNodes: [],
      totalDvMps: 0,
      baselineGhostSegment,
      pinnedGhostSegments,
      targetGhostSegment: null,
      targetCurrentState: null,
      closestApproach: null,
      isImpactedNow: norm(currentState.r) <= body.radius,
      hasFutureImpact: elements.periapsisRadius <= body.radius,
      isTleStale: stale,
      j2Rates: null,
    };
  }

  // 2. Numerical J2 RK45 Mode (Worker-cached multi-orbit trajectory)
  if (doc.physicsModelId === 'j2_rk45') {
    const currentState = computeCurrentState(doc, simTimeSec, numericalCache);
    const elements = stateVectorToElements(currentState, body.mu, doc.editorNominalAngles);
    const rates = computeAnalyticalJ2Rates(elements, body);

    const seg =
      numericalCache ??
      sampleJ2Trajectory(
        doc.initialState,
        body,
        Math.min(12 * 3600, (elements.periodSec ?? 5600) * 3),
        { maxSteps: 6000, maxSamples: 400 }
      );

    return {
      currentState,
      elements,
      activeSegmentIndex: 0,
      activeSegment: seg,
      segments: [seg],
      evaluatedNodes: [],
      totalDvMps: 0,
      baselineGhostSegment,
      pinnedGhostSegments,
      targetGhostSegment: null,
      targetCurrentState: null,
      closestApproach: null,
      isImpactedNow: norm(currentState.r) <= body.radius,
      hasFutureImpact: seg.truncatedReason === 'impact' || elements.periapsisRadius <= body.radius,
      isTleStale: false,
      j2Rates: rates
        ? { raanDotDegPerDay: rates.raanDotDegPerDay, argpDotDegPerDay: rates.argpDotDegPerDay }
        : null,
    };
  }

  // 3. Analytical Two-Body Keplerian + Chronological Maneuver Ledger
  const chain = evaluateManeuverChain(
    doc.initialState,
    doc.maneuverLedger,
    body,
    doc.editorNominalAngles
  );

  let activeSegmentIndex = 0;
  let activeSeed = doc.initialState;
  for (const evNode of chain.evaluatedNodes) {
    if (evNode.status !== 'active' || !evNode.postBurnState || evNode.segmentAfterIndex === null) {
      continue;
    }
    if (simTimeSec >= evNode.node.burnEpochSec) {
      activeSegmentIndex = evNode.segmentAfterIndex;
      activeSeed = evNode.postBurnState;
    } else {
      break;
    }
  }

  const currentState = propagateUniversal(activeSeed, simTimeSec - activeSeed.epochSec, body.mu);
  const elements = stateVectorToElements(currentState, body.mu, doc.editorNominalAngles);
  const activeSegment = chain.segments[activeSegmentIndex] ?? chain.segments[0]!;

  let targetGhostSegment = null;
  let targetCurrentState: StateVector | null = null;
  let closestApproach = null;

  if (doc.targetGhost) {
    const tgtBody = getBody(doc.targetGhost.state.bodyId);
    targetGhostSegment = keplerianPropagator.sampleTrajectory(doc.targetGhost.state, tgtBody);
    if (doc.targetGhost.renderMovingTarget) {
      targetCurrentState = propagateUniversal(
        doc.targetGhost.state,
        simTimeSec - doc.targetGhost.state.epochSec,
        tgtBody.mu
      );
      const horizonSec =
        Math.max(elements.periodSec ?? 7200, targetGhostSegment.elements.periodSec ?? 7200) * 1.5;
      closestApproach = computeClosestApproach(
        doc.initialState,
        doc.maneuverLedger,
        doc.targetGhost.state,
        simTimeSec,
        horizonSec,
        body
      );
    }
  }

  const isImpactedNow = norm(currentState.r) <= body.radius;
  const hasFutureImpact = activeSegment.elements.periapsisRadius <= body.radius;

  return {
    currentState,
    elements,
    activeSegmentIndex,
    activeSegment,
    segments: chain.segments,
    evaluatedNodes: chain.evaluatedNodes,
    totalDvMps: chain.totalDvMps,
    baselineGhostSegment,
    pinnedGhostSegments,
    targetGhostSegment,
    targetCurrentState,
    closestApproach,
    isImpactedNow,
    hasFutureImpact,
    isTleStale: false,
    j2Rates: null,
  };
}
