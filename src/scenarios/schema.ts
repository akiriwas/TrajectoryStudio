import { z } from 'zod';
import type { SimulationDocument, StructuredAppError } from '../state/types';
import { norm } from '../physics/math/vec3';

export const MAX_SCENARIO_JSON_BYTES = 512 * 1024; // 512 KB resource guard (FR-17)

const finiteNum = z.number().finite();

const vec3Schema = z.tuple([finiteNum, finiteNum, finiteNum]);

const bodyIdSchema = z.enum(['earth', 'moon', 'sun', 'venus', 'mars', 'jupiter']);
const bodySystemIdSchema = z.enum(['earth_only', 'earth_moon', 'earth_moon_cr3bp', 'solar_system']);
const physicsModelIdSchema = z.enum([
  'keplerian',
  'patched_conics',
  'sgp4',
  'j2_rk45',
  'nbody_rk45',
  'nbody_yoshida',
]);

const lockKeySchema = z.enum([
  'coe.a',
  'coe.e',
  'coe.i',
  'coe.raan',
  'coe.argp',
  'coe.nu',
  'coe.all',
  'maneuvers.add',
  'maneuvers.edit',
  'maneuvers.delete',
  'maneuvers.all',
  'body.switch',
  'physics.switch',
  'time.warp',
]);

const stateVectorSchema = z
  .object({
    epochSec: finiteNum,
    bodyId: bodyIdSchema,
    r: vec3Schema,
    v: vec3Schema,
  })
  .refine((s) => norm(s.r) > 1, {
    message: 'State vector position magnitude must be strictly positive (> 1 m)',
  });

const maneuverNodeSchema = z.object({
  id: z.string().min(1).max(64),
  burnEpochSec: finiteNum,
  dvVnb: z
    .tuple([
      finiteNum.min(-50_000).max(50_000),
      finiteNum.min(-50_000).max(50_000),
      finiteNum.min(-50_000).max(50_000),
    ]),
  label: z.string().max(64).optional(),
  locked: z.boolean().optional(),
});

const orbitSnapshotSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  state: stateVectorSchema,
  physicsModelId: physicsModelIdSchema,
  color: z.string().max(32).optional(),
  renderMovingTarget: z.boolean().optional(),
});

export const ScenarioV1Schema = z.object({
  schemaVersion: z.literal(1),
  meta: z.object({
    id: z.string().min(1).max(80),
    title: z.string().min(1).max(120),
    instructions: z.string().max(2000).optional(),
    mode: z.enum(['basic', 'advanced']),
    locks: z.array(lockKeySchema).max(20),
    activeLessonId: z.string().max(64).optional(),
  }),
  scenarioEpochSec: finiteNum,
  bodySystemId: bodySystemIdSchema,
  primaryBodyId: bodyIdSchema,
  physicsModelId: physicsModelIdSchema,
  dragConfig: z
    .object({
      enabled: z.boolean(),
      cdAreaOverMass: finiteNum.min(0).max(2),
    })
    .optional(),
  initialState: stateVectorSchema,
  tleRecord: z
    .object({
      name: z.string().max(80),
      line1: z.string().max(100),
      line2: z.string().max(100),
    })
    .optional(),
  maneuverLedger: z.array(maneuverNodeSchema).max(10),
  pinnedGhosts: z.array(orbitSnapshotSchema).max(5),
  targetGhost: orbitSnapshotSchema.optional(),
  rendezvousTargets: z.array(orbitSnapshotSchema).max(4).optional(),
  editorNominalAngles: z.object({
    raan: finiteNum,
    argPeriapsis: finiteNum,
  }),
});

export type ScenarioParseResult =
  | { readonly ok: true; readonly doc: SimulationDocument }
  | { readonly ok: false; readonly error: StructuredAppError };

function makeValidationError(code: string, message: string): StructuredAppError {
  return {
    id: `val-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    errorClass: 'user_input',
    code,
    message,
    timestampMs: Date.now(),
  };
}

/**
 * Validates an untrusted raw object against ScenarioV1Schema (FR-16, FR-17).
 * Rejects unsupported future schemaVersion > 1 cleanly.
 */
export function validateScenarioObject(raw: unknown): ScenarioParseResult {
  if (typeof raw !== 'object' || raw === null) {
    return {
      ok: false,
      error: makeValidationError('INVALID_SCENARIO', 'Scenario payload must be a JSON object.'),
    };
  }

  const version = (raw as Record<string, unknown>).schemaVersion;
  if (typeof version === 'number' && version > 1) {
    return {
      ok: false,
      error: makeValidationError(
        'UNSUPPORTED_SCHEMA_VERSION',
        `Scenario schemaVersion ${version} is newer than supported version 1.`
      ),
    };
  }

  const parsed = ScenarioV1Schema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const pathStr = firstIssue ? firstIssue.path.join('.') : 'root';
    return {
      ok: false,
      error: makeValidationError(
        'SCHEMA_VALIDATION_FAILED',
        `Invalid scenario field "${pathStr}": ${firstIssue?.message ?? 'Validation failed'}`
      ),
    };
  }

  return { ok: true, doc: parsed.data as SimulationDocument };
}

/**
 * Parses and validates an untrusted JSON string with strict byte-size limits.
 */
export function parseScenarioJson(rawText: string): ScenarioParseResult {
  if (rawText.length > MAX_SCENARIO_JSON_BYTES) {
    return {
      ok: false,
      error: makeValidationError(
        'SCENARIO_TOO_LARGE',
        `Scenario file exceeds maximum allowed size (${MAX_SCENARIO_JSON_BYTES / 1024} KB).`
      ),
    };
  }

  let rawObj: unknown;
  try {
    rawObj = JSON.parse(rawText);
  } catch (err) {
    return {
      ok: false,
      error: makeValidationError(
        'INVALID_JSON',
        `Could not parse scenario JSON: ${err instanceof Error ? err.message : 'Syntax error'}`
      ),
    };
  }

  return validateScenarioObject(rawObj);
}

/**
 * Serializes a SimulationDocument into clean, pretty-printed `.trajectory.json` format
 * including educational disclaimer metadata.
 */
export function exportScenarioJson(doc: SimulationDocument): string {
  const payload = {
    ...doc,
    _disclaimer:
      'TrajectoryStudio educational simulation scenario — not for operational spacecraft navigation.',
  };
  return JSON.stringify(payload, null, 2);
}
