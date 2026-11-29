import type { CelestialBody, StateVector, TrajectorySegment } from '../physics/types';
import type { DerivedSimulationView, OrbitSnapshot, SimulationDocument } from './types';
import { getBody } from '../physics/constants/bodies';
import { stateVectorToElements } from '../physics/kepler/coe';
import { keplerianPropagator } from '../physics/propagators/keplerian';
import {
  evaluateManeuverChain,
  propagateWithLedger,
  type ManeuverChainEvaluation,
} from '../physics/maneuvers/ledger';
import { computeClosestApproach } from '../physics/events/closestApproach';
import { propagateUniversal } from '../physics/kepler/universal';
import { propagateSgp4State, sampleSgp4Trajectory } from '../physics/propagators/sgp4Adapter';
import {
  computeAnalyticalJ2Rates,
  interpolateTrajectorySegment,
  propagateJ2State,
  sampleJ2Trajectory,
} from '../physics/propagators/j2';
import {
  evaluatePatchedConicsChain,
  propagatePatchedConicsState,
  type PatchedConicsEvaluation,
} from '../physics/propagators/patchedConics';
import {
  computeCr3bpDiagnostics,
  sampleCr3bpNBodyTrajectory,
} from '../physics/propagators/cr3bpNbody';
import { computeEclipseAnalysis } from '../physics/ops/eclipse';
import { evaluateStationTracking } from '../physics/ops/groundStations';
import { computeDragDiagnostics } from '../physics/propagators/atmosphere';
import { computeRendezvousAnalysis } from '../physics/rendezvous/analysis';
import { isTleStale, parseTleText } from '../physics/validation/tleParser';
import { norm } from '../physics/math/vec3';
import { measurePerf } from '../diagnostics/perfLogger';

// Memoize Patched Conics chain evaluation so 60 FPS playback never re-runs SOI root-finding
let cachedPatchedKey: string | null = null;
let cachedPatchedEval: PatchedConicsEvaluation | null = null;

function buildPatchedKey(doc: SimulationDocument): string {
  const st = doc.initialState;
  const ledgerKey = doc.maneuverLedger
    .map((n) => `${n.id}@${n.burnEpochSec}:${n.dvVnb.join(',')}`)
    .join('|');
  return `${doc.bodySystemId}|${st.bodyId}@${st.epochSec}:${st.r.join(',')}:${st.v.join(',')}|${ledgerKey}|${doc.editorNominalAngles.raan},${doc.editorNominalAngles.argPeriapsis}`;
}

export function getMemoizedPatchedConicsChain(doc: SimulationDocument): PatchedConicsEvaluation {
  const key = buildPatchedKey(doc);
  if (key === cachedPatchedKey && cachedPatchedEval) {
    return cachedPatchedEval;
  }
  const result = evaluatePatchedConicsChain(
    doc.initialState,
    doc.maneuverLedger,
    doc.bodySystemId,
    { nominalAngles: doc.editorNominalAngles }
  );
  cachedPatchedKey = key;
  cachedPatchedEval = result;
  return result;
}

/**
 * Computes the authoritative instantaneous spacecraft StateVector at simTimeSec,
 * dispatching cleanly across Keplerian, Patched Conics, SGP4 (TLE), and J2 RK45 numerical models.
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

  if (doc.physicsModelId === 'patched_conics') {
    const chain = getMemoizedPatchedConicsChain(doc);
    return propagatePatchedConicsState(
      doc.initialState,
      doc.maneuverLedger,
      simTimeSec,
      doc.bodySystemId,
      chain
    ).state;
  }

  if (doc.physicsModelId === 'nbody_rk45' || doc.physicsModelId === 'nbody_yoshida') {
    if (numericalCache && numericalCache.bodyId === doc.primaryBodyId) {
      const interp = interpolateTrajectorySegment(numericalCache, simTimeSec);
      if (interp) return interp;
    }
    const dt = simTimeSec - doc.initialState.epochSec;
    if (Math.abs(dt) <= 1e-6) return doc.initialState;
    if (Math.abs(dt) <= 45 * 86_400) {
      const quickSeg = sampleCr3bpNBodyTrajectory(
        doc.initialState,
        doc.bodySystemId,
        doc.physicsModelId,
        dt,
        { maxSteps: 6_000, maxSamples: 64 }
      );
      const interp = interpolateTrajectorySegment(quickSeg, simTimeSec);
      if (interp) return interp;
    }
    return doc.initialState;
  }

  if (doc.physicsModelId === 'j2_rk45') {
    if (numericalCache && numericalCache.bodyId === doc.primaryBodyId) {
      const interp = interpolateTrajectorySegment(numericalCache, simTimeSec);
      if (interp) return interp;
    }
    const dt = simTimeSec - doc.initialState.epochSec;
    if (Math.abs(dt) <= 10 * 86_400) {
      return propagateJ2State(doc.initialState, simTimeSec, body, 8_000, doc.dragConfig);
    }
  }

  return propagateWithLedger(doc.initialState, doc.maneuverLedger, simTimeSec, body).state;
}

// Memoize Keplerian maneuver chain evaluation (independent of simTimeSec!) so 60 FPS playback
// never re-samples 256-point curves for unchanged burn ledgers.
let cachedManeuverChainArgs: {
  initialState: StateVector;
  ledger: SimulationDocument['maneuverLedger'];
  bodyId: string;
  nominalAngles: SimulationDocument['editorNominalAngles'];
  result: ManeuverChainEvaluation;
} | null = null;

function getMemoizedManeuverChain(
  doc: SimulationDocument,
  body: CelestialBody
): ManeuverChainEvaluation {
  if (
    cachedManeuverChainArgs &&
    cachedManeuverChainArgs.initialState === doc.initialState &&
    cachedManeuverChainArgs.ledger === doc.maneuverLedger &&
    cachedManeuverChainArgs.bodyId === body.id &&
    cachedManeuverChainArgs.nominalAngles === doc.editorNominalAngles
  ) {
    return cachedManeuverChainArgs.result;
  }
  const result = measurePerf('selectors.maneuverChain', () =>
    evaluateManeuverChain(doc.initialState, doc.maneuverLedger, body, doc.editorNominalAngles)
  );
  cachedManeuverChainArgs = {
    initialState: doc.initialState,
    ledger: doc.maneuverLedger,
    bodyId: body.id,
    nominalAngles: doc.editorNominalAngles,
    result,
  };
  return result;
}

// WeakMap cache for immutable target/ghost Keplerian orbit segments (zero re-sampling during playback!)
const cachedGhostSegments = new WeakMap<StateVector, TrajectorySegment>();

function getCachedKeplerSegment(state: StateVector): TrajectorySegment {
  const existing = cachedGhostSegments.get(state);
  if (existing) return existing;
  const seg = keplerianPropagator.sampleTrajectory(state, getBody(state.bodyId));
  cachedGhostSegments.set(state, seg);
  return seg;
}

// Small LRU cache for computeDerivedView so ViewportEngine, TelemetryPanel, CoePanel, ManeuverPanel,
// and GroundTrackPanel share the exact same DerivedSimulationView on every animation frame!
interface DerivedViewCacheEntry {
  doc: SimulationDocument;
  simTimeSec: number;
  editingBaselineGhost: OrbitSnapshot | null;
  numericalCache: TrajectorySegment | null;
  activeStationId: string | null;
  activeTargetId: string | null;
  rendezvousLookaheadOrbits: number;
  result: DerivedSimulationView;
}
const derivedViewCache: DerivedViewCacheEntry[] = [];
const MAX_DERIVED_VIEW_CACHE = 8;

/**
 * Pure derived simulation view consumed by the 3D viewport, 2D ground track,
 * COE panel, Maneuver panel, and Math/Intuition bridge.
 */
export function computeDerivedView(
  doc: SimulationDocument,
  simTimeSec: number,
  editingBaselineGhost: OrbitSnapshot | null,
  numericalCache: TrajectorySegment | null = null,
  activeStationId: string | null = null,
  activeTargetId: string | null = null,
  rendezvousLookaheadOrbits = 2
): DerivedSimulationView {
  for (let i = derivedViewCache.length - 1; i >= 0; i--) {
    const c = derivedViewCache[i]!;
    if (
      c.doc === doc &&
      c.simTimeSec === simTimeSec &&
      c.editingBaselineGhost === editingBaselineGhost &&
      c.numericalCache === numericalCache &&
      c.activeStationId === activeStationId &&
      c.activeTargetId === activeTargetId &&
      c.rendezvousLookaheadOrbits === rendezvousLookaheadOrbits
    ) {
      return c.result;
    }
  }

  const result = measurePerf('selectors.computeDerivedView', () =>
    computeDerivedViewUninstrumented(
      doc,
      simTimeSec,
      editingBaselineGhost,
      numericalCache,
      activeStationId,
      activeTargetId,
      rendezvousLookaheadOrbits
    )
  );

  derivedViewCache.push({
    doc,
    simTimeSec,
    editingBaselineGhost,
    numericalCache,
    activeStationId,
    activeTargetId,
    rendezvousLookaheadOrbits,
    result,
  });
  if (derivedViewCache.length > MAX_DERIVED_VIEW_CACHE) {
    derivedViewCache.shift();
  }
  return result;
}

function computeDerivedViewUninstrumented(
  doc: SimulationDocument,
  simTimeSec: number,
  editingBaselineGhost: OrbitSnapshot | null,
  numericalCache: TrajectorySegment | null = null,
  activeStationId: string | null = null,
  activeTargetId: string | null = null,
  rendezvousLookaheadOrbits = 2
): DerivedSimulationView {
  // Collect all moving rendezvous targets (rendezvousTargets[] + legacy moving targetGhost)
  const rawMovingTargets: OrbitSnapshot[] = [
    ...(doc.rendezvousTargets ?? []),
    ...(doc.targetGhost?.renderMovingTarget ? [doc.targetGhost] : []),
  ];
  const resolvedActiveTargetId =
    rawMovingTargets.find((t) => t.id === activeTargetId)?.id ??
    rawMovingTargets[0]?.id ??
    null;

  const rendezvousTargetsView = rawMovingTargets.map((snapshot) => {
    const tgtBody = getBody(snapshot.state.bodyId);
    const segment = getCachedKeplerSegment(snapshot.state);
    const currentState = propagateUniversal(
      snapshot.state,
      simTimeSec - snapshot.state.epochSec,
      tgtBody.mu
    );
    return {
      snapshot,
      segment,
      currentState,
      isActive: snapshot.id === resolvedActiveTargetId,
    };
  });

  const activeTargetEntry =
    rendezvousTargetsView.find((t) => t.isActive) ?? rendezvousTargetsView[0] ?? null;

  const attachOps = (
    base: Omit<
      DerivedSimulationView,
      'rendezvousTargetsView' | 'rendezvous' | 'dragDiagnostics' | 'eclipse' | 'stationTracking'
    >,
    dragSegment: TrajectorySegment | null = null,
    patchedChain?: PatchedConicsEvaluation
  ): DerivedSimulationView => {
    const canAnalyzeRpo =
      activeTargetEntry !== null &&
      (doc.physicsModelId === 'keplerian' || doc.physicsModelId === 'patched_conics');
    const rendezvous = canAnalyzeRpo
      ? measurePerf('selectors.rendezvousAnalysis', () =>
          computeRendezvousAnalysis({
            chaserInitial: doc.initialState,
            chaserLedger: doc.maneuverLedger,
            targetId: activeTargetEntry.snapshot.id,
            targetLabel: activeTargetEntry.snapshot.label,
            targetInitial: activeTargetEntry.snapshot.state,
            simTimeSec,
            lookaheadOrbits: rendezvousLookaheadOrbits,
            bodySystemId: doc.bodySystemId,
            physicsModelId: doc.physicsModelId,
            patchedChain,
          })
        )
      : null;

    return {
      ...base,
      targetCurrentState: base.targetCurrentState ?? activeTargetEntry?.currentState ?? null,
      closestApproach: base.closestApproach ?? rendezvous?.closestApproach ?? null,
      rendezvousTargetsView,
      rendezvous,
      dragDiagnostics:
        doc.physicsModelId === 'j2_rk45' && doc.dragConfig?.enabled
          ? computeDragDiagnostics(
              base.currentState,
              getBody(base.activeBodyId),
              doc.dragConfig,
              dragSegment ?? base.activeSegment
            )
          : null,
      eclipse: measurePerf('selectors.eclipse', () =>
        computeEclipseAnalysis(base.currentState, base.activeSegment, doc.bodySystemId)
      ),
      stationTracking: measurePerf('selectors.stationTracking', () =>
        evaluateStationTracking(
          activeStationId,
          base.currentState,
          base.segments,
          doc.bodySystemId,
          simTimeSec
        )
      ),
    };
  };
  const body: CelestialBody = getBody(doc.primaryBodyId);

  const baselineGhostSegment = editingBaselineGhost
    ? getCachedKeplerSegment(editingBaselineGhost.state)
    : null;

  const pinnedGhostSegments = doc.pinnedGhosts.map((snapshot) => ({
    snapshot,
    segment: getCachedKeplerSegment(snapshot.state),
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

    return attachOps({
      currentState,
      activeBodyId: currentState.bodyId,
      elements,
      activeSegmentIndex: 0,
      activeSegment: seg,
      segments: [seg],
      evaluatedNodes: [],
      totalDvMps: 0,
      soiEvents: [],
      flybys: [],
      baselineGhostSegment,
      pinnedGhostSegments,
      targetGhostSegment: null,
      targetCurrentState: null,
      closestApproach: null,
      isImpactedNow: norm(currentState.r) <= body.radius,
      hasFutureImpact: elements.periapsisRadius <= body.radius,
      isTleStale: stale,
      j2Rates: null,
      cr3bpDiagnostics: null,
    });
  }

  // 2. Hierarchical Patched Conics Mode (M4b)
  if (doc.physicsModelId === 'patched_conics') {
    const chain = getMemoizedPatchedConicsChain(doc);
    const prop = propagatePatchedConicsState(
      doc.initialState,
      doc.maneuverLedger,
      simTimeSec,
      doc.bodySystemId,
      chain
    );
    const activeBody = getBody(prop.state.bodyId);
    const elements = stateVectorToElements(prop.state, activeBody.mu, doc.editorNominalAngles);
    const activeSegment = chain.segments[prop.activeSegmentIndex] ?? chain.segments[0]!;
    const isImpactedNow = norm(prop.state.r) <= activeBody.radius;
    const hasFutureImpact = chain.segments.some((s) => s.truncatedReason === 'impact');

    return attachOps(
      {
        currentState: prop.state,
        activeBodyId: prop.state.bodyId,
        elements,
        activeSegmentIndex: prop.activeSegmentIndex,
        activeSegment,
        segments: chain.segments,
        evaluatedNodes: chain.evaluatedNodes,
        totalDvMps: chain.totalDvMps,
        soiEvents: chain.soiEvents,
        flybys: chain.flybys,
        baselineGhostSegment,
        pinnedGhostSegments,
        targetGhostSegment: null,
        targetCurrentState: null,
        closestApproach: null,
        isImpactedNow,
        hasFutureImpact,
        isTleStale: false,
        j2Rates: null,
        cr3bpDiagnostics: null,
      },
      null,
      chain
    );
  }

  // 3. Numerical CR3BP / General N-Body Mode (RK45 & 4th-Order Yoshida Symplectic — M4c)
  if (doc.physicsModelId === 'nbody_rk45' || doc.physicsModelId === 'nbody_yoshida') {
    const currentState = computeCurrentState(doc, simTimeSec, numericalCache);
    const activeBody = getBody(currentState.bodyId);
    const elements = stateVectorToElements(currentState, activeBody.mu, doc.editorNominalAngles);

    const seg =
      numericalCache ??
      sampleCr3bpNBodyTrajectory(
        doc.initialState,
        doc.bodySystemId,
        doc.physicsModelId,
        doc.bodySystemId === 'earth_moon_cr3bp' ? 18 * 86_400 : 10 * 86_400,
        { maxSteps: 8_000, maxSamples: 400 }
      );

    const cr3bpDiagnostics =
      doc.bodySystemId === 'earth_moon_cr3bp'
        ? computeCr3bpDiagnostics(currentState, seg)
        : null;

    return attachOps({
      currentState,
      activeBodyId: currentState.bodyId,
      elements,
      activeSegmentIndex: 0,
      activeSegment: seg,
      segments: [seg],
      evaluatedNodes: [],
      totalDvMps: 0,
      soiEvents: [],
      flybys: [],
      baselineGhostSegment,
      pinnedGhostSegments,
      targetGhostSegment: null,
      targetCurrentState: null,
      closestApproach: null,
      isImpactedNow: norm(currentState.r) <= activeBody.radius,
      hasFutureImpact: seg.truncatedReason === 'impact',
      isTleStale: false,
      j2Rates: null,
      cr3bpDiagnostics,
    });
  }

  // 4. Numerical J2 RK45 Mode (Worker-cached multi-orbit trajectory)
  if (doc.physicsModelId === 'j2_rk45') {
    const currentState = computeCurrentState(doc, simTimeSec, numericalCache);
    const elements = stateVectorToElements(currentState, body.mu, doc.editorNominalAngles);
    const rates = computeAnalyticalJ2Rates(elements, body);

    const fallbackDur = doc.dragConfig?.enabled
      ? Math.min(2 * 86_400, (elements.periodSec ?? 5600) * 24)
      : Math.min(12 * 3600, (elements.periodSec ?? 5600) * 3);

    const seg =
      numericalCache ??
      sampleJ2Trajectory(
        doc.initialState,
        body,
        fallbackDur,
        { maxSteps: 6000, maxSamples: 400, dragConfig: doc.dragConfig }
      );

    return attachOps({
      currentState,
      activeBodyId: currentState.bodyId,
      elements,
      activeSegmentIndex: 0,
      activeSegment: seg,
      segments: [seg],
      evaluatedNodes: [],
      totalDvMps: 0,
      soiEvents: [],
      flybys: [],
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
      cr3bpDiagnostics: null,
    });
  }

  // 4. Analytical Two-Body Keplerian + Chronological Maneuver Ledger
  const chain = getMemoizedManeuverChain(doc, body);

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
    targetGhostSegment = getCachedKeplerSegment(doc.targetGhost.state);
    if (doc.targetGhost.renderMovingTarget) {
      targetCurrentState = propagateUniversal(
        doc.targetGhost.state,
        simTimeSec - doc.targetGhost.state.epochSec,
        tgtBody.mu
      );
      const horizonSec =
        Math.max(elements.periodSec ?? 7200, targetGhostSegment.elements.periodSec ?? 7200) * 1.5;
      closestApproach = measurePerf('selectors.closestApproach', () =>
        computeClosestApproach(
          doc.initialState,
          doc.maneuverLedger,
          doc.targetGhost!.state,
          simTimeSec,
          horizonSec,
          body
        )
      );
    }
  }

  const isImpactedNow = norm(currentState.r) <= body.radius;
  const hasFutureImpact = activeSegment.elements.periapsisRadius <= body.radius;

  return attachOps({
    currentState,
    activeBodyId: currentState.bodyId,
    elements,
    activeSegmentIndex,
    activeSegment,
    segments: chain.segments,
    evaluatedNodes: chain.evaluatedNodes,
    totalDvMps: chain.totalDvMps,
    soiEvents: [],
    flybys: [],
    baselineGhostSegment,
    pinnedGhostSegments,
    targetGhostSegment,
    targetCurrentState,
    closestApproach,
    isImpactedNow,
    hasFutureImpact,
    isTleStale: false,
    j2Rates: null,
    cr3bpDiagnostics: null,
  });
}
