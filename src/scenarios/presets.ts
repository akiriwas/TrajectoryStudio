import type { SimulationDocument } from '../state/types';
import type { BodyId } from '../physics/types';
import { CELESTIAL_BODIES, DEG_TO_RAD } from '../physics/constants/bodies';
import { elementsToStateVector } from '../physics/kepler/coe';
import { parseTleText } from '../physics/validation/tleParser';
import { propagateSgp4State } from '../physics/propagators/sgp4Adapter';
import {
  buildApollo8FreeReturnMission,
  buildApolloTeiReturnMission,
  buildArtemis1DroMission,
  buildArtemis2FreeReturnMission,
  buildTargetedFlybyInitialState,
} from '../physics/ephemeris/encounters';
import {
  buildApollo11LorMission,
  buildArtemis3DualLanderMission,
  buildIssRendezvousMission,
} from '../physics/rendezvous/analysis';
import {
  buildCoEllipticApproachMission,
  buildFootballFlyAroundMission,
} from '../physics/rendezvous/lvlh';
import {
  createArtemisNrhoState,
  createCr3bpL1LyapunovState,
  createCr3bpL2HaloState,
  createCr3bpL4TadpoleState,
} from '../physics/propagators/cr3bpNbody';

const EARTH = CELESTIAL_BODIES.earth;
const MOON = CELESTIAL_BODIES.moon;

/** Authentic ISS sample TLE (valid checksums) for offline SGP4 exploration */
export const SAMPLE_ISS_TLE = {
  name: 'ISS (ZARYA)',
  line1: '1 25544U 98067A   24330.51412037  .00016717  00000-0  29980-3 0  9998',
  line2: '2 25544  51.6400 247.4627 0006703 130.5360 325.0288 15.49815350483750',
} as const;

export interface RealWorldPreset {
  readonly id: string;
  readonly name: string;
  readonly category: 'LEO' | 'MEO' | 'GEO' | 'HEO / Transfer' | 'Multi-Body' | 'CR3BP / Lagrange';
  readonly tagline: string;
  readonly educationNote: string;
  readonly recommendedGroundTrack?: boolean;
  readonly recommendedRelativePlot?: boolean;
  readonly recommendedTimeWarp?: number;
  readonly recommendedFocusBody?: BodyId;
  createDocument(): SimulationDocument;
}

export const REAL_WORLD_PRESETS: readonly RealWorldPreset[] = [
  {
    id: 'preset-iss',
    name: 'ISS (International Space Station)',
    category: 'LEO',
    tagline: '420 km · 51.6° · 92.9 min period (SGP4 TLE)',
    educationNote:
      'Orbits in Low Earth Orbit at 51.6° inclination (allowing launches from both Cape Canaveral and Baikonur). Loaded with native SGP4 TLE propagation—click "Convert to Sandbox Orbit" to edit or plan rendezvous burns!',
    recommendedGroundTrack: true,
    createDocument() {
      const parsed = parseTleText(
        `${SAMPLE_ISS_TLE.name}\n${SAMPLE_ISS_TLE.line1}\n${SAMPLE_ISS_TLE.line2}`
      );
      const epochSec = parsed.ok ? parsed.record.epochSec : 0;
      const st = propagateSgp4State(SAMPLE_ISS_TLE, epochSec);
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-iss',
          title: 'ISS (ZARYA) — SGP4 TLE',
          instructions:
            'Propagated via Vallado SGP4 from a real ISS Two-Line Element set. Switch to "Convert to Sandbox Orbit" in the Advanced drawer to modify COEs or add maneuver nodes.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: epochSec,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'sgp4',
        initialState: st,
        tleRecord: { ...SAMPLE_ISS_TLE },
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 247.46 * DEG_TO_RAD, argPeriapsis: 130.54 * DEG_TO_RAD },
      };
    },
  },
  {
    id: 'preset-sso-j2',
    name: 'Sun-Synchronous Orbit (J₂ Precession)',
    category: 'LEO',
    tagline: '700 km · 98.19° retrograde · J₂ RK45 (+0.986°/day Ω̇)',
    educationNote:
      'Tilted slightly retrograde (98.19°) so Earth’s equatorial bulge (J₂) precesses the Line of Nodes eastward by +360°/year—keeping the orbit fixed relative to the Sun! A static Keplerian ghost is pinned so you can watch J₂ drift live at high time warp.',
    recommendedGroundTrack: false,
    createDocument() {
      const st = elementsToStateVector(
        {
          semiMajorAxis: EARTH.radius + 700_000,
          eccentricity: 0.001,
          inclination: 98.19 * DEG_TO_RAD,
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
          id: 'preset-sso-j2',
          title: 'Sun-Synchronous Orbit (J₂ Oblateness)',
          instructions:
            'Running numerical J₂ RK45! Increase Time Warp to 20,000× and press Space to watch the orbital plane visibly precess away from the dashed Keplerian baseline ghost.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'j2_rk45',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [
          {
            id: 'sso-kepler-ref',
            label: 'Unperturbed Keplerian Ref',
            state: st,
            physicsModelId: 'keplerian',
          },
        ],
        editorNominalAngles: { raan: 35 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-leo-drag-decay',
    name: 'VLEO Atmospheric Drag Decay (225 km)',
    category: 'LEO',
    tagline: '225 km · 51.6° · J₂ + Exponential Atmosphere · Rapid Spiral-In Re-Entry',
    educationNote:
      'In Very Low Earth Orbit (~225 km), Earth’s upper thermosphere is dense enough to steal orbital energy every revolution! Compare the spiraling J₂ + Drag path against the dashed unperturbed Keplerian ghost, or raise Semi-Major Axis (a) above 400 km to escape rapid decay.',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 2_000,
    createDocument() {
      const st = elementsToStateVector(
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
          id: 'preset-leo-drag-decay',
          title: 'VLEO Atmospheric Drag Decay (J₂ + US Std Atm 1976)',
          instructions:
            'Active J₂ + Atmospheric Drag RK45 (C_D·A/m = 0.060 m²/kg)! Watch the orbit visibly spiral inward toward re-entry compared to the dashed starting orbit. Adjust Drag C_D·A/m in Advanced or raise altitude (a) above 400 km to see exponential atmospheric density drop off!',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'j2_rk45',
        dragConfig: { enabled: true, cdAreaOverMass: 0.06 },
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [
          {
            id: 'vleo-initial-ghost',
            label: 'Initial 225 km Orbit',
            state: st,
            physicsModelId: 'keplerian',
          },
        ],
        editorNominalAngles: { raan: 25 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-hubble',
    name: 'Hubble Space Telescope',
    category: 'LEO',
    tagline: '540 km · 28.5° · 95.4 min period',
    educationNote:
      'Launched from Kennedy Space Center (latitude 28.5°N) directly into an inclination equal to the launch site latitude—minimizing plane-change fuel.',
    recommendedGroundTrack: true,
    createDocument() {
      const st = elementsToStateVector(
        {
          semiMajorAxis: EARTH.radius + 540_000,
          eccentricity: 0.0003,
          inclination: 28.47 * DEG_TO_RAD,
          raan: 20 * DEG_TO_RAD,
          argPeriapsis: 45 * DEG_TO_RAD,
          trueAnomaly: 0.5,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: { id: 'preset-hubble', title: 'Hubble Space Telescope (LEO)', mode: 'advanced', locks: [] },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 20 * DEG_TO_RAD, argPeriapsis: 45 * DEG_TO_RAD },
      };
    },
  },
  {
    id: 'preset-artemis-3',
    name: 'Artemis III — Dual-Lander LEO Rendezvous',
    category: 'LEO',
    tagline: '33° LEO · Orion (555 km) → Blue Moon Mk2 (440 km) & Starship HLS (381 km)',
    educationNote:
      'NASA’s restructured Artemis III crewed LEO systems test! Three vehicles orbit in a shared 33° plane: Orion (555 km), Blue Origin Blue Moon Mk2 (440 km), and SpaceX Starship V3 HLS (381 km). Phase 1 Hohmann burns to Blue Moon are pre-loaded — switch Active Target to Starship HLS in the right panel to chain Phase 2 down to 381 km!',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 100,
    createDocument() {
      const m = buildArtemis3DualLanderMission();
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-artemis-3',
          title: 'Artemis III — Orion, Blue Moon & Starship LEO Rendezvous',
          instructions:
            'NASA Artemis III Dual-Lander LEO Campaign (i = 33°)! Phase 1 burns transfer Orion (555 km) down to dock with Blue Origin Blue Moon Mk2 (440 km). In the Rendezvous card on the right, switch Active Target to "Starship V3 HLS (381 km)" and add Phase 2 Retrograde burns to drop down and dock nose-to-nose with SpaceX Starship!',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: m.orionInitial,
        maneuverLedger: [
          {
            id: 'a3-phase1-deboost',
            burnEpochSec: m.phase1Burn1EpochSec,
            dvVnb: m.phase1Burn1DvVnb,
            label: 'P1 De-Boost',
          },
          {
            id: 'a3-phase1-brake',
            burnEpochSec: m.phase1Burn2EpochSec,
            dvVnb: m.phase1Burn2DvVnb,
            label: 'P1 Brake (440 km)',
          },
        ],
        pinnedGhosts: [],
        rendezvousTargets: [
          {
            id: 'artemis3-blue-moon',
            label: 'Blue Moon Mk2 (440 km)',
            state: m.blueMoonInitial,
            physicsModelId: 'keplerian',
            color: '#38bdf8',
            renderMovingTarget: true,
          },
          {
            id: 'artemis3-starship',
            label: 'Starship V3 HLS (381 km)',
            state: m.starshipInitial,
            physicsModelId: 'keplerian',
            color: '#c084fc',
            renderMovingTarget: true,
          },
        ],
        editorNominalAngles: { raan: 25 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-iss-rendezvous',
    name: 'Crew Dragon → ISS Phasing & Rendezvous',
    category: 'LEO',
    tagline: '395 km Chaser → 420 km ISS · 51.6° · +18° Phase Catch-Up',
    educationNote:
      'Classic ISS rendezvous! Crew Dragon starts 25 km lower and 18° behind the ISS. Because lower orbits have shorter periods, Dragon naturally catches up — use Lookahead (1×–5× orbits) and drop a Prograde transfer + Match Velocity burn to dock!',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 100,
    createDocument() {
      const m = buildIssRendezvousMission();
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-iss-rendezvous',
          title: 'Crew Dragon → ISS LEO Phasing & Rendezvous',
          instructions:
            'Crew Dragon (395 km) is chasing the ISS (420 km, +18° ahead)! Increase Lookahead Orbits in the Rendezvous card to watch Dragon catch up, then add a Hohmann transfer + Match Velocity burn to rendezvous!',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: m.dragonInitial,
        maneuverLedger: [],
        pinnedGhosts: [],
        rendezvousTargets: [
          {
            id: 'iss-station-target',
            label: 'ISS (420 km)',
            state: m.issInitial,
            physicsModelId: 'keplerian',
            color: '#a78bfa',
            renderMovingTarget: true,
          },
        ],
        editorNominalAngles: { raan: 40 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-rpo-football',
    name: '2:1 Safety Ellipse ("Football" Fly-Around)',
    category: 'LEO',
    tagline: '420 km Proximity Ops · 10 km V-Bar × 5 km R-Bar · Zero-Burn Bounded Loop',
    educationNote:
      'A classic Clohessy–Wiltshire inspection orbit! Because Chaser and Target share the EXACT same semi-major axis (equal orbital period) with a tiny eccentricity offset, the Chaser naturally circles the Target in a closed 2:1 ellipse forever with zero fuel — watch it trace a perfect football in the V-Bar / R-Bar plot!',
    recommendedRelativePlot: true,
    recommendedTimeWarp: 100,
    createDocument() {
      const m = buildFootballFlyAroundMission();
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-rpo-football',
          title: '2:1 Safety Ellipse ("Football" Fly-Around · LVLH)',
          instructions:
            'Open the bottom Rendezvous (V-Bar / R-Bar) plot and press Space! Watch the Chaser glide around the Target in an exact 10 km × 5 km 2:1 safety ellipse with zero thruster burns, cleanly outside the NASA 4×2 km Approach Ellipsoid.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: m.chaserInitial,
        maneuverLedger: [],
        pinnedGhosts: [],
        rendezvousTargets: [
          {
            id: 'rpo-football-station',
            label: 'Target Station (420 km)',
            state: m.targetInitial,
            physicsModelId: 'keplerian',
            color: '#c084fc',
            renderMovingTarget: true,
          },
        ],
        editorNominalAngles: { raan: 30 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-rpo-coelliptic',
    name: 'Co-Elliptic Approach (Gemini / Shuttle Profile)',
    category: 'LEO',
    tagline: '405 km Rail → 420 km Target · R-Bar = −15 km · Steady Closing Drift',
    educationNote:
      'Used by Gemini, Apollo, and Space Shuttle rendezvous! Orbiting 15 km lower keeps R-Bar constant while orbital mechanics gives a steady, predictable along-track catch-up rate (dy/dt = −1.5·n·x₀ ≈ +25 m/s) right beneath the station until your terminal phase burn!',
    recommendedRelativePlot: true,
    recommendedTimeWarp: 100,
    createDocument() {
      const m = buildCoEllipticApproachMission();
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-rpo-coelliptic',
          title: 'Co-Elliptic Approach (R-Bar = −15 km Rail)',
          instructions:
            'Watch the Chaser glide smoothly rightward along the R-Bar = −15 km co-elliptic rail in the V-Bar / R-Bar plot! Try adding a tiny +4 m/s Prograde burn at "+ Now" to hop up into the station’s 4×2 km Approach Ellipsoid.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: m.chaserInitial,
        maneuverLedger: [],
        pinnedGhosts: [],
        rendezvousTargets: [
          {
            id: 'rpo-coelliptic-station',
            label: 'Target Station (420 km)',
            state: m.targetInitial,
            physicsModelId: 'keplerian',
            color: '#38bdf8',
            renderMovingTarget: true,
          },
        ],
        editorNominalAngles: { raan: 35 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-gps',
    name: 'GPS Navigation (MEO)',
    category: 'MEO',
    tagline: '20,180 km · 55.0° · 11h 58m (Half-Sidereal Day)',
    educationNote:
      'Completes exactly two revolutions per Earth sidereal rotation, repeating the exact same ground track every single day.',
    recommendedGroundTrack: true,
    createDocument() {
      const st = elementsToStateVector(
        {
          semiMajorAxis: 26_560_000,
          eccentricity: 0.005,
          inclination: 55 * DEG_TO_RAD,
          raan: 60 * DEG_TO_RAD,
          argPeriapsis: 0,
          trueAnomaly: 0,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: { id: 'preset-gps', title: 'GPS Navigation Constellation (MEO)', mode: 'advanced', locks: [] },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 60 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-geo',
    name: 'Geostationary Orbit (GEO)',
    category: 'GEO',
    tagline: '35,786 km · 0.0° · Stationary Ground Track',
    educationNote:
      'Matches Earth’s sidereal rotation (23h 56m 04s) above the equator. Open the 2D Ground Track to see it park over a single longitude—then tilt inclination i slightly to watch a figure-8 analemma appear!',
    recommendedGroundTrack: true,
    createDocument() {
      const aGeo = Math.cbrt(EARTH.mu / (EARTH.rotationRate * EARTH.rotationRate));
      const st = elementsToStateVector(
        { semiMajorAxis: aGeo, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: { id: 'preset-geo', title: 'Geostationary Orbit (GEO)', mode: 'advanced', locks: [] },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-molniya',
    name: 'Molniya High-Latitude Orbit',
    category: 'HEO / Transfer',
    tagline: '600 × 39,750 km · e = 0.722 · i = 63.43° · ω = 270°',
    educationNote:
      'Uses the “critical inclination” 63.435° where 5cos²(i) − 1 = 0, eliminating J₂ apsidal rotation! With ω = 270°, the satellite hangs slowly over the northern hemisphere for ~8 hours per 12h orbit.',
    recommendedGroundTrack: true,
    createDocument() {
      const st = elementsToStateVector(
        {
          semiMajorAxis: 26_554_000,
          eccentricity: 0.722,
          inclination: 63.435 * DEG_TO_RAD,
          raan: 40 * DEG_TO_RAD,
          argPeriapsis: 270 * DEG_TO_RAD,
          trueAnomaly: 180 * DEG_TO_RAD,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: { id: 'preset-molniya', title: 'Molniya High-Latitude Orbit', mode: 'advanced', locks: [] },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 40 * DEG_TO_RAD, argPeriapsis: 270 * DEG_TO_RAD },
      };
    },
  },
  {
    id: 'preset-gto',
    name: 'Geostationary Transfer Orbit (GTO)',
    category: 'HEO / Transfer',
    tagline: '250 × 35,786 km · e = 0.728 · i = 28.5°',
    educationNote:
      'Classic rocket drop-off ellipse for GEO satellites. Try adding a combined Prograde + Normal burn at Apoapsis to circularize and zero out inclination in one efficient burn!',
    recommendedGroundTrack: false,
    createDocument() {
      const rp = EARTH.radius + 250_000;
      const ra = EARTH.radius + 35_786_000;
      const st = elementsToStateVector(
        {
          semiMajorAxis: 0.5 * (rp + ra),
          eccentricity: (ra - rp) / (ra + rp),
          inclination: 28.5 * DEG_TO_RAD,
          raan: 0,
          argPeriapsis: 0,
          trueAnomaly: 35 * DEG_TO_RAD,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: { id: 'preset-gto', title: 'Geostationary Transfer Orbit (GTO)', mode: 'advanced', locks: [] },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-artemis-nrho',
    name: 'NASA Artemis / Lunar Gateway 9:2 NRHO',
    category: 'CR3BP / Lagrange',
    tagline: 'Idealized CR3BP · 9:2 Southern NRHO (T = 6.68d · 1,825 × 70,138 km)',
    educationNote:
      'The exact baseline orbit of NASA’s Lunar Gateway space station! This 3D Southern Near-Rectilinear Halo Orbit skims 1,825 km above the Moon’s North Pole and loiters 70,138 km over the South Pole—maintaining continuous Earth DSN line-of-sight and near-zero eclipses.',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 20_000,
    recommendedFocusBody: 'moon',
    createDocument() {
      const st = createArtemisNrhoState(0);
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-artemis-nrho',
          title: 'NASA Artemis / Lunar Gateway 9:2 Southern NRHO (CR3BP)',
          instructions:
            'NASA Lunar Gateway 9:2 Southern NRHO in Idealized Earth–Moon CR3BP! Focused on the Moon in the Co-Rotating frame so you can see the tall 3D polar loop looming over the Lunar South Pole. Try enabling NASA DSN Auto in Track ▾ to verify uninterrupted Earth comms!',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_moon_cr3bp',
        primaryBodyId: 'earth',
        physicsModelId: 'nbody_rk45',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-cr3bp-l2-halo',
    name: 'Earth–Moon L₂ 3D Northern Halo Orbit',
    category: 'CR3BP / Lagrange',
    tagline: 'Idealized CR3BP · 3D Halo behind Moon (T = 14.7d) · C_J Conserved',
    educationNote:
      'Used by lunar far-side communications relays (like Queqiao) so a spacecraft stays in simultaneous line-of-sight of both Earth and the far side of the Moon! Click Focus → Moon or toggle Inertial ↔ Co-Rotating!',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 50_000,
    createDocument() {
      const st = createCr3bpL2HaloState(0);
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-cr3bp-l2-halo',
          title: 'Earth–Moon L₂ 3D Northern Halo (CR3BP)',
          instructions:
            'Running Idealized Circular Earth–Moon CR3BP in the Co-Rotating Frame! Click Focus → Moon to inspect the 3D out-of-plane Halo loop behind the Moon, or toggle Inertial ↔ Co-Rotating at top-left.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_moon_cr3bp',
        primaryBodyId: 'earth',
        physicsModelId: 'nbody_rk45',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-cr3bp-l4-tadpole',
    name: 'Earth–Moon L₄ Trojan / Tadpole Stability',
    category: 'CR3BP / Lagrange',
    tagline: 'Idealized CR3BP · Yoshida 4th-Order Symplectic · Stable L₄ Libration',
    educationNote:
      'Because Earth/Moon mass ratio μ* ≈ 0.01216 < 0.03852, the triangular Lagrange points L₄ and L₅ are naturally stable! Perturbed 4,500 km off L₄, Coriolis forces gently curl the spacecraft into a bounded tadpole loop under symplectic Yoshida integration.',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 100_000,
    createDocument() {
      const st = createCr3bpL4TadpoleState(0);
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-cr3bp-l4-tadpole',
          title: 'Earth–Moon L₄ Trojan Tadpole (Yoshida Symplectic)',
          instructions:
            'Propagated with 4th-Order Symplectic Yoshida in Idealized CR3BP! Watch the Jacobi Constant C_J stay invariant (<1e-6) as the spacecraft librates calmly around the green L₄ equilateral point.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_moon_cr3bp',
        primaryBodyId: 'earth',
        physicsModelId: 'nbody_yoshida',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-cr3bp-l1-lyapunov',
    name: 'Earth–Moon L₁ Gateway Lyapunov Orbit',
    category: 'CR3BP / Lagrange',
    tagline: 'Idealized CR3BP · Planar Periodic Loop at L₁ (T = 12.2d)',
    educationNote:
      'A classic planar periodic Lyapunov orbit circling the unstable Earth–Moon L₁ saddle point directly between Earth and the Moon—a low-energy staging gateway to lunar orbit.',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 50_000,
    createDocument() {
      const st = createCr3bpL1LyapunovState(0);
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-cr3bp-l1-lyapunov',
          title: 'Earth–Moon L₁ Lyapunov Orbit (CR3BP)',
          instructions:
            'Watch the periodic Lyapunov loop between Earth and Moon in the Co-Rotating Frame! Try switching to Inertial view to see what this same path looks like from deep space.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_moon_cr3bp',
        primaryBodyId: 'earth',
        physicsModelId: 'nbody_rk45',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-artemis-1',
    name: 'Artemis I — Lunar Powered Flyby & DRO',
    category: 'Multi-Body',
    tagline: 'Nov 2022 · 130 km Outbound Powered Flyby (OPF) → 54,000 km Distant Retrograde Orbit',
    educationNote:
      'NASA’s uncrewed Orion flight test! Skims 130 km over the Moon for its Outbound Powered Flyby (OPF-1) burn, climbs to 54,000 km apolune (~440,000 km from Earth), and fires DRO Insertion (DRI) to enter a high-altitude circular Distant Retrograde Orbit inside the Moon’s SOI!',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 20_000,
    createDocument() {
      const mission = buildArtemis1DroMission();
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-artemis-1',
          title: 'Artemis I — 130 km Powered Flyby & DRO (Patched Conics)',
          instructions:
            'Full NASA Artemis I 2-burn trajectory! Both OPF-1 (130 km perilune) and DRI (54,000 km Distant Retrograde Insertion) are pre-planned in the Maneuvers tab. Press Space to fly the full Earth → Moon DRO mission, or click Focus → Moon to inspect the giant retrograde loop!',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: mission.initialState.epochSec,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: mission.initialState,
        maneuverLedger: [
          {
            id: 'artemis1-opf1',
            burnEpochSec: mission.opfEpochSec,
            dvVnb: [mission.opfRetrogradeDvMps, 0, 0],
            label: 'OPF-1 @ 130 km Perilune',
          },
          {
            id: 'artemis1-dri',
            burnEpochSec: mission.driEpochSec,
            dvVnb: [mission.driProgradeDvMps, 0, 0],
            label: 'DRI @ 54,000 km DRO',
          },
        ],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-artemis-2',
    name: 'Artemis II — Crewed Lunar Free-Return Flyby',
    category: 'Multi-Body',
    tagline: 'Crewed Orion · 7,500 km Far-Side Flyby → Unpowered Free-Return to Earth',
    educationNote:
      'NASA’s first crewed lunar mission since Apollo! Loops 7,500 km beyond the lunar far side (~393,600 km from Earth) on a pure passive free-return trajectory—using only the Moon’s gravity to sling the crew safely back into Earth’s atmospheric re-entry corridor with zero lunar burns required!',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 20_000,
    createDocument() {
      const mission = buildArtemis2FreeReturnMission();
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-artemis-2',
          title: 'Artemis II — Crewed Lunar Free-Return Flyby (Patched Conics)',
          instructions:
            'Authentic Artemis II crewed free-return trajectory! Notice how Orion swings 7,500 km past the lunar far side and returns straight to Earth with zero lunar burns. Try enabling NASA DSN Auto in Track ▾ to watch the far-side LUNAR BLACKOUT during flyby!',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: mission.initialState.epochSec,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: mission.initialState,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-apollo-8',
    name: 'Apollo 8 — Lunar Free-Return & LOI-1 Capture',
    category: 'Multi-Body',
    tagline: 'Dec 1968 · Earth LEO → 111 km Far-Side Perilune → Free-Return / LLO Capture',
    educationNote:
      'The iconic December 1968 “Earthrise” mission! Launches on a free-return trajectory looping behind the Moon at 111 km altitude so even an engine failure returns the crew safely to Earth. Open Maneuvers and fire the pre-placed LOI-1 burn Retrograde (~−935 m/s) at perilune to capture into circular 111 km Low Lunar Orbit!',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 20_000,
    createDocument() {
      const mission = buildApollo8FreeReturnMission();
      const dvHint = Math.round(mission.loiRetrogradeDvMps);
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-apollo-8',
          title: 'Apollo 8 — Lunar Free-Return & LOI-1 (Patched Conics)',
          instructions: `Apollo 8 Free-Return trajectory (111 km far-side perilune)! Notice how the unburned trajectory loops around the Moon and returns straight toward Earth. Switch to the Maneuvers tab, select "LOI-1 @ 111 km Perilune", and dial Prograde to ${dvHint} m/s (Retrograde) to capture into a circular 111 km Low Lunar Orbit — then click Focus → Moon!`,
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: mission.initialState.epochSec,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: mission.initialState,
        maneuverLedger: [
          {
            id: 'apollo8-loi1',
            burnEpochSec: mission.periluneEpochSec,
            dvVnb: [0, 0, 0],
            label: 'LOI-1 @ 111 km Perilune',
          },
        ],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-apollo-11-lor',
    name: 'Apollo 11 — Lunar Orbit Rendezvous (LOR)',
    category: 'Multi-Body',
    tagline: 'Moon SOI · Eagle LM (15 × 111 km) → Columbia CSM (111 km LLO)',
    educationNote:
      'July 1969 in Lunar Orbit! Lunar Module Eagle rises from 15 km perilune along a precision ascent ellipse to intercept Command Module Columbia right at 111 km apolune (~57 min later). Click "Match Velocity @ CA" (~+23.4 m/s Prograde) to dock in lunar orbit!',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 100,
    recommendedFocusBody: 'moon',
    createDocument() {
      const m = buildApollo11LorMission();
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-apollo-11-lor',
          title: 'Apollo 11 — Lunar Orbit Rendezvous (Moon SOI)',
          instructions:
            'Lunar Module Eagle (15 × 111 km) is climbing toward Command Module Columbia in 111 km Low Lunar Orbit! Watch the KSP-style Closest Approach chevrons meet at apolune (~57 min), then click "Match Velocity @ CA" (or fire +23.4 m/s Prograde at Apolune) to dock!',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: m.eagleInitial,
        maneuverLedger: [],
        pinnedGhosts: [],
        rendezvousTargets: [
          {
            id: 'apollo11-csm-columbia',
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
  },
  {
    id: 'preset-apollo-tei-return',
    name: 'Apollo Trans-Earth Injection (TEI) Return',
    category: 'Multi-Body',
    tagline: '111 km Circular LLO → Far-Side TEI Burn (+920 m/s) → Earth Re-Entry',
    educationNote:
      'The return-home counterpart to Apollo 8 LOI-1! You begin in a 111 km circular Low Lunar Orbit around the Moon. Open Maneuvers, select "TEI Burn @ Far Side", and fire Prograde (~+920 m/s) behind the Moon to escape Lunar SOI and drop straight back toward Earth!',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 2_000,
    recommendedFocusBody: 'moon',
    createDocument() {
      const mission = buildApolloTeiReturnMission();
      const dvHint = Math.round(mission.teiProgradeDvMps);
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-apollo-tei-return',
          title: 'Apollo Trans-Earth Injection (TEI) Return (Patched Conics)',
          instructions: `You are orbiting 111 km above the Moon! Open the Maneuvers tab, select "TEI Burn @ Far Side", and dial Prograde to +${dvHint} m/s to escape the Moon’s SOI and fly home to Earth — then switch Focus → Earth to watch the return leg!`,
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: mission.initialState.epochSec,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: mission.initialState,
        maneuverLedger: [
          {
            id: 'apollo-tei-burn',
            burnEpochSec: mission.teiEpochSec,
            dvVnb: [0, 0, 0],
            label: 'TEI Burn @ Far Side',
          },
        ],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-lunar-south-pole-frozen',
    name: 'Lunar South Pole Frozen Relay (Artemis ELFO)',
    category: 'Multi-Body',
    tagline: 'Moon SOI · 250 × 6,500 km · i = 90° · ω = 90° (South Pole Loiter)',
    educationNote:
      'Designed like NASA’s Lunar Communications Relay & Navigation System (LCRNS): a polar elliptical orbit with Argument of Perilune ω = 90° so the satellite whips fast over the North Pole and hangs slowly over the Artemis South Pole landing sites for ~9 hours per orbit!',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 1_000,
    recommendedFocusBody: 'moon',
    createDocument() {
      const rp = MOON.radius + 250_000;
      const ra = MOON.radius + 6_500_000;
      const st = elementsToStateVector(
        {
          semiMajorAxis: 0.5 * (rp + ra),
          eccentricity: (ra - rp) / (ra + rp),
          inclination: 90 * DEG_TO_RAD,
          raan: 25 * DEG_TO_RAD,
          argPeriapsis: 90 * DEG_TO_RAD,
          trueAnomaly: 180 * DEG_TO_RAD,
        },
        MOON.mu,
        0,
        'moon'
      );
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-lunar-south-pole-frozen',
          title: 'Lunar South Pole Elliptical Relay (Artemis ELFO)',
          instructions:
            'Orbiting the Moon in an Elliptical Lunar Frozen Relay Orbit! Apolune hovers 6,500 km directly over the Lunar South Pole so Artemis surface crews get long uninterrupted comms passes.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 25 * DEG_TO_RAD, argPeriapsis: 90 * DEG_TO_RAD },
      };
    },
  },
  {
    id: 'preset-lunar-flyby',
    name: 'Lunar Flyby & Gravity Assist (Patched Conics)',
    category: 'Multi-Body',
    tagline: 'Earth–Moon · Real Moon SOI (66,180 km) · Hyperbolic Flyby',
    educationNote:
      'Departing Earth into the Moon’s Sphere of Influence! Watch the trajectory bend sharply around the Moon (switch Camera Focus to Moon for a zero-jitter close-up of the hyperbolic flyby and turning angle δ).',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 20_000,
    createDocument() {
      const st = buildTargetedFlybyInitialState({
        systemId: 'earth_moon',
        targetBodyId: 'moon',
        periapsisEpochSec: 4.5 * 86_400,
        periapsisAltitudeMeters: 4_500_000,
        vInfinityMps: 1_050,
        trailingSide: -1,
        leadTimeSec: 3.5 * 86_400,
      });
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-lunar-flyby',
          title: 'Earth–Moon Lunar Flyby (Patched Conics)',
          instructions:
            'Active Patched Conics in Earth–Moon mode! Press Space to watch the spacecraft enter the Moon’s translucent SOI sphere, swing behind the Moon for a gravity assist, and exit back into Earth’s SOI. Use the Focus pill to jump to Moon view.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: st.epochSec,
        bodySystemId: 'earth_moon',
        primaryBodyId: 'earth',
        physicsModelId: 'patched_conics',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-mars-transfer',
    name: 'Earth → Mars Interplanetary Encounter',
    category: 'Multi-Body',
    tagline: 'Solar System Ecliptic J2000 · Mars SOI (577,000 km) · 25.2° Obliquity',
    educationNote:
      'Heliocentric Ecliptic J2000 transfer intercepting Mars’s Sphere of Influence. Crossing into Mars’s SOI performs an exact Ecliptic ↔ Mars Equatorial (25.19° tilt) coordinate transform!',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 500_000,
    createDocument() {
      const st = buildTargetedFlybyInitialState({
        systemId: 'solar_system',
        targetBodyId: 'mars',
        periapsisEpochSec: 210 * 86_400,
        periapsisAltitudeMeters: 4_000_000,
        vInfinityMps: 3_200,
        trailingSide: -1,
        leadTimeSec: 180 * 86_400,
      });
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-mars-transfer',
          title: 'Earth → Mars Interplanetary Encounter (Patched Conics)',
          instructions:
            'Heliocentric Ecliptic J2000 Patched Conics! Click Focus → Mars to inspect the hyperbolic Mars encounter up close with floating-origin rendering, or press Space at 500,000× warp to fly the 180-day cruise.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: st.epochSec,
        bodySystemId: 'solar_system',
        primaryBodyId: 'sun',
        physicsModelId: 'patched_conics',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-jupiter-flyby',
    name: 'Jupiter Gravity-Assist Slingshot',
    category: 'Multi-Body',
    tagline: 'Solar System · Jupiter SOI (48.2M km) · Massive Δv Assist',
    educationNote:
      'Voyager-style trailing flyby behind Jupiter! Jupiter’s immense gravity bends the spacecraft’s trajectory by a wide turning angle δ = 2·arcsin(1/e), stealing a tiny fraction of Jupiter’s momentum for a huge free heliocentric Δv boost.',
    recommendedGroundTrack: false,
    recommendedTimeWarp: 500_000,
    createDocument() {
      const st = buildTargetedFlybyInitialState({
        systemId: 'solar_system',
        targetBodyId: 'jupiter',
        periapsisEpochSec: 260 * 86_400,
        periapsisAltitudeMeters: 4 * CELESTIAL_BODIES.jupiter.radius,
        vInfinityMps: 8_500,
        trailingSide: -1,
        leadTimeSec: 220 * 86_400,
      });
      return {
        schemaVersion: 1,
        meta: {
          id: 'preset-jupiter-flyby',
          title: 'Jupiter Gravity-Assist Slingshot (Patched Conics)',
          instructions:
            'Watch the heliocentric trajectory bend sharply inside Jupiter’s giant SOI sphere! Check the Flyby Analytics card on the right for the exact turning angle δ and free heliocentric Δv boost.',
          mode: 'advanced',
          locks: [],
        },
        scenarioEpochSec: st.epochSec,
        bodySystemId: 'solar_system',
        primaryBodyId: 'sun',
        physicsModelId: 'patched_conics',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 0, argPeriapsis: 0 },
      };
    },
  },
  {
    id: 'preset-lunar-tli',
    name: 'Translunar Injection (Earth → Moon Distance)',
    category: 'HEO / Transfer',
    tagline: '200 × 384,400 km · e = 0.967 · ~5.0 day outbound leg',
    educationNote:
      'Apollo-scale high-energy transfer ellipse reaching all the way out to the Moon’s 384,400 km orbital radius—notice how fast the spacecraft whips through perigee (~10.9 km/s) vs. creeping near apogee (~0.19 km/s)!',
    recommendedGroundTrack: false,
    createDocument() {
      const rp = EARTH.radius + 200_000;
      const ra = 384_400_000;
      const st = elementsToStateVector(
        {
          semiMajorAxis: 0.5 * (rp + ra),
          eccentricity: (ra - rp) / (ra + rp),
          inclination: 28.5 * DEG_TO_RAD,
          raan: 20 * DEG_TO_RAD,
          argPeriapsis: 0,
          trueAnomaly: 25 * DEG_TO_RAD,
        },
        EARTH.mu,
        0,
        'earth'
      );
      return {
        schemaVersion: 1,
        meta: { id: 'preset-lunar-tli', title: 'Translunar Injection (TLI)', mode: 'advanced', locks: [] },
        scenarioEpochSec: 0,
        bodySystemId: 'earth_only',
        primaryBodyId: 'earth',
        physicsModelId: 'keplerian',
        initialState: st,
        maneuverLedger: [],
        pinnedGhosts: [],
        editorNominalAngles: { raan: 20 * DEG_TO_RAD, argPeriapsis: 0 },
      };
    },
  },
];
