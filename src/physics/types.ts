/**
 * Core Astrodynamics Domain Types
 * Pure SI units (Float64): m, m/s, m/s^2, s, rad, kg.
 * ZERO React, Three.js, or browser DOM dependencies.
 */

export type Vec3 = readonly [number, number, number];

export type BodyId = 'earth' | 'moon' | 'sun' | 'venus' | 'mars' | 'jupiter';
export type BodySystemId = 'earth_only' | 'earth_moon' | 'earth_moon_cr3bp' | 'solar_system';
export type PhysicsModelId =
  | 'keplerian'
  | 'patched_conics'
  | 'sgp4'
  | 'j2_rk45'
  | 'nbody_rk45'
  | 'nbody_yoshida';

export interface CelestialBody {
  readonly id: BodyId;
  readonly name: string;
  readonly mu: number; // m^3 / s^2
  readonly radius: number; // m (equatorial / collision radius)
  readonly j2: number; // dimensionless
  readonly rotationRate: number; // rad / s
  readonly primeMeridianJ2000: number; // rad (GMST / prime meridian at J2000.0)
  readonly obliquityRad: number; // rad (applied visually only in Solar Ecliptic J2000 mode)
  readonly soiRadius: number; // m (Infinity for system root)
  readonly parentId: BodyId | null;
  readonly colorDark: string;
  readonly colorLight: string;
  readonly atmosphereColor?: string;
}

export interface StateVector {
  readonly epochSec: number; // SI seconds from J2000.0
  readonly bodyId: BodyId; // Active BCI frame origin
  readonly r: Vec3; // m (BCI)
  readonly v: Vec3; // m/s (BCI)
}

export type ConicType = 'circular' | 'elliptic' | 'parabolic' | 'hyperbolic';

export interface NominalAngles {
  readonly raan: number; // rad [0, 2*pi)
  readonly argPeriapsis: number; // rad [0, 2*pi)
}

export interface OrbitalElements {
  readonly conicType: ConicType;
  readonly semiMajorAxis: number; // m (>0 elliptic, Infinity parabolic, <0 hyperbolic)
  readonly eccentricity: number; // >= 0
  readonly inclination: number; // rad [0, pi]
  readonly raan: number; // rad [0, 2*pi) (uses nominal when equatorial)
  readonly argPeriapsis: number; // rad [0, 2*pi) (uses nominal when circular)
  readonly trueAnomaly: number; // rad [0, 2*pi) for closed; (-nu_inf, +nu_inf) for open
  readonly periapsisRadius: number; // m (always > 0)
  readonly apoapsisRadius: number | null; // m (null when e >= 1)
  readonly semiLatusRectum: number; // m (p > 0)
  readonly specificEnergy: number; // m^2 / s^2
  readonly specificAngMom: number; // m^2 / s
  readonly angularMomentumVec: Vec3; // m^2 / s (h = r x v)
  readonly eccentricityVec: Vec3; // dimensionless (e_vec)
  readonly nodeVec: Vec3; // m^2 / s (n = K x h)
  readonly periodSec: number | null; // s (null when e >= 1)
  readonly vInfinity: number | null; // m/s (hyperbolic excess speed when e > 1)
  readonly flightPathAngle: number; // rad
  readonly escapeSpeed: number; // m/s at current r
  readonly currentRadius: number; // m
  readonly currentSpeed: number; // m/s
  readonly degenerate: {
    readonly isCircular: boolean; // e < 1e-7
    readonly isEquatorial: boolean; // i < 1e-7 || |pi - i| < 1e-7
  };
}

export interface CoeBuildInput {
  readonly semiMajorAxis?: number; // used when e < 1 (and not parabolic)
  readonly periapsisRadius?: number; // authoritative for parabolic/hyperbolic or constant-rp edits
  readonly eccentricity: number;
  readonly inclination: number; // rad [0, pi]
  readonly raan: number; // rad
  readonly argPeriapsis: number; // rad
  readonly trueAnomaly: number; // rad
}

export type EditableCoeField = 'a' | 'rp' | 'e' | 'i' | 'raan' | 'argp' | 'nu';

export type ManeuverNodeStatus = 'active' | 'unreachable_after_impact';

export interface ManeuverNode {
  readonly id: string;
  readonly burnEpochSec: number; // SI seconds from J2000.0 (invariant: >= initialState.epochSec)
  readonly dvVnb: Vec3; // [prograde, normal, radialOut] in m/s
  readonly label?: string;
  readonly locked?: boolean;
}

export type EventKind =
  | 'impact'
  | 'periapsis'
  | 'apoapsis'
  | 'asc_node'
  | 'desc_node'
  | 'soi_enter'
  | 'soi_exit'
  | 'burn'
  | 'closest_approach';

export interface TrajectoryEvent {
  readonly kind: EventKind;
  readonly epochSec: number;
  readonly bodyId: BodyId;
  readonly r: Vec3;
  readonly v: Vec3;
  readonly metadata?: Readonly<Record<string, number | string>>;
}

export interface ClosestApproachResult {
  readonly epochSec: number;
  readonly distanceMeters: number;
  readonly chaserPos: Vec3;
  readonly targetPos: Vec3;
  readonly relativeSpeedMps: number;
}

export interface TrajectorySegment {
  readonly segmentIndex: number;
  readonly bodyId: BodyId;
  readonly startEpochSec: number;
  readonly endEpochSec: number;
  readonly initialState: StateVector;
  readonly elements: OrbitalElements;
  /** Packed Float64Array with stride 7: [t, rx, ry, rz, vx, vy, vz, ...] */
  readonly samples: Float64Array;
  readonly events: readonly TrajectoryEvent[];
  readonly sourceNodeId: string | null;
  readonly truncatedReason?: 'impact' | 'escape' | 'step_budget' | 'horizon';
  readonly isClosed: boolean;
}

export interface PropagatorCapabilities {
  readonly id: PhysicsModelId;
  readonly isAsync: boolean;
  readonly supportsManeuvers: boolean;
  readonly supportsCoeEditing: boolean;
  readonly supportsBackwardTime: boolean;
  readonly supportsMultiBody: boolean;
  readonly maxSafeTimeWarp: number;
  readonly validitySummary: string;
}

export interface Propagator {
  readonly capabilities: PropagatorCapabilities;
  propagateState(initial: StateVector, targetEpochSec: number): StateVector;
  sampleTrajectory(
    initial: StateVector,
    body: CelestialBody,
    options?: {
      maxSamples?: number;
      nominalAngles?: NominalAngles;
      referenceRadius?: number;
    }
  ): TrajectorySegment;
}
