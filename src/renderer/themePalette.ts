export interface SceneThemePalette {
  readonly background: number;
  readonly showStars: boolean;
  readonly ambientLight: number;
  readonly ambientIntensity: number;
  readonly sunLightIntensity: number;
  readonly activeOrbit: number;
  readonly predictedOrbit: number;
  readonly targetOrbit: number;
  readonly ghostOrbit: number;
  readonly ghostOpacity: number;
  readonly impactColor: number;
  readonly spacecraftColor: number;
  readonly equatorialGrid: number;
  readonly equatorialFill: number;
  readonly orbitalPlaneFill: number;
  readonly vernalEquinox: number;
  readonly nodeLine: number;
  readonly apsidesLine: number;
  readonly vecR: number;
  readonly vecV: number;
  readonly vecH: number;
  readonly vecE: number;
  readonly arcI: number;
  readonly arcRaan: number;
  readonly arcArgp: number;
  readonly arcNu: number;
  readonly vnbPrograde: number;
  readonly vnbNormal: number;
  readonly vnbRadial: number;
  readonly bodyOcean: string;
  readonly bodyLand: string;
  readonly bodyGrid: string;
  readonly bodyEquator: string;
}

export const DARK_SCENE_PALETTE: SceneThemePalette = {
  background: 0x070b14,
  showStars: true,
  ambientLight: 0x94a3b8,
  ambientIntensity: 0.9,
  sunLightIntensity: 1.6,
  activeOrbit: 0x38bdf8,
  predictedOrbit: 0xf59e0b,
  targetOrbit: 0xa78bfa,
  ghostOrbit: 0x94a3b8,
  ghostOpacity: 0.52,
  impactColor: 0xf43f5e,
  spacecraftColor: 0xfef08a,
  equatorialGrid: 0x334155,
  equatorialFill: 0x1e293b,
  orbitalPlaneFill: 0x38bdf8,
  vernalEquinox: 0xfacc15,
  nodeLine: 0xc084fc,
  apsidesLine: 0xfb923c,
  vecR: 0x60a5fa,
  vecV: 0x34d399,
  vecH: 0xf472b6,
  vecE: 0xf97316,
  arcI: 0xf472b6,
  arcRaan: 0xfacc15,
  arcArgp: 0xfb923c,
  arcNu: 0x34d399,
  vnbPrograde: 0x10b981,
  vnbNormal: 0xd946ef,
  vnbRadial: 0x38bdf8,
  bodyOcean: '#103766',
  bodyLand: '#1e6b52',
  bodyGrid: 'rgba(148, 163, 184, 0.28)',
  bodyEquator: 'rgba(250, 204, 21, 0.65)',
};

export const LIGHT_SCENE_PALETTE: SceneThemePalette = {
  background: 0xf8fafc,
  showStars: false,
  ambientLight: 0xffffff,
  ambientIntensity: 1.35,
  sunLightIntensity: 1.15,
  activeOrbit: 0x0284c7,
  predictedOrbit: 0xd97706,
  targetOrbit: 0x6d28d9,
  ghostOrbit: 0x64748b,
  ghostOpacity: 0.68,
  impactColor: 0xe11d48,
  spacecraftColor: 0xd97706,
  equatorialGrid: 0x94a3b8,
  equatorialFill: 0xcbd5e1,
  orbitalPlaneFill: 0x0284c7,
  vernalEquinox: 0xb45309,
  nodeLine: 0x7e22ce,
  apsidesLine: 0xc2410c,
  vecR: 0x1d4ed8,
  vecV: 0x047857,
  vecH: 0xbe185d,
  vecE: 0xc2410c,
  arcI: 0xbe185d,
  arcRaan: 0xb45309,
  arcArgp: 0xc2410c,
  arcNu: 0x047857,
  vnbPrograde: 0x047857,
  vnbNormal: 0xa21caf,
  vnbRadial: 0x0369a1,
  bodyOcean: '#dbeafe',
  bodyLand: '#93c5fd',
  bodyGrid: 'rgba(30, 41, 59, 0.30)',
  bodyEquator: 'rgba(180, 83, 9, 0.75)',
};

export function getScenePalette(theme: 'dark' | 'light'): SceneThemePalette {
  return theme === 'dark' ? DARK_SCENE_PALETTE : LIGHT_SCENE_PALETTE;
}
