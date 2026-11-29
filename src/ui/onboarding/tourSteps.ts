export interface UiTourStep {
  readonly id: string;
  readonly targetTestId: string;
  readonly title: string;
  readonly body: string;
  readonly tip: string;
  readonly preferredSide: 'bottom' | 'top' | 'left' | 'right';
}

export const UI_TOUR_STEPS: readonly UiTourStep[] = [
  {
    id: 'viewport-3d',
    targetTestId: 'viewport-3d',
    title: 'Interactive 3D Orbital Viewport',
    body: 'Left-drag to orbit the camera, scroll to zoom in or out, and right-drag to pan. Every trajectory renders in real 3D with screen-constant spacecraft and apsis markers.',
    tip: 'Click directly on any 3D orbit curve to drop a KSP-style maneuver burn node right at that point!',
    preferredSide: 'left',
  },
  {
    id: 'camera-overlays',
    targetTestId: 'viewport-camera-bar',
    title: 'Camera Views, Tracking & Overlays',
    body: 'Snap instantly to 3D, Equator, Polar, Plane, or planet-aware Chase views. Toggle live Ground Station / NASA DSN tracking, 3D Earth/Moon Umbra Shadows, and 3D orbital geometry guides.',
    tip: 'In Multi-Body or Rendezvous modes, Focus Body & 3D LVLH Prox buttons appear right here.',
    preferredSide: 'bottom',
  },
  {
    id: 'left-dock',
    targetTestId: 'left-dock',
    title: '6 Orbital Elements & Maneuver Planner',
    body: 'Use "6 Elements" to sculpt any orbit live—hover or drag any slider to spotlight its exact 3D angle, plane, or vector. Switch to "Maneuvers" to add and chain impulsive VNB burns.',
    tip: 'Click any numeric value box to type an exact number, or drag the 3D burn handles (hold Shift for fine control).',
    preferredSide: 'right',
  },
  {
    id: 'right-dock',
    targetTestId: 'right-dock',
    title: 'Live Intuition, Telemetry & KaTeX Math',
    body: 'Reads out plain-English feedback, live post-burn deltas (ΔPe, ΔAp, ΔT, Δi), rendezvous closest approach, and synchronous KaTeX equations under "Live Math".',
    tip: 'Click any telemetry card, equation title, or variable chip to open its full explanation in the offline Reference Guide!',
    preferredSide: 'left',
  },
  {
    id: 'playback-bar',
    targetTestId: 'playback-bar',
    title: 'Playback & Reversible Time Warp',
    body: 'Press Space to animate orbital motion, step Time Warp forward or in reverse, and scrub backward across planned burns without corrupting your baseline orbit.',
    tip: 'Use Reset Time anytime to jump cleanly back to T+00:00:00.',
    preferredSide: 'top',
  },
  {
    id: 'ground-track',
    targetTestId: 'btn-ground-track',
    title: '2D Ground Track & V-Bar / R-Bar Plot',
    body: 'Opens the collapsible bottom drawer with a synchronized 100% offline Natural Earth world map (or selenographic Moon map!) AND a Target-centered V-Bar / R-Bar rendezvous plot.',
    tip: 'Drag the horizontal divider bar to resize the bottom panel, or scroll inside the V-Bar / R-Bar plot to zoom down to 150 m.',
    preferredSide: 'bottom',
  },
  {
    id: 'advanced-mode',
    targetTestId: 'toggle-advanced-mode',
    title: 'Basic vs. Advanced Mode & Mission Presets',
    body: 'Basic Mode keeps things focused on core two-body intuition. Toggle Advanced Mode to unlock Presets / TLE (26 real missions: Artemis I–III, Apollo 8 & 11, ISS SGP4, Mars/Jupiter flybys, CR3BP Lagrange points).',
    tip: 'You can switch back and forth anytime without losing your progress.',
    preferredSide: 'bottom',
  },
  {
    id: 'guided-lessons',
    targetTestId: 'btn-lessons',
    title: 'Guided Interactive Lessons',
    body: 'Learn orbital mechanics hands-on with progressive challenges, live tolerance checkers, and hints. Every lesson step includes an on-demand "Show me" button that spotlights the exact UI control to look at!',
    tip: 'Click "Open Lessons" below whenever you are ready to start Lesson 1.',
    preferredSide: 'bottom',
  },
];

const TOUR_SEEN_STORAGE_KEY = 'trajectoryStudio.uiTourSeen.v1';

export function hasSeenUiTour(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return true;
  try {
    return window.localStorage.getItem(TOUR_SEEN_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markUiTourSeen(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(TOUR_SEEN_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}
