import type { CelestialBody } from '../../physics/types';
import type {
  CameraPresetId,
  DerivedSimulationView,
  SimulationDocument,
} from '../../state/types';
import { CELESTIAL_BODIES, DEG_TO_RAD, RAD_TO_DEG } from '../../physics/constants/bodies';
import { elementsToStateVector } from '../../physics/kepler/coe';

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
  readonly title: string;
  readonly difficulty: 'Beginner' | 'Intermediate';
  readonly summary: string;
  readonly steps: readonly string[];
  readonly hints: readonly string[];
  /** Applied on lesson launch; NEVER overrides accessibility/theme preferences (Round-2 Fix #5) */
  readonly workspaceDefaults: {
    readonly groundTrackOpen?: boolean;
    readonly overlayPreset?: 'full' | 'minimal';
    readonly cameraPreset?: CameraPresetId;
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
    title: 'Shape & Size (a and e)',
    difficulty: 'Beginner',
    summary: 'Stretch a circular orbit into a target ellipse and observe Kepler’s 2nd Law.',
    steps: [
      'Adjust Semi-Major Axis (a) to 14,000 km to match the violet target orbit’s size.',
      'Increase Eccentricity (e) to 0.40 so your Periapsis and Apoapsis align with the target.',
      'Press Space to watch speed surge near Periapsis and slow near Apoapsis!',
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
    title: 'Tilting & Twisting in 3D (i, Ω, ω)',
    difficulty: 'Beginner',
    summary: 'Master the 3 Euler angles that orient any orbital plane in 3D space.',
    steps: [
      'Raise Inclination (i) from 0° to 45° to tilt the orbit out of the equatorial plane.',
      'Swivel RAAN (Ω) to 90° to rotate the Ascending Node around Earth’s spin axis.',
      'Spin Argument of Periapsis (ω) to 60° so Periapsis matches the violet target orbit.',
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
    title: 'Your First Burn: Circularize!',
    difficulty: 'Beginner',
    summary: 'Use a KSP-style Prograde maneuver node at Apoapsis to turn an ellipse into a circle.',
    steps: [
      'Direct COE sliders are locked—switch to the Maneuvers tab and click "+ Ap" to place a burn at Apoapsis.',
      'Drag the green Prograde handle (or Prograde slider) outward until Periapsis rises to match Apoapsis (6,000 km).',
      'Keep Eccentricity below 0.02 and Δv within 1,400 m/s.',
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
    title: 'The Hohmann Transfer (LEO → GEO)',
    difficulty: 'Intermediate',
    summary: 'Chain two sequential burns to transfer efficiently from 400 km LEO to 35,786 km Geostationary Orbit.',
    steps: [
      'Click "+ Now" in Maneuvers to add Burn #1 in LEO, and fire Prograde (~2,425 m/s) until transfer Apoapsis reaches 35,786 km.',
      'Click "+ Ap" to chain Burn #2 at the transfer ellipse’s Apoapsis!',
      'Fire Prograde (~1,467 m/s) at Burn #2 until your final orbit circularizes on the violet GEO ring.',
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
    title: 'Why Plane Changes Are Expensive',
    difficulty: 'Intermediate',
    summary: 'Discover why tilting an orbit at Apoapsis costs a fraction of the fuel needed at Periapsis.',
    steps: [
      'First try placing a Normal burn at Periapsis ("+ Pe")—notice how huge the Δv is because speed is ~9.4 km/s!',
      'Delete that burn, place a burn at Apoapsis ("+ Ap") where speed is lowest (~2.5 km/s).',
      'Use Normal (+ slight Retrograde to keep speed constant) to tilt to i = 25° ± 2° using ≤ 1,500 m/s Δv!',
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
    title: 'Ground Tracks: Park Over One Longitude (GEO)',
    difficulty: 'Intermediate',
    summary: 'Watch the 2D Ground Track collapse from a sinusoidal wave into a figure-8 and finally a stationary dot!',
    steps: [
      'Notice the 2D Ground Track drawer opened below—your sinusoidal track drifts westward each orbit.',
      'Set Semi-Major Axis (a) to 42,164 km so your orbital period matches Earth’s 23h 56m sidereal day (watch the wave become a figure-8!).',
      'Set Eccentricity (e) → 0 and Inclination (i) → 0° so the figure-8 collapses into a single stationary Geostationary dot!',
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
    title: 'Phasing & Orbital Rendezvous',
    difficulty: 'Intermediate',
    summary: 'Slow down to speed up! Drop into a smaller, faster phasing orbit to catch a moving target spacecraft ahead of you.',
    steps: [
      'A violet moving target spacecraft is 30° ahead of you in the exact same 10,000 km circular orbit!',
      'Add a burn ("+ Now") and fire RETROGRADE (around −185 m/s) to drop into a smaller, shorter-period phasing ellipse.',
      'Watch the violet Target Closest Approach readout drop below 350 km as you catch up on the next pass!',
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
];

export function getLessonById(id: string | undefined): LessonDefinition | undefined {
  if (!id) return undefined;
  return GUIDED_LESSONS.find((l) => l.id === id);
}
