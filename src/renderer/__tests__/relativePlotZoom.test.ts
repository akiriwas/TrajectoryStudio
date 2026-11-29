import { describe, expect, it } from 'vitest';
import {
  clampRpoHalfSpanKm,
  computeAutoHalfSpanKm,
  MAX_RPO_HALF_SPAN_KM,
  MIN_RPO_HALF_SPAN_KM,
} from '../rendezvous/RelativeMotionRenderer';
import type { RelativeTrajectorySeries } from '../../physics/rendezvous/lvlh';

describe('V-Bar / R-Bar Relative Motion Plot Zoom & Auto-Fit', () => {
  const mockSeries: RelativeTrajectorySeries = {
    targetId: 't1',
    targetLabel: 'Station',
    bodyId: 'earth',
    current: {
      epochSec: 0,
      vBarMeters: -450,
      rBarMeters: -120,
      cBarMeters: 0,
      vDotMps: 0.5,
      rDotMps: 0.1,
      cDotMps: 0,
    },
    pastPoints: [
      {
        epochSec: -2000,
        vBarMeters: -180_000,
        rBarMeters: -15_000,
        cBarMeters: 0,
        isPostBurn: false,
      },
    ],
    futurePoints: [
      {
        epochSec: 3000,
        vBarMeters: 90_000,
        rBarMeters: 8_000,
        cBarMeters: 0,
        isPostBurn: false,
      },
    ],
    burnMarkers: [],
    closestApproachPoint: null,
    meanMotionRadPerSec: 0.00113,
  };

  it('autoMode="current" zooms tightly onto current Chaser-Target separation instead of staying zoomed out on past/future arcs', () => {
    const fullSpan = computeAutoHalfSpanKm(mockSeries, 2.5, 'full');
    const nowSpan = computeAutoHalfSpanKm(mockSeries, 2.5, 'current');
    expect(fullSpan).toBeGreaterThan(180);
    expect(nowSpan).toBeLessThan(1.0);
    expect(nowSpan).toBeGreaterThanOrEqual(0.5);
  });

  it('clamps manual zoom cleanly between 150 m docking zoom and 10,000 km phasing zoom', () => {
    expect(clampRpoHalfSpanKm(0.01)).toBe(MIN_RPO_HALF_SPAN_KM);
    expect(clampRpoHalfSpanKm(999_999)).toBe(MAX_RPO_HALF_SPAN_KM);
    expect(clampRpoHalfSpanKm(2.5)).toBe(2.5);
  });
});
