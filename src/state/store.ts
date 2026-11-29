import { create } from 'zustand';
import {
  CELESTIAL_BODIES,
  DEFAULT_EARTH_COE,
  DEG_TO_RAD,
  getBody,
} from '../physics/constants/bodies';
import {
  editSingleOrbitalElement,
  elementsToStateVector,
  stateVectorToElements,
} from '../physics/kepler/coe';
import { evaluateManeuverChain, propagateWithLedger } from '../physics/maneuvers/ledger';
import { propagatePatchedConicsState } from '../physics/propagators/patchedConics';
import { createCr3bpL2HaloState } from '../physics/propagators/cr3bpNbody';
import { buildTargetedFlybyInitialState } from '../physics/ephemeris/encounters';
import { getSystemBodies, getSystemRootBody } from '../physics/ephemeris/analytical';
import { parseTleText } from '../physics/validation/tleParser';
import { propagateSgp4State } from '../physics/propagators/sgp4Adapter';
import { PhysicsIntegrityError } from '../physics/validation/sanitize';
import { computeCurrentState, getMemoizedPatchedConicsChain } from './selectors';
import type {
  BurnAxisKey,
  CameraPresetId,
  CoeHighlightKey,
  LockKey,
  OverlayVisibilityConfig,
  RuntimeViewportState,
  SimulationCommand,
  SimulationDocument,
  StructuredAppError,
  UiSpotlightTarget,
} from './types';
import { UI_TOUR_STEPS } from '../ui/onboarding/tourSteps';
import { norm } from '../physics/math/vec3';
import type { BodyId, EditableCoeField, ManeuverNode, TrajectorySegment, Vec3 } from '../physics/types';

const MAX_UNDO_HISTORY = 50;
const MAX_PINNED_GHOSTS = 5;
const MAX_MANEUVER_NODES = 10;
const MAX_DV_COMPONENT_MPS = 50_000;

export const DEFAULT_OVERLAYS: OverlayVisibilityConfig = {
  equatorialPlane: true,
  orbitalPlane: true,
  vernalEquinox: true,
  lineOfNodes: true,
  lineOfApsides: true,
  angleArcs: true,
  vectorsRV: true,
  vectorsHE: false,
  labels: true,
  soiSpheres: true,
  lagrangePoints: true,
  earthShadow: false,
};

export const MINIMAL_OVERLAYS: OverlayVisibilityConfig = {
  equatorialPlane: true,
  orbitalPlane: false,
  vernalEquinox: false,
  lineOfNodes: false,
  lineOfApsides: true,
  angleArcs: false,
  vectorsRV: false,
  vectorsHE: false,
  labels: true,
  soiSpheres: true,
  lagrangePoints: true,
  earthShadow: false,
};

export function createDefaultDocument(): SimulationDocument {
  const earth = CELESTIAL_BODIES.earth;
  const initialState = elementsToStateVector(
    {
      semiMajorAxis: DEFAULT_EARTH_COE.semiMajorAxis,
      eccentricity: DEFAULT_EARTH_COE.eccentricity,
      inclination: DEFAULT_EARTH_COE.inclination,
      raan: DEFAULT_EARTH_COE.raan,
      argPeriapsis: DEFAULT_EARTH_COE.argPeriapsis,
      trueAnomaly: DEFAULT_EARTH_COE.trueAnomaly,
    },
    earth.mu,
    0,
    'earth'
  );

  return {
    schemaVersion: 1,
    meta: {
      id: 'default-earth-sandbox',
      title: 'Earth Orbit Sandbox — 6 Orbital Elements',
      mode: 'basic',
      locks: [],
    },
    scenarioEpochSec: 0,
    bodySystemId: 'earth_only',
    primaryBodyId: 'earth',
    physicsModelId: 'keplerian',
    initialState,
    maneuverLedger: [],
    pinnedGhosts: [],
    editorNominalAngles: {
      raan: DEFAULT_EARTH_COE.raan,
      argPeriapsis: DEFAULT_EARTH_COE.argPeriapsis,
    },
  };
}

interface ActiveTransaction {
  readonly label: string;
  readonly preDoc: SimulationDocument;
  readonly wasPlaying: boolean;
  readonly dirty: boolean;
}

export interface TrajectoryStoreState {
  doc: SimulationDocument;
  baselineScenarioDoc: SimulationDocument;
  viewport: RuntimeViewportState;
  completedLessonIds: readonly string[];
  undoStack: readonly SimulationDocument[];
  redoStack: readonly SimulationDocument[];
  activeTransaction: ActiveTransaction | null;

  // Command Dispatcher & Transactions
  dispatch: (command: SimulationCommand) => boolean;
  beginTransaction: (label: string, activeElement?: CoeHighlightKey, activeBurnAxis?: BurnAxisKey) => void;
  commitTransaction: () => void;
  cancelTransaction: () => void;
  undo: () => void;
  redo: () => void;

  // Transient runtime viewport controls (non-undoable)
  advanceClock: (realDeltaSec: number) => void;
  setSimTime: (epochSec: number) => void;
  resetTime: () => void;
  togglePlay: () => void;
  setPlaying: (playing: boolean) => void;
  setTimeWarp: (warp: number) => void;
  selectNode: (id: string | null) => void;
  setHoveredElement: (el: CoeHighlightKey | null) => void;
  setActiveBurnAxis: (axis: BurnAxisKey | null) => void;
  setActiveDrawer: (drawer: RuntimeViewportState['activeDrawer']) => void;
  setLeftDockTab: (tab: 'coe' | 'maneuvers') => void;
  setRightDockTab: (tab: 'intuition' | 'math') => void;
  startUiTour: () => void;
  setUiTourStep: (index: number) => void;
  nextUiTourStep: () => void;
  prevUiTourStep: () => void;
  endUiTour: () => void;
  triggerUiSpotlight: (target: UiSpotlightTarget) => void;
  clearUiSpotlight: () => void;
  setNumericalCache: (cacheKey: string | null, segment: TrajectorySegment | null) => void;
  setWorkerPropagating: (propagating: boolean) => void;
  markLessonCompleted: (lessonId: string) => void;
  pushExternalError: (err: StructuredAppError) => void;
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
  togglePresentationMode: () => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  setCameraFrame: (frame: 'inertial' | 'corotating') => void;
  setFocusBody: (bodyId: BodyId) => void;
  setActiveStationId: (stationId: string | null) => void;
  setActiveTargetId: (targetId: string | null) => void;
  setRendezvousLookaheadOrbits: (orbits: number) => void;
  setProxViewMode: (enabled: boolean) => void;
  setOverlay: <K extends keyof OverlayVisibilityConfig>(key: K, value: OverlayVisibilityConfig[K]) => void;
  applyOverlayPreset: (preset: 'full' | 'minimal') => void;
  toggleGroundTrack: () => void;
  setGroundTrackOpen: (open: boolean) => void;
  setBottomDrawerTab: (tab: 'ground_track' | 'relative_motion') => void;
  openRelativeMotionPlot: () => void;
  setGroundTrackHeightPx: (heightPx: number) => void;
  setGroundTrackFutureOrbits: (orbits: number) => void;
  dismissError: (id: string) => void;
}

function makeError(
  errorClass: StructuredAppError['errorClass'],
  code: string,
  message: string
): StructuredAppError {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    errorClass,
    code,
    message,
    timestampMs: Date.now(),
  };
}

function isCoeFieldLocked(locks: readonly LockKey[], field: EditableCoeField): boolean {
  if (locks.includes('coe.all')) return true;
  if (field === 'a' || field === 'rp') return locks.includes('coe.a');
  return locks.includes(`coe.${field}` as LockKey);
}

function clampDv(dv: Vec3): Vec3 {
  const c = (x: number) =>
    Number.isFinite(x) ? Math.max(-MAX_DV_COMPONENT_MPS, Math.min(MAX_DV_COMPONENT_MPS, x)) : 0;
  return [c(dv[0]), c(dv[1]), c(dv[2])];
}

/**
 * Enforces the Phase 1.5 Ledger Chronology Invariant:
 * every node in maneuverLedger MUST satisfy burnEpochSec >= initialState.epochSec,
 * and nodes are always sorted chronologically.
 */
function enforceLedgerInvariant(doc: SimulationDocument): SimulationDocument {
  const minEpoch = doc.initialState.epochSec;
  const validSorted = [...doc.maneuverLedger]
    .filter((n) => n.burnEpochSec >= minEpoch)
    .sort((a, b) => a.burnEpochSec - b.burnEpochSec);
  return {
    ...doc,
    maneuverLedger: validSorted,
  };
}

export function createTrajectoryStore(initialDoc?: SimulationDocument) {
  const seedDoc = initialDoc ?? createDefaultDocument();

  return create<TrajectoryStoreState>((set, get) => {
    const pushError = (err: StructuredAppError) => {
      set((s) => ({
        viewport: {
          ...s.viewport,
          errors: [...s.viewport.errors.slice(-4), err],
        },
      }));
    };

    const applyDocumentMutation = (nextDocRaw: SimulationDocument) => {
      const nextDoc = enforceLedgerInvariant(nextDocRaw);
      const state = get();
      if (state.activeTransaction) {
        set({
          doc: nextDoc,
          activeTransaction: { ...state.activeTransaction, dirty: true },
        });
      } else {
        const nextUndo = [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), state.doc];
        set({
          doc: nextDoc,
          undoStack: nextUndo,
          redoStack: [],
        });
      }
    };

    return {
      doc: seedDoc,
      baselineScenarioDoc: seedDoc,
      completedLessonIds: [],
      viewport: {
        simTimeSec: seedDoc.initialState.epochSec,
        isPlaying: false,
        timeWarp: 200,
        selectedNodeId: null,
        hoveredElement: null,
        activeElement: null,
        activeBurnAxis: null,
        editingBaselineGhost: null,
        numericalSegmentCache: null,
        numericalCacheKey: null,
        isWorkerPropagating: false,
        theme: 'dark',
        presentationMode: false,
        cameraFrame: 'inertial',
        cameraPreset: 'free',
        cameraPresetNonce: 0,
        focusBodyId: seedDoc.primaryBodyId,
        activeStationId: null,
        activeTargetId:
          seedDoc.rendezvousTargets?.[0]?.id ??
          (seedDoc.targetGhost?.renderMovingTarget ? seedDoc.targetGhost.id : null),
        rendezvousLookaheadOrbits: 2,
        proxViewMode: false,
        overlays: DEFAULT_OVERLAYS,
        activeDrawer: 'none',
        leftDockTab: 'coe',
        rightDockTab: 'intuition',
        groundTrackOpen: false,
        bottomDrawerTab: 'ground_track',
        groundTrackHeightPx: 224,
        groundTrackFutureOrbits: 1.5,
        uiTourStepIndex: null,
        activeUiSpotlight: null,
        nuClampedNotice: false,
        errors: [],
      },
      undoStack: [],
      redoStack: [],
      activeTransaction: null,

      beginTransaction(label, activeElement, activeBurnAxis) {
        const state = get();
        if (state.activeTransaction) return;

        const currentState = computeCurrentState(state.doc, state.viewport.simTimeSec);
        const baselineGhost = {
          id: 'editing-baseline',
          label: 'Original Orbit',
          state: currentState,
          physicsModelId: state.doc.physicsModelId,
        };

        set({
          activeTransaction: {
            label,
            preDoc: state.doc,
            wasPlaying: state.viewport.isPlaying,
            dirty: false,
          },
          viewport: {
            ...state.viewport,
            isPlaying: false, // Auto-pause during edit transaction (Round-2 Fix #2)
            activeElement: activeElement ?? null,
            activeBurnAxis: activeBurnAxis ?? null,
            editingBaselineGhost: activeElement ? baselineGhost : null,
          },
        });
      },

      commitTransaction() {
        const state = get();
        const tx = state.activeTransaction;
        if (!tx) return;

        const nextUndo = tx.dirty
          ? [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), tx.preDoc]
          : state.undoStack;
        const nextRedo = tx.dirty ? [] : state.redoStack;

        const body = getBody(state.doc.primaryBodyId);
        const current = computeCurrentState(state.doc, state.viewport.simTimeSec);
        const impacted = norm(current.r) <= body.radius;

        set({
          undoStack: nextUndo,
          redoStack: nextRedo,
          activeTransaction: null,
          viewport: {
            ...state.viewport,
            isPlaying: tx.wasPlaying && !impacted,
            activeElement: null,
            activeBurnAxis: null,
            editingBaselineGhost: null,
          },
        });
      },

      cancelTransaction() {
        const state = get();
        const tx = state.activeTransaction;
        if (!tx) return;
        set({
          doc: tx.preDoc,
          activeTransaction: null,
          viewport: {
            ...state.viewport,
            isPlaying: tx.wasPlaying,
            activeElement: null,
            activeBurnAxis: null,
            editingBaselineGhost: null,
          },
        });
      },

      undo() {
        const state = get();
        if (state.activeTransaction) return;
        if (state.undoStack.length === 0) return;

        const previous = state.undoStack[state.undoStack.length - 1]!;
        const selStillExists = previous.maneuverLedger.some(
          (n) => n.id === state.viewport.selectedNodeId
        );
        set({
          doc: previous,
          undoStack: state.undoStack.slice(0, -1),
          redoStack: [...state.redoStack.slice(-(MAX_UNDO_HISTORY - 1)), state.doc],
          viewport: {
            ...state.viewport,
            selectedNodeId: selStillExists ? state.viewport.selectedNodeId : null,
            nuClampedNotice: false,
          },
        });
      },

      redo() {
        const state = get();
        if (state.activeTransaction) return;
        if (state.redoStack.length === 0) return;

        const next = state.redoStack[state.redoStack.length - 1]!;
        const selStillExists = next.maneuverLedger.some(
          (n) => n.id === state.viewport.selectedNodeId
        );
        set({
          doc: next,
          redoStack: state.redoStack.slice(0, -1),
          undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), state.doc],
          viewport: {
            ...state.viewport,
            selectedNodeId: selStillExists ? state.viewport.selectedNodeId : null,
            nuClampedNotice: false,
          },
        });
      },

      dispatch(command) {
        const state = get();
        const { doc, viewport } = state;

        try {
          switch (command.type) {
            case 'EDIT_COE': {
              if (doc.physicsModelId === 'sgp4') {
                pushError(
                  makeError(
                    'model_limitation',
                    'SGP4_READ_ONLY',
                    'TLE/SGP4 orbits are read-only mean elements. Click "Convert Snapshot to Sandbox Orbit" to edit COEs.'
                  )
                );
                return false;
              }
              if (isCoeFieldLocked(doc.meta.locks, command.field)) {
                pushError(
                  makeError(
                    'user_input',
                    'CONTROL_LOCKED',
                    `Orbital element "${command.field}" is locked by this scenario.`
                  )
                );
                return false;
              }

              const current = computeCurrentState(
                doc,
                viewport.simTimeSec,
                viewport.numericalSegmentCache
              );
              const body = getBody(current.bodyId);
              const edited = editSingleOrbitalElement(
                current,
                doc.editorNominalAngles,
                command.field,
                command.value,
                body.mu,
                body.radius,
                body.soiRadius
              );

              applyDocumentMutation({
                ...doc,
                initialState: edited.state,
                editorNominalAngles: edited.nominalAngles,
              });

              if (edited.nuWasClamped !== viewport.nuClampedNotice) {
                set((s) => ({
                  viewport: { ...s.viewport, nuClampedNotice: edited.nuWasClamped },
                }));
              }
              return true;
            }

            case 'ADD_MANEUVER_NODE': {
              if (
                doc.meta.locks.includes('maneuvers.all') ||
                doc.meta.locks.includes('maneuvers.add')
              ) {
                pushError(
                  makeError(
                    'user_input',
                    'CONTROL_LOCKED',
                    'Adding maneuver nodes is locked by this scenario.'
                  )
                );
                return false;
              }
              if (doc.maneuverLedger.length >= MAX_MANEUVER_NODES) {
                pushError(
                  makeError(
                    'user_input',
                    'MAX_MANEUVER_NODES',
                    `Maximum of ${MAX_MANEUVER_NODES} maneuver nodes reached.`
                  )
                );
                return false;
              }

              const minEpoch = Math.max(doc.initialState.epochSec, viewport.simTimeSec);
              const burnEpochSec = Math.max(minEpoch, command.burnEpochSec);
              const stAtBurn =
                doc.physicsModelId === 'patched_conics'
                  ? propagatePatchedConicsState(
                      doc.initialState,
                      doc.maneuverLedger,
                      burnEpochSec,
                      doc.bodySystemId,
                      getMemoizedPatchedConicsChain(doc)
                    ).state
                  : propagateWithLedger(
                      doc.initialState,
                      doc.maneuverLedger,
                      burnEpochSec,
                      getBody(doc.primaryBodyId)
                    ).state;
              const burnBody = getBody(stAtBurn.bodyId);
              if (norm(stAtBurn.r) <= burnBody.radius) {
                pushError(
                  makeError(
                    'user_input',
                    'NODE_BELOW_SURFACE',
                    `Cannot place a maneuver node below ${burnBody.name}'s surface.`
                  )
                );
                return false;
              }

              const newNode: ManeuverNode = {
                id: `mn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                burnEpochSec,
                dvVnb: clampDv(command.dvVnb ?? [0, 0, 0]),
                label: command.label ?? `Burn #${doc.maneuverLedger.length + 1}`,
              };

              applyDocumentMutation({
                ...doc,
                maneuverLedger: [...doc.maneuverLedger, newNode],
              });

              set((s) => ({
                viewport: { ...s.viewport, selectedNodeId: newNode.id },
              }));
              return true;
            }

            case 'ADD_MANEUVER_AT_MARKER': {
              const chain =
                doc.physicsModelId === 'patched_conics'
                  ? getMemoizedPatchedConicsChain(doc)
                  : evaluateManeuverChain(
                      doc.initialState,
                      doc.maneuverLedger,
                      getBody(doc.primaryBodyId),
                      doc.editorNominalAngles
                    );
              const lastSeg = chain.segments[chain.segments.length - 1]!;
              const minEpoch = Math.max(
                viewport.simTimeSec,
                lastSeg.initialState.epochSec
              );

              let targetEpoch = minEpoch + 10;
              let label = `Burn #${doc.maneuverLedger.length + 1}`;
              if (command.marker === 'now') {
                targetEpoch = minEpoch;
                label = 'Burn @ Now';
              } else {
                const ev = lastSeg.events.find(
                  (e) => e.kind === command.marker && e.epochSec >= minEpoch - 1e-3
                );
                if (!ev) {
                  pushError(
                    makeError(
                      'user_input',
                      'MARKER_UNAVAILABLE',
                      `No future "${command.marker}" exists on the current trajectory (circular, equatorial, or escape orbit).`
                    )
                  );
                  return false;
                }
                targetEpoch = ev.epochSec;
                const names: Record<string, string> = {
                  periapsis: 'Burn @ Pe',
                  apoapsis: 'Burn @ Ap',
                  asc_node: 'Burn @ AN',
                  desc_node: 'Burn @ DN',
                };
                label = names[command.marker] ?? label;
              }

              return get().dispatch({
                type: 'ADD_MANEUVER_NODE',
                burnEpochSec: targetEpoch,
                label,
              });
            }

            case 'UPDATE_MANEUVER_NODE': {
              if (
                doc.meta.locks.includes('maneuvers.all') ||
                doc.meta.locks.includes('maneuvers.edit')
              ) {
                pushError(
                  makeError(
                    'user_input',
                    'CONTROL_LOCKED',
                    'Editing maneuver nodes is locked by this scenario.'
                  )
                );
                return false;
              }
              const target = doc.maneuverLedger.find((n) => n.id === command.id);
              if (!target || target.locked) return false;

              const minEpoch = doc.initialState.epochSec;
              const nextEpoch =
                command.burnEpochSec !== undefined
                  ? Math.max(minEpoch, command.burnEpochSec)
                  : target.burnEpochSec;
              const nextDv = command.dvVnb ? clampDv(command.dvVnb) : target.dvVnb;

              const updatedLedger = doc.maneuverLedger.map((n) =>
                n.id === command.id
                  ? {
                      ...n,
                      burnEpochSec: nextEpoch,
                      dvVnb: nextDv,
                      label: command.label ?? n.label,
                    }
                  : n
              );

              applyDocumentMutation({
                ...doc,
                maneuverLedger: updatedLedger,
              });
              return true;
            }

            case 'STEP_MANEUVER_ORBIT': {
              if (
                doc.meta.locks.includes('maneuvers.all') ||
                doc.meta.locks.includes('maneuvers.edit')
              ) {
                return false;
              }
              const chain =
                doc.physicsModelId === 'patched_conics'
                  ? getMemoizedPatchedConicsChain(doc)
                  : evaluateManeuverChain(
                      doc.initialState,
                      doc.maneuverLedger,
                      getBody(doc.primaryBodyId)
                    );
              const evNode = chain.evaluatedNodes.find((en) => en.node.id === command.id);
              if (!evNode) return false;

              const segBefore = chain.segments[evNode.segmentBeforeIndex]!;
              const period = segBefore.elements.periodSec;
              if (period === null) {
                pushError(
                  makeError(
                    'model_limitation',
                    'OPEN_ORBIT_STEP',
                    'Cannot step by ±1 orbit on an open (parabolic/hyperbolic) trajectory.'
                  )
                );
                return false;
              }

              const minEpoch = Math.max(doc.initialState.epochSec, viewport.simTimeSec);
              const nextEpoch = Math.max(minEpoch, evNode.node.burnEpochSec + command.deltaOrbits * period);
              return get().dispatch({
                type: 'UPDATE_MANEUVER_NODE',
                id: command.id,
                burnEpochSec: nextEpoch,
              });
            }

            case 'DELETE_MANEUVER_NODE': {
              if (
                doc.meta.locks.includes('maneuvers.all') ||
                doc.meta.locks.includes('maneuvers.delete')
              ) {
                pushError(
                  makeError(
                    'user_input',
                    'CONTROL_LOCKED',
                    'Deleting maneuver nodes is locked by this scenario.'
                  )
                );
                return false;
              }
              const exists = doc.maneuverLedger.some((n) => n.id === command.id);
              if (!exists) return false;

              applyDocumentMutation({
                ...doc,
                maneuverLedger: doc.maneuverLedger.filter((n) => n.id !== command.id),
              });
              if (viewport.selectedNodeId === command.id) {
                set((s) => ({ viewport: { ...s.viewport, selectedNodeId: null } }));
              }
              return true;
            }

            case 'APPLY_CW_TWO_BURN': {
              if (
                doc.meta.locks.includes('maneuvers.all') ||
                doc.meta.locks.includes('maneuvers.add')
              ) {
                pushError(
                  makeError(
                    'user_input',
                    'CONTROL_LOCKED',
                    'Adding maneuver nodes is locked by this scenario.'
                  )
                );
                return false;
              }
              if (doc.maneuverLedger.length + 2 > MAX_MANEUVER_NODES) {
                pushError(
                  makeError(
                    'user_input',
                    'MAX_MANEUVER_NODES',
                    `Need 2 free maneuver slots (max ${MAX_MANEUVER_NODES}). Delete an older node first.`
                  )
                );
                return false;
              }
              const minEpoch = doc.initialState.epochSec;
              const shortTgt = command.targetLabel.split(' ')[0] ?? 'Target';
              const n1: ManeuverNode = {
                id: `cw1-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                burnEpochSec: Math.max(minEpoch, command.burn1EpochSec),
                dvVnb: clampDv(command.burn1DvVnb),
                label: `CW Depart → ${shortTgt}`,
              };
              const n2: ManeuverNode = {
                id: `cw2-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                burnEpochSec: Math.max(n1.burnEpochSec + 1, command.burn2EpochSec),
                dvVnb: clampDv(command.burn2DvVnb),
                label: `CW Brake @ ${shortTgt}`,
              };
              applyDocumentMutation({
                ...doc,
                maneuverLedger: [...doc.maneuverLedger, n1, n2],
              });
              set((s) => ({ viewport: { ...s.viewport, selectedNodeId: n1.id } }));
              return true;
            }

            case 'BAKE_EXECUTED_BURNS': {
              if (doc.maneuverLedger.length === 0) return false;
              const body = getBody(doc.primaryBodyId);
              // Collapse all burns at or before simTimeSec (or all active burns if user bakes at last burn)
              const pastNodes = doc.maneuverLedger.filter(
                (n) => n.burnEpochSec <= viewport.simTimeSec
              );
              const bakeEpoch =
                pastNodes.length > 0
                  ? viewport.simTimeSec
                  : doc.maneuverLedger[doc.maneuverLedger.length - 1]!.burnEpochSec;
              const bakedState =
                doc.physicsModelId === 'patched_conics'
                  ? propagatePatchedConicsState(
                      doc.initialState,
                      doc.maneuverLedger,
                      bakeEpoch,
                      doc.bodySystemId,
                      getMemoizedPatchedConicsChain(doc)
                    ).state
                  : propagateWithLedger(
                      doc.initialState,
                      doc.maneuverLedger,
                      bakeEpoch,
                      body
                    ).state;
              const remainingNodes = doc.maneuverLedger.filter(
                (n) => n.burnEpochSec > bakeEpoch
              );

              applyDocumentMutation({
                ...doc,
                initialState: bakedState,
                maneuverLedger: remainingNodes,
              });
              set((s) => ({
                viewport: {
                  ...s.viewport,
                  simTimeSec: bakeEpoch,
                  selectedNodeId: remainingNodes.some((n) => n.id === s.viewport.selectedNodeId)
                    ? s.viewport.selectedNodeId
                    : null,
                },
              }));
              return true;
            }

            case 'PIN_GHOST': {
              if (doc.pinnedGhosts.length >= MAX_PINNED_GHOSTS) {
                pushError(
                  makeError(
                    'user_input',
                    'MAX_GHOSTS',
                    `Maximum of ${MAX_PINNED_GHOSTS} pinned comparison orbits reached.`
                  )
                );
                return false;
              }
              const current = computeCurrentState(doc, viewport.simTimeSec);
              const label = command.label ?? `Ghost #${doc.pinnedGhosts.length + 1}`;
              applyDocumentMutation({
                ...doc,
                pinnedGhosts: [
                  ...doc.pinnedGhosts,
                  {
                    id: `ghost-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    label,
                    state: current,
                    physicsModelId: doc.physicsModelId,
                  },
                ],
              });
              return true;
            }

            case 'REMOVE_GHOST': {
              applyDocumentMutation({
                ...doc,
                pinnedGhosts: doc.pinnedGhosts.filter((g) => g.id !== command.id),
              });
              return true;
            }

            case 'CLEAR_GHOSTS': {
              if (doc.pinnedGhosts.length === 0) return false;
              applyDocumentMutation({ ...doc, pinnedGhosts: [] });
              return true;
            }

            case 'ADD_RENDEZVOUS_TARGET': {
              const existing = doc.rendezvousTargets ?? [];
              if (existing.length >= 4) {
                pushError(
                  makeError(
                    'user_input',
                    'MAX_RENDEZVOUS_TARGETS',
                    'Maximum of 4 simultaneous rendezvous targets reached.'
                  )
                );
                return false;
              }
              const current = computeCurrentState(doc, viewport.simTimeSec, viewport.numericalSegmentCache);
              const targetBody = getBody(current.bodyId);
              const chaserCoe = stateVectorToElements(current, targetBody.mu, doc.editorNominalAngles);
              const altMeters = Math.max(50_000, command.altitudeKm * 1000);
              const targetRadius = targetBody.radius + altMeters;
              const chaserArgLat =
                (chaserCoe.argPeriapsis + chaserCoe.trueAnomaly) % (2 * Math.PI);
              const targetNu =
                (((chaserArgLat + command.phaseOffsetDeg * DEG_TO_RAD) % (2 * Math.PI)) +
                  2 * Math.PI) %
                (2 * Math.PI);
              const targetState = elementsToStateVector(
                {
                  semiMajorAxis: targetRadius,
                  eccentricity: 0,
                  inclination: chaserCoe.inclination,
                  raan: chaserCoe.raan,
                  argPeriapsis: 0,
                  trueAnomaly: targetNu,
                },
                targetBody.mu,
                viewport.simTimeSec,
                current.bodyId
              );
              const paletteCycle = ['#38bdf8', '#c084fc', '#34d399', '#fb7185'];
              const newTarget = {
                id: `tgt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                label: command.label.trim().slice(0, 64) || `Target #${existing.length + 1}`,
                state: targetState,
                physicsModelId: 'keplerian' as const,
                color: command.color ?? paletteCycle[existing.length % paletteCycle.length],
                renderMovingTarget: true,
              };
              applyDocumentMutation({
                ...doc,
                rendezvousTargets: [...existing, newTarget],
              });
              set((s) => ({
                viewport: { ...s.viewport, activeTargetId: newTarget.id },
              }));
              return true;
            }

            case 'REMOVE_RENDEZVOUS_TARGET': {
              const existing = doc.rendezvousTargets ?? [];
              const nextTargets = existing.filter((t) => t.id !== command.id);
              applyDocumentMutation({
                ...doc,
                rendezvousTargets: nextTargets.length > 0 ? nextTargets : undefined,
              });
              if (viewport.activeTargetId === command.id) {
                set((s) => ({
                  viewport: {
                    ...s.viewport,
                    activeTargetId:
                      nextTargets[0]?.id ??
                      (doc.targetGhost?.renderMovingTarget ? doc.targetGhost.id : null),
                  },
                }));
              }
              return true;
            }

            case 'CLEAR_RENDEZVOUS_TARGETS': {
              if (!doc.rendezvousTargets || doc.rendezvousTargets.length === 0) return false;
              applyDocumentMutation({
                ...doc,
                rendezvousTargets: undefined,
              });
              set((s) => ({
                viewport: {
                  ...s.viewport,
                  activeTargetId: doc.targetGhost?.renderMovingTarget ? doc.targetGhost.id : null,
                },
              }));
              return true;
            }

            case 'SET_MODE': {
              if (doc.meta.mode === command.mode) return true;
              applyDocumentMutation({
                ...doc,
                meta: { ...doc.meta, mode: command.mode },
              });
              return true;
            }

            case 'SWITCH_BODY_SYSTEM': {
              if (doc.meta.locks.includes('body.switch')) {
                pushError(
                  makeError('user_input', 'CONTROL_LOCKED', 'Switching body system is locked by this scenario.')
                );
                return false;
              }
              if (command.bodySystemId === doc.bodySystemId) return true;

              const nextSystem = command.bodySystemId;
              const nextRoot = getSystemRootBody(nextSystem);
              let nextState = createDefaultDocument().initialState;
              let nextModel = doc.physicsModelId;
              let nextTitle = 'Earth Orbit Sandbox — 6 Orbital Elements';
              let nextInstructions: string | undefined = undefined;
              let nextWarp = 200;

              if (nextSystem === 'earth_only') {
                nextModel = doc.physicsModelId === 'j2_rk45' ? 'j2_rk45' : 'keplerian';
                nextState = createDefaultDocument().initialState;
                nextTitle = 'Earth Orbit Sandbox — 6 Orbital Elements';
                nextWarp = 200;
              } else if (nextSystem === 'earth_moon') {
                nextModel = 'patched_conics';
                nextState = buildTargetedFlybyInitialState({
                  systemId: 'earth_moon',
                  targetBodyId: 'moon',
                  periapsisEpochSec: 4.5 * 86_400,
                  periapsisAltitudeMeters: 4_500_000,
                  vInfinityMps: 1_050,
                  trailingSide: -1,
                  leadTimeSec: 3.5 * 86_400,
                });
                nextTitle = 'Earth–Moon System (Patched Conics)';
                nextInstructions =
                  'Earth–Moon hierarchical Patched Conics! Moon’s orbit, AN/DN nodes, and translucent SOI sphere are rendered. Switch Focus to Moon for a zero-jitter close-up of the hyperbolic encounter.';
                nextWarp = 20_000;
              } else if (nextSystem === 'earth_moon_cr3bp') {
                nextModel = 'nbody_rk45';
                nextState = createCr3bpL2HaloState(0);
                nextTitle = 'Earth–Moon CR3BP · L₂ 3D Halo Orbit';
                nextInstructions =
                  'Idealized Circular Coplanar Earth–Moon CR3BP! Lagrange points L₁–L₅ are strictly stationary in the Co-Rotating frame and Jacobi constant C_J is conserved (<1e-6). Toggle Inertial ↔ Co-Rotating at top-left to compare both perspectives!';
                nextWarp = 50_000;
              } else if (nextSystem === 'solar_system') {
                nextModel = 'patched_conics';
                nextState = buildTargetedFlybyInitialState({
                  systemId: 'solar_system',
                  targetBodyId: 'mars',
                  periapsisEpochSec: 210 * 86_400,
                  periapsisAltitudeMeters: 4_000_000,
                  vInfinityMps: 3_200,
                  trailingSide: -1,
                  leadTimeSec: 180 * 86_400,
                });
                nextTitle = 'Solar System Ecliptic J2000 (Patched Conics)';
                nextInstructions =
                  'Heliocentric Ecliptic J2000 Patched Conics with Venus, Earth, Mars, and Jupiter! Planetary obliquities tilt each body’s spin axis with exact Ecliptic ↔ Equatorial SOI transforms.';
                nextWarp = 500_000;
              }

              applyDocumentMutation({
                ...doc,
                meta: {
                  ...doc.meta,
                  title: nextTitle,
                  instructions: nextInstructions,
                  mode: nextSystem === 'earth_only' ? doc.meta.mode : 'advanced',
                },
                scenarioEpochSec: nextState.epochSec,
                bodySystemId: nextSystem,
                primaryBodyId: nextRoot,
                physicsModelId: nextModel,
                dragConfig: undefined,
                initialState: nextState,
                tleRecord: undefined,
                maneuverLedger: [],
                pinnedGhosts: [],
                targetGhost: undefined,
                rendezvousTargets: undefined,
                editorNominalAngles: { raan: 0, argPeriapsis: 0 },
              });

              set((s) => ({
                viewport: {
                  ...s.viewport,
                  simTimeSec: nextState.epochSec,
                  isPlaying: false,
                  timeWarp: nextWarp,
                  selectedNodeId: null,
                  focusBodyId: nextRoot,
                  proxViewMode: false,
                  cameraFrame: nextSystem === 'earth_moon_cr3bp' ? 'corotating' : 'inertial',
                  cameraPreset: 'free',
                  cameraPresetNonce: s.viewport.cameraPresetNonce + 1,
                },
              }));
              return true;
            }

            case 'SWITCH_PHYSICS_MODEL': {
              if (doc.meta.locks.includes('physics.switch')) {
                pushError(
                  makeError('user_input', 'CONTROL_LOCKED', 'Switching physics model is locked by this scenario.')
                );
                return false;
              }
              if (command.modelId === doc.physicsModelId) return true;
              if (command.modelId === 'sgp4' && !doc.tleRecord) {
                pushError(
                  makeError(
                    'model_limitation',
                    'SGP4_REQUIRES_TLE',
                    'SGP4 requires a NORAD TLE record. Import a TLE or load the ISS preset first.'
                  )
                );
                return false;
              }
              // Phase 1.5 §3.1: Preserve instantaneous osculating (r, v) at simTimeSec as new initialState
              const snap = computeCurrentState(doc, viewport.simTimeSec, viewport.numericalSegmentCache);
              const isNbody = command.modelId === 'nbody_rk45' || command.modelId === 'nbody_yoshida';
              const nextSystem =
                command.modelId === 'patched_conics' && doc.bodySystemId === 'earth_only'
                  ? 'earth_moon'
                  : isNbody && doc.bodySystemId === 'earth_only'
                    ? 'earth_moon_cr3bp'
                    : !isNbody && command.modelId !== 'patched_conics' && doc.bodySystemId === 'solar_system'
                      ? 'earth_only'
                      : doc.bodySystemId;
              const systemChanged = nextSystem !== doc.bodySystemId;
              const nextPrimary = systemChanged ? getSystemRootBody(nextSystem) : snap.bodyId;
              const nextState =
                systemChanged && nextSystem === 'earth_moon_cr3bp'
                  ? createCr3bpL2HaloState(0)
                  : systemChanged && !getSystemBodies(nextSystem).includes(snap.bodyId)
                    ? createDefaultDocument().initialState
                    : snap;

              applyDocumentMutation({
                ...doc,
                bodySystemId: nextSystem,
                primaryBodyId: nextPrimary,
                physicsModelId: command.modelId,
                initialState: nextState,
                maneuverLedger:
                  command.modelId === 'keplerian' || command.modelId === 'patched_conics'
                    ? doc.maneuverLedger
                    : [],
              });
              if (systemChanged) {
                set((s) => ({
                  viewport: {
                    ...s.viewport,
                    simTimeSec: nextState.epochSec,
                    focusBodyId: nextPrimary,
                    cameraFrame: nextSystem === 'earth_moon_cr3bp' ? 'corotating' : 'inertial',
                    cameraPresetNonce: s.viewport.cameraPresetNonce + 1,
                  },
                }));
              }
              return true;
            }

            case 'SET_DRAG_CONFIG': {
              if (doc.meta.locks.includes('physics.switch')) {
                pushError(
                  makeError('user_input', 'CONTROL_LOCKED', 'Changing atmospheric drag settings is locked by this scenario.')
                );
                return false;
              }
              const clampedAreaMass = Number.isFinite(command.dragConfig.cdAreaOverMass)
                ? Math.max(0, Math.min(2, command.dragConfig.cdAreaOverMass))
                : 0.022;
              const nextDrag = {
                enabled: command.dragConfig.enabled,
                cdAreaOverMass: clampedAreaMass,
              };

              if (nextDrag.enabled && doc.bodySystemId !== 'earth_only') {
                pushError(
                  makeError(
                    'model_limitation',
                    'DRAG_EARTH_ONLY',
                    'Atmospheric drag is available in Earth Only (J₂ RK45) mode.'
                  )
                );
                return false;
              }

              if (nextDrag.enabled && doc.physicsModelId !== 'j2_rk45') {
                const snap = computeCurrentState(doc, viewport.simTimeSec, viewport.numericalSegmentCache);
                applyDocumentMutation({
                  ...doc,
                  physicsModelId: 'j2_rk45',
                  dragConfig: nextDrag,
                  initialState: snap,
                  tleRecord: undefined,
                  maneuverLedger: [],
                });
                return true;
              }

              applyDocumentMutation({
                ...doc,
                dragConfig: nextDrag,
              });
              return true;
            }

            case 'IMPORT_TLE': {
              const parsed = parseTleText(command.tleText);
              if (!parsed.ok) {
                pushError(makeError(parsed.error.errorClass, parsed.error.code, parsed.error.message));
                return false;
              }
              const tleRec = {
                name: parsed.record.name,
                line1: parsed.record.line1,
                line2: parsed.record.line2,
              };
              const initSt = propagateSgp4State(tleRec, parsed.record.epochSec);
              const nextDoc: SimulationDocument = {
                schemaVersion: 1,
                meta: {
                  id: `tle-${parsed.record.catalogNumber}`,
                  title: `${parsed.record.name} (NORAD ${parsed.record.catalogNumber} · SGP4)`,
                  instructions:
                    'Propagated via Vallado SGP4 from imported TLE mean elements. Click "Convert Snapshot to Sandbox Orbit" to edit COEs or plan maneuvers.',
                  mode: 'advanced',
                  locks: [],
                },
                scenarioEpochSec: parsed.record.epochSec,
                bodySystemId: 'earth_only',
                primaryBodyId: 'earth',
                physicsModelId: 'sgp4',
                initialState: initSt,
                tleRecord: tleRec,
                maneuverLedger: [],
                pinnedGhosts: [],
                editorNominalAngles: { raan: 0, argPeriapsis: 0 },
              };
              return get().dispatch({ type: 'LOAD_DOCUMENT', doc: nextDoc, resetTime: true });
            }

            case 'CONVERT_SGP4_TO_SANDBOX': {
              if (doc.physicsModelId !== 'sgp4' || !doc.tleRecord) return false;
              const snap = propagateSgp4State(doc.tleRecord, viewport.simTimeSec);
              const targetModel = command.targetModel ?? 'keplerian';
              applyDocumentMutation({
                ...doc,
                meta: {
                  ...doc.meta,
                  title: `${doc.tleRecord.name} (Editable Sandbox Snapshot)`,
                  instructions: undefined,
                },
                physicsModelId: targetModel,
                initialState: snap,
                tleRecord: undefined,
              });
              return true;
            }

            case 'SET_LOCKS': {
              applyDocumentMutation({
                ...doc,
                meta: { ...doc.meta, locks: [...command.locks] },
              });
              return true;
            }

            case 'RESET_SCENARIO': {
              const baseline = state.baselineScenarioDoc;
              const baselineFocus = getSystemBodies(baseline.bodySystemId).includes(
                baseline.initialState.bodyId
              )
                ? baseline.initialState.bodyId
                : baseline.primaryBodyId;
              applyDocumentMutation(baseline);
              set((s) => ({
                viewport: {
                  ...s.viewport,
                  simTimeSec: baseline.initialState.epochSec,
                  isPlaying: false,
                  selectedNodeId: null,
                  focusBodyId: baselineFocus,
                  activeTargetId:
                    baseline.rendezvousTargets?.[0]?.id ??
                    (baseline.targetGhost?.renderMovingTarget ? baseline.targetGhost.id : null),
                  nuClampedNotice: false,
                },
              }));
              return true;
            }

            case 'EXIT_LESSON': {
              applyDocumentMutation({
                ...doc,
                meta: {
                  ...doc.meta,
                  locks: [],
                  activeLessonId: undefined,
                },
              });
              return true;
            }

            case 'UPDATE_SCENARIO_META': {
              const nextTarget =
                command.targetGhost === null
                  ? undefined
                  : command.targetGhost !== undefined
                    ? command.targetGhost
                    : doc.targetGhost;
              applyDocumentMutation({
                ...doc,
                meta: {
                  ...doc.meta,
                  title: command.title !== undefined ? command.title.slice(0, 120) : doc.meta.title,
                  instructions:
                    command.instructions !== undefined
                      ? command.instructions.slice(0, 2000)
                      : doc.meta.instructions,
                  locks: command.locks !== undefined ? [...command.locks] : doc.meta.locks,
                },
                targetGhost: nextTarget,
              });
              return true;
            }

            case 'LOAD_DOCUMENT': {
              const loaded = enforceLedgerInvariant(command.doc);
              set((s) => {
                const systemChanged = s.doc.bodySystemId !== loaded.bodySystemId;
                const initialFocus = getSystemBodies(loaded.bodySystemId).includes(
                  loaded.initialState.bodyId
                )
                  ? loaded.initialState.bodyId
                  : loaded.primaryBodyId;
                const focusChanged = s.viewport.focusBodyId !== initialFocus;
                const shouldReframe = systemChanged || focusChanged;
                return {
                  doc: loaded,
                  baselineScenarioDoc: loaded,
                  undoStack: [...s.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), s.doc],
                  redoStack: [],
                  activeTransaction: null,
                  viewport: {
                    ...s.viewport,
                    simTimeSec:
                      command.resetTime !== false
                        ? loaded.initialState.epochSec
                        : s.viewport.simTimeSec,
                    isPlaying: false,
                    selectedNodeId: null,
                    editingBaselineGhost: null,
                    focusBodyId: initialFocus,
                    activeTargetId:
                      loaded.rendezvousTargets?.[0]?.id ??
                      (loaded.targetGhost?.renderMovingTarget ? loaded.targetGhost.id : null),
                    proxViewMode: false,
                    cameraFrame:
                      loaded.bodySystemId === 'earth_moon_cr3bp' ? 'corotating' : 'inertial',
                    cameraPreset: shouldReframe ? 'free' : s.viewport.cameraPreset,
                    cameraPresetNonce: shouldReframe
                      ? s.viewport.cameraPresetNonce + 1
                      : s.viewport.cameraPresetNonce,
                    nuClampedNotice: false,
                  },
                };
              });
              return true;
            }
          }
        } catch (err) {
          if (err instanceof PhysicsIntegrityError) {
            pushError(makeError(err.errorClass, err.code, err.message));
          } else {
            pushError(
              makeError(
                'application_failure',
                'UNEXPECTED_COMMAND_ERROR',
                err instanceof Error ? err.message : 'Unknown error executing command'
              )
            );
          }
          return false;
        }
      },

      advanceClock(realDeltaSec) {
        const state = get();
        if (!state.viewport.isPlaying || state.activeTransaction) return;
        const clampedReal = Math.min(0.1, Math.max(0, realDeltaSec));
        const nextTime = state.viewport.simTimeSec + clampedReal * state.viewport.timeWarp;

        try {
          const nextSt = computeCurrentState(
            state.doc,
            nextTime,
            state.viewport.numericalSegmentCache
          );
          const activeBody = getBody(nextSt.bodyId);
          if (norm(nextSt.r) <= activeBody.radius) {
            set((s) => ({
              viewport: {
                ...s.viewport,
                simTimeSec: nextTime,
                isPlaying: false,
              },
            }));
            return;
          }
          set((s) => ({
            viewport: {
              ...s.viewport,
              simTimeSec: nextTime,
            },
          }));
        } catch (err) {
          set((s) => ({
            viewport: {
              ...s.viewport,
              isPlaying: false,
              errors: [
                ...s.viewport.errors.slice(-4),
                makeError(
                  'numerical_failure',
                  'PROPAGATION_HALT',
                  err instanceof Error ? err.message : 'Propagation halted'
                ),
              ],
            },
          }));
        }
      },

      setSimTime(epochSec) {
        if (!Number.isFinite(epochSec)) return;
        set((s) => ({ viewport: { ...s.viewport, simTimeSec: epochSec } }));
      },

      resetTime() {
        set((s) => ({
          viewport: {
            ...s.viewport,
            simTimeSec: s.doc.initialState.epochSec,
            isPlaying: false,
          },
        }));
      },

      togglePlay() {
        set((s) => ({ viewport: { ...s.viewport, isPlaying: !s.viewport.isPlaying } }));
      },

      setPlaying(playing) {
        set((s) => ({ viewport: { ...s.viewport, isPlaying: playing } }));
      },

      setTimeWarp(warp) {
        const state = get();
        if (state.doc.meta.locks.includes('time.warp')) return;
        const clamped = Math.max(-2_000_000, Math.min(2_000_000, warp));
        set((s) => ({ viewport: { ...s.viewport, timeWarp: clamped } }));
      },

      selectNode(id) {
        set((s) => ({ viewport: { ...s.viewport, selectedNodeId: id } }));
      },

      setHoveredElement(el) {
        set((s) =>
          s.viewport.hoveredElement === el
            ? s
            : { viewport: { ...s.viewport, hoveredElement: el } }
        );
      },

      setActiveBurnAxis(axis) {
        set((s) =>
          s.viewport.activeBurnAxis === axis
            ? s
            : { viewport: { ...s.viewport, activeBurnAxis: axis } }
        );
      },

      setActiveDrawer(drawer) {
        set((s) => ({
          viewport: {
            ...s.viewport,
            activeDrawer: drawer,
            activeUiSpotlight: drawer !== 'none' ? null : s.viewport.activeUiSpotlight,
          },
        }));
      },

      setNumericalCache(cacheKey, segment) {
        set((s) => ({
          viewport: {
            ...s.viewport,
            numericalCacheKey: cacheKey,
            numericalSegmentCache: segment,
          },
        }));
      },

      setWorkerPropagating(propagating) {
        set((s) =>
          s.viewport.isWorkerPropagating === propagating
            ? s
            : { viewport: { ...s.viewport, isWorkerPropagating: propagating } }
        );
      },

      markLessonCompleted(lessonId) {
        set((s) =>
          s.completedLessonIds.includes(lessonId)
            ? s
            : { completedLessonIds: [...s.completedLessonIds, lessonId] }
        );
      },

      pushExternalError(err) {
        pushError(err);
      },

      setTheme(theme) {
        set((s) => ({ viewport: { ...s.viewport, theme } }));
      },

      toggleTheme() {
        set((s) => ({
          viewport: { ...s.viewport, theme: s.viewport.theme === 'dark' ? 'light' : 'dark' },
        }));
      },

      togglePresentationMode() {
        set((s) => ({
          viewport: { ...s.viewport, presentationMode: !s.viewport.presentationMode },
        }));
      },

      setCameraPreset(preset) {
        set((s) => ({
          viewport: {
            ...s.viewport,
            cameraPreset: preset,
            cameraPresetNonce: s.viewport.cameraPresetNonce + 1,
          },
        }));
      },

      setCameraFrame(frame) {
        set((s) => ({
          viewport: {
            ...s.viewport,
            cameraFrame: frame,
          },
        }));
      },

      setFocusBody(bodyId) {
        set((s) => {
          if (!getSystemBodies(s.doc.bodySystemId).includes(bodyId)) return s;
          return {
            viewport: {
              ...s.viewport,
              focusBodyId: bodyId,
              proxViewMode: false,
              cameraPreset: 'free',
              cameraPresetNonce: s.viewport.cameraPresetNonce + 1,
            },
          };
        });
      },

      setActiveStationId(stationId) {
        set((s) => ({
          viewport: {
            ...s.viewport,
            activeStationId: stationId,
          },
        }));
      },

      setActiveTargetId(targetId) {
        set((s) => ({
          viewport: {
            ...s.viewport,
            activeTargetId: targetId,
          },
        }));
      },

      setRendezvousLookaheadOrbits(orbits) {
        const clamped = Math.max(1, Math.min(5, Math.round(orbits)));
        set((s) => ({
          viewport: {
            ...s.viewport,
            rendezvousLookaheadOrbits: clamped,
          },
        }));
      },

      setProxViewMode(enabled) {
        set((s) => ({
          viewport: {
            ...s.viewport,
            proxViewMode: enabled,
            cameraPreset: 'free',
            cameraPresetNonce: s.viewport.cameraPresetNonce + 1,
          },
        }));
      },

      setOverlay(key, value) {
        set((s) => ({
          viewport: {
            ...s.viewport,
            overlays: { ...s.viewport.overlays, [key]: value },
          },
        }));
      },

      applyOverlayPreset(preset) {
        set((s) => ({
          viewport: {
            ...s.viewport,
            overlays: preset === 'full' ? DEFAULT_OVERLAYS : MINIMAL_OVERLAYS,
          },
        }));
      },

      toggleGroundTrack() {
        set((s) => ({
          viewport: { ...s.viewport, groundTrackOpen: !s.viewport.groundTrackOpen },
        }));
      },

      setGroundTrackOpen(open) {
        set((s) => ({ viewport: { ...s.viewport, groundTrackOpen: open } }));
      },

      setBottomDrawerTab(tab) {
        set((s) => ({
          viewport: { ...s.viewport, bottomDrawerTab: tab, groundTrackOpen: true },
        }));
      },

      openRelativeMotionPlot() {
        set((s) => ({
          viewport: {
            ...s.viewport,
            groundTrackOpen: true,
            bottomDrawerTab: 'relative_motion',
            groundTrackHeightPx: Math.max(s.viewport.groundTrackHeightPx, 248),
          },
        }));
      },

      setGroundTrackHeightPx(heightPx) {
        if (!Number.isFinite(heightPx)) return;
        set((s) => ({
          viewport: { ...s.viewport, groundTrackHeightPx: Math.max(140, Math.round(heightPx)) },
        }));
      },

      setGroundTrackFutureOrbits(orbits) {
        set((s) => ({
          viewport: { ...s.viewport, groundTrackFutureOrbits: Math.max(0.5, Math.min(3, orbits)) },
        }));
      },

      dismissError(id) {
        set((s) => ({
          viewport: {
            ...s.viewport,
            errors: s.viewport.errors.filter((e) => e.id !== id),
          },
        }));
      },

      setLeftDockTab(tab) {
        set((s) => ({ viewport: { ...s.viewport, leftDockTab: tab } }));
      },

      setRightDockTab(tab) {
        set((s) => ({ viewport: { ...s.viewport, rightDockTab: tab } }));
      },

      startUiTour() {
        set((s) => ({
          viewport: {
            ...s.viewport,
            presentationMode: false,
            activeDrawer: 'none',
            activeUiSpotlight: null,
            uiTourStepIndex: 0,
          },
        }));
      },

      setUiTourStep(index) {
        const clamped = Math.max(0, Math.min(UI_TOUR_STEPS.length - 1, Math.round(index)));
        set((s) => ({ viewport: { ...s.viewport, uiTourStepIndex: clamped } }));
      },

      nextUiTourStep() {
        set((s) => {
          const cur = s.viewport.uiTourStepIndex;
          if (cur === null) return s;
          if (cur >= UI_TOUR_STEPS.length - 1) {
            return { viewport: { ...s.viewport, uiTourStepIndex: null } };
          }
          return { viewport: { ...s.viewport, uiTourStepIndex: cur + 1 } };
        });
      },

      prevUiTourStep() {
        set((s) => {
          const cur = s.viewport.uiTourStepIndex;
          if (cur === null || cur <= 0) return s;
          return { viewport: { ...s.viewport, uiTourStepIndex: cur - 1 } };
        });
      },

      endUiTour() {
        set((s) => ({ viewport: { ...s.viewport, uiTourStepIndex: null } }));
      },

      triggerUiSpotlight(target) {
        set((s) => {
          const nextNonce = (s.viewport.activeUiSpotlight?.nonce ?? 0) + 1;
          return {
            viewport: {
              ...s.viewport,
              presentationMode: false,
              leftDockTab: target.requireLeftTab ?? s.viewport.leftDockTab,
              rightDockTab: target.requireRightTab ?? s.viewport.rightDockTab,
              groundTrackOpen: target.openBottomTab ? true : s.viewport.groundTrackOpen,
              bottomDrawerTab: target.openBottomTab ?? s.viewport.bottomDrawerTab,
              activeUiSpotlight: { ...target, nonce: nextNonce },
            },
          };
        });
      },

      clearUiSpotlight() {
        set((s) => ({ viewport: { ...s.viewport, activeUiSpotlight: null } }));
      },
    };
  });
}

export const useTrajectoryStore = createTrajectoryStore();
