import React, { useEffect, useRef, useState } from 'react';
import { ViewportEngine } from '../../renderer/viewport3d/ViewportEngine';
import { useTrajectoryStore } from '../../state/store';

export const ViewportCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let engine: ViewportEngine | null = null;
    try {
      engine = new ViewportEngine(el, useTrajectoryStore);
      setWebglError(null);
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'Unable to initialize WebGL2 3D viewport.'
      );
    }
    return () => {
      engine?.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid="viewport-3d"
      className="relative h-full w-full overflow-hidden"
      aria-label="Interactive 3D orbital mechanics viewport"
    >
      {webglError && (
        <div
          role="alert"
          className="flex h-full w-full flex-col items-center justify-center p-6 text-center"
        >
          <p className="text-sm font-semibold" style={{ color: 'var(--accent-danger)' }}>
            3D WebGL Viewport Unavailable
          </p>
          <p className="mt-1 max-w-md text-xs" style={{ color: 'var(--text-muted)' }}>
            {webglError}. Orbital calculations and telemetry panels remain fully active.
          </p>
        </div>
      )}
    </div>
  );
};
