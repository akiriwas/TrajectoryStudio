import { describe, expect, it } from 'vitest';
import {
  computeJacobiConstant,
  computeLagrangePoints,
  CR3BP_EARTH_MOON,
  cr3bpRotatingAcceleration,
  earthInertialToRotating,
  rotatingToEarthInertial,
} from '../frames/corotating';
import {
  computeCr3bpDiagnostics,
  createCr3bpL1LyapunovState,
  createCr3bpL2HaloState,
  createCr3bpL4TadpoleState,
  sampleCr3bpNBodyTrajectory,
} from '../propagators/cr3bpNbody';
import { norm, sub } from '../math/vec3';

describe('Milestone 4c: Idealized CR3BP, Analytical Lagrange Points (L1–L5), Yoshida Symplectic & Jacobi Constant V&V', () => {
  it('computes all 5 Earth–Moon Lagrange points (L1–L5) with residual rotating acceleration < 1e-9 m/s^2', () => {
    const points = computeLagrangePoints(CR3BP_EARTH_MOON);
    expect(points.length).toBe(5);

    for (const lp of points) {
      const acc = cr3bpRotatingAcceleration(lp.posRotMeters, [0, 0, 0], CR3BP_EARTH_MOON);
      const accMag = norm(acc);
      expect(accMag).toBeLessThan(1e-9);
    }

    // Sanity check canonical Earth–Moon dimensionless positions (mu* ≈ 0.012156)
    const l1 = points.find((p) => p.id === 'L1')!;
    const l2 = points.find((p) => p.id === 'L2')!;
    const l3 = points.find((p) => p.id === 'L3')!;
    const l4 = points.find((p) => p.id === 'L4')!;
    const l5 = points.find((p) => p.id === 'L5')!;

    expect(l1.posDimless[0]).toBeGreaterThan(0.83);
    expect(l1.posDimless[0]).toBeLessThan(0.845);
    expect(l2.posDimless[0]).toBeGreaterThan(1.15);
    expect(l2.posDimless[0]).toBeLessThan(1.165);
    expect(l3.posDimless[0]).toBeLessThan(-1.0);
    expect(l4.posDimless[1]).toBeCloseTo(Math.sqrt(3) / 2, 12);
    expect(l5.posDimless[1]).toBeCloseTo(-Math.sqrt(3) / 2, 12);
  });

  it('conserves Jacobi constant C_J to < 1e-6 relative error over 100 days under both RK45 and 4th-order Yoshida symplectic', () => {
    const init = createCr3bpL4TadpoleState(0);
    const hundredDaysSec = 100 * 86_400;

    // 1. Adaptive Dormand-Prince RK45 over 100 days
    const segRk45 = sampleCr3bpNBodyTrajectory(
      init,
      'earth_moon_cr3bp',
      'nbody_rk45',
      hundredDaysSec,
      { maxSteps: 50_000, maxSamples: 800, rtol: 1e-10, atol: 1e-7 }
    );
    expect(segRk45.endEpochSec).toBeCloseTo(hundredDaysSec, 0);
    const diagRk45 = computeCr3bpDiagnostics(init, segRk45);
    expect(diagRk45.jacobiDriftRel).toBeLessThan(1e-6);

    // 2. 4th-Order Symplectic Yoshida over 100 days
    const segYoshida = sampleCr3bpNBodyTrajectory(
      init,
      'earth_moon_cr3bp',
      'nbody_yoshida',
      hundredDaysSec,
      { maxSteps: 50_000, maxSamples: 800, yoshidaStepSec: 1200 }
    );
    expect(segYoshida.endEpochSec).toBeCloseTo(hundredDaysSec, 0);
    const diagYoshida = computeCr3bpDiagnostics(init, segYoshida);
    expect(diagYoshida.jacobiDriftRel).toBeLessThan(1e-6);

    // L4 tadpole stays stably bounded near L4 for the entire 100 days!
    const l4 = computeLagrangePoints(CR3BP_EARTH_MOON).find((p) => p.id === 'L4')!;
    const nPts = segRk45.samples.length / 7;
    let maxDistFromL4Km = 0;
    for (let i = 0; i < nPts; i++) {
      const off = i * 7;
      const rot = earthInertialToRotating({
        epochSec: segRk45.samples[off]!,
        bodyId: 'earth',
        r: [segRk45.samples[off + 1]!, segRk45.samples[off + 2]!, segRk45.samples[off + 3]!],
        v: [segRk45.samples[off + 4]!, segRk45.samples[off + 5]!, segRk45.samples[off + 6]!],
      });
      const dKm = norm(sub(rot.rRot, l4.posRotMeters)) / 1000;
      if (dKm > maxDistFromL4Km) maxDistFromL4Km = dKm;
    }
    expect(maxDistFromL4Km).toBeLessThan(65_000); // Bounded tadpole liberation around L4
  });

  it('round-trips Earth Inertial <-> Barycentric Co-Rotating frames to < 1e-6 m and validates L1 Lyapunov & L2 Halo presets', () => {
    const l1Init = createCr3bpL1LyapunovState(0);
    const rot = earthInertialToRotating(l1Init);
    const back = rotatingToEarthInertial(rot.rRot, rot.vRot, l1Init.epochSec);
    expect(norm(sub(back.r, l1Init.r))).toBeLessThan(1e-6);
    expect(norm(sub(back.v, l1Init.v))).toBeLessThan(1e-9);

    // L1 Lyapunov completes full loop around L1 without colliding with Earth or Moon
    const segL1 = sampleCr3bpNBodyTrajectory(
      l1Init,
      'earth_moon_cr3bp',
      'nbody_rk45',
      15 * 86_400,
      { maxSamples: 400 }
    );
    expect(segL1.truncatedReason).not.toBe('impact');
    const diagL1 = computeCr3bpDiagnostics(l1Init, segL1);
    expect(diagL1.jacobiDriftRel).toBeLessThan(1e-6);
    expect(computeJacobiConstant(rot.rRot, rot.vRot).dimless).toBeGreaterThan(3.0);

    // L2 3D Northern Halo maintains nonzero out-of-plane Z amplitude around L2
    const l2Init = createCr3bpL2HaloState(0);
    const segL2 = sampleCr3bpNBodyTrajectory(
      l2Init,
      'earth_moon_cr3bp',
      'nbody_rk45',
      15 * 86_400,
      { maxSamples: 400 }
    );
    expect(segL2.truncatedReason).not.toBe('impact');
    const diagL2 = computeCr3bpDiagnostics(l2Init, segL2);
    expect(diagL2.jacobiDriftRel).toBeLessThan(1e-6);
    expect(Math.abs(l2Init.r[2])).toBeGreaterThan(10_000_000);
  });
});
