import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  computeIdealChaseLocalOffset,
  computeOrbitalChaseBasis,
  isLineOfSightOccluded,
  localChaseOffsetToWorld,
  resolvePlanetOcclusion,
  worldCamToLocalChaseOffset,
} from '../chaseCamera';

describe('Chase Camera — Orbital Frame & Planet Occlusion Avoidance', () => {
  const earthCenter = new THREE.Vector3(0, 0, 0);
  const earthRadius = 1.0;

  it('places the ideal Chase camera unobstructed around an entire 360° LEO orbit', () => {
    const rLeo = 1.063; // ~400 km altitude
    for (let deg = 0; deg < 360; deg += 15) {
      const theta = (deg * Math.PI) / 180;
      const scPos = new THREE.Vector3(rLeo * Math.cos(theta), 0.25 * rLeo * Math.sin(theta), -rLeo * Math.sin(theta));
      scPos.setLength(rLeo);
      const vDir = new THREE.Vector3(-Math.sin(theta), 0.25 * Math.cos(theta), -Math.cos(theta)).normalize();

      const basis = computeOrbitalChaseBasis(scPos, vDir, earthCenter);
      const localOffset = computeIdealChaseLocalOffset(scPos, earthCenter, earthRadius, 4.5);
      const camPos = localChaseOffsetToWorld(scPos, basis, localOffset);
      const safePos = resolvePlanetOcclusion(camPos, scPos, [{ center: earthCenter, radius: earthRadius }], basis.crossTrack);

      expect(isLineOfSightOccluded(safePos, scPos, earthCenter, earthRadius)).toBe(false);
      expect(safePos.distanceTo(earthCenter)).toBeGreaterThan(earthRadius * 1.06);
    }
  });

  it('resolves complete eclipse when camera is directly on the opposite side of Earth from the spacecraft', () => {
    const scPos = new THREE.Vector3(1.15, 0, 0);
    const vDir = new THREE.Vector3(0, 0, -1);
    const basis = computeOrbitalChaseBasis(scPos, vDir, earthCenter);

    // Adversarial camera position dead behind Earth!
    const blockedCam = new THREE.Vector3(-2.5, 0, 0);
    expect(isLineOfSightOccluded(blockedCam, scPos, earthCenter, earthRadius)).toBe(true);

    const fixedCam = resolvePlanetOcclusion(
      blockedCam,
      scPos,
      [{ center: earthCenter, radius: earthRadius }],
      basis.crossTrack
    );

    expect(isLineOfSightOccluded(fixedCam, scPos, earthCenter, earthRadius)).toBe(false);
    // Preserves camera distance from the spacecraft!
    expect(fixedCam.distanceTo(scPos)).toBeCloseTo(blockedCam.distanceTo(scPos), 4);
  });

  it('pushes camera out of planet interior while preserving distance from spacecraft', () => {
    const scPos = new THREE.Vector3(0, 1.08, 0); // Polar LEO
    const vDir = new THREE.Vector3(1, 0, 0);
    const basis = computeOrbitalChaseBasis(scPos, vDir, earthCenter);

    // Camera buried inside Earth below the spacecraft
    const insideCam = new THREE.Vector3(0.2, 0.5, 0.1);
    expect(isLineOfSightOccluded(insideCam, scPos, earthCenter, earthRadius)).toBe(true);

    const fixedCam = resolvePlanetOcclusion(
      insideCam,
      scPos,
      [{ center: earthCenter, radius: earthRadius }],
      basis.crossTrack
    );

    expect(fixedCam.distanceTo(earthCenter)).toBeGreaterThan(earthRadius * 1.05);
    expect(isLineOfSightOccluded(fixedCam, scPos, earthCenter, earthRadius)).toBe(false);
    expect(fixedCam.distanceTo(scPos)).toBeCloseTo(insideCam.distanceTo(scPos), 4);
  });

  it('round-trips world camera positions to local orbital Chase offsets cleanly', () => {
    const scPos = new THREE.Vector3(1.5, 0.4, -0.9);
    const vDir = new THREE.Vector3(0.2, 0.8, 0.5).normalize();
    const basis = computeOrbitalChaseBasis(scPos, vDir, earthCenter);
    const localOffset = new THREE.Vector3(-0.6, 0.5, 0.25);

    const worldPos = localChaseOffsetToWorld(scPos, basis, localOffset);
    const recovered = worldCamToLocalChaseOffset(worldPos, scPos, basis);

    expect(recovered.x).toBeCloseTo(localOffset.x, 6);
    expect(recovered.y).toBeCloseTo(localOffset.y, 6);
    expect(recovered.z).toBeCloseTo(localOffset.z, 6);
  });
});
