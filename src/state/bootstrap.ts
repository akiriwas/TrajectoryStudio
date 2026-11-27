import { useTrajectoryStore } from './store';
import {
  loadCompletedLessons,
  loadPreferences,
  resolveStartupDocument,
  saveCompletedLessons,
  saveDraftDocument,
  savePreferences,
} from '../scenarios/storage';
import { decodeScenarioFromUrlHash } from '../scenarios/urlCodec';

let bootstrapped = false;

/**
 * Synchronously initializes TrajectoryStudio state prior to first React mount:
 * 1. Applies stored UI preferences (theme, groundTrackHeightPx)
 * 2. Restores completed lesson progress
 * 3. Resolves startup scenario with strict precedence: #s= URL hash -> draft -> default
 * 4. Subscribes to persist preferences, lesson completions, debounced drafts, and live hashchange
 */
export function bootstrapTrajectoryStudio(): void {
  if (bootstrapped || typeof window === 'undefined') return;
  bootstrapped = true;

  const store = useTrajectoryStore;
  const prefs = loadPreferences();
  const completed = loadCompletedLessons();
  const startup = resolveStartupDocument(window.location.hash);

  store.setState((s) => ({
    doc: startup.doc,
    baselineScenarioDoc: startup.doc,
    completedLessonIds: completed,
    viewport: {
      ...s.viewport,
      simTimeSec: startup.doc.initialState.epochSec,
      theme: prefs.theme ?? s.viewport.theme,
      groundTrackHeightPx: prefs.groundTrackHeightPx ?? s.viewport.groundTrackHeightPx,
      errors: startup.startupError ? [startup.startupError] : s.viewport.errors,
    },
  }));

  let draftTimer: ReturnType<typeof setTimeout> | null = null;
  let lastDoc = store.getState().doc;
  let lastTheme = store.getState().viewport.theme;
  let lastHeight = store.getState().viewport.groundTrackHeightPx;
  let lastCompleted = store.getState().completedLessonIds;
  let loadedFromSharedHash = startup.source === 'url_hash';

  store.subscribe((state) => {
    if (
      state.viewport.theme !== lastTheme ||
      state.viewport.groundTrackHeightPx !== lastHeight
    ) {
      lastTheme = state.viewport.theme;
      lastHeight = state.viewport.groundTrackHeightPx;
      savePreferences({ theme: lastTheme, groundTrackHeightPx: lastHeight });
    }

    if (state.completedLessonIds !== lastCompleted) {
      lastCompleted = state.completedLessonIds;
      saveCompletedLessons(lastCompleted);
    }

    if (state.doc !== lastDoc) {
      lastDoc = state.doc;
      // Do not overwrite user's auto-save draft immediately from an unedited shared link;
      // once user edits or loads a non-hash doc, resume debounced draft persistence.
      if (loadedFromSharedHash) {
        loadedFromSharedHash = false;
      } else {
        if (draftTimer) clearTimeout(draftTimer);
        draftTimer = setTimeout(() => {
          saveDraftDocument(store.getState().doc);
        }, 600);
      }
    }
  });

  window.addEventListener('hashchange', () => {
    const res = decodeScenarioFromUrlHash(window.location.hash);
    if (!res) return;
    if (res.ok) {
      loadedFromSharedHash = true;
      store.getState().dispatch({ type: 'LOAD_DOCUMENT', doc: res.doc, resetTime: true });
    } else {
      store.getState().pushExternalError(res.error);
    }
  });
}
