import type { StateVector, Vec3 } from '../types';
import { isFiniteVec3, norm } from '../math/vec3';

export type ErrorClass =
  | 'user_input'
  | 'model_limitation'
  | 'numerical_failure'
  | 'application_failure';

export class PhysicsIntegrityError extends Error {
  readonly errorClass: ErrorClass;
  readonly code: string;

  constructor(
    message: string,
    code = 'NUMERICAL_INTEGRITY',
    errorClass: ErrorClass = 'numerical_failure'
  ) {
    super(message);
    this.name = 'PhysicsIntegrityError';
    this.code = code;
    this.errorClass = errorClass;
  }
}

export function assertFiniteNumber(value: number, label: string): number {
  if (!Number.isFinite(value)) {
    throw new PhysicsIntegrityError(`Non-finite numeric value for ${label}: ${String(value)}`);
  }
  return value;
}

export function assertPositiveNumber(value: number, label: string): number {
  assertFiniteNumber(value, label);
  if (value <= 0) {
    throw new PhysicsIntegrityError(`Expected positive value for ${label}, got ${value}`);
  }
  return value;
}

export function assertFiniteVec3(v: Vec3, label: string): Vec3 {
  if (!isFiniteVec3(v)) {
    throw new PhysicsIntegrityError(`Non-finite vector for ${label}: [${v.join(', ')}]`);
  }
  return v;
}

export function assertFiniteState(state: StateVector, context = 'state'): StateVector {
  assertFiniteNumber(state.epochSec, `${context}.epochSec`);
  assertFiniteVec3(state.r, `${context}.r`);
  assertFiniteVec3(state.v, `${context}.v`);
  const rMag = norm(state.r);
  if (rMag <= 0) {
    throw new PhysicsIntegrityError(`Degenerate zero position radius in ${context}`);
  }
  return state;
}
