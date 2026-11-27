import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useTrajectoryStore } from './state/store';
import { TopBar } from './ui/layout/TopBar';
import { LeftDock } from './ui/panels/LeftDock';
import { TelemetryPanel } from './ui/panels/TelemetryPanel';
import { OverlayMenu } from './ui/panels/OverlayMenu';
import { PlaybackBar } from './ui/layout/PlaybackBar';
import { GroundTrackPanel } from './ui/panels/GroundTrackPanel';
import { ViewportCanvas } from './ui/viewport/ViewportCanvas';
import { LessonsDrawer } from './ui/drawers/LessonsDrawer';
import { EducatorBuilderDrawer } from './ui/drawers/EducatorBuilderDrawer';
import { ShareModal } from './ui/drawers/ShareModal';

const DEFAULT_GROUND_TRACK_HEIGHT_PX = 224;
const MIN_GROUND_TRACK_HEIGHT_PX = 140;
const MIN_VIEWPORT_HEIGHT_PX = 200;

export const App: React.FC = () => {
  const centerColRef = useRef<HTMLDivElement | null>(null);
  const [isResizingSplit, setIsResizingSplit] = useState(false);

  const theme = useTrajectoryStore((s) => s.viewport.theme);
  const presentationMode = useTrajectoryStore((s) => s.viewport.presentationMode);
  const groundTrackOpen = useTrajectoryStore((s) => s.viewport.groundTrackOpen);
  const groundTrackHeightPx = useTrajectoryStore((s) => s.viewport.groundTrackHeightPx);
  const setGroundTrackHeightPx = useTrajectoryStore((s) => s.setGroundTrackHeightPx);
  const errors = useTrajectoryStore((s) => s.viewport.errors);
  const dismissError = useTrajectoryStore((s) => s.dismissError);

  const clampGroundTrackHeight = (desiredPx: number): number => {
    const totalH = centerColRef.current?.clientHeight ?? 760;
    const maxPx = Math.max(MIN_GROUND_TRACK_HEIGHT_PX, totalH - MIN_VIEWPORT_HEIGHT_PX);
    return Math.round(Math.max(MIN_GROUND_TRACK_HEIGHT_PX, Math.min(maxPx, desiredPx)));
  };

  // Drag-resize splitter between 3D Viewport and 2D Ground Track
  useEffect(() => {
    if (!isResizingSplit) return;

    const onPointerMove = (e: PointerEvent) => {
      const col = centerColRef.current;
      if (!col) return;
      const rect = col.getBoundingClientRect();
      const desired = rect.bottom - e.clientY;
      setGroundTrackHeightPx(clampGroundTrackHeight(desired));
    };

    const onPointerUp = () => {
      setIsResizingSplit(false);
    };

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [isResizingSplit, setGroundTrackHeightPx]);

  // Keep split height clamped if browser window shrinks
  useEffect(() => {
    if (!groundTrackOpen) return;
    const onResize = () => {
      setGroundTrackHeightPx(clampGroundTrackHeight(useTrajectoryStore.getState().viewport.groundTrackHeightPx));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [groundTrackOpen, setGroundTrackHeightPx]);

  // Sync HTML data-theme attribute for CSS custom properties
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Global keyboard shortcuts (ignoring active text inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const store = useTrajectoryStore.getState();
      if (e.code === 'Space') {
        e.preventDefault();
        store.togglePlay();
      } else if (e.key === 'r' || e.key === 'R') {
        store.setCameraPreset('free');
      } else if (e.key === 'p' || e.key === 'P') {
        store.togglePresentationMode();
      } else if (e.key === 'g' || e.key === 'G') {
        store.toggleGroundTrack();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <TopBar />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!presentationMode && <LeftDock />}

        <div ref={centerColRef} className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <main className="relative min-h-0 flex-1 overflow-hidden">
            <ViewportCanvas />
            <OverlayMenu />
            <PlaybackBar />

            {/* Structured Error Banner Stack (FR-17) */}
            {errors.length > 0 && (
              <div className="pointer-events-auto absolute right-3 top-3 z-30 flex max-w-sm flex-col gap-2">
                {errors.map((err) => (
                  <div
                    key={err.id}
                    role="alert"
                    className="flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs shadow-lg backdrop-blur"
                    style={{
                      background: 'var(--surface-panel)',
                      borderColor: 'var(--accent-danger)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div>
                      <div className="font-semibold" style={{ color: 'var(--accent-danger)' }}>
                        {err.code}
                      </div>
                      <p style={{ color: 'var(--text-secondary)' }}>{err.message}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Dismiss error"
                      onClick={() => dismissError(err.id)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </main>

          {!presentationMode && groundTrackOpen && (
            <>
              <div
                role="separator"
                tabIndex={0}
                aria-orientation="horizontal"
                aria-label="Resize 3D viewport and 2D ground track height"
                aria-valuenow={groundTrackHeightPx}
                aria-valuemin={MIN_GROUND_TRACK_HEIGHT_PX}
                data-testid="ground-track-resizer"
                title="Drag to resize Ground Track height (double-click to reset)"
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  setIsResizingSplit(true);
                }}
                onDoubleClick={() => setGroundTrackHeightPx(DEFAULT_GROUND_TRACK_HEIGHT_PX)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setGroundTrackHeightPx(clampGroundTrackHeight(groundTrackHeightPx + 24));
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setGroundTrackHeightPx(clampGroundTrackHeight(groundTrackHeightPx - 24));
                  } else if (e.key === 'Home') {
                    e.preventDefault();
                    setGroundTrackHeightPx(DEFAULT_GROUND_TRACK_HEIGHT_PX);
                  }
                }}
                className="group relative flex h-2 shrink-0 cursor-row-resize items-center justify-center transition-colors focus:outline-none"
                style={{
                  background: isResizingSplit ? 'var(--accent-primary)' : 'var(--border-subtle)',
                }}
              >
                <span
                  className="h-1 w-12 rounded-full transition-colors group-hover:opacity-100"
                  style={{
                    background: isResizingSplit ? 'var(--bg-canvas)' : 'var(--text-muted)',
                    opacity: isResizingSplit ? 1 : 0.65,
                  }}
                />
              </div>
              <GroundTrackPanel heightPx={groundTrackHeightPx} />
            </>
          )}
        </div>

        {!presentationMode && <TelemetryPanel />}
      </div>

      <LessonsDrawer />
      <EducatorBuilderDrawer />
      <ShareModal />
    </div>
  );
};
