import React, { useEffect, useState } from 'react';
import { LocateFixed, X } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';

interface RectBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Non-blocking, on-demand glowing beacon triggered ONLY when the learner clicks
 * "Show me" on a guided lesson step. Auto-scrolls the target control into view,
 * allows clicking straight through onto the control, and clears automatically
 * on interaction or after 5.5 seconds.
 */
export const UiSpotlightBeacon: React.FC = () => {
  const spotlight = useTrajectoryStore((s) => s.viewport.activeUiSpotlight);
  const clearSpotlight = useTrajectoryStore((s) => s.clearUiSpotlight);
  const [rect, setRect] = useState<RectBox | null>(null);

  useEffect(() => {
    if (!spotlight) {
      setRect(null);
      return;
    }

    let targetEl: HTMLElement | null = null;
    const findAndMeasure = (shouldScroll: boolean) => {
      targetEl = document.querySelector(`[data-testid="${spotlight.testId}"]`) as HTMLElement | null;
      if (!targetEl) {
        setRect(null);
        return;
      }
      if (shouldScroll) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
      const r = targetEl.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        setRect(null);
        return;
      }
      const pad = 5;
      setRect({
        left: Math.max(2, r.left - pad),
        top: Math.max(2, r.top - pad),
        width: r.width + pad * 2,
        height: r.height + pad * 2,
      });
    };

    // Slight delay allows React tab switches (e.g., 6 Elements -> Maneuvers) to mount first!
    const mountTimer = window.setTimeout(() => findAndMeasure(true), 40);
    const remeasureTimer = window.setTimeout(() => findAndMeasure(false), 320);
    const autoClearTimer = window.setTimeout(() => clearSpotlight(), 5500);

    const onReflow = () => findAndMeasure(false);
    const onPointerDown = (e: PointerEvent) => {
      if (targetEl && e.target instanceof Node && targetEl.contains(e.target)) {
        clearSpotlight();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearSpotlight();
    };

    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(mountTimer);
      window.clearTimeout(remeasureTimer);
      window.clearTimeout(autoClearTimer);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [spotlight, clearSpotlight]);

  if (!spotlight || !rect) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const showLabelAbove = rect.top > 42;
  const labelLeft = Math.max(8, Math.min(vw - 230, rect.left));
  const labelTop = showLabelAbove ? rect.top - 30 : rect.top + rect.height + 8;

  return (
    <div
      data-testid="ui-spotlight-beacon"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-40"
    >
      {/* Glowing ring around target control (pointer-events-none so user can click straight through!) */}
      <div
        className="fixed rounded-lg border-2 motion-safe:animate-pulse"
        style={{
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          borderColor: 'var(--accent-warning)',
          boxShadow:
            '0 0 0 4px color-mix(in srgb, var(--accent-warning) 30%, transparent), 0 0 22px color-mix(in srgb, var(--accent-warning) 55%, transparent)',
        }}
      />

      {/* Crisp floating callout tag */}
      <div
        className="pointer-events-auto fixed flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold shadow-lg"
        style={{
          left: labelLeft,
          top: labelTop,
          background: 'var(--accent-warning)',
          borderColor: '#070b14',
          color: '#070b14',
        }}
      >
        <LocateFixed className="h-3.5 w-3.5 shrink-0" />
        <span className="max-w-[200px] truncate">{spotlight.label ?? 'Look here'}</span>
        <button
          type="button"
          aria-label="Dismiss highlight"
          onClick={clearSpotlight}
          className="ml-0.5 rounded-full p-0.5 hover:bg-black/15"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
};
