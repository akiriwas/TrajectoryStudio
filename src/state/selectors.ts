import type { CelestialBody, StateVector } from '../physics/types';
import type { DerivedSimulationView, OrbitSnapshot, SimulationDocument } from './types';
import { getBody } from '../physics/constants/bodies';
import { stateVectorToElements } from '../physics/kepler/coe';
import { keplerianPropagator } from '../physics/propagators/keplerian';
import { evaluateManeuverChain, propagateWithLedger } from '../physics/maneuvers/ledger';
import { computeClosestApproach } from '../physics/events/closestApproach';
import { propagateUniversal } from '../physics/kepler/universal';
import { norm } from '../physics/math/vec3';

/**
 * Computes the authoritative instantaneous spacecraft StateVector at simTimeSec,
 * evaluating all active ledger burns cleanly (100% time-reversible).
 */
export function computeCurrentState(doc: SimulationDocument, simTimeSec: number): StateVector {
  const body = getBody(doc.primaryBodyId);
  return propagateWithLedger(doc.initialState, doc.maneuverLedger, simTimeSec, body).state;
}

/**
 * Pure derived simulation view consumed by the 3D viewport, 2D ground track,
 * COE panel, Maneuver panel, and Math/Intuition bridge.
 */
export function computeDerivedView(
  doc: SimulationDocument,
  simTimeSec: number,
  editingBaselineGhost: OrbitSnapshot | null
): DerivedSimulationView {
  const body: CelestialBody = getBody(doc.primaryBodyId);
  const chain = evaluateManeuverChain(
    doc.initialState,
    doc.maneuverLedger,
    body,
    doc.editorNominalAngles
  );

  // Determine which segment is active at simTimeSec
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
      const horizonSec = Math.max(elements.periodSec ?? 7200, targetGhostSegment.elements.periodSec ?? 7200) * 1.5;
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
  };
}
