import type { SimulationDocument, StructuredAppError } from '../state/types';
import { createDefaultDocument } from '../state/store';
import { validateScenarioObject } from './schema';
import { decodeScenarioFromUrlHash } from './urlCodec';

const KEY_PREFS = 'trajectorystudio:v1:prefs';
const KEY_DRAFT = 'trajectorystudio:v1:draft';
const KEY_LESSONS = 'trajectorystudio:v1:completed_lessons';
const KEY_SAVED = 'trajectorystudio:v1:saved_scenarios';

export interface StoredPreferences {
  readonly theme: 'dark' | 'light';
  readonly groundTrackHeightPx: number;
}

export interface SavedScenarioEntry {
  readonly id: string;
  readonly savedAtMs: number;
  readonly doc: SimulationDocument;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Private browsing or blocked storage
  }
  return null;
}

export function safeSetItem(key: string, value: string): { ok: true } | { ok: false; quotaExceeded: boolean } {
  const storage = getStorage();
  if (!storage) return { ok: false, quotaExceeded: false };
  try {
    storage.setItem(key, value);
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.code === 22);
    return { ok: false, quotaExceeded: isQuota };
  }
}

export function loadPreferences(): Partial<StoredPreferences> {
  const storage = getStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(KEY_PREFS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: { theme?: 'dark' | 'light'; groundTrackHeightPx?: number } = {};
    if (parsed.theme === 'dark' || parsed.theme === 'light') {
      out.theme = parsed.theme;
    }
    if (typeof parsed.groundTrackHeightPx === 'number' && Number.isFinite(parsed.groundTrackHeightPx)) {
      out.groundTrackHeightPx = Math.max(140, Math.min(700, Math.round(parsed.groundTrackHeightPx)));
    }
    return out;
  } catch {
    return {};
  }
}

export function savePreferences(prefs: StoredPreferences): boolean {
  return safeSetItem(KEY_PREFS, JSON.stringify(prefs)).ok;
}

export function loadCompletedLessons(): string[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(KEY_LESSONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveCompletedLessons(ids: readonly string[]): boolean {
  return safeSetItem(KEY_LESSONS, JSON.stringify(Array.from(new Set(ids)))).ok;
}

export function saveDraftDocument(doc: SimulationDocument): { ok: true } | { ok: false; quotaExceeded: boolean } {
  return safeSetItem(KEY_DRAFT, JSON.stringify(doc));
}

export function loadDraftDocument(): SimulationDocument | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(KEY_DRAFT);
    if (!raw) return null;
    const res = validateScenarioObject(JSON.parse(raw));
    return res.ok ? res.doc : null;
  } catch {
    return null;
  }
}

export function listSavedScenarios(): SavedScenarioEntry[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(KEY_SAVED);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const valid: SavedScenarioEntry[] = [];
    for (const item of arr) {
      if (item && typeof item === 'object' && typeof item.id === 'string') {
        const res = validateScenarioObject(item.doc);
        if (res.ok) {
          valid.push({
            id: item.id,
            savedAtMs: typeof item.savedAtMs === 'number' ? item.savedAtMs : Date.now(),
            doc: res.doc,
          });
        }
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveNamedScenario(doc: SimulationDocument): { ok: true } | { ok: false; quotaExceeded: boolean } {
  const existing = listSavedScenarios().filter((e) => e.id !== doc.meta.id);
  const next: SavedScenarioEntry[] = [
    { id: doc.meta.id, savedAtMs: Date.now(), doc },
    ...existing.slice(0, 19),
  ];
  return safeSetItem(KEY_SAVED, JSON.stringify(next));
}

export function deleteSavedScenario(id: string): boolean {
  const next = listSavedScenarios().filter((e) => e.id !== id);
  return safeSetItem(KEY_SAVED, JSON.stringify(next)).ok;
}

export interface StartupResolution {
  readonly doc: SimulationDocument;
  readonly source: 'url_hash' | 'draft' | 'default';
  readonly startupError: StructuredAppError | null;
}

/**
 * Enforces Phase 1.5 Startup Load Precedence (FR-16):
 * 1. URL hash (#s=...) — highest priority; corrupt hash reports error and falls back to default (not overwriting drafts)
 * 2. Valid localStorage auto-saved draft
 * 3. Built-in Default Earth Orbit scenario
 */
export function resolveStartupDocument(
  locationHash: string,
  draftOverride?: SimulationDocument | null
): StartupResolution {
  const hashResult = decodeScenarioFromUrlHash(locationHash);
  if (hashResult !== null) {
    if (hashResult.ok) {
      return { doc: hashResult.doc, source: 'url_hash', startupError: null };
    }
    return {
      doc: createDefaultDocument(),
      source: 'default',
      startupError: hashResult.error,
    };
  }

  const draft = draftOverride !== undefined ? draftOverride : loadDraftDocument();
  if (draft) {
    return { doc: draft, source: 'draft', startupError: null };
  }

  return {
    doc: createDefaultDocument(),
    source: 'default',
    startupError: null,
  };
}
