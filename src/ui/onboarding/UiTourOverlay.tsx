import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, GraduationCap, Lightbulb, X } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { markUiTourSeen, UI_TOUR_STEPS } from './tourSteps';

interface RectBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const CARD_WIDTH = 340;
const CARD_EST_HEIGHT = 230;
const MARGIN = 14;

function computeCardPosition(
  rect: RectBox | null,
  preferredSide: 'bottom' | 'top' | 'left' | 'right'
): { left: number; top: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;

  if (!rect) {
    return {
      left: Math.max(MARGIN, Math.round((vw - CARD_WIDTH) / 2)),
      top: Math.max(MARGIN, Math.round((vh - CARD_EST_HEIGHT) / 2)),
    };
  }

  // If the target is huge (like the full 3D viewport), place cleanly near its top-right / center-bottom
  if (rect.width > vw * 0.45 && rect.height > vh * 0.45) {
    return {
      left: Math.max(MARGIN, Math.min(vw - CARD_WIDTH - MARGIN, Math.round(rect.left + rect.width * 0.5 - CARD_WIDTH / 2))),
      top: Math.max(MARGIN, Math.min(vh - CARD_EST_HEIGHT - MARGIN, Math.round(rect.top + 88))),
    };
  }

  const clampX = (x: number) => Math.max(MARGIN, Math.min(vw - CARD_WIDTH - MARGIN, Math.round(x)));
  const clampY = (y: number) => Math.max(MARGIN, Math.min(vh - CARD_EST_HEIGHT - MARGIN, Math.round(y)));

  const candidates: Record<'bottom' | 'top' | 'left' | 'right', { left: number; top: number; fits: boolean }> = {
    bottom: {
      left: clampX(rect.left + rect.width / 2 - CARD_WIDTH / 2),
      top: Math.round(rect.top + rect.height + MARGIN),
      fits: rect.top + rect.height + MARGIN + CARD_EST_HEIGHT <= vh - MARGIN,
    },
    top: {
      left: clampX(rect.left + rect.width / 2 - CARD_WIDTH / 2),
      top: Math.round(rect.top - CARD_EST_HEIGHT - MARGIN),
      fits: rect.top - CARD_EST_HEIGHT - MARGIN >= MARGIN,
    },
    right: {
      left: Math.round(rect.left + rect.width + MARGIN),
      top: clampY(rect.top + 24),
      fits: rect.left + rect.width + MARGIN + CARD_WIDTH <= vw - MARGIN,
    },
    left: {
      left: Math.round(rect.left - CARD_WIDTH - MARGIN),
      top: clampY(rect.top + 24),
      fits: rect.left - CARD_WIDTH - MARGIN >= MARGIN,
    },
  };

  if (candidates[preferredSide].fits) {
    return { left: candidates[preferredSide].left, top: candidates[preferredSide].top };
  }
  for (const side of ['bottom', 'top', 'right', 'left'] as const) {
    if (candidates[side].fits) {
      return { left: candidates[side].left, top: candidates[side].top };
    }
  }
  return {
    left: clampX(rect.left + rect.width / 2 - CARD_WIDTH / 2),
    top: clampY(rect.top + rect.height + MARGIN),
  };
}

export const UiTourOverlay: React.FC = () => {
  const stepIndex = useTrajectoryStore((s) => s.viewport.uiTourStepIndex);
  const nextStep = useTrajectoryStore((s) => s.nextUiTourStep);
  const prevStep = useTrajectoryStore((s) => s.prevUiTourStep);
  const endTour = useTrajectoryStore((s) => s.endUiTour);
  const setActiveDrawer = useTrajectoryStore((s) => s.setActiveDrawer);

  const [targetRect, setTargetRect] = useState<RectBox | null>(null);

  const step = stepIndex !== null ? UI_TOUR_STEPS[stepIndex] ?? null : null;

  useEffect(() => {
    if (!step) {
      setTargetRect(null);
      return;
    }
    markUiTourSeen();

    const measure = () => {
      const el = document.querySelector(`[data-testid="${step.targetTestId}"]`) as HTMLElement | null;
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        setTargetRect(null);
        return;
      }
      const pad = 6;
      setTargetRect({
        left: Math.max(2, r.left - pad),
        top: Math.max(2, r.top - pad),
        width: r.width + pad * 2,
        height: r.height + pad * 2,
      });
    };

    measure();
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step]);

  useEffect(() => {
    if (stepIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        endTour();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (stepIndex >= UI_TOUR_STEPS.length - 1) {
          endTour();
        } else {
          nextStep();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prevStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepIndex, nextStep, prevStep, endTour]);

  if (stepIndex === null || !step) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === UI_TOUR_STEPS.length - 1;
  const cardPos = computeCardPosition(targetRect, step.preferredSide);

  const finishAndOpenLessons = () => {
    endTour();
    setActiveDrawer('lessons');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`UI Tour Step ${stepIndex + 1} of ${UI_TOUR_STEPS.length}: ${step.title}`}
      data-testid="ui-tour-overlay"
      className="fixed inset-0 z-50"
    >
      {/* Dimmed backdrop with clean SVG spotlight cutout */}
      <svg
        className="pointer-events-auto fixed inset-0 h-full w-full"
        onClick={endTour}
        aria-hidden="true"
      >
        <defs>
          <mask id="ui-tour-spotlight-mask">
            <rect width="100%" height="100%" fill="white" />
            {targetRect && (
              <rect
                x={targetRect.left}
                y={targetRect.top}
                width={targetRect.width}
                height={targetRect.height}
                rx={10}
                ry={10}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="rgba(2, 6, 23, 0.66)"
          mask="url(#ui-tour-spotlight-mask)"
        />
      </svg>

      {/* Glowing cutout border around the highlighted UI element */}
      {targetRect && (
        <div
          data-testid="ui-tour-highlight-box"
          className="pointer-events-none fixed rounded-[10px] border-2 transition-all duration-200"
          style={{
            left: targetRect.left,
            top: targetRect.top,
            width: targetRect.width,
            height: targetRect.height,
            borderColor: 'var(--accent-primary)',
            boxShadow:
              '0 0 0 3px color-mix(in srgb, var(--accent-primary) 30%, transparent), 0 0 24px color-mix(in srgb, var(--accent-primary) 45%, transparent)',
          }}
        />
      )}

      {/* Floating Tour Callout Card */}
      <div
        data-testid="ui-tour-card"
        className="fixed z-10 flex flex-col rounded-xl border p-4 shadow-2xl transition-all duration-200"
        style={{
          left: cardPos.left,
          top: cardPos.top,
          width: CARD_WIDTH,
          background: 'var(--surface-panel)',
          borderColor: 'var(--accent-primary)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent-primary)' }}>
            <Compass className="h-3.5 w-3.5" />
            <span>
              UI Tour · Step {stepIndex + 1} of {UI_TOUR_STEPS.length}
            </span>
          </div>
          <button
            type="button"
            data-testid="ui-tour-close"
            aria-label="Close UI Tour"
            onClick={endTour}
            className="rounded p-1 opacity-70 transition-opacity hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <h3 className="mt-1.5 text-sm font-bold">{step.title}</h3>
        <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {step.body}
        </p>

        <div
          className="mt-2.5 flex items-start gap-1.5 rounded-md border px-2.5 py-2 text-[11px] leading-snug"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent-warning) 45%, var(--border-subtle))',
            background: 'color-mix(in srgb, var(--accent-warning) 8%, var(--surface-elevated))',
            color: 'var(--text-secondary)',
          }}
        >
          <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent-warning)' }} />
          <span>{step.tip}</span>
        </div>

        {/* Step dots + Nav buttons */}
        <div className="mt-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1" aria-hidden="true">
            {UI_TOUR_STEPS.map((s, idx) => (
              <span
                key={s.id}
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: idx === stepIndex ? 14 : 6,
                  background:
                    idx === stepIndex
                      ? 'var(--accent-primary)'
                      : idx < stepIndex
                        ? 'var(--accent-prograde)'
                        : 'var(--border-strong)',
                }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                data-testid="ui-tour-prev"
                onClick={prevStep}
                className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--surface-elevated)',
                  color: 'var(--text-primary)',
                }}
              >
                <ArrowLeft className="h-3 w-3" /> Back
              </button>
            )}

            {isLast ? (
              <>
                <button
                  type="button"
                  data-testid="ui-tour-finish"
                  onClick={endTour}
                  className="rounded-md border px-2.5 py-1 text-[11px] font-semibold"
                  style={{
                    borderColor: 'var(--border-strong)',
                    background: 'var(--surface-elevated)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Done
                </button>
                <button
                  type="button"
                  data-testid="ui-tour-open-lessons"
                  onClick={finishAndOpenLessons}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold"
                  style={{
                    background: 'var(--accent-primary)',
                    color: '#070b14',
                  }}
                >
                  <GraduationCap className="h-3.5 w-3.5" /> Lessons
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="ui-tour-next"
                onClick={nextStep}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold"
                style={{
                  background: 'var(--accent-primary)',
                  color: '#070b14',
                }}
              >
                Next <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
