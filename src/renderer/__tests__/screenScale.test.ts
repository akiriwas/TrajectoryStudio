import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { screenConstantScale, worldUnitsPerPixel } from '../screenScale';

describe('Screen-Constant 3D Marker Scaling', () => {
  it('maintains identical projected screen pixel size across extreme zoom distances (0.05 to 500 scene units)', () => {
    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.01, 2000);
    const viewportHeightPx = 900;
    const markerPos = new THREE.Vector3(1.2, 0.3, -0.5);
    const meshBaseRadius = 0.085;
    const targetRadiusPx = 7;

    for (const dist of [0.05, 0.5, 2.0, 12.0, 120.0, 500.0]) {
      camera.position.set(markerPos.x, markerPos.y, markerPos.z + dist);
      camera.lookAt(markerPos);
      camera.updateMatrixWorld();

      const scale = screenConstantScale(
        markerPos,
        camera,
        viewportHeightPx,
        targetRadiusPx,
        meshBaseRadius
      );
      const worldRadius = scale * meshBaseRadius;
      const unitsPerPx = worldUnitsPerPixel(markerPos, camera, viewportHeightPx);
      const renderedPx = worldRadius / unitsPerPx;

      expect(renderedPx).toBeCloseTo(targetRadiusPx, 5);
    }
  });

  it('scales linearly with viewport height and FOV without collapsing or blowing up', () => {
    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 2000);
    camera.position.set(0, 0, 10);
    const origin = new THREE.Vector3(0, 0, 0);

    const s900 = screenConstantScale(origin, camera, 900, 6, 1);
    const s450 = screenConstantScale(origin, camera, 450, 6, 1);
    expect(s450 / s900).toBeCloseTo(2.0, 6);
  });
});
