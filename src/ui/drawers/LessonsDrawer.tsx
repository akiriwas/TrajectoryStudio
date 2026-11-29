import React from 'react';
import { X, CheckCircle2, GraduationCap, Play, Lock, Compass } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { GUIDED_LESSONS, type LessonDefinition } from '../../scenarios/lessons/curriculum';

export const LessonsDrawer: React.FC = () => {
  const activeDrawer = useTrajectoryStore((s) => s.viewport.activeDrawer);
  const activeLessonId = useTrajectoryStore((s) => s.doc.meta.activeLessonId);
  const completedLessonIds = useTrajectoryStore((s) => s.completedLessonIds);
  const setActiveDrawer = useTrajectoryStore((s) => s.setActiveDrawer);
  const startUiTour = useTrajectoryStore((s) => s.startUiTour);
  const dispatch = useTrajectoryStore((s) => s.dispatch);
  const setGroundTrackOpen = useTrajectoryStore((s) => s.setGroundTrackOpen);
  const openRelativeMotionPlot = useTrajectoryStore((s) => s.openRelativeMotionPlot);
  const applyOverlayPreset = useTrajectoryStore((s) => s.applyOverlayPreset);
  const setCameraPreset = useTrajectoryStore((s) => s.setCameraPreset);
  const setTimeWarp = useTrajectoryStore((s) => s.setTimeWarp);
  const selectNode = useTrajectoryStore((s) => s.selectNode);

  if (activeDrawer !== 'lessons') return null;

  const launchLesson = (lesson: LessonDefinition) => {
    const doc = lesson.createDocument();
    dispatch({ type: 'LOAD_DOCUMENT', doc, resetTime: true });
    // Apply workspace defaults ONLY — never overrides theme/reduced-motion/presentationMode (Round-2 Fix #5)
    if (lesson.workspaceDefaults.openRelativePlot) {
      openRelativeMotionPlot();
    } else if (lesson.workspaceDefaults.groundTrackOpen !== undefined) {
      setGroundTrackOpen(lesson.workspaceDefaults.groundTrackOpen);
    }
    if (lesson.workspaceDefaults.overlayPreset) {
      applyOverlayPreset(lesson.workspaceDefaults.overlayPreset);
    }
    if (lesson.workspaceDefaults.cameraPreset) {
      setCameraPreset(lesson.workspaceDefaults.cameraPreset);
    }
    if (lesson.workspaceDefaults.recommendedTimeWarp !== undefined) {
      setTimeWarp(lesson.workspaceDefaults.recommendedTimeWarp);
    }
    if (lesson.workspaceDefaults.selectFirstNode && doc.maneuverLedger.length > 0) {
      selectNode(doc.maneuverLedger[0]!.id);
    }
    setActiveDrawer('none');
  };

  return (
    <div
      role="dialog"
      aria-label="Guided interactive lessons"
      data-testid="lessons-drawer"
      className="fixed inset-y-12 left-0 z-40 flex w-96 max-w-full flex-col border-r shadow-2xl backdrop-blur"
      style={{
        background: 'var(--surface-panel)',
        borderColor: 'var(--border-strong)',
      }}
    >
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <GraduationCap className="h-5 w-5" style={{ color: 'var(--accent-primary)' }} />
          <div>
            <h2 className="text-sm font-bold">Guided Orbital Lessons</h2>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {completedLessonIds.length} / {GUIDED_LESSONS.length} completed
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close lessons drawer"
          onClick={() => setActiveDrawer('none')}
          className="rounded p-1 opacity-75 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Progress Bar */}
      <div className="px-4 pt-3">
        <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--border-subtle)' }}>
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${(completedLessonIds.length / GUIDED_LESSONS.length) * 100}%`,
              background: 'var(--accent-prograde)',
            }}
          />
        </div>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
        {/* Prominent Interactive UI Tour Card */}
        <div
          className="flex items-center justify-between gap-2.5 rounded-lg border p-3"
          style={{
            borderColor: 'var(--accent-primary)',
            background: 'color-mix(in srgb, var(--accent-primary) 12%, var(--surface-elevated))',
          }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--accent-primary)' }}>
              <Compass className="h-3.5 w-3.5 shrink-0" />
              <span>New here? Take the 60-Second UI Tour</span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
              Interactive spotlight walkthrough of every panel, camera view, burn control, and plot.
            </p>
          </div>
          <button
            type="button"
            data-testid="lessons-start-ui-tour"
            onClick={startUiTour}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold"
            style={{
              background: 'var(--accent-primary)',
              color: '#070b14',
            }}
          >
            <Compass className="h-3 w-3" /> Tour
          </button>
        </div>

        {GUIDED_LESSONS.map((lesson) => {
          const isCompleted = completedLessonIds.includes(lesson.id);
          const isActive = activeLessonId === lesson.id;
          return (
            <div
              key={lesson.id}
              className="rounded-lg border p-3 transition-colors"
              style={{
                borderColor: isActive
                  ? 'var(--accent-primary)'
                  : isCompleted
                    ? 'var(--accent-prograde)'
                    : 'var(--border-subtle)',
                background: 'var(--surface-elevated)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                      style={{
                        background: 'color-mix(in srgb, var(--accent-primary) 16%, transparent)',
                        color: 'var(--accent-primary)',
                      }}
                    >
                      L{lesson.number}
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                      style={{
                        background:
                          lesson.difficulty === 'Advanced'
                            ? 'color-mix(in srgb, var(--accent-warning) 16%, transparent)'
                            : 'var(--bg-canvas)',
                        color:
                          lesson.difficulty === 'Advanced'
                            ? 'var(--accent-warning)'
                            : 'var(--text-muted)',
                      }}
                    >
                      {lesson.difficulty}
                    </span>
                    {isCompleted && (
                      <CheckCircle2
                        className="h-3.5 w-3.5"
                        style={{ color: 'var(--accent-prograde)' }}
                        aria-label="Completed"
                      />
                    )}
                  </div>
                  <h3 className="mt-1 text-xs font-bold">{lesson.title}</h3>
                </div>

                <button
                  type="button"
                  data-testid={`launch-${lesson.id}`}
                  onClick={() => launchLesson(lesson)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold"
                  style={{
                    background: 'var(--accent-primary)',
                    color: '#070b14',
                  }}
                >
                  <Play className="h-3 w-3" />
                  {isActive ? 'Restart' : 'Start'}
                </button>
              </div>

              <p className="mt-1.5 text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {lesson.summary}
              </p>

              {lesson.createDocument().meta.locks.length > 0 && (
                <div className="mt-2 flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  <Lock className="h-3 w-3" />
                  <span>Guided control locks active during challenge</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
