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
- **Synchronized 2D Ground Track (`G`):** Resizable, 100% offline **Natural Earth 110m Equirectangular (Plate Carrée)** projection (`d3-geo` + `world-atlas`) with interior borders, spherical anti-meridian clipping, sub-satellite visibility footprint, configurable future tracks (`1×`–`3×` orbits), and a matching `2048×1024` 3D Earth texture. Non-Earth bodies render a clean body-tinted lat/lon graticule.

### 4. Guided Interactive Lessons (13 Lessons) & Educator Tools
- **7 Core Lessons (Beginner & Intermediate):**
  1. *Shape & Size ($a, e$)*
  2. *Tilting & Twisting in 3D ($i, \Omega, \omega$)*
  3. *Your First Burn: Circularize!*
  4. *The Hohmann Transfer (LEO $\to$ GEO)*
  5. *Why Plane Changes Are Expensive*
  6. *Ground Tracks: Park Over One Longitude (GEO)*
  7. *Phasing & Orbital Rendezvous* (with live moving target spacecraft & closest-approach solver)
- **6 Advanced Lessons:**
  8. *Sun-Synchronous Orbit ($J_2$ Precession)*
  9. *Lunar Gravity-Assist Flyby (Patched Conics)*
  10. *Interplanetary Slingshot (Earth $\to$ Mars)*
  11. *Lagrange Points & $L_4$ Trojan Stability (CR3BP)*
  12. *Station-Keeping Against Atmospheric Drag (LEO)*
  13. *Apollo Trans-Earth Injection: Fly Home from the Moon!*
- **Educator Scenario Builder (`Author`) & Stateless Sharing (`Share`):** Customize titles/instructions, pin static or moving targets, enforce granular dispatcher-level control locks, and distribute via compressed **`#s=...` URLs** (with 4,000-char safety guard) or Zod-validated **`.trajectory.json`** files—zero backend required.

### 5. LEO & Lunar Mission Operations Pack
- **Ground Station & NASA Deep Space Network (DSN) Tracking (`Track ▾`):** Select **Cape Canaveral (KSC)**, **Houston**, **Svalbard**, **Kourou**, **DSN Goldstone / Madrid / Canberra**, or **NASA DSN Auto** (auto-handover across the 3-dish global network). Renders the rotating 3D station pin, live green/red 3D Line-of-Sight beam, lunar far-side **LUNAR BLACKOUT** occultation detection, elevation/azimuth/range/one-way light-time telemetry, clickable upcoming **AOS/LOS Pass Predictor**, and station visibility ring on the 2D Ground Track map.
- **3D Earth & Moon Shadow / Eclipse Analysis (`Shadow`):** Renders the true anti-solar cylindrical umbra cone behind Earth and the Moon with live **`SUNLIT` / `EARTH UMBRA` / `LUNAR UMBRA`** status, **Sunlit Fraction (%)**, and eclipse duration per orbit.
- **Atmospheric Drag & LEO Orbital Decay (US Standard Atmosphere 1976):** Optional co-rotating piecewise exponential atmosphere (Vallado Table 8-4) inside the off-thread `$J_2$ + Drag RK45` Web Worker with configurable ballistic factor $C_D A / m$, live density $\rho(h)$, orbital decay (`km/day`), and **`RE-ENTRY PREDICTED`** vs. **`STABLE`** diagnostics.

### 6. Advanced Mode: Real-World Presets, SGP4 TLEs, $J_2$, Patched Conics & CR3BP
Toggle **`Basic / Advanced`** in the top bar to unlock **`Presets / TLE`**, multi-body systems, and advanced propagators:
- **21 Curated Real-World & Mission Presets:** ISS (SGP4), Sun-Synchronous ($J_2$), **VLEO Atmospheric Drag Decay (225 km)**, Hubble, GPS (MEO), GEO, Molniya ($63.43^\circ$), GTO, Translunar Injection, **Artemis I — Lunar Powered Flyby & DRO (`130 km` OPF → `54,000 km` DRO)**, **Artemis II — Crewed Lunar Free-Return Flyby (`7,500 km`)**, **Apollo 8 — Lunar Free-Return & LOI-1 Capture**, **Apollo Trans-Earth Injection (TEI) Return**, **Lunar South Pole Frozen Relay (Artemis ELFO)**, **NASA Artemis / Lunar Gateway 9:2 Southern NRHO**, Lunar Flyby & Gravity Assist, Earth $\to$ Mars Encounter, Jupiter Gravity-Assist Slingshot, and Earth–Moon $L_2$ 3D Northern Halo / $L_4$ Trojan Tadpole / $L_1$ Gateway Lyapunov orbits.
- **NORAD TLE / Vallado SGP4 Importer:** Strict modulo-10 checksum validation, UTC clock display, stale-epoch warnings (`> 14 days`), and one-click **Convert Snapshot to Sandbox Orbit**.
- **$J_2$ Oblateness & Drag Numerical Engine (Web Worker RK45):** Adaptive Dormand-Prince RK45 running off-thread to visualize real-time nodal precession ($\dot{\Omega}$), apsidal drift ($\dot{\omega}$), and atmospheric spiral-in decay.
- **Hierarchical Patched Conics (Earth–Moon & Solar System Ecliptic J2000):** Bisection SOI root-finding (`< 1e-4 s`), hysteresis deadband, rendered Moon `AN`/`DN` nodes, translucent SOI spheres, planetary axial obliquity with exact Ecliptic $\leftrightarrow$ Equatorial SOI transforms, flyby turning angle $\delta$ & gravity-assist $\Delta v$ analytics, and zero-jitter **floating-origin Focus Body switching** (`Earth | Moon` or `Sun | Venus | Earth | Mars | Jupiter`).
- **Idealized CR3BP & General N-Body (`RK45` + 4th-Order Symplectic Yoshida):** Circular coplanar Earth–Moon CR3BP in the Web Worker with analytical **$L_1$–$L_5$ Lagrange points**, live **Jacobi Constant ($C_J$)** conservation diagnostics, and one-click **`Co-Rotating | Inertial`** frame switching.

### 7. Classroom & Accessibility Modes
- **Dual Themes:** Mission-Control **Dark Space** and Print-Friendly High-Contrast **Light Diagram** mode (WCAG 2.1 AA contrast).
- **Presentation Mode (`P`):** Hides side panels for full-screen classroom projection; respects `prefers-reduced-motion` and keyboard navigation.

---

## Physics Verification & Benchmarks

All astrodynamics math runs in pure `Float64` SI units inside `src/physics/` (zero React, Three.js, or DOM imports) and is verified automatically on every build (`55/55` Vitest tests):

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

---

## Architecture & Tech Stack

- **Strict 4-Layer Separation:**
  - `src/physics/` — Pure TypeScript `Float64` astrodynamics core (zero UI/Three.js/DOM).
  - `src/state/` & `src/scenarios/` — Canonical Zustand `SimulationDocument`, lock-enforcing command dispatcher, Undo/Redo, derived selectors, Zod v1 schema, URL codec, 21 presets & 13-lesson curriculum.
  - `src/workers/` — ES Module Web Worker for off-thread `j2_rk45`, `nbody_rk45`, and `nbody_yoshida` with zero-copy `Float64Array` buffer transfer and stale-job cancellation.
  - `src/renderer/` & `src/ui/` — Imperative Three.js WebGL2 viewport (`OrbitControls`, `CSS2DRenderer`, floating-origin scaling), offline `d3-geo` Canvas 2D ground track, and React 18 + Tailwind CSS v4 workbench.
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

# 55 Headless Physics V&V Benchmarks, State Machine & 13-Lesson Tests (Vitest)
npm test

# Production static bundle build
npm run build

# 8 Browser WebGL2 End-to-End Suites (Playwright + Chromium)
npm run test:e2e
```
