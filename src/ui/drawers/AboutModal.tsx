import React, { useEffect } from 'react';
import {
  X,
  Orbit,
  Sparkles,
  ExternalLink,
  BookOpen,
  User,
  Cpu,
  ShieldAlert,
  Globe,
  Mail,
  Linkedin,
  Code2,
  Download,
} from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { getReferenceUrl } from '../../reference/referenceData';
import { downloadDiagnosticsLog, getDiagnosticLogs } from '../../diagnostics/logger';
import { downloadPerfLog, getPerfSnapshots } from '../../diagnostics/perfLogger';

/** Easy-to-update author & project metadata displayed in the About dialog */
export const ABOUT_METADATA = {
  appName: 'TrajectoryStudio',
  version: '1.0.0',
  tagline: 'Interactive 3D Orbital Mechanics & Trajectory Visualization Teaching Workbench',
  authorName: 'Anton Kiriwas',
  authorRole: 'Creator & Author',
  email: 'akiriwas@gmail.com',
  websiteUrl: 'https://antonkiriwas.com',
  websiteLabel: 'antonkiriwas.com',
  linkedinUrl: 'https://www.linkedin.com/in/anton-kiriwas/',
  githubUrl: 'https://github.com/akiriwas/TrajectoryStudio',
  githubLabel: 'github.com/akiriwas/TrajectoryStudio',
  aiCreditTitle: 'Built with Google Gemini',
  aiCreditNote:
    'Co-developed with Google Gemini AI assistance across astrodynamics architecture, numerical solvers, 3D WebGL2 visualization, and interactive lessons.',
} as const;

export const AboutModal: React.FC = () => {
  const activeDrawer = useTrajectoryStore((s) => s.viewport.activeDrawer);
  const setActiveDrawer = useTrajectoryStore((s) => s.setActiveDrawer);

  useEffect(() => {
    if (activeDrawer !== 'about') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveDrawer('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDrawer, setActiveDrawer]);

  if (activeDrawer !== 'about') return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
      data-testid="about-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) setActiveDrawer('none');
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border shadow-2xl"
        style={{
          background: 'var(--surface-panel)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-lg border"
              style={{
                borderColor: 'var(--accent-primary)',
                background: 'color-mix(in srgb, var(--accent-primary) 14%, var(--bg-canvas))',
              }}
            >
              <Orbit className="h-5 w-5" style={{ color: 'var(--accent-primary)' }} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="about-modal-title" className="text-base font-bold tracking-tight">
                  {ABOUT_METADATA.appName}
                </h2>
                <span
                  className="rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold"
                  style={{
                    borderColor: 'var(--border-strong)',
                    background: 'var(--bg-canvas)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  v{ABOUT_METADATA.version}
                </span>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {ABOUT_METADATA.tagline}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close About dialog"
            data-testid="close-about-modal"
            onClick={() => setActiveDrawer('none')}
            className="rounded-md p-1.5 opacity-75 transition-opacity hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5 text-xs">
          {/* Author & Gemini Collaboration Card */}
          <section
            className="space-y-3 rounded-lg border p-3.5"
            style={{
              borderColor: 'var(--accent-primary)',
              background: 'color-mix(in srgb, var(--accent-primary) 8%, var(--surface-elevated))',
            }}
          >
            <div className="flex items-start gap-3">
              <div
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--bg-canvas)',
                  color: 'var(--accent-primary)',
                }}
              >
                <User className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  {ABOUT_METADATA.authorRole}
                </div>
                <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  {ABOUT_METADATA.authorName}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                  <a
                    href={ABOUT_METADATA.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium transition-opacity hover:opacity-85"
                    style={{
                      borderColor: 'var(--border-strong)',
                      background: 'var(--bg-canvas)',
                      color: 'var(--accent-primary)',
                    }}
                  >
                    <Globe className="h-3 w-3 shrink-0" />
                    <span>{ABOUT_METADATA.websiteLabel}</span>
                    <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                  </a>
                  <a
                    href={ABOUT_METADATA.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium transition-opacity hover:opacity-85"
                    style={{
                      borderColor: 'var(--border-strong)',
                      background: 'var(--bg-canvas)',
                      color: 'var(--accent-primary)',
                    }}
                  >
                    <Linkedin className="h-3 w-3 shrink-0" />
                    <span>LinkedIn</span>
                    <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                  </a>
                  <a
                    href={ABOUT_METADATA.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium transition-opacity hover:opacity-85"
                    style={{
                      borderColor: 'var(--border-strong)',
                      background: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Code2 className="h-3 w-3 shrink-0" />
                    <span>GitHub</span>
                    <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                  </a>
                  <a
                    href={`mailto:${ABOUT_METADATA.email}`}
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] transition-opacity hover:opacity-85"
                    style={{
                      borderColor: 'var(--border-strong)',
                      background: 'var(--bg-canvas)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Mail className="h-3 w-3 shrink-0" />
                    <span>{ABOUT_METADATA.email}</span>
                  </a>
                </div>
              </div>
            </div>

            <div
              className="flex items-start gap-2 rounded-md border px-3 py-2"
              style={{
                borderColor: 'var(--border-subtle)',
                background: 'var(--bg-canvas)',
              }}
            >
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent-warning)' }} />
              <div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {ABOUT_METADATA.aiCreditTitle}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {ABOUT_METADATA.aiCreditNote}
                </p>
              </div>
            </div>
          </section>

          {/* Engineering & Astrodynamics Highlights */}
          <section className="space-y-2">
            <div
              className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>Workbench Highlights (100% Client-Side)</span>
            </div>
            <ul
              className="grid grid-cols-1 gap-1.5 text-[11px] sm:grid-cols-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              <li className="rounded-md border px-2.5 py-1.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--surface-elevated)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>6-COE & VNB Maneuvers:</strong> Interactive 3D spotlighting, KSP-style gizmo & live KaTeX math
              </li>
              <li className="rounded-md border px-2.5 py-1.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--surface-elevated)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>Multi-Fidelity Physics:</strong> Universal Kepler, Vallado SGP4, J₂ + Drag RK45, Patched Conics & CR3BP
              </li>
              <li className="rounded-md border px-2.5 py-1.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--surface-elevated)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>LEO & Lunar Ops:</strong> Ground Stations, NASA DSN Auto, 3D Umbra Shadow & Natural Earth 110m map
              </li>
              <li className="rounded-md border px-2.5 py-1.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--surface-elevated)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>Curriculum & Presets:</strong> 15 Guided Lessons & 26 Real-World Presets (Artemis I–III/Gateway, Apollo 8/11/TEI)
              </li>
            </ul>
          </section>

          {/* Educational Disclaimer */}
          <div
            className="flex items-start gap-2 rounded-md border px-3 py-2 text-[11px]"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--surface-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent-warning)' }} />
            <span>
              <strong>Educational Simulation Only:</strong> Built for learning, visualization, and classroom demonstrations — not for operational spacecraft navigation or collision avoidance.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between border-t px-5 py-3 text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
          }}
        >
          <a
            href={getReferenceUrl('vis-viva')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold hover:underline"
            style={{ color: 'var(--accent-primary)' }}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Reference Guide ↗</span>
          </a>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="about-download-perf-log"
              onClick={() => downloadPerfLog()}
              title="Download performance timing breakdown (.log)"
              className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'var(--bg-canvas)',
                color: 'var(--text-secondary)',
              }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Perf ({getPerfSnapshots().length})</span>
            </button>
            <button
              type="button"
              data-testid="about-download-log"
              onClick={() => downloadDiagnosticsLog()}
              title="Download client & Web Worker diagnostics log (.log)"
              className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'var(--bg-canvas)',
                color: 'var(--text-secondary)',
              }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Log ({getDiagnosticLogs().length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer('none')}
              className="rounded-md px-3.5 py-1.5 text-xs font-semibold"
              style={{
                background: 'var(--accent-primary)',
                color: '#070b14',
              }}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
