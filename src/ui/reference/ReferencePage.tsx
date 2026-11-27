import React, { useEffect, useState } from 'react';
import { Orbit, Sun, Moon, BookOpen, ArrowUpRight, Lightbulb } from 'lucide-react';
import {
  REFERENCE_CATEGORIES,
  REFERENCE_ENTRIES,
  type ReferenceEntry,
} from '../../reference/referenceData';
import { loadPreferences, savePreferences } from '../../scenarios/storage';
import { MathFormula } from '../components/MathFormula';

export const ReferencePage: React.FC = () => {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadPreferences().theme ?? 'dark');
  const [activeId, setActiveId] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : ''
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.title = 'Orbital Mechanics Reference — TrajectoryStudio';
  }, [theme]);

  // Smoothly scroll to initial hash anchor and highlight it
  useEffect(() => {
    const scrollToHash = () => {
      const id = window.location.hash.replace(/^#/, '');
      setActiveId(id);
      if (!id) return;
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    const timer = setTimeout(scrollToHash, 50);
    window.addEventListener('hashchange', scrollToHash);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('hashchange', scrollToHash);
    };
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    const prev = loadPreferences();
    savePreferences({
      theme: next,
      groundTrackHeightPx: prev.groundTrackHeightPx ?? 224,
    });
  };

  const entryById = new Map(REFERENCE_ENTRIES.map((e) => [e.id, e]));

  return (
    <div
      data-testid="reference-page"
      className="min-h-screen w-full"
      style={{
        background: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Top Header */}
      <header
        className="sticky top-0 z-30 flex h-14 items-center justify-between border-b px-5 backdrop-blur"
        style={{
          background: 'var(--surface-panel)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <Orbit className="h-5 w-5" style={{ color: 'var(--accent-primary)' }} />
          <span className="text-sm font-bold">TrajectoryStudio</span>
          <span style={{ color: 'var(--border-strong)' }}>/</span>
          <span className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--accent-primary)' }}>
            <BookOpen className="h-4 w-4" />
            Equations & Variables Reference
          </span>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="./"
            className="inline-flex h-8 items-center gap-1 rounded-md border px-3 text-xs font-medium"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--surface-elevated)',
              color: 'var(--text-primary)',
            }}
          >
            Open Workbench <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--surface-elevated)',
              color: 'var(--text-primary)',
            }}
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl gap-8 px-5 py-8">
        {/* Sticky Sidebar Table of Contents */}
        <nav
          aria-label="Reference table of contents"
          className="sticky top-20 hidden h-[calc(100vh-6rem)] w-64 shrink-0 overflow-y-auto pr-2 md:block"
        >
          {REFERENCE_CATEGORIES.map((cat) => {
            const items = REFERENCE_ENTRIES.filter((e) => e.category === cat);
            return (
              <div key={cat} className="mb-5">
                <h2
                  className="mb-1.5 text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {cat}
                </h2>
                <ul className="space-y-0.5 text-xs">
                  {items.map((item) => {
                    const selected = activeId === item.id;
                    return (
                      <li key={item.id}>
                        <a
                          href={`#${item.id}`}
                          className="block rounded px-2 py-1 transition-colors"
                          style={{
                            background: selected
                              ? 'color-mix(in srgb, var(--accent-primary) 16%, transparent)'
                              : 'transparent',
                            color: selected ? 'var(--accent-primary)' : 'var(--text-secondary)',
                            fontWeight: selected ? 600 : 400,
                          }}
                        >
                          {item.title}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* Main Reference Articles */}
        <main className="min-w-0 flex-1 space-y-10 pb-20">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Orbital Mechanics Equations & Variables Guide
            </h1>
            <p className="mt-1.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
              Plain-English intuition, exact mathematical definitions, and variable breakdowns for
              every readout and formula in TrajectoryStudio.
            </p>
          </div>

          {REFERENCE_CATEGORIES.map((cat) => {
            const items = REFERENCE_ENTRIES.filter((e) => e.category === cat);
            return (
              <section key={cat} className="space-y-4">
                <h2
                  className="border-b pb-2 text-sm font-bold uppercase tracking-wider"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  {cat}
                </h2>
                <div className="space-y-4">
                  {items.map((entry) => (
                    <ReferenceCard
                      key={entry.id}
                      entry={entry}
                      highlighted={activeId === entry.id}
                      entryById={entryById}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </main>
      </div>
    </div>
  );
};

const ReferenceCard: React.FC<{
  entry: ReferenceEntry;
  highlighted: boolean;
  entryById: Map<string, ReferenceEntry>;
}> = ({ entry, highlighted, entryById }) => (
  <article
    id={entry.id}
    data-testid={`ref-section-${entry.id}`}
    className="scroll-mt-20 rounded-xl border p-5 transition-all"
    style={{
      background: 'var(--surface-panel)',
      borderColor: highlighted ? 'var(--accent-primary)' : 'var(--border-subtle)',
      boxShadow: highlighted ? '0 0 0 2px color-mix(in srgb, var(--accent-primary) 28%, transparent)' : undefined,
    }}
  >
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="text-base font-bold">{entry.title}</h3>
      <div className="flex items-center gap-2 text-xs">
        {entry.symbolTex && (
          <span
            className="rounded px-2 py-0.5"
            style={{
              background: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
              color: 'var(--accent-primary)',
            }}
          >
            <MathFormula tex={entry.symbolTex} />
          </span>
        )}
        {entry.units && (
          <span
            className="rounded border px-2 py-0.5 font-mono text-[11px]"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            {entry.units}
          </span>
        )}
      </div>
    </div>

    <p className="mt-1.5 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
      {entry.summary}
    </p>

    {entry.formulaTex && (
      <div
        className="my-3 overflow-x-auto rounded-lg border px-4 py-3 text-center"
        style={{
          background: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <MathFormula tex={entry.formulaTex} displayMode />
      </div>
    )}

    <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
      {entry.plainEnglish}
    </p>

    {/* Clickable Variable Breakdown */}
    {entry.variables && entry.variables.length > 0 && (
      <div className="mt-3">
        <div
          className="mb-1.5 text-[11px] font-bold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          Variables in this equation
        </div>
        <div className="flex flex-wrap gap-2">
          {entry.variables.map((v) => (
            <a
              key={`${v.targetId}-${v.name}`}
              href={`#${v.targetId}`}
              className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors hover:opacity-90"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'var(--surface-elevated)',
                color: 'var(--text-primary)',
              }}
            >
              <span style={{ color: 'var(--accent-primary)' }}>
                <MathFormula tex={v.symbolTex} />
              </span>
              <span style={{ color: 'var(--text-secondary)' }}>— {v.name}</span>
            </a>
          ))}
        </div>
      </div>
    )}

    {/* Intuition / KSP Rule of Thumb */}
    <div
      className="mt-3.5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-relaxed"
      style={{
        borderColor: 'color-mix(in srgb, var(--accent-warning) 45%, var(--border-subtle))',
        background: 'color-mix(in srgb, var(--accent-warning) 8%, var(--surface-elevated))',
        color: 'var(--text-secondary)',
      }}
    >
      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent-warning)' }} />
      <div>
        <strong style={{ color: 'var(--text-primary)' }}>Intuition Tip: </strong>
        {entry.intuitionTip}
      </div>
    </div>

    {/* Related Concepts */}
    {entry.relatedIds && entry.relatedIds.length > 0 && (
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span style={{ color: 'var(--text-muted)' }}>Related:</span>
        {entry.relatedIds.map((relId) => {
          const rel = entryById.get(relId);
          if (!rel) return null;
          return (
            <a
              key={relId}
              href={`#${relId}`}
              className="rounded px-2 py-0.5 underline-offset-2 hover:underline"
              style={{
                background: 'var(--surface-elevated)',
                color: 'var(--accent-primary)',
              }}
            >
              {rel.title}
            </a>
          );
        })}
      </div>
    )}
  </article>
);
