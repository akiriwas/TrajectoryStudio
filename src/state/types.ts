import type {
  BodyId,
  BodySystemId,
  ClosestApproachResult,
  EditableCoeField,
  ManeuverNode,
  NominalAngles,
  OrbitalElements,
  PhysicsModelId,
  StateVector,
  TrajectoryEvent,
  TrajectorySegment,
  Vec3,
} from '../physics/types';
import type { ErrorClass } from '../physics/validation/sanitize';
import type { EvaluatedManeuverNode } from '../physics/maneuvers/ledger';
import type { FlybyAnalytics } from '../physics/propagators/patchedConics';
import type { Cr3bpDiagnostics } from '../physics/propagators/cr3bpNbody';
import type { EclipseAnalysis } from '../physics/ops/eclipse';
import type { StationTrackingSummary } from '../physics/ops/groundStations';
import type { DragConfig, DragDiagnostics } from '../physics/propagators/atmosphere';
import type { RendezvousAnalysis } from '../physics/rendezvous/analysis';

export type LockKey =
  | 'coe.a'
  | 'coe.e'
  | 'coe.i'
  | 'coe.raan'
  | 'coe.argp'
  | 'coe.nu'
  | 'coe.all'
  | 'maneuvers.add'
  | 'maneuvers.edit'
  | 'maneuvers.delete'
  | 'maneuvers.all'
  | 'body.switch'
  | 'physics.switch'
  | 'time.warp';

export type CoeHighlightKey = 'a' | 'e' | 'i' | 'raan' | 'argp' | 'nu';
export type BurnAxisKey = 'prograde' | 'retrograde' | 'normal' | 'antinormal' | 'radial_out' | 'radial_in';

export type CameraPresetId = 'free' | 'equatorial' | 'polar' | 'orbital_normal' | 'chase';

export interface OrbitSnapshot {
  readonly id: string;
  readonly label: string;
  readonly state: StateVector;
  readonly physicsModelId: PhysicsModelId;
  readonly color?: string;
  readonly renderMovingTarget?: boolean;
}

export interface OverlayVisibilityConfig {
  readonly equatorialPlane: boolean;
  readonly orbitalPlane: boolean;
  readonly vernalEquinox: boolean;
  readonly lineOfNodes: boolean;
  readonly lineOfApsides: boolean;
  readonly angleArcs: boolean;
  readonly vectorsRV: boolean;
  readonly vectorsHE: boolean;
  readonly labels: boolean;
  readonly soiSpheres: boolean;
  readonly lagrangePoints: boolean;
  readonly earthShadow: boolean;
}

export interface StructuredAppError {
  readonly id: string;
  readonly errorClass: ErrorClass;
  readonly code: string;
  readonly message: string;
  readonly timestampMs: number;
}

export interface SimulationDocument {
  readonly schemaVersion: 1;
  readonly meta: {
    readonly id: string;
    readonly title: string;
    readonly instructions?: string;
    readonly mode: 'basic' | 'advanced';
    readonly locks: readonly LockKey[];
    readonly activeLessonId?: string;
  };
  readonly scenarioEpochSec: number; // Immutable T=0 MET display anchor
  readonly bodySystemId: BodySystemId;
  readonly primaryBodyId: BodyId;
  readonly physicsModelId: PhysicsModelId;
  readonly dragConfig?: DragConfig;
  readonly initialState: StateVector; // Invariant: all maneuverLedger nodes have burnEpochSec >= initialState.epochSec
  readonly tleRecord?: {
    readonly name: string;
    readonly line1: string;
    readonly line2: string;
  };
  readonly maneuverLedger: readonly ManeuverNode[];
  readonly pinnedGhosts: readonly OrbitSnapshot[];
  readonly targetGhost?: OrbitSnapshot;
  readonly rendezvousTargets?: readonly OrbitSnapshot[];
  readonly editorNominalAngles: NominalAngles;
}

export interface UiSpotlightTarget {
  readonly testId: string;
  readonly label?: string;
  readonly requireLeftTab?: 'coe' | 'maneuvers';
  readonly requireRightTab?: 'intuition' | 'math';
  readonly openBottomTab?: 'ground_track' | 'relative_motion';
}

export interface RuntimeViewportState {
  simTimeSec: number;
  isPlaying: boolean;
  timeWarp: number; // signed multiplier (negative = reverse time)
  selectedNodeId: string | null;
  hoveredElement: CoeHighlightKey | null;
  activeElement: CoeHighlightKey | null;
  activeBurnAxis: BurnAxisKey | null;
  editingBaselineGhost: OrbitSnapshot | null;
  numericalSegmentCache: TrajectorySegment | null;
  numericalCacheKey: string | null;
  isWorkerPropagating: boolean;
  theme: 'dark' | 'light';
  presentationMode: boolean;
  cameraFrame: 'inertial' | 'corotating';
  cameraPreset: CameraPresetId;
  cameraPresetNonce: number;
  focusBodyId: BodyId;
  activeStationId: string | null;
  activeTargetId: string | null;
  rendezvousLookaheadOrbits: number;
  proxViewMode: boolean;
  overlays: OverlayVisibilityConfig;
  activeDrawer: 'none' | 'lessons' | 'educator' | 'presets' | 'share' | 'about';
  leftDockTab: 'coe' | 'maneuvers';
  rightDockTab: 'intuition' | 'math';
  groundTrackOpen: boolean;
  bottomDrawerTab: 'ground_track' | 'relative_motion';
  groundTrackHeightPx: number;
  groundTrackFutureOrbits: number;
  uiTourStepIndex: number | null;
  activeUiSpotlight: (UiSpotlightTarget & { readonly nonce: number }) | null;
  nuClampedNotice: boolean;
  errors: readonly StructuredAppError[];
}

export interface DerivedSimulationView {
  readonly currentState: StateVector;
  readonly activeBodyId: BodyId;
  readonly elements: OrbitalElements;
  readonly activeSegmentIndex: number;
  readonly activeSegment: TrajectorySegment;
  readonly segments: readonly TrajectorySegment[];
  readonly evaluatedNodes: readonly EvaluatedManeuverNode[];
  readonly totalDvMps: number;
  readonly soiEvents: readonly TrajectoryEvent[];
  readonly flybys: readonly FlybyAnalytics[];
  readonly baselineGhostSegment: TrajectorySegment | null;
  readonly pinnedGhostSegments: readonly { snapshot: OrbitSnapshot; segment: TrajectorySegment }[];
  readonly targetGhostSegment: TrajectorySegment | null;
  readonly targetCurrentState: StateVector | null;
  readonly closestApproach: ClosestApproachResult | null;
  readonly rendezvousTargetsView: readonly {
    readonly snapshot: OrbitSnapshot;
    readonly segment: TrajectorySegment;
    readonly currentState: StateVector;
    readonly isActive: boolean;
  }[];
  readonly rendezvous: RendezvousAnalysis | null;
  readonly isImpactedNow: boolean;
  readonly hasFutureImpact: boolean;
  readonly isTleStale: boolean;
  readonly j2Rates: {
    readonly raanDotDegPerDay: number;
    readonly argpDotDegPerDay: number;
  } | null;
  readonly cr3bpDiagnostics: Cr3bpDiagnostics | null;
  readonly dragDiagnostics: DragDiagnostics | null;
  readonly eclipse: EclipseAnalysis | null;
  readonly stationTracking: StationTrackingSummary | null;
}

export type QuickNodeMarker = 'now' | 'periapsis' | 'apoapsis' | 'asc_node' | 'desc_node';

export type SimulationCommand =
  | { type: 'EDIT_COE'; field: EditableCoeField; value: number }
  | { type: 'ADD_MANEUVER_NODE'; burnEpochSec: number; dvVnb?: Vec3; label?: string }
  | { type: 'ADD_MANEUVER_AT_MARKER'; marker: QuickNodeMarker }
  | { type: 'UPDATE_MANEUVER_NODE'; id: string; dvVnb?: Vec3; burnEpochSec?: number; label?: string }
  | { type: 'STEP_MANEUVER_ORBIT'; id: string; deltaOrbits: 1 | -1 }
  | { type: 'DELETE_MANEUVER_NODE'; id: string }
  | {
      type: 'APPLY_CW_TWO_BURN';
      burn1EpochSec: number;
      burn1DvVnb: Vec3;
      burn2EpochSec: number;
      burn2DvVnb: Vec3;
      targetLabel: string;
    }
  | { type: 'BAKE_EXECUTED_BURNS' }
  | { type: 'PIN_GHOST'; label?: string }
  | { type: 'CLEAR_GHOSTS' }
  | { type: 'REMOVE_GHOST'; id: string }
  | {
      type: 'ADD_RENDEZVOUS_TARGET';
      label: string;
      altitudeKm: number;
      phaseOffsetDeg: number;
      color?: string;
    }
  | { type: 'REMOVE_RENDEZVOUS_TARGET'; id: string }
  | { type: 'CLEAR_RENDEZVOUS_TARGETS' }
  | { type: 'RESET_SCENARIO' }
  | { type: 'EXIT_LESSON' }
  | {
      type: 'UPDATE_SCENARIO_META';
      title?: string;
      instructions?: string;
      locks?: readonly LockKey[];
      targetGhost?: OrbitSnapshot | null;
    }
  | { type: 'SET_MODE'; mode: 'basic' | 'advanced' }
  | { type: 'SWITCH_BODY_SYSTEM'; bodySystemId: BodySystemId }
  | { type: 'SWITCH_PHYSICS_MODEL'; modelId: PhysicsModelId }
  | { type: 'SET_DRAG_CONFIG'; dragConfig: DragConfig }
  | { type: 'IMPORT_TLE'; tleText: string }
  | { type: 'CONVERT_SGP4_TO_SANDBOX'; targetModel?: 'keplerian' | 'j2_rk45' }
  | { type: 'SET_LOCKS'; locks: readonly LockKey[] }
  | { type: 'LOAD_DOCUMENT'; doc: SimulationDocument; resetTime?: boolean };
