import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Lightbulb,
  ArrowRight,
  LogOut,
  GraduationCap,
  LocateFixed,
} from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import {
  getLessonById,
  getLessonStepTarget,
  getLessonStepText,
  GUIDED_LESSONS,
} from '../../scenarios/lessons/curriculum';
import { getBody } from '../../physics/constants/bodies';
import type { DerivedSimulationView } from '../../state/types';

export const ActiveLessonCard: React.FC<{ view: DerivedSimulationView }> = ({ view }) => {
  const doc = useTrajectoryStore((s) => s.doc);
  const completedLessonIds = useTrajectoryStore((s) => s.completedLessonIds);
  const markLessonCompleted = useTrajectoryStore((s) => s.markLessonCompleted);
  const dispatch = useTrajectoryStore((s) => s.dispatch);
  const setGroundTrackOpen = useTrajectoryStore((s) => s.setGroundTrackOpen);
  const openRelativeMotionPlot = useTrajectoryStore((s) => s.openRelativeMotionPlot);
  const applyOverlayPreset = useTrajectoryStore((s) => s.applyOverlayPreset);
  const setCameraPreset = useTrajectoryStore((s) => s.setCameraPreset);
  const setTimeWarp = useTrajectoryStore((s) => s.setTimeWarp);
  const selectNode = useTrajectoryStore((s) => s.selectNode);
  const triggerUiSpotlight = useTrajectoryStore((s) => s.triggerUiSpotlight);
  const clearUiSpotlight = useTrajectoryStore((s) => s.clearUiSpotlight);

  const [hintIdx, setHintIdx] = useState(-1);

  const lesson = getLessonById(doc.meta.activeLessonId);
  const body = getBody(view.activeBodyId);
  const evalRes = lesson ? lesson.evaluate(view, doc, body) : null;

  useEffect(() => {
    setHintIdx(-1);
    clearUiSpotlight();
  }, [doc.meta.activeLessonId, clearUiSpotlight]);

  useEffect(() => {
    if (lesson && evalRes?.allPassed && !completedLessonIds.includes(lesson.id)) {
      markLessonCompleted(lesson.id);
    }
  }, [lesson, evalRes?.allPassed, completedLessonIds, markLessonCompleted]);

  // Custom Educator Scenario Prompt (no curriculum lesson ID, but has instructions)
  if (!lesson) {
    if (!doc.meta.instructions?.trim()) return null;
    return (
      <section
        data-testid="custom-scenario-card"
        className="rounded-lg border p-3 text-xs"
        style={{
          borderColor: 'var(--accent-primary)',
          background: 'color-mix(in srgb, var(--accent-primary) 8%, var(--surface-elevated))',
        }}
      >
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="font-bold" style={{ color: 'var(--accent-primary)' }}>
            Scenario Prompt
          </span>
          {doc.meta.locks.length > 0 && (
            <button
              type="button"
              onClick={() => dispatch({ type: 'EXIT_LESSON' })}
              className="text-[11px] underline"
              style={{ color: 'var(--text-muted)' }}
            >
              Unlock Sandbox
            </button>
          )}
        </div>
        <p className="whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {doc.meta.instructions}
        </p>
      </section>
    );
  }

  const nextLesson = GUIDED_LESSONS.find((l) => l.number === lesson.number + 1);

  const launchNext = () => {
    if (!nextLesson) return;
    const nextDoc = nextLesson.createDocument();
    dispatch({ type: 'LOAD_DOCUMENT', doc: nextDoc, resetTime: true });
    if (nextLesson.workspaceDefaults.openRelativePlot) {
      openRelativeMotionPlot();
    } else if (nextLesson.workspaceDefaults.groundTrackOpen !== undefined) {
      setGroundTrackOpen(nextLesson.workspaceDefaults.groundTrackOpen);
    }
    if (nextLesson.workspaceDefaults.overlayPreset) {
      applyOverlayPreset(nextLesson.workspaceDefaults.overlayPreset);
    }
    if (nextLesson.workspaceDefaults.cameraPreset) {
      setCameraPreset(nextLesson.workspaceDefaults.cameraPreset);
    }
    if (nextLesson.workspaceDefaults.recommendedTimeWarp !== undefined) {
      setTimeWarp(nextLesson.workspaceDefaults.recommendedTimeWarp);
    }
    if (nextLesson.workspaceDefaults.selectFirstNode && nextDoc.maneuverLedger.length > 0) {
      selectNode(nextDoc.maneuverLedger[0]!.id);
    }
  };

  return (
    <section
      data-testid="active-lesson-card"
      className="rounded-lg border p-3 text-xs"
      style={{
        borderColor: evalRes?.allPassed ? 'var(--accent-prograde)' : 'var(--accent-primary)',
        background: evalRes?.allPassed
          ? 'color-mix(in srgb, var(--accent-prograde) 12%, var(--surface-elevated))'
          : 'color-mix(in srgb, var(--accent-primary) 8%, var(--surface-elevated))',
      }}
    >
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold">
          <GraduationCap
            className="h-4 w-4 shrink-0"
            style={{ color: evalRes?.allPassed ? 'var(--accent-prograde)' : 'var(--accent-primary)' }}
          />
          <span>
            L{lesson.number}: {lesson.title}
          </span>
        </div>
        <button
          type="button"
          title="Exit lesson and unlock sandbox"
          onClick={() => dispatch({ type: 'EXIT_LESSON' })}
          className="inline-flex shrink-0 items-center gap-0.5 text-[11px] opacity-75 hover:opacity-100"
          style={{ color: 'var(--text-muted)' }}
        >
          <LogOut className="h-3 w-3" /> Exit
        </button>
      </div>

      {/* Step-by-step instructions with on-demand "Show me" UI spotlights */}
      <ol className="mb-2.5 list-decimal space-y-1.5 pl-4 text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
        {lesson.steps.map((st, idx) => {
          const text = getLessonStepText(st);
          const target = getLessonStepTarget(st);
          return (
            <li key={idx} className="space-y-1">
              <span>{text}</span>
              {target && (
                <div>
                  <button
                    type="button"
                    data-testid={`lesson-step-show-${idx}`}
                    onClick={() => triggerUiSpotlight(target)}
                    title={`Highlight "${target.label ?? target.testId}" on screen`}
                    className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors hover:opacity-90"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--accent-warning) 55%, var(--border-subtle))',
                      background: 'color-mix(in srgb, var(--accent-warning) 10%, var(--bg-canvas))',
                      color: 'var(--accent-warning)',
                    }}
                  >
                    <LocateFixed className="h-2.5 w-2.5" />
                    <span>Show me</span>
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {/* Live Objective Checkers */}
      {evalRes && (
        <ul className="space-y-1.5">
          {evalRes.criteria.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between gap-2 rounded px-2 py-1"
              style={{ background: 'var(--bg-canvas)' }}
            >
              <div className="flex items-center gap-1.5">
                {c.passed ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent-prograde)' }} />
                ) : (
                  <Circle className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                )}
                <span className="text-[11px] font-medium">{c.label}</span>
              </div>
              <div className="tabular-nums text-right font-mono text-[10px]">
                <div style={{ color: c.passed ? 'var(--accent-prograde)' : 'var(--text-primary)' }}>
                  {c.currentText}
                </div>
                <div style={{ color: 'var(--text-muted)' }}>{c.targetText}</div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Completion Celebration OR Progressive Hint */}
      {evalRes?.allPassed ? (
        <div
          data-testid="lesson-complete-banner"
          className="mt-2.5 flex items-center justify-between gap-2 rounded-md border px-2.5 py-2"
          style={{
            borderColor: 'var(--accent-prograde)',
            background: 'var(--bg-canvas)',
          }}
        >
          <span className="font-bold" style={{ color: 'var(--accent-prograde)' }}>
            Lesson Complete!
          </span>
          {nextLesson && (
            <button
              type="button"
              onClick={launchNext}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold"
              style={{ background: 'var(--accent-prograde)', color: '#070b14' }}
            >
              Next: L{nextLesson.number} <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>
      ) : (
        <div className="mt-2.5">
          {hintIdx >= 0 && (
            <p
              className="mb-1.5 rounded border px-2 py-1.5 text-[11px]"
              style={{
                borderColor: 'var(--accent-warning)',
                background: 'var(--bg-canvas)',
                color: 'var(--accent-warning)',
              }}
            >
              <strong>Hint {hintIdx + 1}:</strong> {lesson.hints[hintIdx]}
            </p>
          )}
          <button
            type="button"
            onClick={() => setHintIdx((i) => (i + 1) % lesson.hints.length)}
            className="inline-flex items-center gap-1 text-[11px] font-medium underline"
            style={{ color: 'var(--accent-warning)' }}
          >
            <Lightbulb className="h-3.5 w-3.5" />
            {hintIdx < 0 ? 'Need a hint?' : 'Next hint'}
          </button>
        </div>
      )}
    </section>
  );
};
