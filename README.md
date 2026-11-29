# TrajectoryStudio

An interactive, 100% client-side **3D orbital mechanics and trajectory visualization teaching workbench** built to give learners, students, and educators *"KSP maneuver-node intuition without game friction."*

> **Educational Simulation Only:** TrajectoryStudio is designed for learning, classroom demonstrations, and astrodynamics intuition—it is **not** intended for operational spacecraft navigation, flight dynamics, pass prediction, or collision avoidance.

See **[USER_GUIDE.md](./USER_GUIDE.md)** for step-by-step usage instructions, keyboard shortcuts, and hands-on experiments.

![TrajectoryStudio — Interactive 3D Orbital Mechanics Workbench (6 Classical Orbital Elements & 3D Geometric Overlays)](./docs/screenshots/workbench-coe-dark.png)

---

## Screenshots

| KSP-Style VNB Maneuver Planner & Natural Earth 110m Ground Track | Print-Friendly Light Diagram Mode & Live KaTeX Math |
| :---: | :---: |
| ![3D VNB Maneuver Gizmo and Natural Earth 110m Ground Track](./docs/screenshots/workbench-dark-groundtrack.png) | ![Light Diagram Mode with Live KaTeX Math Bridge](./docs/screenshots/workbench-light-math.png) |

| Apollo 8 — Lunar Free-Return & LOI-1 Capture (`111 km` Perilune) | Solar System Ecliptic J2000 — Earth → Mars Encounter |
| :---: | :---: |
| ![Apollo 8 Lunar Free-Return and LOI-1 Capture](./docs/screenshots/apollo8-lunar-freereturn.png) | ![Solar System Earth to Mars Interplanetary Encounter](./docs/screenshots/solar-mars-encounter.png) |

| Earth–Moon CR3BP — $L_2$ 3D Northern Halo (Co-Rotating Frame) | Earth–Moon $L_1$–$L_5$ Lagrange Points & $L_4$ Yoshida Tadpole |
| :---: | :---: |
| ![Earth-Moon CR3BP L2 3D Northern Halo Orbit](./docs/screenshots/cr3bp-l2-halo.png) | ![Earth-Moon L1-L5 Lagrange Points and L4 Tadpole](./docs/screenshots/cr3bp-l4-lagrange.png) |

| LEO Ground Station Visibility, 3D Earth Shadow & Pass Predictor | NASA Artemis / Lunar Gateway 9:2 Southern NRHO + DSN Auto |
| :---: | :---: |
| ![LEO Ground Station Visibility and 3D Earth Umbra Shadow](./docs/screenshots/ops-leo-station-shadow.png) | ![NASA Artemis Lunar Gateway 9:2 Southern NRHO with NASA DSN Tracking](./docs/screenshots/artemis-gateway-nrho.png) |

| Artemis III — Dual-Lander LEO Rendezvous (Orion → Blue Moon + Starship) | 3D Target-Centered LVLH Proximity View & V-Bar / R-Bar Plot |
| :---: | :---: |
| ![Artemis III Dual-Lander LEO Rendezvous](./docs/screenshots/artemis-3-leo-rendezvous.png) | ![3D Target LVLH Proximity View with NASA Approach Ellipsoid and V-Bar R-Bar Plot](./docs/screenshots/rpo-3d-lvlh-prox.png) |

---

## Key Features

### 1. 6 Classical Orbital Elements & 3D Geometric Spotlighting
- Interactive sliders and precision numeric inputs for **Semi-Major Axis ($a$)**, **Eccentricity ($e$)**, **Inclination ($i$)**, **RAAN ($\Omega$)**, **Argument of Periapsis ($\omega$)**, and **True Anomaly ($\nu$)**.
- **Hover / Drag 3D Spotlight:** Hovering or dragging any element dynamically spotlights its exact 3D plane, angle arc ($i, \Omega, \omega, \nu$), Line of Nodes (`AN`/`DN`), Line of Apsides (`Pe`/`Ap`), Vernal Equinox ($\Upsilon$), or vectors ($\vec{r}, \vec{v}, \vec{h}, \vec{e}$).
- **Singularity-Free Conics:** Universal Variable Lagrange $f, g$ + Stumpff $C(z), S(z)$ propagation handles circular ($e = 0$), equatorial ($i = 0^\circ$), parabolic ($e = 1$), and hyperbolic escape ($e > 1$, holding periapsis $r_p$ fixed across $e = 1$ with strict $a < 0$ and hyperbolic render horizon arrowheads).
- **Automatic Baseline & Pinned Comparison Ghosts:** Dragging any control leaves a dashed baseline ghost; pin up to 5 reference orbits for side-by-side comparison.

### 2. KSP-Style 3D VNB Maneuver Planner & Reversible Ledger
- Click anywhere along the 3D orbit (or use `+ Pe`, `+ Ap`, `+ AN`, `+ DN`, `+ Now` quick-add buttons) to drop impulsive burn nodes and chain multi-burn transfers (such as 2-burn Hohmann LEO $\to$ GEO transfers).
- **6-Axis Orthogonal VNB Gizmo:** Screen-space projected Prograde/Retrograde, Normal/Anti-Normal, and Radial Out/In handles with colorblind-safe 3D silhouettes (cones, triangles, discs), `Shift` fine-precision dragging, and synchronized sliders.
- **Time-Reversible Execution & Undo/Redo:** Play forward or rewind backward across burns without corrupting baseline state; step nodes by `±1 Orbit`; collapse burns via **Bake Burn**; full atomic 50-step Undo/Redo (`Ctrl+Z` / `Ctrl+Y`).

### 3. Live KaTeX Math Bridge, Anchored Reference Guide & Natural Earth Ground Track
- **Live Intuition & Math Panel:** Real-time plain-English feedback, live post-burn/post-flyby comparison deltas ($\Delta Pe, \Delta Ap, \Delta T, \Delta i, \Delta e, \Delta\varepsilon$), and synchronous offline KaTeX equations (Vis-Viva, Specific Energy, Kepler's 3rd Law, Angular Momentum, Polar Conic, and VNB flight-path angle $\gamma$).
- **Click-to-Learn Reference Guide:** Every telemetry card, delta chip, equation header, and variable chip opens a dedicated offline **`?view=reference#<anchor>`** explanation tab scrolled straight to that concept.
- **Synchronized 2D Ground Track (`G`):** Resizable, 100% offline **Natural Earth 110m Equirectangular (Plate Carrée)** projection (`d3-geo` + `world-atlas`) with interior borders, spherical anti-meridian clipping, sub-satellite visibility footprint, configurable future tracks (`1×`–`3×` orbits), and a matching `2048×1024` 3D Earth texture. The Moon renders a 100% offline procedural selenographic map of real IAU lunar maria & ray craters (`Oceanus Procellarum`, `Imbrium`, `Serenitatis`, `Tranquillitatis`, `Tycho`, `Copernicus`, `South Pole–Aitken`) shared 1:1 between 3D and 2D views.

### 4. Interactive UI Tour, Guided Curriculum (27 Lessons / 5 Tracks) & Educator Tools
- **8-Stop Interactive UI Tour (`UI Tour`) & On-Demand `Show me` Spotlights:** Prominent **UI Tour** button in the Top Bar and Lessons Drawer walks new learners across the entire workbench with an SVG-cutout spotlight overlay. Inside every lesson, every step offers an opt-in **`Show me`** beacon that auto-opens the right dock/tab and highlights the exact slider, readout, or button without interrupting active play.
- **27 Progressive Guided Lessons organized across 5 Learning Tracks** (with filter pills & per-track progress tracking):
  - **Fundamentals (4):** *1. Shape & Size ($a, e$)* · *2. Tilting & Twisting in 3D ($i, \Omega, \omega$)* · *3. Your First Burn: Circularize!* · *16. Coming Home: The De-Orbit Burn*
  - **Maneuvers & Transfers (6):** *4. Hohmann Transfer (LEO $\to$ GEO)* · *5. Why Plane Changes Are Expensive* · *17. Escape Velocity & The Oberth Effect* · *18. Radial Burns: Twisting an Orbit in Place* · *19. Real-World GTO $\to$ GEO: The Combined Burn Trick* · *20. Beating Hohmann: The Bi-Elliptic Transfer*
  - **Mission Ops & Ground Tracks (6):** *6. Park Over One Longitude (GEO)* · *8. Sun-Synchronous Orbit ($J_2$ Precession)* · *12. Station-Keeping Against Atmospheric Drag (LEO)* · *21. The Molniya Orbit ($63.4^\circ$ Critical Inclination)* · *22. Ground Station Pass: Talk to Svalbard!* · *23. Survive the Dark: Beat Earth's Eclipse!*
  - **Rendezvous & Proximity Ops (6):** *7. Phasing & Orbital Rendezvous* · *14. Artemis III: Orion $\to$ Starship HLS LEO Rendezvous* · *15. Proximity Ops: The Counter-Intuitive V-Bar Hop* · *25. Apollo 11: Lunar Orbit Rendezvous (Moon SOI)* · *26. Inspect the Station: The 2:1 Safety Ellipse ("Football")* · *27. Co-Elliptic Approach & Terminal Initiation (TI Burn)*
  - **Lunar & Deep Space (5):** *9. Lunar Gravity-Assist Flyby* · *10. Interplanetary Slingshot (Earth $\to$ Mars)* · *11. Lagrange Points & $L_4$ Trojan Stability (CR3BP)* · *13. Apollo Trans-Earth Injection (TEI Return)* · *24. Lunar Orbit Insertion: Capturing Apollo 8 (LOI-1)*
- **Educator Scenario Builder (`Author`) & Stateless Sharing (`Share`):** Customize titles/instructions, pin static or moving targets, enforce granular dispatcher-level control locks, and distribute via compressed **`#s=...` URLs** (with 4,000-char safety guard) or Zod-validated **`.trajectory.json`** files—zero backend required.

### 5. Orbital Rendezvous & Proximity Operations (RPO) Pack
- **Multi-Target Rendezvous & Phasing (Earth LEO & Moon SOI):** Track multiple simultaneous target spacecraft (e.g., NASA's restructured **Artemis III** mission: **Orion `555 km` → Blue Origin Blue Moon Mk2 `440 km` & SpaceX Starship V3 HLS `381 km`** in a shared `33°` LEO plane, **Crew Dragon → ISS**, and **Apollo 11 Lunar Orbit Rendezvous** in Moon SOI). Includes live Closest Approach (CA) time/distance/relative-speed telemetry, KSP-style dual 3D CA intercept chevrons with dashed miss-vector line, **`Match Vel @ CA`** one-click braking burn, configurable `1×–5×` orbit lookahead, and an in-panel **Target Spawner** (`+ Target` by altitude & phase angle).
- **Zoomable & Pannable 2D Target-Centered `V-Bar / R-Bar` Relative Motion Plot:** Live exact nonlinear RIC/LVLH Canvas 2D relative motion plot (docked alongside the 2D Ground Track) with mouse-wheel zoom (`150 m`–`10,000 km`), drag-to-pan, double-click reset, `Now` auto-approach framing, `300m` sub-km preset, NASA's **`4×2 km` Approach Ellipsoid (AE)**, **`200 m` Keep-Out Sphere (KOS)**, pre-/post-burn relative trajectory curves, live Chaser & CA markers, and `1×–4×` orbit horizon controls.
- **Floating-Origin 3D Target LVLH Proximity Camera (`3D LVLH Prox`):** Locks the 3D viewport directly onto the active Target spacecraft at the origin (`1 scene unit = 1 km`, zero floating-point jitter down to `80 m`) with 3D translucent **Approach Ellipsoid**, **Keep-Out Sphere**, color-coded **`+V-Bar` / `+R-Bar` / `+C-Bar`** axes, and full 3D relative approach curves.
- **Interactive Clohessy–Wiltshire (CW) 2-Burn Targeting & Live Math:** Within `< 250 km` proximity, pick a transfer time (`15m | 30m | 45m | 60m`) to inspect analytical CW $\Delta v_1 + \Delta v_2$ budgets and apply a full 2-burn intercept + arrival velocity-matching plan atomically (with full Undo/Redo and live KaTeX Clohessy–Wiltshire & LVLH Reference Guide entries).

### 6. LEO & Lunar Mission Operations Pack
- **Ground Station & NASA Deep Space Network (DSN) Tracking (`Track ▾`):** Select **Cape Canaveral (KSC)**, **Houston**, **Svalbard**, **Kourou**, **DSN Goldstone / Madrid / Canberra**, or **NASA DSN Auto** (auto-handover across the 3-dish global network). Renders the rotating 3D station pin, live green/red 3D Line-of-Sight beam, lunar far-side **LUNAR BLACKOUT** occultation detection, elevation/azimuth/range/one-way light-time telemetry, clickable upcoming **AOS/LOS Pass Predictor**, and station visibility ring on the 2D Ground Track map.
- **3D Earth & Moon Shadow / Eclipse Analysis (`Shadow`):** Renders the true anti-solar cylindrical umbra cone behind Earth and the Moon with live **`SUNLIT` / `EARTH UMBRA` / `LUNAR UMBRA`** status, **Sunlit Fraction (%)**, and eclipse duration per orbit.
- **Atmospheric Drag & LEO Orbital Decay (US Standard Atmosphere 1976):** Optional co-rotating piecewise exponential atmosphere (Vallado Table 8-4) inside the off-thread `$J_2$ + Drag RK45` Web Worker with configurable ballistic factor $C_D A / m$, live density $\rho(h)$, orbital decay (`km/day`), and **`RE-ENTRY PREDICTED`** vs. **`STABLE`** diagnostics.

### 7. Advanced Mode: Real-World Presets, SGP4 TLEs, $J_2$, Patched Conics & CR3BP
Toggle **`Basic / Advanced`** in the top bar to unlock **`Presets / TLE`**, multi-body systems, and advanced propagators:
- **26 Curated Real-World & Mission Presets:** **Artemis III — Dual-Lander LEO Rendezvous (Orion → Blue Moon + Starship)**, **Crew Dragon → ISS Rendezvous**, **Apollo 11 Lunar Orbit Rendezvous (LOR)**, **2:1 Safety Ellipse ("Football" Fly-Around)**, **Co-Elliptic Approach (R-Bar / V-Bar)**, ISS (SGP4), Sun-Synchronous ($J_2$), **VLEO Atmospheric Drag Decay (225 km)**, Hubble, GPS (MEO), GEO, Molniya ($63.43^\circ$), GTO, Translunar Injection, **Artemis I — Lunar Powered Flyby & DRO (`130 km` OPF → `54,000 km` DRO)**, **Artemis II — Crewed Lunar Free-Return Flyby (`7,500 km`)**, **Apollo 8 — Lunar Free-Return & LOI-1 Capture**, **Apollo Trans-Earth Injection (TEI) Return**, **Lunar South Pole Frozen Relay (Artemis ELFO)**, **NASA Artemis / Lunar Gateway 9:2 Southern NRHO**, Lunar Flyby & Gravity Assist, Earth $\to$ Mars Encounter, Jupiter Gravity-Assist Slingshot, and Earth–Moon $L_2$ 3D Northern Halo / $L_4$ Trojan Tadpole / $L_1$ Gateway Lyapunov orbits.
- **NORAD TLE / Vallado SGP4 Importer:** Strict modulo-10 checksum validation, UTC clock display, stale-epoch warnings (`> 14 days`), and one-click **Convert Snapshot to Sandbox Orbit**.
- **$J_2$ Oblateness & Drag Numerical Engine (Web Worker RK45):** Adaptive Dormand-Prince RK45 running off-thread to visualize real-time nodal precession ($\dot{\Omega}$), apsidal drift ($\dot{\omega}$), and atmospheric spiral-in decay.
- **Hierarchical Patched Conics (Earth–Moon & Solar System Ecliptic J2000):** Bisection SOI root-finding (`< 1e-4 s`), hysteresis deadband, rendered Moon `AN`/`DN` nodes, translucent SOI spheres, planetary axial obliquity with exact Ecliptic $\leftrightarrow$ Equatorial SOI transforms, flyby turning angle $\delta$ & gravity-assist $\Delta v$ analytics, and zero-jitter **floating-origin Focus Body switching** (`Earth | Moon` or `Sun | Venus | Earth | Mars | Jupiter`).
- **Idealized CR3BP & General N-Body (`RK45` + 4th-Order Symplectic Yoshida):** Circular coplanar Earth–Moon CR3BP in the Web Worker with analytical **$L_1$–$L_5$ Lagrange points**, live **Jacobi Constant ($C_J$)** conservation diagnostics, and one-click **`Co-Rotating | Inertial`** frame switching.

### 8. Viewport Quality of Life, Classroom Modes & Diagnostics
- **Planet-Aware Chase Camera & Screen-Constant 3D Markers:** Continuous orbital-frame Chase camera with $C^1$-smooth planetary collision & line-of-sight occlusion avoidance; spacecraft, apsis/node pips, intercept chevrons, ground stations, Lagrange markers, and the 3D VNB gizmo maintain a crisp, constant apparent size in screen pixels across every zoom level (from full Solar System views down to `80 m` docking close-ups).
- **Dual Themes & Presentation Mode (`P`):** Mission-Control **Dark Space** and Print-Friendly High-Contrast **Light Diagram** mode (WCAG 2.1 AA contrast), plus uncluttered Presentation Mode and `prefers-reduced-motion` support.
- **Client-Side Diagnostic Logging & About Modal:** Built-in ring-buffer diagnostics for Web Worker / runtime events with one-click **Download Diagnostics Log** in error banners and the **About** dialog (plus automatic dev-server logging to `logs/trajectory-studio.log`).

---

## Physics Verification & Benchmarks

All astrodynamics math runs in pure `Float64` SI units inside `src/physics/` (zero React, Three.js, or DOM imports) and is verified automatically on every build (`88/88` Vitest tests):

| Verification Benchmark | Reference / Method | Verified Tolerance |
| :--- | :--- | :--- |
| **COE $\leftrightarrow$ State Vector Round-Trip (100 orbits)** | Curtis Ch. 4 (Ex. 4.3 & 4.7) | `< 1e-6 m` pos, `< 1e-9 m/s` vel |
| **Universal Variable Kepler Propagation** | Curtis Ch. 3 (Ex. 3.6 & 3.7) & 100-orbit $\varepsilon, h$ | `< 1e-4 m`, `< 1e-11` rel drift |
| **Hohmann Transfer & Plane Change** | Analytical Vis-Viva & $\Delta v = 2v\sin(\Delta i/2)$ | `< 1e-6` relative / rad |
| **Ground-Track Earth Rotation (GEO)** | IAU 1982 GMST (`280.46061837°` at J2000) | `< 1e-4 deg` over 24 h |
| **Vallado SGP4 TLE Propagation** | Spacetrack Report #3 (#00005 Vanguard 1, TEME) | `< 10 m` |
| **$J_2$ Secular Precession & Atmospheric Drag** | Analytical $\dot{\Omega}, \dot{\omega}$ & Vallado Table 8-4 VLEO Decay | `< 0.5%`, Re-entry `< 48h` at 220 km |
| **Patched Conics SOI Continuity & Flyby** | Equatorial & Ecliptic $\leftrightarrow$ Equatorial + $\delta = 2\arcsin(1/e)$ | `< 1e-6 m`, `< 1e-4 rad` |
| **Apollo 8 Free-Return & Apollo TEI Return** | `111 km` far-side perilune, LOI-1 capture & `+920 m/s` TEI home | `111 ± 0.5 km`, `e < 0.02` |
| **CR3BP $L_1$–$L_5$, Jacobi $C_J$ & Artemis 9:2 NRHO** | Quintic solver + 100d Yoshida & 20d 9:2 Southern NRHO | `< 1e-9 m/s²`, `|ΔC_J/C_J| < 1e-6` |
| **Ground Station LOS, DSN Auto & Umbra Shadow** | Topocentric SEZ elevation, Moon occultation & cylinder umbra | Exact zenith `90°`, `< 1e-6` |
| **RPO Closest Approach, Exact LVLH & CW 2-Burn** | Golden-section CA, nonlinear RIC/LVLH & CW STM 2-burn intercept | `< 150 m` miss, `< 0.2 m/s` v_rel |

---

## Architecture & Tech Stack

- **Strict 4-Layer Separation:**
  - `src/physics/` — Pure TypeScript `Float64` astrodynamics core (zero UI/Three.js/DOM).
  - `src/state/` & `src/scenarios/` — Canonical Zustand `SimulationDocument`, lock-enforcing command dispatcher, Undo/Redo, derived selectors, Zod v1 schema, URL codec, 26 presets & 27-lesson / 5-track curriculum.
  - `src/workers/` — ES Module Web Worker for off-thread `j2_rk45`, `nbody_rk45`, and `nbody_yoshida` with zero-copy `Float64Array` buffer transfer and stale-job cancellation.
  - `src/renderer/` & `src/ui/` — Imperative Three.js WebGL2 viewport (`OrbitControls`, `CSS2DRenderer`, floating-origin scaling, screen-constant markers), offline `d3-geo` Canvas 2D ground track, 2D/3D LVLH relative motion renderers, and React 18 + Tailwind CSS v4 workbench.
- **Stack:** Vite 6 · TypeScript 5 (`strict`) · React 18 · Tailwind CSS v4 · Three.js · Zustand · KaTeX · `d3-geo` + `world-atlas` · `satellite.js` · Zod · `lz-string` · Vitest · Playwright.

---

## Quick Start

```bash
npm install
npm run dev
```

Open **`http://localhost:5173`** in any modern WebGL2 browser. To access from another device on your local network:

```bash
npm run dev -- --host
```

For an optimized static production preview:

```bash
npm run build
npm run preview -- --host
```

## Verification & Testing

```bash
# Strict TypeScript check
npm run typecheck

# 88 Headless Physics V&V Benchmarks, State Machine & 27-Lesson Tests (Vitest)
npm test

# Production static bundle build
npm run build

# 11 Browser WebGL2 End-to-End Suites (Playwright + Chromium)
npm run test:e2e
```

---

## License

Licensed under the **[MIT License](./LICENSE)** — Copyright (c) 2026 Anton Kiriwas.
