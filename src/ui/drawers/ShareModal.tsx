import React, { useMemo, useRef, useState } from 'react';
import { X, Copy, Check, Download, Upload, AlertTriangle, Link2 } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { encodeScenarioToUrl, MAX_SAFE_SHARE_URL_CHARS } from '../../scenarios/urlCodec';
import { exportScenarioJson, parseScenarioJson } from '../../scenarios/schema';

export const ShareModal: React.FC = () => {
  const activeDrawer = useTrajectoryStore((s) => s.viewport.activeDrawer);
  const doc = useTrajectoryStore((s) => s.doc);
  const setActiveDrawer = useTrajectoryStore((s) => s.setActiveDrawer);
  const dispatch = useTrajectoryStore((s) => s.dispatch);

  const [copied, setCopied] = useState(false);
  const [pasteJson, setPasteJson] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const encoded = useMemo(() => encodeScenarioToUrl(doc), [doc]);

  if (activeDrawer !== 'share') return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(encoded.fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: select readonly input manually
    }
  };

  const handleDownloadJson = () => {
    const json = exportScenarioJson(doc);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = doc.meta.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'scenario';
    a.href = url;
    a.download = `${safeName}.trajectory.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const applyImportedText = (rawText: string) => {
    setImportError(null);
    setImportSuccess(null);
    const res = parseScenarioJson(rawText);
    if (!res.ok) {
      setImportError(`${res.error.code}: ${res.error.message}`);
      return;
    }
    dispatch({ type: 'LOAD_DOCUMENT', doc: res.doc, resetTime: true });
    setImportSuccess(`Loaded "${res.doc.meta.title}"`);
    setPasteJson('');
    setTimeout(() => {
      setImportSuccess(null);
      setActiveDrawer('none');
    }, 600);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      applyImportedText(String(reader.result ?? ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share and export scenario"
      data-testid="share-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={() => setActiveDrawer('none')}
    >
      <div
        className="w-full max-w-lg rounded-xl border p-5 shadow-2xl"
        style={{
          background: 'var(--surface-panel)',
          borderColor: 'var(--border-strong)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-sm font-bold">Share & Export Scenario (Stateless)</h2>
          </div>
          <button
            type="button"
            aria-label="Close share modal"
            onClick={() => setActiveDrawer('none')}
            className="rounded p-1 opacity-75 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 text-xs">
          {/* 1. Shareable URL Section */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Compressed Share URL</span>
              <span
                data-testid="share-url-length"
                className="tabular-nums font-mono text-[11px]"
                style={{
                  color: encoded.exceedsLimit ? 'var(--accent-danger)' : 'var(--text-muted)',
                }}
              >
                {encoded.charLength.toLocaleString()} / {MAX_SAFE_SHARE_URL_CHARS.toLocaleString()} chars
              </span>
            </div>

            {encoded.exceedsLimit ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border p-2.5"
                style={{
                  borderColor: 'var(--accent-warning)',
                  background: 'color-mix(in srgb, var(--accent-warning) 12%, transparent)',
                  color: 'var(--accent-warning)',
                }}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Scenario exceeds safe 4,000-char URL limit</p>
                  <p className="text-[11px] opacity-90">
                    Use <strong>Download .trajectory.json</strong> below to share this complex scenario reliably.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  aria-label="Shareable scenario URL"
                  data-testid="share-url-input"
                  value={encoded.fullUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 rounded-md border px-2.5 py-1.5 font-mono text-[11px]"
                  style={{
                    background: 'var(--bg-canvas)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-secondary)',
                  }}
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold"
                  style={{
                    background: 'var(--accent-primary)',
                    color: '#070b14',
                  }}
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </section>

          {/* 2. JSON File Export / Import */}
          <section
            className="space-y-2.5 rounded-lg border p-3"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--surface-elevated)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold">JSON Scenario File (Schema v1)</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold"
                  style={{
                    borderColor: 'var(--border-strong)',
                    background: 'var(--bg-canvas)',
                  }}
                >
                  <Download className="h-3.5 w-3.5" /> Download .json
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold"
                  style={{
                    borderColor: 'var(--border-strong)',
                    background: 'var(--bg-canvas)',
                  }}
                >
                  <Upload className="h-3.5 w-3.5" /> Import File
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleFileUpload}
                />
              </div>
            </div>

            <textarea
              rows={3}
              data-testid="import-json-textarea"
              placeholder="Or paste .trajectory.json content here to import & validate..."
              value={pasteJson}
              onChange={(e) => setPasteJson(e.target.value)}
              className="w-full rounded-md border px-2.5 py-1.5 font-mono text-[11px] focus:outline-none"
              style={{
                background: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />

            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                {importError && (
                  <p
                    role="alert"
                    data-testid="import-error-msg"
                    className="text-[11px] font-medium"
                    style={{ color: 'var(--accent-danger)' }}
                  >
                    {importError}
                  </p>
                )}
                {importSuccess && (
                  <p className="text-[11px] font-medium" style={{ color: 'var(--accent-prograde)' }}>
                    {importSuccess}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={!pasteJson.trim()}
                data-testid="import-json-btn"
                onClick={() => applyImportedText(pasteJson)}
                className="rounded-md border px-3 py-1 text-[11px] font-semibold disabled:opacity-40"
                style={{
                  borderColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary)',
                  background: 'var(--bg-canvas)',
                }}
              >
                Validate & Load JSON
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
