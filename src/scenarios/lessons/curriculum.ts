import type { BodyId, CelestialBody } from '../../physics/types';
import type {
  CameraPresetId,
  DerivedSimulationView,
  SimulationDocument,
  UiSpotlightTarget,
} from '../../state/types';

export type LessonTrackId =
  | 'fundamentals'
  | 'maneuvers'
  | 'mission_ops'
  | 'rpo'
  | 'lunar_deep_space';

export interface LessonTrackMeta {
  readonly id: LessonTrackId;
  readonly label: string;
  readonly shortLabel: string;
}

export const LESSON_TRACKS: readonly LessonTrackMeta[] = [
  { id: 'fundamentals', label: 'Orbital Fundamentals', shortLabel: 'Fundamentals' },
  { id: 'maneuvers', label: 'Maneuver Mastery', shortLabel: 'Maneuvers' },
  { id: 'mission_ops', label: 'Mission Operations', shortLabel: 'Mission Ops' },
  { id: 'rpo', label: 'Rendezvous & Prox Ops', shortLabel: 'RPO' },
  { id: 'lunar_deep_space', label: 'Lunar & Deep Space', shortLabel: 'Lunar & Deep' },
];

export type LessonStep =
  | string
  | {
      readonly text: string;
      readonly uiTarget?: UiSpotlightTarget;
    };

export function getLessonStepText(step: LessonStep): string {
  return typeof step === 'string' ? step : step.text;
}

export function getLessonStepTarget(step: LessonStep): UiSpotlightTarget | undefined {
  return typeof step === 'string' ? undefined : step.uiTarget;
}
import { CELESTIAL_BODIES, DEG_TO_RAD, RAD_TO_DEG } from '../../physics/constants/bodies';
import { elementsToStateVector } from '../../physics/kepler/coe';
import { propagateUniversal } from '../../physics/kepler/universal';
import { applyImpulsiveBurn } from '../../physics/frames/vnb';
import {
  buildApollo8FreeReturnMission,
  buildApolloTeiReturnMission,
  buildTargetedFlybyInitialState,
} from '../../physics/ephemeris/encounters';
import { evaluateStationTracking } from '../../physics/ops/groundStations';
import { buildApollo11LorMission } from '../../physics/rendezvous/analysis';

export interface LessonCriterion {
  readonly id: string;
  readonly label: string;
  readonly targetText: string;
  readonly currentText: string;
  readonly passed: boolean;
}

export interface LessonEvaluation {
  readonly criteria: readonly LessonCriterion[];
  readonly allPassed: boolean;
}

export interface LessonDefinition {
  readonly id: string;
  readonly number: number;
  readonly track: LessonTrackId;
  readonly title: string;
  readonly difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  readonly summary: string;
  readonly steps: readonly LessonStep[];
  readonly hints: readonly string[];
  /** Applied on lesson launch; NEVER overrides accessibility/theme preferences (Round-2 Fix #5) */
  readonly workspaceDefaults: {
    readonly groundTrackOpen?: boolean;
    readonly openRelativePlot?: boolean;
    readonly openProx3D?: boolean;
    readonly overlayPreset?: 'full' | 'minimal';
    readonly earthShadow?: boolean;
    readonly activeStationId?: string | null;
    readonly focusBodyId?: BodyId;
    readonly cameraPreset?: CameraPresetId;
    readonly recommendedTimeWarp?: number;
    readonly selectFirstNode?: boolean;
  };
  createDocument(): SimulationDocument;
  evaluate(view: DerivedSimulationView, doc: SimulationDocument, body: CelestialBody): LessonEvaluation;
}

const EARTH = CELESTIAL_BODIES.earth;

function angleDiffDeg(aDeg: number, bDeg: number): number {
  const d = Math.abs((((aDeg - bDeg) % 360) + 540) % 360 - 180);
  return d;
}

function getFinalElements(view: DerivedSimulationView) {
  return view.segments[view.segments.length - 1]!.elements;
}

export const GUIDED_LESSONS: readonly LessonDefinition[] = [
  // Lesson 1: Shape & Size (a & e)
  {
    id: 'lesson-1-shape-size',
    number: 1,
    track: 'fundamentals',
    title: 'Shape & Size (a and e)',
    difficulty: 'Beginner',
    summary: 'Stretch a circular orbit into a target ellipse and observe Kepler’s 2nd Law.',
    steps: [
      {
        text: 'Adjust Semi-Major Axis (a) to 14,000 km to match the violet target orbit’s size.',
        uiTarget: { testId: 'slider-coe-a', label: 'Semi-Major Axis (a)', requireLeftTab: 'coe' },
      },
      {
        text: 'Increase Eccentricity (e) to 0.40 so your Periapsis and Apoapsis align with the target.',
        uiTarget: { testId: 'slider-coe-e', label: 'Eccentricity (e)', requireLeftTab: 'coe' },
      },
      {
        text: 'Press Space to watch speed surge near Periapsis and slow near Apoapsis!',
        uiTarget: { testId: 'playback-bar', label: 'Play / Time Warp' },
      },
    ],
    hints: [
      'Hover over the "a" and "e" sliders to see how they spotlight the Line of Apsides.',
      'Target is a = 14,000 km (±300 km) and e = 0.40 (±0.03).',
    ],
    workspaceDefaults: { groundTrackOpen: false, overlayPreset: 'full', cameraPreset: 'orbital_normal' },
    createDocument() {
      const initialState = elementsToStateVector(
        { semiMajorAxis: 10_000_000, eccentricity: 0.0, inclination: 15 * DEG_TO_RAD, raan: 0, argPeriapsis: 0, trueAnomaly: 0.4 },
        EARTH.mu,
        0,
        'earth'
      );
      const targetState = elementsToStateVector(
        { semiMajorAxis: 14_000_000, eccentricity: 0.4, inclination: 15 * DEG_TO_RAD, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-1-shape-size',
          title: 'Lesson 1: Shape & Size (a and e)',
          instructions: 'Match the violet target ellipse by tuning only Semi-Major Axis (a) and Eccentricity (e).',
          mode: 'basic',
          locks: ['coe.i', 'coe.raan', 'coe.argp', 'maneuvers.all'],
          activeLessonId: 'lesson-1-shape-size',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState,
        maneuverLedger: [],
        pinnedGhosts: [],
        targetGhost: { id: 'l1-target', label: 'Target Ellipse', state: targetState, physicsModelId: 'keplerian' },
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view, _doc, body) {
      const coe = view.elements;
      const aKm = coe.semiMajorAxis / 1000;
      const peAltKm = (coe.periapsisRadius - body.radius) / 1000;
      const criteria: LessonCriterion[] = [
        {
          id: 'a',
          label: 'Semi-Major Axis (a)',
          targetText: '14,000 ± 300 km',
          currentText: `${Math.round(aKm).toLocaleString()} km`,
          passed: Math.abs(aKm - 14000) <= 300,
        },
        {
          id: 'e',
          label: 'Eccentricity (e)',
          targetText: '0.40 ± 0.03',
          currentText: coe.eccentricity.toFixed(3),
          passed: Math.abs(coe.eccentricity - 0.4) <= 0.03,
        },
        {
          id: 'safe',
          label: 'Clears Earth’s Surface',
          targetText: 'Pe Alt > 0 km',
          currentText: `${Math.round(peAltKm)} km`,
          passed: peAltKm > 0,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 2: Orientation in 3D (i, Ω, ω)
  {
    id: 'lesson-2-orientation-3d',
    number: 2,
    track: 'fundamentals',
    title: 'Tilting & Twisting in 3D (i, Ω, ω)',
    difficulty: 'Beginner',
    summary: 'Master the 3 Euler angles that orient any orbital plane in 3D space.',
    steps: [
      {
        text: 'Raise Inclination (i) from 0° to 45° to tilt the orbit out of the equatorial plane.',
        uiTarget: { testId: 'slider-coe-i', label: 'Inclination (i)', requireLeftTab: 'coe' },
      },
      {
        text: 'Swivel RAAN (Ω) to 90° to rotate the Ascending Node around Earth’s spin axis.',
        uiTarget: { testId: 'slider-coe-raan', label: 'Asc. Node / RAAN (Ω)', requireLeftTab: 'coe' },
      },
      {
        text: 'Spin Argument of Periapsis (ω) to 60° so Periapsis matches the violet target orbit.',
        uiTarget: { testId: 'slider-coe-argp', label: 'Arg. of Periapsis (ω)', requireLeftTab: 'coe' },
      },
    ],
    hints: [
      'Tilt i > 0° first! When i = 0°, the orbit is equatorial and Ω cannot twist it in 3D.',
      'Target: i = 45° (±3°), Ω = 90° (±8°), ω = 60° (±8°).',
    ],
    workspaceDefaults: { groundTrackOpen: false, overlayPreset: 'full', cameraPreset: 'free' },
    createDocument() {
      const initialState = elementsToStateVector(
        { semiMajorAxis: 13_000_000, eccentricity: 0.35, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0.5 },
        EARTH.mu,
        0,
        'earth'
      );
      const targetState = elementsToStateVector(
        {
          semiMajorAxis: 13_000_000,
          eccentricity: 0.35,
          inclination: 45 * DEG_TO_RAD,
          raan: 90 * DEG_TO_RAD,
          argPeriapsis: 60 * DEG_TO_RAD,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-2-orientation-3d',
          title: 'Lesson 2: Orientation in 3D (i, Ω, ω)',
          instructions: 'Orient the equatorial ellipse to match the violet 3D target orbit using i, Ω, and ω.',
          mode: 'basic',
          locks: ['coe.a', 'coe.e', 'maneuvers.all'],
          activeLessonId: 'lesson-2-orientation-3d',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState,
        maneuverLedger: [],
        pinnedGhosts: [],
        targetGhost: { id: 'l2-target', label: 'Target 3D Orbit', state: targetState, physicsModelId: 'keplerian' },
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const coe = view.elements;
      const iDeg = coe.inclination * RAD_TO_DEG;
      const raanDeg = coe.raan * RAD_TO_DEG;
      const argpDeg = coe.argPeriapsis * RAD_TO_DEG;
      const criteria: LessonCriterion[] = [
        {
          id: 'i',
          label: 'Inclination (i)',
          targetText: '45° ± 3°',
          currentText: `${iDeg.toFixed(1)}°`,
          passed: Math.abs(iDeg - 45) <= 3,
        },
        {
          id: 'raan',
          label: 'RAAN (Ω)',
          targetText: '90° ± 8°',
          currentText: `${raanDeg.toFixed(1)}°`,
          passed: !coe.degenerate.isEquatorial && angleDiffDeg(raanDeg, 90) <= 8,
        },
        {
          id: 'argp',
          label: 'Arg. of Periapsis (ω)',
          targetText: '60° ± 8°',
          currentText: `${argpDeg.toFixed(1)}°`,
          passed: angleDiffDeg(argpDeg, 60) <= 8,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 3: Your First Burn — Circularization
  {
    id: 'lesson-3-circularize',
    number: 3,
    track: 'fundamentals',
    title: 'Your First Burn: Circularize!',
    difficulty: 'Beginner',
    summary: 'Use a KSP-style Prograde maneuver node at Apoapsis to turn an ellipse into a circle.',
    steps: [
      {
        text: 'Direct COE sliders are locked—switch to the Maneuvers tab and click "+ Ap" to place a burn at Apoapsis.',
        uiTarget: { testId: 'add-node-apoapsis', label: '+ Ap Burn Button', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Drag the green Prograde handle (or Prograde slider) outward until Periapsis rises to match Apoapsis (6,000 km).',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde Δv Slider', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Keep Eccentricity below 0.02 and Δv within 1,400 m/s.',
        uiTarget: { testId: 'total-dv-readout', label: 'Total Δv Budget', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'Remember: burning Prograde raises the OPPOSITE side of your orbit!',
      'At Ap (6,000 km alt), a Prograde burn of ~970 m/s raises Pe from 500 km to 6,000 km.',
    ],
    workspaceDefaults: { groundTrackOpen: false, overlayPreset: 'minimal', cameraPreset: 'polar' },
    createDocument() {
      const rp = EARTH.radius + 500_000;
      const ra = EARTH.radius + 6_000_000;
      const a = 0.5 * (rp + ra);
      const e = (ra - rp) / (ra + rp);
      const initialState = elementsToStateVector(
        { semiMajorAxis: a, eccentricity: e, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0.6 },
        EARTH.mu,
        0,
        'earth'
      );
      const targetState = elementsToStateVector(
        { semiMajorAxis: ra, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-3-circularize',
          title: 'Lesson 3: Circularize at Apoapsis',
          instructions: 'Plan a Prograde burn at Apoapsis to circularize your orbit at 6,000 km altitude.',
          mode: 'basic',
          locks: ['coe.all'],
          activeLessonId: 'lesson-3-circularize',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState,
        maneuverLedger: [],
        pinnedGhosts: [],
        targetGhost: { id: 'l3-target', label: '6,000 km Circular', state: targetState, physicsModelId: 'keplerian' },
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view, _doc, body) {
      const finalCoe = getFinalElements(view);
      const peAltKm = (finalCoe.periapsisRadius - body.radius) / 1000;
      const criteria: LessonCriterion[] = [
        {
          id: 'ecc',
          label: 'Final Eccentricity (e)',
          targetText: '< 0.020',
          currentText: finalCoe.eccentricity.toFixed(3),
          passed: finalCoe.eccentricity < 0.02,
        },
        {
          id: 'pe',
          label: 'Final Periapsis Alt',
          targetText: '6,000 ± 250 km',
          currentText: `${Math.round(peAltKm).toLocaleString()} km`,
          passed: Math.abs(peAltKm - 6000) <= 250,
        },
        {
          id: 'dv',
          label: 'Total Δv Budget',
          targetText: '≤ 1,400 m/s',
          currentText: `${view.totalDvMps.toFixed(0)} m/s`,
          passed: view.totalDvMps > 0 && view.totalDvMps <= 1400,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 4: The Hohmann Transfer (LEO -> GEO)
  {
    id: 'lesson-4-hohmann',
    number: 4,
    track: 'maneuvers',
    title: 'The Hohmann Transfer (LEO → GEO)',
    difficulty: 'Intermediate',
    summary: 'Chain two sequential burns to transfer efficiently from 400 km LEO to 35,786 km Geostationary Orbit.',
    steps: [
      {
        text: 'Click "+ Now" in Maneuvers to add Burn #1 in LEO, and fire Prograde (~2,425 m/s) until transfer Apoapsis reaches 35,786 km.',
        uiTarget: { testId: 'add-node-now', label: '+ Now Burn Button', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Click "+ Ap" to chain Burn #2 at the transfer ellipse’s Apoapsis!',
        uiTarget: { testId: 'add-node-apoapsis', label: '+ Ap Burn Button', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Fire Prograde (~1,467 m/s) at Burn #2 until your final orbit circularizes on the violet GEO ring.',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde Δv Slider', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'Clicking "+ Ap" after Burn #1 automatically places Burn #2 at the post-burn transfer Apoapsis.',
      'Optimal Hohmann LEO (400 km) → GEO (35,786 km) takes ~2,426 m/s + ~1,467 m/s = ~3,893 m/s total.',
    ],
    workspaceDefaults: { groundTrackOpen: false, overlayPreset: 'minimal', cameraPreset: 'polar' },
    createDocument() {
      const rLeo = EARTH.radius + 400_000;
      const rGeo = EARTH.radius + 35_786_000;
      const initialState = elementsToStateVector(
        { semiMajorAxis: rLeo, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
        EARTH.mu,
        0,
        'earth'
      );
      const targetState = elementsToStateVector(
        { semiMajorAxis: rGeo, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-4-hohmann',
          title: 'Lesson 4: Hohmann Transfer (LEO → GEO)',
          instructions: 'Chain two Prograde burns to transfer from 400 km LEO to 35,786 km circular GEO within 4,150 m/s Δv.',
          mode: 'basic',
          locks: ['coe.all'],
          activeLessonId: 'lesson-4-hohmann',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState,
        maneuverLedger: [],
        pinnedGhosts: [],
        targetGhost: { id: 'l4-target', label: 'GEO (35,786 km)', state: targetState, physicsModelId: 'keplerian' },
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view, _doc, body) {
      const finalCoe = getFinalElements(view);
      const peAltKm = (finalCoe.periapsisRadius - body.radius) / 1000;
      const apAltKm =
        finalCoe.apoapsisRadius !== null ? (finalCoe.apoapsisRadius - body.radius) / 1000 : Number.POSITIVE_INFINITY;
      const criteria: LessonCriterion[] = [
        {
          id: 'ap',
          label: 'Final Apoapsis Alt',
          targetText: '35,786 ± 800 km',
          currentText: Number.isFinite(apAltKm) ? `${Math.round(apAltKm).toLocaleString()} km` : 'Escape',
          passed: Math.abs(apAltKm - 35786) <= 800,
        },
        {
          id: 'pe',
          label: 'Final Periapsis Alt',
          targetText: '35,786 ± 800 km',
          currentText: `${Math.round(peAltKm).toLocaleString()} km`,
          passed: Math.abs(peAltKm - 35786) <= 800,
        },
        {
          id: 'ecc',
          label: 'Circularized (e)',
          targetText: '< 0.030',
          currentText: finalCoe.eccentricity.toFixed(3),
          passed: finalCoe.eccentricity < 0.03,
        },
        {
          id: 'dv',
          label: 'Hohmann Δv Budget',
          targetText: '≤ 4,150 m/s',
          currentText: `${view.totalDvMps.toFixed(0)} m/s`,
          passed: view.totalDvMps > 0 && view.totalDvMps <= 4150,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 5: Plane Changes & Why Inclination Is Expensive
  {
    id: 'lesson-5-plane-change',
    number: 5,
    track: 'maneuvers',
    title: 'Why Plane Changes Are Expensive',
    difficulty: 'Intermediate',
    summary: 'Discover why tilting an orbit at Apoapsis costs a fraction of the fuel needed at Periapsis.',
    steps: [
      {
        text: 'First try placing a Normal burn at Periapsis ("+ Pe")—notice how huge the Δv is because speed is ~9.4 km/s!',
        uiTarget: { testId: 'add-node-periapsis', label: '+ Pe Burn Button', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Delete that burn, place a burn at Apoapsis ("+ Ap") where speed is lowest (~2.5 km/s).',
        uiTarget: { testId: 'add-node-apoapsis', label: '+ Ap Burn Button', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Use Normal (+ slight Retrograde to keep speed constant) to tilt to i = 25° ± 2° using ≤ 1,500 m/s Δv!',
        uiTarget: { testId: 'slider-mn-normal', label: 'Normal Δv Slider', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'Plane change cost is Δv = 2v·sin(Δi/2). At Ap, v is nearly 4× slower than at Pe!',
      'At Ap, Normal ≈ +1,050 m/s (with optional Retrograde ≈ −230 m/s) achieves i = 25° for ~1,080 m/s!',
    ],
    workspaceDefaults: { groundTrackOpen: false, overlayPreset: 'full', cameraPreset: 'equatorial' },
    createDocument() {
      const rp = EARTH.radius + 500_000;
      const ra = EARTH.radius + 20_000_000;
      const a = 0.5 * (rp + ra);
      const e = (ra - rp) / (ra + rp);
      const initialState = elementsToStateVector(
        { semiMajorAxis: a, eccentricity: e, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0.4 },
        EARTH.mu,
        0,
        'earth'
      );
      const targetState = elementsToStateVector(
        { semiMajorAxis: a, eccentricity: e, inclination: 25 * DEG_TO_RAD, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-5-plane-change',
          title: 'Lesson 5: Efficient Plane Change',
          instructions: 'Tilt your equatorial orbit to i = 25° using ≤ 1,500 m/s Δv (impossible at Periapsis, easy at Apoapsis!).',
          mode: 'basic',
          locks: ['coe.all'],
          activeLessonId: 'lesson-5-plane-change',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState,
        maneuverLedger: [],
        pinnedGhosts: [],
        targetGhost: { id: 'l5-target', label: '25° Inclined Target', state: targetState, physicsModelId: 'keplerian' },
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const finalCoe = getFinalElements(view);
      const iDeg = finalCoe.inclination * RAD_TO_DEG;
      const criteria: LessonCriterion[] = [
        {
          id: 'inc',
          label: 'Final Inclination (i)',
          targetText: '25° ± 2°',
          currentText: `${iDeg.toFixed(1)}°`,
          passed: Math.abs(iDeg - 25) <= 2,
        },
        {
          id: 'dv',
          label: 'Efficient Δv Budget',
          targetText: '≤ 1,500 m/s',
          currentText: `${view.totalDvMps.toFixed(0)} m/s`,
          passed: view.totalDvMps > 0 && view.totalDvMps <= 1500,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 6: Ground Tracks — Geostationary Orbit (GEO)
  {
    id: 'lesson-6-ground-track-geo',
    number: 6,
    track: 'mission_ops',
    title: 'Ground Tracks: Park Over One Longitude (GEO)',
    difficulty: 'Intermediate',
    summary: 'Watch the 2D Ground Track collapse from a sinusoidal wave into a figure-8 and finally a stationary dot!',
    steps: [
      {
        text: 'Notice the 2D Ground Track drawer opened below—your sinusoidal track drifts westward each orbit.',
        uiTarget: { testId: 'ground-track-panel', label: '2D Ground Track Map', openBottomTab: 'ground_track' },
      },
      {
        text: 'Set Semi-Major Axis (a) to 42,164 km so your orbital period matches Earth’s 23h 56m sidereal day (watch the wave become a figure-8!).',
        uiTarget: { testId: 'slider-coe-a', label: 'Semi-Major Axis (a)', requireLeftTab: 'coe' },
      },
      {
        text: 'Set Eccentricity (e) → 0 and Inclination (i) → 0° so the figure-8 collapses into a single stationary Geostationary dot!',
        uiTarget: { testId: 'slider-coe-i', label: 'Inclination (i)', requireLeftTab: 'coe' },
      },
    ],
    hints: [
      'Geostationary radius is a = (μ / ω_Earth²)^(1/3) ≈ 42,164 km.',
      'With a = 42,164 km and i > 0°, you get a Geosynchronous figure-8 analemma; zeroing i and e makes it Geostationary.',
    ],
    workspaceDefaults: { groundTrackOpen: true, overlayPreset: 'minimal', cameraPreset: 'free' },
    createDocument() {
      const initialState = elementsToStateVector(
        { semiMajorAxis: 18_000_000, eccentricity: 0.2, inclination: 35 * DEG_TO_RAD, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-6-ground-track-geo',
          title: 'Lesson 6: Geostationary Ground Track',
          instructions: 'Tune a, e, and i until your 2D Ground Track collapses into a stationary Geostationary point.',
          mode: 'basic',
          locks: ['maneuvers.all'],
          activeLessonId: 'lesson-6-ground-track-geo',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const coe = view.elements;
      const aKm = coe.semiMajorAxis / 1000;
      const iDeg = coe.inclination * RAD_TO_DEG;
      const criteria: LessonCriterion[] = [
        {
          id: 'a',
          label: 'Geosynchronous a',
          targetText: '42,164 ± 400 km',
          currentText: `${Math.round(aKm).toLocaleString()} km`,
          passed: Math.abs(aKm - 42164) <= 400,
        },
        {
          id: 'e',
          label: 'Circular (e)',
          targetText: '< 0.010',
          currentText: coe.eccentricity.toFixed(3),
          passed: coe.eccentricity < 0.01,
        },
        {
          id: 'i',
          label: 'Equatorial (i)',
          targetText: '< 1.5°',
          currentText: `${iDeg.toFixed(1)}°`,
          passed: iDeg < 1.5,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 7: Phasing & Orbital Rendezvous (Moving Target!)
  {
    id: 'lesson-7-rendezvous',
    number: 7,
    track: 'rpo',
    title: 'Phasing & Orbital Rendezvous',
    difficulty: 'Intermediate',
    summary: 'Slow down to speed up! Drop into a smaller, faster phasing orbit to catch a moving target spacecraft ahead of you.',
    steps: [
      {
        text: 'A violet moving target spacecraft is 30° ahead of you in the exact same 10,000 km circular orbit!',
        uiTarget: { testId: 'rendezvous-card', label: 'Rendezvous & Intercept Card', requireRightTab: 'intuition' },
      },
      {
        text: 'Add a burn ("+ Now") and fire RETROGRADE (around −185 m/s) to drop into a smaller, shorter-period phasing ellipse.',
        uiTarget: { testId: 'add-node-now', label: '+ Now Burn Button', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Watch the violet Target Closest Approach readout drop below 350 km as you catch up on the next pass!',
        uiTarget: { testId: 'rpo-ca-distance', label: 'Closest Approach Distance', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'Paradox of orbital mechanics: to catch something ahead of you in the same orbit, burn RETROGRADE to drop lower (shorter period = faster lap!).',
      'To close a 30° gap in 1 orbit, your phasing period should be 330/360 = 11/12 of the target’s period — about −185 m/s Retrograde!',
    ],
    workspaceDefaults: { groundTrackOpen: false, overlayPreset: 'minimal', cameraPreset: 'polar' },
    createDocument() {
      const rCirc = 10_000_000;
      const chaserState = elementsToStateVector(
        { semiMajorAxis: rCirc, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
        EARTH.mu,
        0,
        'earth'
      );
      const targetState = elementsToStateVector(
        { semiMajorAxis: rCirc, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 30 * DEG_TO_RAD },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-7-rendezvous',
          title: 'Lesson 7: Phasing & Orbital Rendezvous',
          instructions: 'Use a Retrograde phasing burn to drop your orbital period and achieve Closest Approach < 350 km with the moving target spacecraft.',
          mode: 'basic',
          locks: ['coe.all'],
          activeLessonId: 'lesson-7-rendezvous',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: chaserState,
        maneuverLedger: [],
        pinnedGhosts: [],
        targetGhost: {
          id: 'l7-moving-target',
          label: 'Target Spacecraft (+30°)',
          state: targetState,
          physicsModelId: 'keplerian',
          renderMovingTarget: true,
        },
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view, _doc, body) {
      const caKm = view.closestApproach ? view.closestApproach.distanceMeters / 1000 : Number.POSITIVE_INFINITY;
      const finalCoe = getFinalElements(view);
      const peAltKm = (finalCoe.periapsisRadius - body.radius) / 1000;
      const criteria: LessonCriterion[] = [
        {
          id: 'ca',
          label: 'Closest Approach to Target',
          targetText: '< 350 km',
          currentText: Number.isFinite(caKm) ? `${Math.round(caKm).toLocaleString()} km` : 'N/A',
          passed: caKm < 350,
        },
        {
          id: 'safe',
          label: 'Phasing Orbit Clears Earth',
          targetText: 'Pe Alt > 0 km',
          currentText: `${Math.round(peAltKm)} km`,
          passed: peAltKm > 0,
        },
        {
          id: 'burn',
          label: 'Phasing Maneuver Planned',
          targetText: '≥ 1 Burn Node',
          currentText: `${view.evaluatedNodes.length} node(s)`,
          passed: view.evaluatedNodes.length >= 1 && view.totalDvMps > 10,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 8 (Advanced): Sun-Synchronous Orbit (J2 Nodal Precession)
  {
    id: 'lesson-8-sso-j2',
    number: 8,
    track: 'mission_ops',
    title: 'Sun-Synchronous Orbit (J₂ Precession)',
    difficulty: 'Advanced',
    summary: 'Harness Earth’s equatorial bulge (J₂) to precess your orbital plane eastward by exactly +0.986°/day (360°/year).',
    steps: [
      {
        text: 'You are in a 700 km circular LEO under numerical J₂ RK45 gravity, starting prograde at i = 70° (notice Ω̇ is negative — drifting westward!).',
        uiTarget: { testId: 'j2-precession-card', label: 'J₂ Nodal Drift (Ω̇) Card', requireRightTab: 'intuition' },
      },
      {
        text: 'Slowly drag Inclination (i) past 90° (polar, where Ω̇ = 0°/day) into a retrograde tilt so J₂ pushes the Line of Nodes eastward.',
        uiTarget: { testId: 'slider-coe-i', label: 'Inclination (i) Slider', requireLeftTab: 'coe' },
      },
      {
        text: 'Fine-tune Inclination until Nodal Drift (Ω̇) matches Earth’s solar rate: +0.986 ± 0.060 °/day!',
        uiTarget: { testId: 'j2-precession-card', label: 'Target Ω̇ = +0.986 °/day', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'Because Ω̇ ∝ −cos(i), prograde orbits (i < 90°) drift westward (Ω̇ < 0), polar orbits (i = 90°) have zero drift, and retrograde orbits (i > 90°) drift eastward (Ω̇ > 0)!',
      'At 700 km altitude (a = 7,078 km), Earth’s exact Sun-Synchronous inclination is i ≈ 98.2°.',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 20_000,
    },
    createDocument() {
      const initialState = elementsToStateVector(
        {
          semiMajorAxis: EARTH.radius + 700_000,
          eccentricity: 0.001,
          inclination: 70 * DEG_TO_RAD,
          raan: 35 * DEG_TO_RAD,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-8-sso-j2',
          title: 'Lesson 8: Sun-Synchronous Orbit (J₂)',
          instructions:
            'Tune Inclination (i) under numerical J₂ gravity until your orbital plane precesses eastward at Earth’s Sun-Synchronous rate (+0.986°/day).',
          mode: 'advanced',
          locks: ['coe.e', 'coe.raan', 'coe.argp', 'maneuvers.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-8-sso-j2',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'j2_rk45',
        initialState,
        maneuverLedger: [],
        pinnedGhosts: [
          {
            id: 'l8-kepler-ref',
            label: 'Initial Orbit (70°)',
            state: initialState,
            physicsModelId: 'keplerian',
          },
        ],
        editorNominalAngles: { raan: 35 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
    evaluate(view, _doc, body) {
      const coe = view.elements;
      const iDeg = coe.inclination * RAD_TO_DEG;
      const peAltKm = (coe.periapsisRadius - body.radius) / 1000;
      const raanDot = view.j2Rates?.raanDotDegPerDay ?? 0;
      const criteria: LessonCriterion[] = [
        {
          id: 'retro',
          label: 'Retrograde Tilt (i > 90°)',
          targetText: '90° < i < 115°',
          currentText: `${iDeg.toFixed(2)}°`,
          passed: iDeg > 90 && iDeg < 115,
        },
        {
          id: 'omegaDot',
          label: 'Sun-Sync Nodal Drift (Ω̇)',
          targetText: '+0.986 ± 0.060 °/day',
          currentText: `${raanDot >= 0 ? '+' : ''}${raanDot.toFixed(3)} °/day`,
          passed: view.j2Rates !== null && Math.abs(raanDot - 0.9856) <= 0.06,
        },
        {
          id: 'safe',
          label: 'Safe LEO Altitude',
          targetText: 'Pe Alt ≥ 300 km',
          currentText: `${Math.round(peAltKm)} km`,
          passed: peAltKm >= 300,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 9 (Advanced): Lunar Gravity-Assist Flyby (Earth-Moon Patched Conics)
  {
    id: 'lesson-9-lunar-gravity-assist',
    number: 9,
    track: 'lunar_deep_space',
    title: 'Lunar Gravity-Assist Flyby (Patched Conics)',
    difficulty: 'Advanced',
    summary: 'Execute a precision mid-course correction burn to dive into the Moon’s SOI and harness a free lunar slingshot!',
    steps: [
      {
        text: 'A pre-placed Mid-Course Correction (MCC) node is waiting on your outbound leg—your current trajectory misses the Moon’s SOI.',
        uiTarget: { testId: 'tab-maneuvers', label: 'Maneuvers Tab', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Open the Maneuvers tab (or drag the green Prograde handle in 3D) and adjust Prograde Δv until an emerald Moon SOI encounter appears!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde Δv Slider', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Steer the flyby to a clean periapsis (500–8,000 km alt above Moon) with Turning Angle δ ≥ 40° using ≤ 200 m/s Δv.',
        uiTarget: { testId: 'patched-conics-card', label: 'Patched Conics Flyby Card', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'Because this burn happens days before arrival, a tiny ~50–150 m/s Prograde adjustment shifts your lunar arrival by tens of thousands of kilometers!',
      'Try Prograde ≈ +110 m/s on the MCC node—then click "Inspect Flyby" on the right panel to zoom straight into the Moon’s SOI!',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 20_000,
      selectFirstNode: true,
    },
    createDocument() {
      // Exact backward-constructed optimal lunar flyby, then perturbed by -110 m/s Prograde at MCC epoch!
      const optimalStart = buildTargetedFlybyInitialState({
        systemId: 'earth_moon',
        targetBodyId: 'moon',
        periapsisEpochSec: 4.5 * 86_400,
        periapsisAltitudeMeters: 4_500_000,
        vInfinityMps: 1_050,
        trailingSide: -1,
        leadTimeSec: 3.5 * 86_400,
      });
      const mccEpoch = optimalStart.epochSec + 1.0 * 86_400;
      const stateAtMccOptimal = propagateUniversal(
        optimalStart,
        mccEpoch - optimalStart.epochSec,
        EARTH.mu
      );
      const stateAtMccOffCourse = applyImpulsiveBurn(stateAtMccOptimal, [-110, 0, 0]);
      const offCourseStart = propagateUniversal(
        stateAtMccOffCourse,
        optimalStart.epochSec - mccEpoch,
        EARTH.mu
      );

      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-9-lunar-gravity-assist',
          title: 'Lesson 9: Lunar Gravity-Assist Flyby',
          instructions:
            'Tune the Mid-Course Correction (MCC) burn to enter the Moon’s SOI and achieve a hyperbolic turning angle δ ≥ 40° without crashing!',
          mode: 'advanced',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-9-lunar-gravity-assist',
        },
        scenarioEpochSec: offCourseStart.epochSec,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: offCourseStart,
        maneuverLedger: [
          {
            id: 'l9-mcc-node',
            burnEpochSec: mccEpoch,
            dvVnb: [0, 0, 0],
            label: 'Lunar MCC',
          },
        ],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const moonFlyby = view.flybys.find((f) => f.bodyId === 'moon') ?? null;
      const peAltKm = moonFlyby ? moonFlyby.periapsisAltKm : Number.NaN;
      const turnDeg = moonFlyby ? moonFlyby.turningAngleDeg : 0;
      const criteria: LessonCriterion[] = [
        {
          id: 'soi',
          label: 'Intercept Moon SOI',
          targetText: 'Moon Flyby Detected',
          currentText: moonFlyby ? 'Moon SOI Intercepted' : 'No Moon Encounter',
          passed: moonFlyby !== null,
        },
        {
          id: 'pe',
          label: 'Safe Lunar Flyby Altitude',
          targetText: '500 – 8,000 km',
          currentText: Number.isFinite(peAltKm) ? `${Math.round(peAltKm).toLocaleString()} km` : '—',
          passed: moonFlyby !== null && peAltKm >= 500 && peAltKm <= 8000 && !view.hasFutureImpact,
        },
        {
          id: 'turn',
          label: 'Hyperbolic Turning Angle (δ)',
          targetText: '≥ 40.0°',
          currentText: `${turnDeg.toFixed(1)}°`,
          passed: turnDeg >= 40,
        },
        {
          id: 'dv',
          label: 'MCC Fuel Budget',
          targetText: '≤ 200 m/s',
          currentText: `${view.totalDvMps.toFixed(0)} m/s`,
          passed: view.totalDvMps > 5 && view.totalDvMps <= 200,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 10 (Advanced): Interplanetary Trajectory Correction (Solar System Ecliptic J2000)
  {
    id: 'lesson-10-mars-slingshot',
    number: 10,
    track: 'lunar_deep_space',
    title: 'Interplanetary Slingshot (Earth → Mars)',
    difficulty: 'Advanced',
    summary: 'Spend a tiny deep-space correction burn weeks ahead of arrival to harvest > 2 km/s of free gravity-assist Δv at Mars!',
    steps: [
      {
        text: 'You are cruising in Heliocentric Ecliptic J2000 space toward Mars, but a small trajectory error causes you to miss Mars’s SOI.',
        uiTarget: { testId: 'focus-body-bar', label: 'Solar System Body Focus' },
      },
      {
        text: 'Select the pre-placed Deep Space Maneuver (DSM) node and dial in Prograde Δv (≤ 150 m/s) to aim straight into Mars’s SOI!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde Δv Slider', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Achieve a safe Mars hyperbolic flyby (500–12,000 km alt) delivering Gravity Assist Δv ≥ 1.80 km/s—over 20× the fuel you spent!',
        uiTarget: { testId: 'patched-conics-card', label: 'Mars Gravity Assist Card', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'Interplanetary leverage: a tiny ~75 m/s burn 100 days before arrival shifts your Mars flyby by millions of kilometers!',
      'Dial Prograde ≈ +75 m/s on the Mars DSM node, then click "Inspect Flyby" to watch Mars’s 25.2° tilted globe bend your path!',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 500_000,
      selectFirstNode: true,
    },
    createDocument() {
      const sun = CELESTIAL_BODIES.sun;
      const optimalStart = buildTargetedFlybyInitialState({
        systemId: 'solar_system',
        targetBodyId: 'mars',
        periapsisEpochSec: 210 * 86_400,
        periapsisAltitudeMeters: 4_000_000,
        vInfinityMps: 3_200,
        trailingSide: -1,
        leadTimeSec: 180 * 86_400,
      });
      const dsmEpoch = optimalStart.epochSec + 80 * 86_400;
      const stateAtDsmOptimal = propagateUniversal(
        optimalStart,
        dsmEpoch - optimalStart.epochSec,
        sun.mu
      );
      const stateAtDsmOffCourse = applyImpulsiveBurn(stateAtDsmOptimal, [-75, 0, 0]);
      const offCourseStart = propagateUniversal(
        stateAtDsmOffCourse,
        optimalStart.epochSec - dsmEpoch,
        sun.mu
      );

      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-10-mars-slingshot',
          title: 'Lesson 10: Interplanetary Mars Slingshot',
          instructions:
            'Use the Deep Space Maneuver (DSM) burn (≤ 150 m/s) to intercept Mars’s SOI and harvest ≥ 1.80 km/s of free gravity-assist Δv!',
          mode: 'advanced',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-10-mars-slingshot',
        },
        scenarioEpochSec: offCourseStart.epochSec,
        bodySystemId: 'solar_system',
        primaryBodyId: 'sun',
        physicsModelId: 'patched_conics',
        initialState: offCourseStart,
        maneuverLedger: [
          {
            id: 'l10-dsm-node',
            burnEpochSec: dsmEpoch,
            dvVnb: [0, 0, 0],
            label: 'Mars DSM',
          },
        ],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const marsFlyby = view.flybys.find((f) => f.bodyId === 'mars') ?? null;
      const peAltKm = marsFlyby ? marsFlyby.periapsisAltKm : Number.NaN;
      const assistKms =
        marsFlyby && marsFlyby.deltaVAssistMps !== null ? marsFlyby.deltaVAssistMps / 1000 : 0;
      const criteria: LessonCriterion[] = [
        {
          id: 'soi',
          label: 'Intercept Mars SOI',
          targetText: 'Mars Flyby Detected',
          currentText: marsFlyby ? 'Mars SOI Intercepted' : 'No Mars Encounter',
          passed: marsFlyby !== null,
        },
        {
          id: 'pe',
          label: 'Safe Mars Flyby Altitude',
          targetText: '500 – 12,000 km',
          currentText: Number.isFinite(peAltKm) ? `${Math.round(peAltKm).toLocaleString()} km` : '—',
          passed: marsFlyby !== null && peAltKm >= 500 && peAltKm <= 12000 && !view.hasFutureImpact,
        },
        {
          id: 'assist',
          label: 'Free Gravity-Assist Δv',
          targetText: '≥ 1.80 km/s',
          currentText: `${assistKms.toFixed(2)} km/s`,
          passed: assistKms >= 1.8,
        },
        {
          id: 'dv',
          label: 'DSM Fuel Budget',
          targetText: '≤ 150 m/s',
          currentText: `${view.totalDvMps.toFixed(0)} m/s`,
          passed: view.totalDvMps > 5 && view.totalDvMps <= 150,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 11 (Advanced): Lagrange Points & L4/L5 Trojan Stability (Idealized CR3BP)
  {
    id: 'lesson-11-lagrange-stability',
    number: 11,
    track: 'lunar_deep_space',
    title: 'Lagrange Points & L₄ Trojan Stability (CR3BP)',
    difficulty: 'Advanced',
    summary: 'Discover why the triangular Lagrange points L₄ & L₅ (60° ahead/behind the Moon) form natural gravitational sanctuaries!',
    steps: [
      {
        text: 'You are in the Idealized Earth–Moon CR3BP Co-Rotating Frame at lunar orbital radius (384,400 km), starting just 20° ahead of the Moon—notice how the Moon’s gravity violently scatters your path!',
        uiTarget: { testId: 'frame-toggle-bar', label: 'Co-Rotating / Inertial Frame' },
      },
      {
        text: 'Drag True Anomaly (ν) forward along the Moon’s orbit toward the green L₄ equilateral triangle marker (60° ahead of the Moon).',
        uiTarget: { testId: 'slider-coe-nu', label: 'True Anomaly (ν) Slider', requireLeftTab: 'coe' },
      },
      {
        text: 'Park inside the L₄ (or L₅ at 300°) Trojan equilibrium zone until your distance to L₄/L₅ drops below 35,000 km and your trajectory calms into a stable tadpole libration!',
        uiTarget: { testId: 'cr3bp-jacobi-card', label: 'CR3BP Jacobi & Lagrange Card', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'The equilateral Lagrange points L₄ and L₅ sit exactly 60° ahead (ν = 60°) and 60° behind (ν = 300°) the Moon at the Moon’s orbital radius!',
      'Set True Anomaly (ν) to 60.0° and press Space at 50k× warp to watch the spacecraft librate calmly around L₄ with conserved Jacobi constant C_J ≈ 3.00.',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'full',
      cameraPreset: 'polar',
      recommendedTimeWarp: 50_000,
    },
    createDocument() {
      const initialState = elementsToStateVector(
        {
          semiMajorAxis: 384_400_000,
          eccentricity: 0,
          inclination: 0,
          raan: 0,
          argPeriapsis: 0,
          trueAnomaly: 20 * DEG_TO_RAD,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-11-lagrange-stability',
          title: 'Lesson 11: L₄ / L₅ Trojan Stability (CR3BP)',
          instructions:
            'Slide True Anomaly (ν) to move your spacecraft out of lunar scattering into the stable L₄ (60°) or L₅ (300°) Trojan equilibrium zone!',
          mode: 'advanced',
          locks: ['coe.a', 'coe.e', 'coe.i', 'coe.raan', 'coe.argp', 'maneuvers.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-11-lagrange-stability',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_moon_cr3bp',
        primaryBodyId: 'earth',
        physicsModelId: 'nbody_rk45',
        initialState,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const diag = view.cr3bpDiagnostics;
      const nearTriangular =
        diag !== null && (diag.nearestLagrangeId === 'L₄' || diag.nearestLagrangeId === 'L₅');
      const distKm = diag ? diag.nearestLagrangeDistKm : Number.POSITIVE_INFINITY;
      const cj = diag ? diag.jacobiDimless : 0;

      const criteria: LessonCriterion[] = [
        {
          id: 'tri',
          label: 'Triangular Zone (L₄ or L₅)',
          targetText: 'Nearest L₄ / L₅',
          currentText: diag ? diag.nearestLagrangeId : '—',
          passed: nearTriangular,
        },
        {
          id: 'dist',
          label: 'Distance to L₄ / L₅',
          targetText: '< 35,000 km',
          currentText: Number.isFinite(distKm) ? `${Math.round(distKm).toLocaleString()} km` : '—',
          passed: nearTriangular && distKm < 35_000,
        },
        {
          id: 'cj',
          label: 'Stable Trojan Jacobi Constant (C_J)',
          targetText: '2.95 – 3.05',
          currentText: cj.toFixed(4),
          passed: cj >= 2.95 && cj <= 3.05 && !view.hasFutureImpact,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 12 (Advanced): Station-Keeping Against Atmospheric Drag (LEO)
  {
    id: 'lesson-12-leo-drag-reboost',
    number: 12,
    track: 'mission_ops',
    title: 'Station-Keeping Against Atmospheric Drag (LEO)',
    difficulty: 'Advanced',
    summary: 'Rescue a 225 km Very Low Earth Orbit satellite from imminent atmospheric re-entry by reboosting into a stable LEO altitude!',
    steps: [
      {
        text: 'Your spacecraft starts at 225 km altitude under numerical J₂ + US Standard Atmosphere 1976 drag—notice the red RE-ENTRY PREDICTED warning and >20 km/day orbital decay!',
        uiTarget: { testId: 'drag-decay-card', label: 'Atmospheric Drag & Decay Card', requireRightTab: 'intuition' },
      },
      {
        text: 'Drag Semi-Major Axis (a) upward to raise your satellite out of the dense lower thermosphere (try ≥ 400 km altitude, like the ISS at 420 km).',
        uiTarget: { testId: 'slider-coe-a', label: 'Semi-Major Axis (a) Slider', requireLeftTab: 'coe' },
      },
      {
        text: 'Watch atmospheric density ρ(h) plummet exponentially until Periapsis Alt ≥ 400 km, decay drops below 1.0 km/day, and the re-entry alert clears!',
        uiTarget: { testId: 'drag-status-badge', label: 'Drag Stability Status', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'Atmospheric density decays exponentially with altitude (ρ ∝ e^(−h/H)). Doubling altitude from 225 km to 450 km cuts drag by nearly 100×!',
      'Set Semi-Major Axis (a) to ≥ 6,800 km (≥ 422 km altitude) to stabilize your orbit.',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 2_000,
    },
    createDocument() {
      const initialState = elementsToStateVector(
        {
          semiMajorAxis: EARTH.radius + 225_000,
          eccentricity: 0.002,
          inclination: 51.6 * DEG_TO_RAD,
          raan: 25 * DEG_TO_RAD,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-12-leo-drag-reboost',
          title: 'Lesson 12: Station-Keeping Against Atmospheric Drag',
          instructions:
            'Reboost Semi-Major Axis (a) above 400 km altitude under J₂ + Atmospheric Drag until orbital decay drops below 1.0 km/day and re-entry is averted!',
          mode: 'advanced',
          locks: ['coe.e', 'coe.i', 'coe.raan', 'coe.argp', 'maneuvers.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-12-leo-drag-reboost',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'j2_rk45',
        dragConfig: { enabled: true, cdAreaOverMass: 0.06 },
        initialState,
        maneuverLedger: [],
        pinnedGhosts: [
          {
            id: 'l12-vleo-ref',
            label: 'Initial 225 km Decaying Orbit',
            state: initialState,
            physicsModelId: 'keplerian',
          },
        ],
        editorNominalAngles: { raan: 25 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
    evaluate(view, _doc, body) {
      const peAltKm = (view.elements.periapsisRadius - body.radius) / 1000;
      const decayKmDay = view.dragDiagnostics?.approxDecayKmPerDay ?? Number.POSITIVE_INFINITY;
      const reenter = view.dragDiagnostics?.willReenterInSegment ?? true;
      const criteria: LessonCriterion[] = [
        {
          id: 'alt',
          label: 'Safe Operational Altitude',
          targetText: 'Pe Alt ≥ 400 km',
          currentText: `${Math.round(peAltKm)} km`,
          passed: peAltKm >= 400,
        },
        {
          id: 'decay',
          label: 'Low Drag Decay Rate',
          targetText: '< 1.0 km/day',
          currentText: Number.isFinite(decayKmDay) ? `${decayKmDay.toFixed(2)} km/day` : '—',
          passed: decayKmDay < 1.0,
        },
        {
          id: 'stable',
          label: 'Re-Entry Averted',
          targetText: 'Stable Orbit',
          currentText: reenter ? 'RE-ENTRY PREDICTED' : 'STABLE',
          passed: !reenter && !view.hasFutureImpact,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 13 (Advanced): Apollo Trans-Earth Injection (TEI) Return
  {
    id: 'lesson-13-apollo-tei-home',
    number: 13,
    track: 'lunar_deep_space',
    title: 'Apollo Trans-Earth Injection: Fly Home from the Moon!',
    difficulty: 'Advanced',
    summary: 'Fire your Service Propulsion System behind the Moon in 111 km Low Lunar Orbit to escape lunar gravity and return safely to Earth!',
    steps: [
      {
        text: 'You are trapped in a circular 111 km Low Lunar Orbit inside the Moon’s Sphere of Influence, with a pre-placed "TEI Burn @ Far Side" node ready.',
        uiTarget: { testId: 'focus-body-bar', label: 'Earth / Moon Focus Switch' },
      },
      {
        text: 'Open the Maneuvers tab and dial Prograde Δv upward (~+850 to +1,000 m/s) to break free of the Moon’s gravity along the Moon’s trailing direction!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde Δv Slider', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Escape the Moon’s SOI into an Earth-return segment whose Earth Perigee drops below 4,000 km altitude while keeping total Δv ≤ 1,300 m/s.',
        uiTarget: { testId: 'patched-conics-card', label: 'Patched Conics SOI Card', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'To fall back toward Earth, you must exit the Moon’s SOI moving OPPOSITE the Moon’s orbital velocity around Earth—which happens naturally when you burn Prograde on the lunar far side!',
      'Try setting Prograde ≈ +920 m/s on the TEI Burn node, then click Focus → Earth in the top-left bar to admire your Earth-return corridor!',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 2_000,
      selectFirstNode: true,
    },
    createDocument() {
      const mission = buildApolloTeiReturnMission();
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-13-apollo-tei-home',
          title: 'Lesson 13: Apollo Trans-Earth Injection (TEI)',
          instructions:
            'Fire the pre-placed "TEI Burn @ Far Side" node Prograde (~+920 m/s, ≤ 1,300 m/s) to escape the Moon’s SOI and drop Earth return perigee below 4,000 km!',
          mode: 'advanced',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-13-apollo-tei-home',
        },
        scenarioEpochSec: mission.initialState.epochSec,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: mission.initialState,
        maneuverLedger: [
          {
            id: 'l13-tei-node',
            burnEpochSec: mission.teiEpochSec,
            dvVnb: [0, 0, 0],
            label: 'TEI Burn @ Far Side',
          },
        ],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const earthReturnSeg = view.segments.find((s) => s.bodyId === 'earth') ?? null;
      const earthPeAltKm = earthReturnSeg
        ? (earthReturnSeg.elements.periapsisRadius - EARTH.radius) / 1000
        : Number.POSITIVE_INFINITY;
      const criteria: LessonCriterion[] = [
        {
          id: 'escape',
          label: 'Escape Moon SOI → Earth',
          targetText: 'Earth Return Segment',
          currentText: earthReturnSeg ? 'Moon SOI Escaped!' : 'Trapped in LLO',
          passed: earthReturnSeg !== null,
        },
        {
          id: 'corridor',
          label: 'Earth Return Perigee Alt',
          targetText: '< 4,000 km',
          currentText: Number.isFinite(earthPeAltKm)
            ? `${Math.round(earthPeAltKm).toLocaleString()} km`
            : '—',
          passed: earthReturnSeg !== null && earthPeAltKm < 4_000,
        },
        {
          id: 'dv',
          label: 'TEI Fuel Budget',
          targetText: '≤ 1,300 m/s',
          currentText: `${Math.round(view.totalDvMps)} m/s`,
          passed: view.totalDvMps > 400 && view.totalDvMps <= 1_300,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 14 (Advanced): Artemis III — Dual-Lander LEO Rendezvous (Orion -> SpaceX Starship HLS)
  {
    id: 'lesson-14-artemis-3-rpo',
    number: 14,
    track: 'rpo',
    title: 'Artemis III: Orion → Starship HLS LEO Rendezvous',
    difficulty: 'Advanced',
    summary: 'Undock Orion from Blue Moon (440 km) and execute a 2-burn Hohmann descent & braking maneuver to dock with SpaceX Starship HLS (381 km) at 33° inclination!',
    steps: [
      {
        text: 'You are in Orion at 440 km LEO (i = 33°) just after undocking from Blue Moon. SpaceX Starship V3 HLS orbits 59 km lower at 381 km!',
        uiTarget: { testId: 'rendezvous-card', label: 'Rendezvous & Intercept Card', requireRightTab: 'intuition' },
      },
      {
        text: 'Open the Maneuvers tab: select the pre-placed "Phase 2 De-Boost" node and dial Retrograde (negative Prograde, ~−17 m/s) until Orion’s perigee touches Starship’s 381 km orbit and Closest Approach drops below 5 km!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde / Retrograde Slider', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Add a 2nd braking burn at Closest Approach ("+ Pe" or click the post-burn orbit) and fire Retrograde (~−17 m/s) to match Starship’s velocity (< 10 m/s) within a 120 m/s Δv budget!',
        uiTarget: { testId: 'add-node-periapsis', label: '+ Pe Braking Burn Button', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'Because Starship is 59 km LOWER than Orion, a 2-burn Hohmann descent uses two small Retrograde burns: Burn #1 (~−16.8 m/s at T+5m) drops your perigee to 381 km, and Burn #2 (~−16.9 m/s at 381 km perigee, ~46.4 min later) circularizes right onto Starship!',
      'Watch the Rendezvous & Intercept card on the right: once Closest Approach reads < 5 km after Burn #1, click "+ Pe" to drop your braking burn right at the 381 km intercept point!',
    ],
    workspaceDefaults: {
      openRelativePlot: true,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 100,
      selectFirstNode: true,
    },
    createDocument() {
      const incRad = 33.0 * DEG_TO_RAD;
      const raanRad = 25.0 * DEG_TO_RAD;
      const rOrion = EARTH.radius + 440_000;
      const rStarship = EARTH.radius + 381_000;
      const wOrion = Math.sqrt(EARTH.mu / (rOrion ** 3));
      const wStarship = Math.sqrt(EARTH.mu / (rStarship ** 3));

      const burn1Epoch = 300;
      const aTrans = 0.5 * (rOrion + rStarship);
      const tTrans = Math.PI * Math.sqrt((aTrans ** 3) / EARTH.mu);
      const burn2Epoch = burn1Epoch + tTrans;
      const nuArrival = wOrion * burn1Epoch + Math.PI;
      const starshipNu0 =
        (((nuArrival - wStarship * burn2Epoch) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

      const orionInitial = elementsToStateVector(
        {
          semiMajorAxis: rOrion,
          eccentricity: 0,
          inclination: incRad,
          raan: raanRad,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      const starshipInitial = elementsToStateVector(
        {
          semiMajorAxis: rStarship,
          eccentricity: 0,
          inclination: incRad,
          raan: raanRad,
          argPeriapsis: 0,
          trueAnomaly: starshipNu0,
        },
        EARTH.mu,
        0,
        'earth'
      );

      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-14-artemis-3-rpo',
          title: 'Lesson 14: Artemis III — Orion → Starship HLS Rendezvous',
          instructions:
            'Plan a 2-burn Retrograde Hohmann descent from 440 km down to SpaceX Starship HLS (381 km, i = 33°): intercept < 5.0 km, brake to v_rel < 10 m/s, total Δv ≤ 120 m/s!',
          mode: 'advanced',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-14-artemis-3-rpo',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: orionInitial,
        maneuverLedger: [
          {
            id: 'l14-deboost',
            burnEpochSec: burn1Epoch,
            dvVnb: [0, 0, 0],
            label: 'Phase 2 De-Boost',
          },
        ],
        pinnedGhosts: [],
        rendezvousTargets: [
          {
            id: 'l14-starship-hls',
            label: 'Starship V3 HLS (381 km)',
            state: starshipInitial,
            physicsModelId: 'keplerian',
            color: '#c084fc',
            renderMovingTarget: true,
          },
        ],
        editorNominalAngles: { raan: raanRad, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const caKm = view.rendezvous
        ? view.rendezvous.closestApproach.distanceMeters / 1000
        : Number.POSITIVE_INFINITY;
      const vRelMps = view.rendezvous
        ? view.rendezvous.closestApproach.relativeSpeedMps
        : Number.POSITIVE_INFINITY;
      const nodeCount = view.evaluatedNodes.length;
      const criteria: LessonCriterion[] = [
        {
          id: 'ca',
          label: 'Starship Closest Approach',
          targetText: '< 5.0 km',
          currentText: Number.isFinite(caKm) ? `${caKm.toFixed(2)} km` : '—',
          passed: caKm < 5.0,
        },
        {
          id: 'vrel',
          label: 'Docking Relative Speed (v_rel)',
          targetText: '< 10.0 m/s',
          currentText: Number.isFinite(vRelMps) ? `${vRelMps.toFixed(1)} m/s` : '—',
          passed: vRelMps < 10.0,
        },
        {
          id: 'burns',
          label: '2-Burn Transfer + Brake',
          targetText: '≥ 2 Burns · ≤ 120 m/s',
          currentText: `${nodeCount} burn(s) · ${view.totalDvMps.toFixed(1)} m/s`,
          passed: nodeCount >= 2 && view.totalDvMps > 15 && view.totalDvMps <= 120,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 15 (Advanced): Proximity Ops — The Counter-Intuitive V-Bar Hop
  {
    id: 'lesson-15-vbar-hop',
    number: 15,
    track: 'rpo',
    title: 'Proximity Ops: The Counter-Intuitive V-Bar Hop',
    difficulty: 'Advanced',
    summary: 'Discover why tapping the brakes (Retrograde!) moves you FORWARD toward a space station in the V-Bar / R-Bar relative motion plot!',
    steps: [
      {
        text: 'You are station-keeping 8.0 km behind a 420 km LEO station on the V-Bar (notice the yellow dot sitting still at V = −8.0 km, R = 0 in the bottom V-Bar / R-Bar plot!).',
        uiTarget: { testId: 'relative-motion-canvas', label: 'V-Bar / R-Bar Plot', openBottomTab: 'relative_motion' },
      },
      {
        text: 'Open Maneuvers and select the pre-placed "V-Bar Hop Burn" node. First try adding +1 m/s Prograde (toward the station!)—watch in shock as your trajectory arcs UP and BACKWARD away from the station!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde / Retrograde Slider', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Now reverse course: dial a gentle RETROGRADE burn (negative Prograde, e.g. −0.5 m/s) or Radial-In hop to close within < 1.5 km of the station using ≤ 15 m/s Δv!',
        uiTarget: { testId: 'rpo-ca-distance', label: 'Closest Approach Readout', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'Orbital mechanics paradox: firing Retrograde drops your orbit slightly lower, making your orbital period shorter so you loop underneath the station and arrive right at V-Bar = 0 one orbit later!',
      'Try setting Prograde to −0.5 m/s on the V-Bar Hop Burn node—just half a meter per second brings you straight across 8 km right onto the station!',
    ],
    workspaceDefaults: {
      openRelativePlot: true,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 100,
      selectFirstNode: true,
    },
    createDocument() {
      const aRef = EARTH.radius + 420_000;
      const incRad = 51.64 * DEG_TO_RAD;
      const raanRad = 30 * DEG_TO_RAD;
      // Target is 8 km ahead of Chaser on the exact same circular 420 km orbit
      const phaseRad = 8_000 / aRef;

      const chaserInitial = elementsToStateVector(
        {
          semiMajorAxis: aRef,
          eccentricity: 0,
          inclination: incRad,
          raan: raanRad,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      const targetInitial = elementsToStateVector(
        {
          semiMajorAxis: aRef,
          eccentricity: 0,
          inclination: incRad,
          raan: raanRad,
          argPeriapsis: 0,
          trueAnomaly: phaseRad,
        },
        EARTH.mu,
        0,
        'earth'
      );

      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-15-vbar-hop',
          title: 'Lesson 15: Proximity Ops — The Counter-Intuitive V-Bar Hop',
          instructions:
            'You are parked 8.0 km behind the station on the V-Bar. Use the pre-placed "V-Bar Hop Burn" node (≤ 15 m/s) to close within < 1.5 km — watch the V-Bar / R-Bar plot to see why braking moves you forward!',
          mode: 'advanced',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-15-vbar-hop',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: chaserInitial,
        maneuverLedger: [
          {
            id: 'l15-vbar-hop',
            burnEpochSec: 60,
            dvVnb: [0, 0, 0],
            label: 'V-Bar Hop Burn',
          },
        ],
        pinnedGhosts: [],
        rendezvousTargets: [
          {
            id: 'l15-station',
            label: 'Target Station (420 km)',
            state: targetInitial,
            physicsModelId: 'keplerian',
            color: '#c084fc',
            renderMovingTarget: true,
          },
        ],
        editorNominalAngles: { raan: raanRad, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const caMeters = view.rendezvous
        ? view.rendezvous.closestApproach.distanceMeters
        : Number.POSITIVE_INFINITY;
      const criteria: LessonCriterion[] = [
        {
          id: 'close',
          label: 'Close Inside Approach Corridor',
          targetText: '< 1.50 km',
          currentText: Number.isFinite(caMeters)
            ? caMeters < 1000
              ? `${Math.round(caMeters)} m`
              : `${(caMeters / 1000).toFixed(2)} km`
            : '—',
          passed: caMeters < 1_500,
        },
        {
          id: 'dv',
          label: 'Gentle Proximity Burn Budget',
          targetText: '0.1 – 15.0 m/s',
          currentText: `${view.totalDvMps.toFixed(2)} m/s`,
          passed: view.totalDvMps >= 0.1 && view.totalDvMps <= 15.0,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 16 (Beginner · Fundamentals): Coming Home — The De-Orbit Burn
  {
    id: 'lesson-16-deorbit-burn',
    number: 16,
    track: 'fundamentals',
    title: 'Coming Home: The De-Orbit Burn',
    difficulty: 'Beginner',
    summary: 'Discover why returning from 7.7 km/s Low Earth Orbit takes a tiny ~150 m/s Retrograde tap instead of canceling all your orbital speed!',
    steps: [
      {
        text: 'You are cruising in a circular 400 km LEO (~7.67 km/s) with a pre-placed "De-Orbit Burn" node ready in the Maneuvers tab.',
        uiTarget: { testId: 'tab-maneuvers', label: 'Maneuvers Tab', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Fire RETROGRADE (drag Prograde negative to ~−150 m/s) and watch the opposite side of your orbit dip into Earth’s atmosphere (Pe Alt < 0 km)!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde / Retrograde Slider', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Trigger an atmospheric entry trajectory (Periapsis Alt ≤ 0 km) while spending ≤ 250 m/s Δv—just 2% of your orbital speed!',
        uiTarget: { testId: 'total-dv-readout', label: 'Total Δv Budget', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'You never need to stop completely in space to fall back to Earth—you only need to slow down just enough for the far side of your ellipse to touch the atmosphere!',
      'Set Prograde to −150 m/s on the De-Orbit Burn node (watch the post-burn curve turn red with a surface Impact marker half an orbit away!).',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'full',
      cameraPreset: 'polar',
      recommendedTimeWarp: 100,
      selectFirstNode: true,
    },
    createDocument() {
      const initial = elementsToStateVector(
        {
          semiMajorAxis: EARTH.radius + 400_000,
          eccentricity: 0,
          inclination: 28.5 * DEG_TO_RAD,
          raan: 0,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-16-deorbit-burn',
          title: 'Lesson 16: Coming Home — The De-Orbit Burn',
          instructions:
            'Fire a gentle Retrograde burn from 400 km LEO to drop your Periapsis below 0 km (atmospheric entry) using ≤ 250 m/s Δv!',
          mode: 'basic',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-16-deorbit-burn',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: initial,
        maneuverLedger: [
          {
            id: 'l16-deorbit-node',
            burnEpochSec: 120,
            dvVnb: [0, 0, 0],
            label: 'De-Orbit Burn',
          },
        ],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view, _doc, body) {
      const finalCoe = getFinalElements(view);
      const peAltKm = (finalCoe.periapsisRadius - body.radius) / 1000;
      const criteria: LessonCriterion[] = [
        {
          id: 'reentry',
          label: 'Atmospheric Entry Corridor',
          targetText: 'Pe Alt ≤ 0 km',
          currentText: `${Math.round(peAltKm)} km`,
          passed: peAltKm <= 0,
        },
        {
          id: 'dv',
          label: 'Fuel-Efficient De-Orbit Budget',
          targetText: '≤ 250 m/s',
          currentText: `${view.totalDvMps.toFixed(0)} m/s`,
          passed: view.totalDvMps > 50 && view.totalDvMps <= 250,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 17 (Intermediate · Maneuvers): Escape Velocity & The Oberth Effect
  {
    id: 'lesson-17-oberth-escape',
    number: 17,
    track: 'maneuvers',
    title: 'Escape Velocity & The Oberth Effect',
    difficulty: 'Intermediate',
    summary: 'Prove why burning deep in Earth’s gravity well at Periapsis catapults you into hyperbolic escape with massive v∞—while the exact same burn at Apoapsis fails to escape!',
    steps: [
      {
        text: 'Try placing a burn at Apoapsis ("+ Ap") and firing +2,100 m/s Prograde—notice you stay trapped in a closed ellipse (e < 1)!',
        uiTarget: { testId: 'add-node-apoapsis', label: '+ Ap Burn Button', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Now delete that burn and place a burn at Periapsis ("+ Pe"), where your orbital speed is nearly 3× faster (~9.36 km/s)!',
        uiTarget: { testId: 'add-node-periapsis', label: '+ Pe Burn Button', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Fire Prograde at Periapsis to achieve Hyperbolic Escape (e > 1.0) with Excess Speed v∞ ≥ 2.50 km/s using ≤ 2,300 m/s Δv!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde Δv Slider', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'Because kinetic energy scales with speed squared (Δε ≈ v·Δv), every m/s of propellant burned at high-speed Periapsis yields ~2.75× more orbital energy than at slow Apoapsis—the Oberth Effect!',
      'Click "+ Pe" and dial Prograde to ~+2,100 m/s: you smash straight past escape velocity with v∞ ≈ 3.45 km/s!',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'full',
      cameraPreset: 'polar',
      recommendedTimeWarp: 200,
    },
    createDocument() {
      const rp = EARTH.radius + 300_000;
      const ra = EARTH.radius + 12_000_000;
      const a = 0.5 * (rp + ra);
      const e = (ra - rp) / (ra + rp);
      const initial = elementsToStateVector(
        {
          semiMajorAxis: a,
          eccentricity: e,
          inclination: 10 * DEG_TO_RAD,
          raan: 0,
          argPeriapsis: 0,
          trueAnomaly: 150 * DEG_TO_RAD,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-17-oberth-escape',
          title: 'Lesson 17: Escape Velocity & The Oberth Effect',
          instructions:
            'Harness the Oberth Effect! Achieve hyperbolic Earth escape (e > 1, v∞ ≥ 2.50 km/s) within a strict ≤ 2,300 m/s Δv budget—impossible at Apoapsis, effortless at Periapsis!',
          mode: 'basic',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-17-oberth-escape',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: initial,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const finalCoe = getFinalElements(view);
      const isHyperbolic = finalCoe.eccentricity > 1.0 && finalCoe.specificEnergy > 0;
      const vInfKms = isHyperbolic ? Math.sqrt(2 * finalCoe.specificEnergy) / 1000 : 0;
      const criteria: LessonCriterion[] = [
        {
          id: 'escape',
          label: 'Hyperbolic Escape (e > 1)',
          targetText: 'e > 1.00',
          currentText: finalCoe.eccentricity.toFixed(3),
          passed: isHyperbolic,
        },
        {
          id: 'vinf',
          label: 'Hyperbolic Excess Speed (v∞)',
          targetText: '≥ 2.50 km/s',
          currentText: `${vInfKms.toFixed(2)} km/s`,
          passed: vInfKms >= 2.5,
        },
        {
          id: 'dv',
          label: 'Oberth Δv Budget',
          targetText: '≤ 2,300 m/s',
          currentText: `${view.totalDvMps.toFixed(0)} m/s`,
          passed: view.totalDvMps > 500 && view.totalDvMps <= 2300,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 18 (Intermediate · Maneuvers): Radial Burns — Twisting an Orbit Without Changing Size
  {
    id: 'lesson-18-radial-twist',
    number: 18,
    track: 'maneuvers',
    title: 'Radial Burns: Twisting an Orbit in Place',
    difficulty: 'Intermediate',
    summary: 'Master the cyan Radial-Out / Radial-In VNB handles to pinwheel an ellipse’s orientation (ω) onto a target orbit while keeping its Semi-Major Axis almost unchanged!',
    steps: [
      {
        text: 'Your elliptical orbit (ω = 60°) has nearly the same size as the violet target orbit (ω = 36°), just rotated 24° inside the same plane!',
        uiTarget: { testId: 'tab-maneuvers', label: 'Maneuvers Tab', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Select the pre-placed "Radial Twist Burn" at Periapsis and drag the cyan Radial Out slider (+b̂) upward (~+1,000 m/s) while keeping Prograde & Normal near zero!',
        uiTarget: { testId: 'slider-mn-radial', label: 'Radial Out / In Slider', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Watch the entire ellipse pinwheel clockwise until Argument of Periapsis (ω) matches 36° ± 4° and Semi-Major Axis stays near 12,400 km!',
        uiTarget: { testId: 'comparison-deltas', label: 'Post-Burn Orbit Deltas', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'Because Radial Out (+b̂) fires strictly perpendicular to your velocity vector at Periapsis, it rotates the eccentricity vector (ω) without drastically inflating or shrinking your orbital period!',
      'Keep Prograde = 0 and Normal = 0, and set Radial Out to +1,000 m/s on the pre-placed node!',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'full',
      cameraPreset: 'polar',
      recommendedTimeWarp: 200,
      selectFirstNode: true,
    },
    createDocument() {
      const initial = elementsToStateVector(
        {
          semiMajorAxis: 12_000_000,
          eccentricity: 0.35,
          inclination: 15 * DEG_TO_RAD,
          raan: 20 * DEG_TO_RAD,
          argPeriapsis: 60 * DEG_TO_RAD,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      // Exact resulting orbit after a pure +1,000 m/s Radial-Out burn at Periapsis!
      const burnEpoch = 60;
      const preBurn = propagateUniversal(initial, burnEpoch, EARTH.mu);
      const targetState = applyImpulsiveBurn(preBurn, [0, 0, 1000]);

      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-18-radial-twist',
          title: 'Lesson 18: Radial Burns — Twisting an Orbit in Place',
          instructions:
            'Use the cyan Radial Out / In VNB axis (keep Prograde & Normal near 0!) to pinwheel your ellipse’s Argument of Periapsis (ω) onto the violet target orbit!',
          mode: 'basic',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-18-radial-twist',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: initial,
        maneuverLedger: [
          {
            id: 'l18-radial-node',
            burnEpochSec: burnEpoch,
            dvVnb: [0, 0, 0],
            label: 'Radial Twist Burn',
          },
        ],
        pinnedGhosts: [],
        targetGhost: {
          id: 'l18-target',
          label: 'Target Rotated Orbit (ω ≈ 36°)',
          state: targetState,
          physicsModelId: 'keplerian',
          color: '#a78bfa',
        },
        editorNominalAngles: { raan: 20 * DEG_TO_RAD, argPeriapsis: 60 * DEG_TO_RAD },
      };
    },
    evaluate(view, doc) {
      const finalCoe = getFinalElements(view);
      const omegaDeg = ((finalCoe.argPeriapsis * RAD_TO_DEG) % 360 + 360) % 360;
      const aKm = finalCoe.semiMajorAxis / 1000;
      const firstNode = doc.maneuverLedger[0];
      const pureRadial =
        firstNode !== undefined &&
        Math.abs(firstNode.dvVnb[0]) <= 150 &&
        Math.abs(firstNode.dvVnb[1]) <= 60 &&
        Math.abs(firstNode.dvVnb[2]) >= 400;

      const criteria: LessonCriterion[] = [
        {
          id: 'argp',
          label: 'Argument of Periapsis (ω)',
          targetText: '36.3° ± 4.5°',
          currentText: `${omegaDeg.toFixed(1)}°`,
          passed: angleDiffDeg(omegaDeg, 36.3) <= 4.5,
        },
        {
          id: 'size',
          label: 'Preserve Orbit Size (a)',
          targetText: '12,400 ± 700 km',
          currentText: `${Math.round(aKm).toLocaleString()} km`,
          passed: Math.abs(aKm - 12_400) <= 700,
        },
        {
          id: 'radial',
          label: 'Pure Radial Burn Technique',
          targetText: '|Pro| ≤ 150 · |Rad| ≥ 400 m/s',
          currentText: firstNode
            ? `Pro ${Math.round(firstNode.dvVnb[0])} · Rad ${Math.round(firstNode.dvVnb[2])} m/s`
            : 'No burn',
          passed: pureRadial,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 19 (Intermediate · Maneuvers): Real-World GTO -> GEO Combined Burn Trick
  {
    id: 'lesson-19-gto-combined-burn',
    number: 19,
    track: 'maneuvers',
    title: 'Real-World GTO → GEO: The Combined Burn Trick',
    difficulty: 'Intermediate',
    summary: 'Launching from Cape Canaveral (28.5°) to equatorial GEO? Combine circularization and inclination removal into ONE diagonal burn at Apoapsis to save over 400 m/s of fuel!',
    steps: [
      {
        text: 'You are in a Cape Canaveral 28.5° GTO (200 × 35,786 km) with a pre-placed "Apogee Kick (AKM)" node right at Apoapsis (on the equator!).',
        uiTarget: { testId: 'tab-maneuvers', label: 'Maneuvers Tab', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Notice separate circularization (~1,478 m/s) + plane change (~786–1,514 m/s) exceeds your 1,920 m/s budget—instead, combine BOTH into the single Apoapsis node!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde Δv (~+1,105 m/s)', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Dial Prograde (~+1,105 m/s) AND Normal (~+1,467 m/s) together on the same burn to reach circular equatorial GEO (i ≤ 1.5°, e ≤ 0.03) under 1,920 m/s Δv!',
        uiTarget: { testId: 'slider-mn-normal', label: 'Normal Δv (~+1,467 m/s)', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'Because vector addition obeys the triangle inequality (√(Δv₁² + Δv₂²) < Δv₁ + Δv₂), firing diagonally at Apoapsis saves 427–1,155 m/s over two separate burns!',
      'Set Prograde ≈ +1,105 m/s and Normal ≈ +1,467 m/s on the single Apogee Kick node—total Δv drops to ~1,837 m/s!',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'full',
      cameraPreset: 'equatorial',
      recommendedTimeWarp: 1000,
      selectFirstNode: true,
    },
    createDocument() {
      const rp = EARTH.radius + 200_000;
      const ra = EARTH.radius + 35_786_000;
      const a = 0.5 * (rp + ra);
      const e = (ra - rp) / (ra + rp);
      const periodSec = 2 * Math.PI * Math.sqrt((a ** 3) / EARTH.mu);
      // Start at Periapsis (AN on equator, omega = 0) so Apoapsis lies directly on the Descending Node!
      const initial = elementsToStateVector(
        {
          semiMajorAxis: a,
          eccentricity: e,
          inclination: 28.5 * DEG_TO_RAD,
          raan: 0,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      const targetGeo = elementsToStateVector(
        {
          semiMajorAxis: ra,
          eccentricity: 0,
          inclination: 0,
          raan: 0,
          argPeriapsis: 0,
          trueAnomaly: Math.PI,
        },
        EARTH.mu,
        0,
        'earth'
      );

      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-19-gto-combined-burn',
          title: 'Lesson 19: Real-World GTO → GEO Combined Burn',
          instructions:
            'Combine circularization + 28.5° inclination removal into ONE diagonal burn at Apoapsis to reach equatorial GEO within ≤ 1,920 m/s Δv!',
          mode: 'basic',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-19-gto-combined-burn',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: initial,
        maneuverLedger: [
          {
            id: 'l19-akm-node',
            burnEpochSec: periodSec / 2,
            dvVnb: [0, 0, 0],
            label: 'Apogee Kick (AKM)',
          },
        ],
        pinnedGhosts: [],
        targetGhost: {
          id: 'l19-geo-target',
          label: 'Equatorial GEO Target (35,786 km)',
          state: targetGeo,
          physicsModelId: 'keplerian',
          color: '#a78bfa',
        },
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const finalCoe = getFinalElements(view);
      const aKm = finalCoe.semiMajorAxis / 1000;
      const incDeg = finalCoe.inclination * RAD_TO_DEG;
      const criteria: LessonCriterion[] = [
        {
          id: 'geo_a',
          label: 'Geostationary Size (a)',
          targetText: '42,164 ± 750 km',
          currentText: `${Math.round(aKm).toLocaleString()} km`,
          passed: Math.abs(aKm - 42_164) <= 750,
        },
        {
          id: 'geo_e',
          label: 'Circularize Orbit (e)',
          targetText: '< 0.030',
          currentText: finalCoe.eccentricity.toFixed(3),
          passed: finalCoe.eccentricity < 0.03,
        },
        {
          id: 'geo_i',
          label: 'Equatorial Plane (i)',
          targetText: '≤ 1.5°',
          currentText: `${incDeg.toFixed(1)}°`,
          passed: incDeg <= 1.5,
        },
        {
          id: 'dv',
          label: 'Combined-Burn Δv Budget',
          targetText: '≤ 1,920 m/s',
          currentText: `${view.totalDvMps.toFixed(0)} m/s`,
          passed: view.totalDvMps > 1200 && view.totalDvMps <= 1920,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 20 (Advanced · Maneuvers): Beating Hohmann — The Bi-Elliptic Transfer
  {
    id: 'lesson-20-bielliptic-transfer',
    number: 20,
    track: 'maneuvers',
    title: 'Beating Hohmann: The Bi-Elliptic Transfer',
    difficulty: 'Advanced',
    summary: 'For huge orbit ratios (r₂ / r₁ > 11.94), flying WAY past your destination and braking back down in 3 burns actually costs LESS fuel than a 2-burn Hohmann transfer!',
    steps: [
      {
        text: 'Your target ring sits at r₂ = 16 × r₁ (106,850 km radius). A standard 2-burn Hohmann transfer costs 4,143 m/s—EXCEEDING your strict 4,125 m/s Δv budget!',
        uiTarget: { testId: 'total-dv-readout', label: 'Total Δv Budget (≤ 4,125 m/s)', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'On Burn #1 ("Bi-Elliptic Boost"), fire Prograde (~+3,081 m/s) to overshoot WAY past the target out to an intermediate Apoapsis near ~300,000 km!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde Δv Slider', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Chain Burn #2 at that distant Apoapsis ("+ Ap", ~+594 m/s Prograde) to lift Periapsis onto the 106,850 km target ring, then chain Burn #3 at Periapsis ("+ Pe", ~−415 m/s Retrograde) to circularize under 4,125 m/s!',
        uiTarget: { testId: 'add-node-apoapsis', label: 'Chain Burn #2 (+ Ap) & #3 (+ Pe)', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'Why does overshooting save fuel? At 300,000 km Apoapsis your spacecraft creeps at just 240 m/s—raising Periapsis from 6,678 km to 106,850 km out there costs only ~594 m/s!',
      'Exact 3-burn recipe: Burn #1 Prograde = +3,081 m/s → click "+ Ap", Burn #2 Prograde = +594 m/s → click "+ Pe", Burn #3 Prograde = −415 m/s (Total ≈ 4,090 m/s, beating Hohmann by 53 m/s!).',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      overlayPreset: 'minimal',
      cameraPreset: 'polar',
      recommendedTimeWarp: 5000,
      selectFirstNode: true,
    },
    createDocument() {
      const r1 = EARTH.radius + 300_000; // 6,678.137 km
      const r2 = r1 * 16; // 106,850.19 km (ratio = 16 > 11.94!)
      const initial = elementsToStateVector(
        {
          semiMajorAxis: r1,
          eccentricity: 0,
          inclination: 0,
          raan: 0,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      const targetHigh = elementsToStateVector(
        {
          semiMajorAxis: r2,
          eccentricity: 0,
          inclination: 0,
          raan: 0,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );

      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-20-bielliptic-transfer',
          title: 'Lesson 20: Beating Hohmann — The Bi-Elliptic Transfer',
          instructions:
            'Transfer from 300 km LEO to r₂ = 16×r₁ (106,850 km) in ≥ 3 burns using ≤ 4,125 m/s Δv—beating the 4,143 m/s 2-burn Hohmann minimum!',
          mode: 'advanced',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-20-bielliptic-transfer',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: initial,
        maneuverLedger: [
          {
            id: 'l20-boost-1',
            burnEpochSec: 100,
            dvVnb: [0, 0, 0],
            label: 'Bi-Elliptic Boost #1',
          },
        ],
        pinnedGhosts: [],
        targetGhost: {
          id: 'l20-high-target',
          label: 'Target High Orbit (r₂ = 16×r₁)',
          state: targetHigh,
          physicsModelId: 'keplerian',
          color: '#a78bfa',
        },
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const finalCoe = getFinalElements(view);
      const aKm = finalCoe.semiMajorAxis / 1000;
      const targetAKm = ((EARTH.radius + 300_000) * 16) / 1000; // ~106,850 km
      const activeBurns = view.evaluatedNodes.filter(
        (n) => n.status === 'active' && n.dvMagnitude > 50
      ).length;
      const criteria: LessonCriterion[] = [
        {
          id: 'target_a',
          label: 'Final Orbit Size (a)',
          targetText: `${Math.round(targetAKm).toLocaleString()} ± 3,500 km`,
          currentText: Number.isFinite(aKm) ? `${Math.round(aKm).toLocaleString()} km` : '∞',
          passed: Number.isFinite(aKm) && Math.abs(aKm - targetAKm) <= 3500,
        },
        {
          id: 'target_e',
          label: 'Circularize Target (e)',
          targetText: '< 0.045',
          currentText: finalCoe.eccentricity.toFixed(3),
          passed: finalCoe.eccentricity < 0.045,
        },
        {
          id: 'burns',
          label: '3-Burn Bi-Elliptic Profile',
          targetText: '≥ 3 Burns',
          currentText: `${activeBurns} burn(s)`,
          passed: activeBurns >= 3,
        },
        {
          id: 'beat_hohmann',
          label: 'Beat Hohmann (4,143 m/s)',
          targetText: '≤ 4,125 m/s',
          currentText: `${view.totalDvMps.toFixed(0)} m/s`,
          passed: view.totalDvMps > 3500 && view.totalDvMps <= 4125,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 21 (Intermediate · Mission Ops): The Molniya Orbit — Hanging Over the Arctic
  {
    id: 'lesson-21-molniya-arctic',
    number: 21,
    track: 'mission_ops',
    title: 'The Molniya Orbit: Hanging Over the Arctic',
    difficulty: 'Intermediate',
    summary: 'Design an iconic Russian Molniya telecom orbit using a 12-hour period, high eccentricity, ω = 270°, and the 63.4° critical inclination where J₂ apsidal drift freezes to zero!',
    steps: [
      {
        text: 'Watch the 2D Ground Track below as you set Semi-Major Axis (a) to ~26,562 km (12-hour period) and stretch Eccentricity (e) to ~0.72 so your satellite lingers slowly at Apoapsis!',
        uiTarget: { testId: 'slider-coe-a', label: 'Semi-Major Axis (a → 26,562 km)', requireLeftTab: 'coe' },
      },
      {
        text: 'Spin Argument of Periapsis (ω) to 270° so Periapsis dives over Antarctica and Apoapsis hangs high over the Northern Hemisphere / Arctic!',
        uiTarget: { testId: 'slider-coe-argp', label: 'Arg. of Periapsis (ω → 270°)', requireLeftTab: 'coe' },
      },
      {
        text: 'Tune Inclination (i) to the magic 63.4° critical inclination until J₂ Apsidal Drift (ω̇) freezes near 0.00 °/day so Apoapsis never drifts south!',
        uiTarget: { testId: 'j2-precession-card', label: 'J₂ Apsidal Drift (ω̇ → 0)', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'Under Earth’s J₂ bulge, apsidal drift ω̇ is proportional to (5·cos²(i) − 1). Setting 5·cos²(i) = 1 solves to i = arccos(1/√5) = 63.43°—the famous Critical Inclination!',
      'Set a = 26,562 km, e = 0.72, i = 63.4°, and ω = 270°—then look at the double-lobed northern hover on the 2D Ground Track!',
    ],
    workspaceDefaults: {
      groundTrackOpen: true,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 5000,
    },
    createDocument() {
      const initial = elementsToStateVector(
        {
          semiMajorAxis: 20_000_000,
          eccentricity: 0.25,
          inclination: 42 * DEG_TO_RAD,
          raan: 30 * DEG_TO_RAD,
          argPeriapsis: 90 * DEG_TO_RAD,
          trueAnomaly: 180 * DEG_TO_RAD,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-21-molniya-arctic',
          title: 'Lesson 21: The Molniya Orbit (63.4° Critical Inclination)',
          instructions:
            'Design a 12-hour Molniya orbit hovering over the Northern Hemisphere with frozen J₂ apsidal drift (|ω̇| ≤ 0.08 °/day)!',
          mode: 'advanced',
          locks: ['body.switch', 'physics.switch', 'maneuvers.all'],
          activeLessonId: 'lesson-21-molniya-arctic',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'j2_rk45',
        initialState: initial,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 30 * DEG_TO_RAD, argPeriapsis: 90 * DEG_TO_RAD },
      };
    },
    evaluate(view, _doc, body) {
      const coe = view.elements;
      const periodHrs = (coe.periodSec ?? 0) / 3600;
      const omegaDeg = ((coe.argPeriapsis * RAD_TO_DEG) % 360 + 360) % 360;
      const peAltKm = (coe.periapsisRadius - body.radius) / 1000;
      const argpDot = view.j2Rates?.argpDotDegPerDay ?? Number.NaN;

      const criteria: LessonCriterion[] = [
        {
          id: 'period',
          label: '12-Hour Repeating Period',
          targetText: '11.7 – 12.2 h',
          currentText: `${periodHrs.toFixed(2)} h`,
          passed: periodHrs >= 11.7 && periodHrs <= 12.2,
        },
        {
          id: 'ecc',
          label: 'High-Dwell Ellipse (Safe Pe)',
          targetText: 'e ≥ 0.65 · Pe ≥ 300 km',
          currentText: `e=${coe.eccentricity.toFixed(2)} · Pe ${Math.round(peAltKm)} km`,
          passed: coe.eccentricity >= 0.65 && peAltKm >= 300,
        },
        {
          id: 'north',
          label: 'Northern Apogee (ω)',
          targetText: '270° ± 8°',
          currentText: `${omegaDeg.toFixed(1)}°`,
          passed: angleDiffDeg(omegaDeg, 270) <= 8,
        },
        {
          id: 'frozen',
          label: 'Frozen Apsidal Drift (ω̇)',
          targetText: '|ω̇| ≤ 0.08 °/day',
          currentText: Number.isFinite(argpDot)
            ? `${argpDot >= 0 ? '+' : ''}${argpDot.toFixed(3)} °/day`
            : '—',
          passed: Number.isFinite(argpDot) && Math.abs(argpDot) <= 0.08,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 22 (Intermediate · Mission Ops): Ground Station Pass Engineering — Talk to Svalbard!
  {
    id: 'lesson-22-svalbard-pass',
    number: 22,
    track: 'mission_ops',
    title: 'Ground Station Pass: Talk to Svalbard!',
    difficulty: 'Intermediate',
    summary: 'Discover why Cape Canaveral orbits (28.5°) never reach polar ground stations—and tilt your orbit to establish high-elevation Line-of-Sight passes over Arctic Svalbard (78.2°N)!',
    steps: [
      {
        text: 'Svalbard Polar Station (78.2°N) and the 2D Ground Track are active below—notice your 28.5° orbit never comes anywhere near Svalbard’s visibility circle (0 passes)!',
        uiTarget: { testId: 'ground-station-card', label: 'Svalbard Ground Station Card', requireRightTab: 'intuition' },
      },
      {
        text: 'Raise Inclination (i) toward a near-polar orbit (~75°–95°)—remember that a satellite’s maximum latitude equals its inclination i!',
        uiTarget: { testId: 'slider-coe-i', label: 'Inclination (i) Slider', requireLeftTab: 'coe' },
      },
      {
        text: 'Tune Inclination (and optionally Semi-Major Axis up to 7,800 km) until Svalbard detects ≥ 1 pass with Peak Elevation ≥ 25° while staying in LEO (Pe 400–1,500 km)!',
        uiTarget: { testId: 'ground-track-panel', label: '2D Ground Track Visibility Ring', openBottomTab: 'ground_track' },
      },
    ],
    hints: [
      'A prograde satellite’s ground track never travels farther north than latitude = inclination i. To fly overhead at Svalbard (78.2°N), you need a steep polar inclination (e.g., i ≈ 82°–98°)!',
      'Try setting Inclination (i) to 85° and Semi-Major Axis (a) to 7,150 km (~770 km alt)—watch Svalbard immediately pick up a high-elevation pass!',
    ],
    workspaceDefaults: {
      groundTrackOpen: true,
      activeStationId: 'svalbard',
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 200,
    },
    createDocument() {
      const initial = elementsToStateVector(
        {
          semiMajorAxis: EARTH.radius + 500_000,
          eccentricity: 0,
          inclination: 28.5 * DEG_TO_RAD,
          raan: 212 * DEG_TO_RAD,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-22-svalbard-pass',
          title: 'Lesson 22: Ground Station Pass — Talk to Svalbard!',
          instructions:
            'Your 28.5° LEO never sees Arctic Svalbard (78.2°N). Adjust Inclination (and altitude within LEO) to achieve a clean ≥ 25° elevation pass over Svalbard!',
          mode: 'basic',
          locks: ['body.switch', 'physics.switch', 'maneuvers.all'],
          activeLessonId: 'lesson-22-svalbard-pass',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: initial,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 212 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
    evaluate(view, doc, body) {
      const tracking =
        view.stationTracking?.activeLook.station.id === 'svalbard'
          ? view.stationTracking
          : evaluateStationTracking(
              'svalbard',
              view.currentState,
              view.segments,
              doc.bodySystemId,
              view.currentState.epochSec
            );
      const passes = tracking?.upcomingPasses ?? [];
      const bestElev = passes.reduce((m, p) => Math.max(m, p.maxElevationDeg), 0);
      const peAltKm = (view.elements.periapsisRadius - body.radius) / 1000;

      const criteria: LessonCriterion[] = [
        {
          id: 'pass',
          label: 'Svalbard Line-of-Sight Pass',
          targetText: '≥ 1 Pass',
          currentText: `${passes.length} pass(es)`,
          passed: passes.length >= 1,
        },
        {
          id: 'elev',
          label: 'Strong Peak Elevation',
          targetText: '≥ 25.0°',
          currentText: bestElev > 0 ? `${bestElev.toFixed(1)}°` : '—',
          passed: bestElev >= 25,
        },
        {
          id: 'leo',
          label: 'Stay in LEO Altitude Band',
          targetText: 'Pe 400 – 1,500 km',
          currentText: `${Math.round(peAltKm)} km`,
          passed: peAltKm >= 400 && peAltKm <= 1500,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 23 (Intermediate · Mission Ops): Survive the Dark — Beat Earth's Eclipse!
  {
    id: 'lesson-23-beat-eclipse',
    number: 23,
    track: 'mission_ops',
    title: 'Survive the Dark: Beat Earth’s Eclipse!',
    difficulty: 'Intermediate',
    summary: 'Turn a shadow-plagued LEO orbit (35% dark!) into a 100%-sunlit Dawn–Dusk terminator orbit by aligning your orbital plane perpendicular to the Sun!',
    steps: [
      {
        text: '3D Earth Umbra Shadow is enabled—notice the dark shadow cone behind Earth and your Eclipse card showing ~65% Sunlit Fraction (~34 min in darkness every orbit)!',
        uiTarget: { testId: 'eclipse-card', label: 'Eclipse & Sunlit Fraction Card', requireRightTab: 'intuition' },
      },
      {
        text: 'Size (a) and shape (e) are locked to 650 km LEO! Raise Inclination (i) to a polar / sun-synchronous tilt (~90°–98°) so the orbit climbs over the poles.',
        uiTarget: { testId: 'slider-coe-i', label: 'Inclination (i) Slider', requireLeftTab: 'coe' },
      },
      {
        text: 'Swivel RAAN (Ω) until your orbital plane rides right along Earth’s Dawn–Dusk terminator (face-on to the Sun) and Sunlit Fraction hits ≥ 98%!',
        uiTarget: { testId: 'slider-coe-raan', label: 'RAAN (Ω) Slider', requireLeftTab: 'coe' },
      },
    ],
    hints: [
      'To stay out of Earth’s cylindrical shadow in LEO, your orbital plane must face the Sun (high beta angle β), passing over the Dawn and Dusk terminator instead of Noon and Midnight!',
      'Set Inclination (i) to 98° (or 90°) and slowly swivel RAAN (Ω) toward ~10° (or ~190°)—watch your entire orbit swing completely clear of Earth’s dark shadow cone to 100% Sunlit!',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      earthShadow: true,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 200,
    },
    createDocument() {
      const initial = elementsToStateVector(
        {
          semiMajorAxis: EARTH.radius + 650_000,
          eccentricity: 0,
          inclination: 15 * DEG_TO_RAD,
          raan: 100 * DEG_TO_RAD,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-23-beat-eclipse',
          title: 'Lesson 23: Survive the Dark — Dawn–Dusk Terminator Orbit',
          instructions:
            'Keep your 650 km LEO altitude locked and orient Inclination (i) + RAAN (Ω) face-on to the Sun until Sunlit Fraction reaches ≥ 98%!',
          mode: 'basic',
          locks: ['coe.a', 'coe.e', 'coe.argp', 'coe.nu', 'body.switch', 'physics.switch', 'maneuvers.all'],
          activeLessonId: 'lesson-23-beat-eclipse',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: initial,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 100 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
    evaluate(view, _doc, body) {
      const sunlitPct = (view.eclipse?.sunlitFraction ?? 0) * 100;
      const peAltKm = (view.elements.periapsisRadius - body.radius) / 1000;
      const criteria: LessonCriterion[] = [
        {
          id: 'sunlit',
          label: 'Dawn–Dusk Sunlit Fraction',
          targetText: '≥ 98.0%',
          currentText: `${sunlitPct.toFixed(1)}%`,
          passed: sunlitPct >= 98.0,
        },
        {
          id: 'leo',
          label: 'LEO Altitude Maintained',
          targetText: 'Pe ≤ 900 km',
          currentText: `${Math.round(peAltKm)} km`,
          passed: peAltKm >= 400 && peAltKm <= 900,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 24 (Advanced · Lunar & Deep Space): Lunar Orbit Insertion — Capturing Apollo 8!
  {
    id: 'lesson-24-apollo-8-loi',
    number: 24,
    track: 'lunar_deep_space',
    title: 'Lunar Orbit Insertion: Capturing Apollo 8!',
    difficulty: 'Advanced',
    summary: 'Arriving on Apollo 8’s iconic 111 km far-side lunar free-return trajectory, fire the SPS engine Retrograde at Perilune to capture into circular Low Lunar Orbit!',
    steps: [
      {
        text: 'Your camera is focused on the Moon with NASA DSN Auto active—notice the unburned emerald trajectory whips behind the Moon at 111 km Perilune and slingshots straight back to Earth!',
        uiTarget: { testId: 'patched-conics-card', label: 'Moon Hyperbolic Arrival Card', requireRightTab: 'intuition' },
      },
      {
        text: 'Open Maneuvers and select the pre-placed "LOI-1 @ 111 km Perilune" node—fired in complete lunar far-side radio blackout!',
        uiTarget: { testId: 'tab-maneuvers', label: 'Maneuvers Tab', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Fire RETROGRADE (negative Prograde, ~−920 m/s) until the emerald flyby closes into a circular Low Lunar Orbit (e ≤ 0.08, Pe 60–160 km, Ap ≤ 450 km) within ≤ 1,100 m/s Δv!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde / Retrograde Slider', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'Arriving from Earth, Apollo 8 approaches the Moon faster than lunar escape speed (e > 1). Braking Retrograde right at 111 km Perilune maximizes the Oberth Effect for lunar capture!',
      'Set Prograde to approximately −920 m/s on the LOI-1 node—watch the hyperbolic flyby collapse into a tight circular 111 km orbit right around the lunar maria!',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      focusBodyId: 'moon',
      activeStationId: 'dsn-auto',
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 5000,
      selectFirstNode: true,
    },
    createDocument() {
      const mission = buildApollo8FreeReturnMission();
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-24-apollo-8-loi',
          title: 'Lesson 24: Apollo 8 — Lunar Orbit Insertion (LOI-1)',
          instructions:
            'Fire your pre-placed LOI-1 Retrograde burn at 111 km far-side Perilune to capture Apollo 8 into a circular Low Lunar Orbit (e ≤ 0.08) without crashing or escaping!',
          mode: 'advanced',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-24-apollo-8-loi',
        },
        scenarioEpochSec: mission.initialState.epochSec,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: mission.initialState,
        maneuverLedger: [
          {
            id: 'l24-apollo8-loi1',
            burnEpochSec: mission.periluneEpochSec,
            dvVnb: [0, 0, 0],
            label: 'LOI-1 @ 111 km Perilune',
          },
        ],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const moonBody = CELESTIAL_BODIES.moon;
      const finalSeg = view.segments[view.segments.length - 1]!;
      const capturedAtMoon = finalSeg.bodyId === 'moon' && finalSeg.isClosed;
      const coe = finalSeg.elements;
      const peAltKm = capturedAtMoon ? (coe.periapsisRadius - moonBody.radius) / 1000 : Number.NaN;
      const apAltKm =
        capturedAtMoon && coe.apoapsisRadius !== null
          ? (coe.apoapsisRadius - moonBody.radius) / 1000
          : Number.NaN;

      const criteria: LessonCriterion[] = [
        {
          id: 'capture',
          label: 'Captured in Closed Moon Orbit',
          targetText: 'Bound Moon SOI (e ≤ 0.08)',
          currentText: capturedAtMoon ? `Moon Orbit (e=${coe.eccentricity.toFixed(3)})` : 'Escaping / Free-Return',
          passed: capturedAtMoon && coe.eccentricity <= 0.08,
        },
        {
          id: 'alt',
          label: 'Safe Low Lunar Orbit Band',
          targetText: 'Pe 60–160 · Ap ≤ 450 km',
          currentText:
            Number.isFinite(peAltKm) && Number.isFinite(apAltKm)
              ? `${Math.round(peAltKm)} × ${Math.round(apAltKm)} km`
              : '—',
          passed:
            Number.isFinite(peAltKm) &&
            Number.isFinite(apAltKm) &&
            peAltKm >= 60 &&
            peAltKm <= 160 &&
            apAltKm <= 450,
        },
        {
          id: 'dv',
          label: 'Apollo SPS Δv Budget',
          targetText: '≤ 1,100 m/s',
          currentText: `${view.totalDvMps.toFixed(0)} m/s`,
          passed: view.totalDvMps > 500 && view.totalDvMps <= 1100,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 25 (Advanced · RPO): Apollo 11 — Lunar Orbit Rendezvous (Moon SOI)
  {
    id: 'lesson-25-apollo-11-lor',
    number: 25,
    track: 'rpo',
    title: 'Apollo 11: Lunar Orbit Rendezvous (Moon SOI)',
    difficulty: 'Advanced',
    summary: 'Fly Lunar Module Eagle up its historic 15 × 111 km lunar ascent ellipse to intercept Command Module Columbia in 111 km Low Lunar Orbit—and execute the final braking burn to dock!',
    steps: [
      {
        text: 'Camera Focus is locked on the Moon in Patched Conics Moon SOI! LM Eagle is already climbing along a precision 15 × 111 km ellipse to intercept CSM Columbia right at Apolune (~57 min).',
        uiTarget: { testId: 'rpo-ca-distance', label: 'Closest Approach Telemetry', requireRightTab: 'intuition' },
      },
      {
        text: 'Notice the warning: Eagle meets Columbia at ~0.0 km, but its relative speed is ~23.4 m/s! Without braking, Eagle zips past Columbia and plunges back down to 15 km perilune.',
        uiTarget: { testId: 'tab-maneuvers', label: 'Maneuvers Tab', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Fire Prograde (~+23.4 m/s) on the pre-placed "Docking Brake @ Apolune" node (or click Match Velocity @ CA) to match Columbia’s circular 111 km orbit with CA < 2.0 km and v_rel < 5.0 m/s!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde / Retrograde Slider', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'At Apolune (111 km), Eagle is at the slow top of its 15 × 111 km ellipse—moving ~23.4 m/s SLOWER than Columbia in its circular 111 km orbit!',
      'Set Prograde to +23.4 m/s on "Docking Brake @ Apolune" (or press Match Velocity @ CA in the Rendezvous panel) to circularize right alongside Columbia!',
    ],
    workspaceDefaults: {
      groundTrackOpen: false,
      focusBodyId: 'moon',
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 100,
      selectFirstNode: true,
    },
    createDocument() {
      const m = buildApollo11LorMission();
      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-25-apollo-11-lor',
          title: 'Lesson 25: Apollo 11 — Lunar Orbit Rendezvous (Moon SOI)',
          instructions:
            'LM Eagle (15 × 111 km) intercepts CSM Columbia at 111 km Apolune in ~57 min! Brake Prograde (~+23.4 m/s) to match velocity (v_rel < 5.0 m/s), circularize above 90 km, and dock cleanly!',
          mode: 'advanced',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-25-apollo-11-lor',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: m.eagleInitial,
        maneuverLedger: [
          {
            id: 'l25-eagle-brake',
            burnEpochSec: m.interceptEpochSec,
            dvVnb: [0, 0, 0],
            label: 'Docking Brake @ Apolune',
          },
        ],
        pinnedGhosts: [],
        rendezvousTargets: [
          {
            id: 'l25-csm-columbia',
            label: 'CSM Columbia (111 km)',
            state: m.columbiaInitial,
            physicsModelId: 'keplerian',
            color: '#38bdf8',
            renderMovingTarget: true,
          },
        ],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const moonBody = CELESTIAL_BODIES.moon;
      const caKm = view.rendezvous
        ? view.rendezvous.closestApproach.distanceMeters / 1000
        : Number.POSITIVE_INFINITY;
      const vRelMps = view.rendezvous
        ? view.rendezvous.closestApproach.relativeSpeedMps
        : Number.POSITIVE_INFINITY;
      const finalSeg = view.segments[view.segments.length - 1]!;
      const finalPeAltKm =
        finalSeg.bodyId === 'moon'
          ? (finalSeg.elements.periapsisRadius - moonBody.radius) / 1000
          : Number.NaN;

      const criteria: LessonCriterion[] = [
        {
          id: 'ca',
          label: 'Columbia Closest Approach',
          targetText: '< 2.00 km',
          currentText: Number.isFinite(caKm) ? `${caKm.toFixed(2)} km` : '—',
          passed: caKm < 2.0,
        },
        {
          id: 'vrel',
          label: 'Docking Relative Speed (v_rel)',
          targetText: '< 5.0 m/s',
          currentText: Number.isFinite(vRelMps) ? `${vRelMps.toFixed(1)} m/s` : '—',
          passed: vRelMps < 5.0,
        },
        {
          id: 'llo',
          label: 'Matched Safe Lunar Orbit',
          targetText: 'Pe ≥ 90 km',
          currentText: Number.isFinite(finalPeAltKm) ? `${Math.round(finalPeAltKm)} km` : '—',
          passed: Number.isFinite(finalPeAltKm) && finalPeAltKm >= 90,
        },
        {
          id: 'dv',
          label: 'LM Ascent Docking Δv',
          targetText: '10 – 80 m/s',
          currentText: `${view.totalDvMps.toFixed(1)} m/s`,
          passed: view.totalDvMps >= 10 && view.totalDvMps <= 80,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 26 (Advanced · RPO): Inspect the Station for Free — The 2:1 Safety Ellipse ("Football")
  {
    id: 'lesson-26-safety-ellipse',
    number: 26,
    track: 'rpo',
    title: 'Inspect the Station: The 2:1 Safety Ellipse ("Football")',
    difficulty: 'Advanced',
    summary: 'Fire a single gentle Radial-In pulse from V-Bar station-keeping to enter a zero-drift 2:1 fly-around ellipse that loops completely around the station with zero propellant to maintain!',
    steps: [
      {
        text: 'You are parked motionless 6.0 km behind a 420 km LEO station on the V-Bar (see your yellow dot at V = −6 km, R = 0 in the V-Bar / R-Bar plot below!).',
        uiTarget: { testId: 'relative-motion-canvas', label: 'V-Bar / R-Bar Relative Plot', openBottomTab: 'relative_motion' },
      },
      {
        text: 'Do NOT touch Prograde (changing semi-major axis causes runaway secular drift!). Instead, open Maneuvers and use the RADIAL slider on "Radial Fly-Around Pulse".',
        uiTarget: { testId: 'slider-mn-radial', label: 'Radial-In / Radial-Out Slider', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Dial a gentle RADIAL-IN burn (negative Radial, ~−3.4 m/s) to wrap a closed 2:1 football around the station: zero drift (|Δa| < 150 m), R-Bar semi-axis 2.2–6.0 km, and Closest Approach 2.1–4.8 km (safely outside the 4×2 km AE)!',
        uiTarget: { testId: 'rpo-ca-distance', label: 'Closest Approach Telemetry', requireRightTab: 'intuition' },
      },
    ],
    hints: [
      'A pure Radial impulse tilts eccentricity while leaving orbital period (semi-major axis a) virtually unchanged—so you orbit the station in a closed 2:1 ellipse forever for free!',
      'From V = −6 km behind the station, Radial-Out (+3.4 m/s) loops backward behind you, while RADIAL-IN (−3.4 m/s) wraps cleanly right around the station at 3 km R-Bar × 6 km V-Bar!',
    ],
    workspaceDefaults: {
      openRelativePlot: true,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 100,
      selectFirstNode: true,
    },
    createDocument() {
      const aRef = EARTH.radius + 420_000;
      const incRad = 51.64 * DEG_TO_RAD;
      const raanRad = 30 * DEG_TO_RAD;
      // Target is 6.0 km ahead of Chaser on the exact same circular 420 km orbit
      const phaseRad = 6_000 / aRef;

      const chaserInitial = elementsToStateVector(
        {
          semiMajorAxis: aRef,
          eccentricity: 0,
          inclination: incRad,
          raan: raanRad,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      const targetInitial = elementsToStateVector(
        {
          semiMajorAxis: aRef,
          eccentricity: 0,
          inclination: incRad,
          raan: raanRad,
          argPeriapsis: 0,
          trueAnomaly: phaseRad,
        },
        EARTH.mu,
        0,
        'earth'
      );

      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-26-safety-ellipse',
          title: 'Lesson 26: Inspect the Station — The 2:1 Safety Ellipse ("Football")',
          instructions:
            'From 6.0 km behind the station on the V-Bar, fire a pure Radial-In pulse (~−3.4 m/s) to establish a zero-drift 2:1 inspection football cleanly outside the 4×2 km Approach Ellipsoid!',
          mode: 'advanced',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-26-safety-ellipse',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: chaserInitial,
        maneuverLedger: [
          {
            id: 'l26-radial-football',
            burnEpochSec: 60,
            dvVnb: [0, 0, 0],
            label: 'Radial Fly-Around Pulse',
          },
        ],
        pinnedGhosts: [],
        rendezvousTargets: [
          {
            id: 'l26-station',
            label: 'Target Station (420 km)',
            state: targetInitial,
            physicsModelId: 'keplerian',
            color: '#c084fc',
            renderMovingTarget: true,
          },
        ],
        editorNominalAngles: { raan: raanRad, argPeriapsis: 0 },
      };
    },
    evaluate(view) {
      const aRef = EARTH.radius + 420_000;
      const finalSeg = view.segments[view.segments.length - 1]!;
      const deltaAMeters = Math.abs(finalSeg.elements.semiMajorAxis - aRef);
      const rBarAmpKm = (finalSeg.elements.semiMajorAxis * finalSeg.elements.eccentricity) / 1000;
      const caKm = view.rendezvous
        ? view.rendezvous.closestApproach.distanceMeters / 1000
        : Number.POSITIVE_INFINITY;

      const criteria: LessonCriterion[] = [
        {
          id: 'zero-drift',
          label: 'Zero-Drift Period Match (|Δa|)',
          targetText: '< 150 m',
          currentText: `${Math.round(deltaAMeters)} m`,
          passed: deltaAMeters < 150,
        },
        {
          id: 'football-size',
          label: '2:1 Football R-Bar Semi-Axis (a·e)',
          targetText: '2.2 – 6.0 km',
          currentText: `${rBarAmpKm.toFixed(2)} km`,
          passed: rBarAmpKm >= 2.2 && rBarAmpKm <= 6.0,
        },
        {
          id: 'ae-clearance',
          label: 'Wraps Station Outside 4×2 km AE',
          targetText: 'CA 2.1 – 4.8 km',
          currentText: Number.isFinite(caKm) ? `${caKm.toFixed(2)} km` : '—',
          passed: caKm >= 2.1 && caKm <= 4.8,
        },
        {
          id: 'dv',
          label: 'Gentle Radial Pulse Budget',
          targetText: '1.5 – 10.0 m/s',
          currentText: `${view.totalDvMps.toFixed(2)} m/s`,
          passed: view.totalDvMps >= 1.5 && view.totalDvMps <= 10.0,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },

  // Lesson 27 (Advanced · RPO): Co-Elliptic Approach & Terminal Initiation (TI Burn)
  {
    id: 'lesson-27-coelliptic-ti',
    number: 27,
    track: 'rpo',
    title: 'Co-Elliptic Approach & Terminal Initiation (TI Burn)',
    difficulty: 'Advanced',
    summary: 'Ride a classic Gemini / Space Shuttle co-elliptic rail 15 km below the station, then fire the precision Terminal Initiation (TI) Prograde burn at the 27° elevation window to intercept!',
    steps: [
      {
        text: 'Watch the V-Bar / R-Bar plot below: you are flying 15 km below (−R-Bar) and 42 km behind (−V-Bar) the 420 km station, gliding smoothly forward along a flat co-elliptic rail!',
        uiTarget: { testId: 'relative-motion-canvas', label: 'V-Bar / R-Bar Co-Elliptic Rail', openBottomTab: 'relative_motion' },
      },
      {
        text: 'Open Maneuvers and select the pre-placed "TI Burn (Terminal Initiation)" node—positioned right at the classic ~27° elevation window (~35 km behind, 15 km below)!',
        uiTarget: { testId: 'tab-maneuvers', label: 'Maneuvers Tab', requireLeftTab: 'maneuvers' },
      },
      {
        text: 'Dial a gentle PROGRADE TI burn (~+4.2 m/s, ≤ 25 m/s) and watch your trajectory peel up off the −15 km rail and arc straight into the station (< 1.0 km Closest Approach)!',
        uiTarget: { testId: 'slider-mn-prograde', label: 'Prograde / Retrograde Slider', requireLeftTab: 'maneuvers' },
      },
    ],
    hints: [
      'A Hohmann-style Terminal Initiation burn from 405 km up to 420 km only requires Δv ≈ +4.23 m/s Prograde—half an orbit (~46 min) later you arrive right at the station!',
      'Set Prograde to +4.2 m/s on "TI Burn (Terminal Initiation)"—you can even switch to the 3D Prox LVLH camera or zoom the V-Bar / R-Bar plot to watch the approach arc!',
    ],
    workspaceDefaults: {
      openRelativePlot: true,
      overlayPreset: 'full',
      cameraPreset: 'free',
      recommendedTimeWarp: 100,
      selectFirstNode: true,
    },
    createDocument() {
      const aC = EARTH.radius + 405_000;
      const aT = EARTH.radius + 420_000;
      const incRad = 51.64 * DEG_TO_RAD;
      const raanRad = 35 * DEG_TO_RAD;
      const aTrans = 0.5 * (aC + aT);
      const tTrans = Math.PI * Math.sqrt((aTrans ** 3) / EARTH.mu);
      const wC = Math.sqrt(EARTH.mu / (aC ** 3));
      const wT = Math.sqrt(EARTH.mu / (aT ** 3));
      // Start 42 km behind on V-Bar so Chaser glides ~4.4 min along the flat -15 km co-elliptic rail into the exact TI window!
      const phase0 = 42_000 / aT;
      const tTi = Math.round((phase0 + wT * tTrans - Math.PI) / (wC - wT));

      const chaserInitial = elementsToStateVector(
        {
          semiMajorAxis: aC,
          eccentricity: 0,
          inclination: incRad,
          raan: raanRad,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      const targetInitial = elementsToStateVector(
        {
          semiMajorAxis: aT,
          eccentricity: 0,
          inclination: incRad,
          raan: raanRad,
          argPeriapsis: 0,
          trueAnomaly: phase0,
        },
        EARTH.mu,
        0,
        'earth'
      );

      return {
        schemaVersion: 1,
        meta: {
          id: 'lesson-27-coelliptic-ti',
          title: 'Lesson 27: Co-Elliptic Approach & Terminal Initiation (TI Burn)',
          instructions:
            'You are gliding along a co-elliptic rail 15 km below the 420 km station. Fire the pre-placed TI Burn (~+4.2 m/s Prograde) to climb cleanly into < 1.0 km Closest Approach within ≤ 25 m/s!',
          mode: 'advanced',
          locks: ['coe.all', 'body.switch', 'physics.switch'],
          activeLessonId: 'lesson-27-coelliptic-ti',
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: chaserInitial,
        maneuverLedger: [
          {
            id: 'l27-ti-burn',
            burnEpochSec: tTi,
            dvVnb: [0, 0, 0],
            label: 'TI Burn (Terminal Initiation)',
          },
        ],
        pinnedGhosts: [],
        rendezvousTargets: [
          {
            id: 'l27-station',
            label: 'Target Station (420 km)',
            state: targetInitial,
            physicsModelId: 'keplerian',
            color: '#c084fc',
            renderMovingTarget: true,
          },
        ],
        editorNominalAngles: { raan: raanRad, argPeriapsis: 0 },
      };
    },
    evaluate(view, _doc, body) {
      const caKm = view.rendezvous
        ? view.rendezvous.closestApproach.distanceMeters / 1000
        : Number.POSITIVE_INFINITY;
      const finalSeg = view.segments[view.segments.length - 1]!;
      const apAltKm =
        finalSeg.elements.apoapsisRadius !== null
          ? (finalSeg.elements.apoapsisRadius - body.radius) / 1000
          : Number.POSITIVE_INFINITY;

      const criteria: LessonCriterion[] = [
        {
          id: 'ca',
          label: 'Station Intercept (Closest Approach)',
          targetText: '< 1.00 km',
          currentText: Number.isFinite(caKm) ? `${caKm.toFixed(2)} km` : '—',
          passed: caKm < 1.0,
        },
        {
          id: 'climb',
          label: 'Transfer Arc Reaches Station Altitude',
          targetText: 'Ap ≥ 417 km',
          currentText: Number.isFinite(apAltKm) ? `${Math.round(apAltKm)} km` : '—',
          passed: Number.isFinite(apAltKm) && apAltKm >= 417,
        },
        {
          id: 'dv',
          label: 'Precision TI Burn Budget',
          targetText: '2.0 – 25.0 m/s',
          currentText: `${view.totalDvMps.toFixed(2)} m/s`,
          passed: view.totalDvMps >= 2.0 && view.totalDvMps <= 25.0,
        },
      ];
      return { criteria, allPassed: criteria.every((c) => c.passed) };
    },
  },
];

export function getLessonById(id: string | undefined): LessonDefinition | undefined {
  if (!id) return undefined;
  return GUIDED_LESSONS.find((l) => l.id === id);
}
