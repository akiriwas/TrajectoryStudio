# TrajectoryStudio — User & Operator Guide

**TrajectoryStudio** is an interactive 3D orbital mechanics teaching workbench designed to build visual intuition for orbits, the 6 Classical Orbital Elements, and spacecraft trajectories—without the friction of a video game.

> **Educational Simulation Only:** TrajectoryStudio is designed for learning and visualization—not for operational spacecraft navigation, flight dynamics, or collision avoidance.

---

## 1. Running TrajectoryStudio

### Local Machine
```bash
cd /home/akiriwas/Projects/TrajectoryStudio
npm install
npm run dev
```
Open **`http://localhost:5173`** in Chrome, Firefox, Edge, or Safari.

### Access from Another Machine on Your Network (LAN)
Bind the dev server to all network interfaces with `--host`:
```bash
npm run dev -- --host
```
Vite prints your **Network** URL (e.g., `http://<your-lan-ip>:5173`). Open that URL from any other computer or tablet on the same Wi-Fi/LAN.
- For the optimized production build over your network:
  ```bash
  npm run build
  npm run preview -- --host
  ```
  Then open `http://<your-lan-ip>:4173`.
- **Firewall note (Ubuntu/Linux):** If another device cannot connect, allow the port:
  ```bash
  sudo ufw allow 5173/tcp
  ```

---

## 2. Navigating the 3D Viewport

### Mouse Controls
- **Left-drag:** Orbit camera around the target
- **Scroll wheel:** Zoom in / out
- **Right-drag** *(or Shift + Left-drag)*: Pan camera

### Camera Presets (Top-Left Toolbar)
- **3D:** Standard isometric 3D perspective (also shortcut **`R`**)
- **Equator:** Edge-on view of the equatorial plane (great for seeing Inclination $i$)
- **Polar:** Top-down view from above the North Pole (great for seeing RAAN $\Omega$ and orbital eccentricity $e$)
- **Plane:** Looks straight down the orbital angular momentum vector $\vec{h}$ (face-on view of the ellipse)
- **Chase:** Rides smoothly with the moving spacecraft in its local orbital frame (trailing slightly behind and radially above the curved horizon) with automatic planet-occlusion avoidance so Earth, the Moon, or planets never block your view—and you can still drag or scroll to adjust your Chase angle freely!

---

## 3. Exploring the 6 Classical Orbital Elements (Left Panel)

### 3D Geometric Overlays & 6 Orbital Elements

![6 Classical Orbital Elements and 3D Geometric Overlays](./docs/screenshots/workbench-coe-dark.png)

Hover over or drag **any slider** on the left panel to **spotlight its exact 3D geometric angle, plane, or vector** in the viewport. You can also click any numeric box to type an exact value and press **`Enter`** (or **`Esc`** to cancel).

| Element | Symbol | What It Controls | What Lights Up in 3D |
| :--- | :---: | :--- | :--- |
| **Semi-Major Axis** | $a$ | Overall **size & energy** of a closed orbit (larger $a$ = longer orbital period). Automatically switches to **Periapsis Radius ($r_p$)** for open escape trajectories ($e \ge 1$, where $a < 0$). | Line of Apsides (`Pe`–`Ap`), semi-major segment, orbital plane |
| **Eccentricity** | $e$ | **Shape** of the orbit: `0` = circle, `0–1` = ellipse, `1` = parabolic escape, `> 1` = hyperbolic escape. Dragging past `1.0` holds periapsis $r_p$ fixed for a smooth transition. | Eccentricity vector $\vec{e}$ & Line of Apsides |
| **Inclination** | $i$ | **Tilt** of the orbital plane relative to the equator (`0°` equatorial, `90°` polar, `> 90°` retrograde). | Equatorial plane, Orbital plane, dihedral arc $i$, angular momentum vector $\vec{h}$ |
| **RAAN (Asc. Node)** | $\Omega$ | **Swivel** around the North–South axis: angle from Vernal Equinox ($\Upsilon$) to the Ascending Node (`AN`). | Vernal Equinox ray $\Upsilon$, Line of Nodes, equatorial arc $\Omega$ |
| **Arg. of Periapsis** | $\omega$ | **Rotation inside the orbital plane**: angle from Ascending Node (`AN`) to Periapsis (`Pe`). | Line of Nodes, Line of Apsides, in-plane arc $\omega$ |
| **True Anomaly** | $\nu$ | **Where the spacecraft is right now** measured from Periapsis (`Pe`). | Position vector $\vec{r}$, Velocity vector $\vec{v}$, in-plane arc $\nu$ |

### Special Cases & Warnings
- **Circular Orbit ($e \approx 0$):** Every point is equally close to Earth, so Periapsis and $\omega$ become geometrically undefined—TrajectoryStudio keeps controls stable and displays a brief explanatory note.
- **Equatorial Orbit ($i \approx 0^\circ$ or $180^\circ$):** The orbit lies flat in the equatorial plane, so the Line of Nodes and $\Omega$ become undefined.
- **Hyperbolic Escape ($e > 1$):** True anomaly $\nu$ cannot exceed the asymptote angle $\pm\nu_\infty = \pm\arccos(-1/e)$. If you drag $e$ past `1.0` while the spacecraft is near apoapsis, TrajectoryStudio automatically clamps $\nu$ inside the valid escape branch and displays escape arrowheads.
- **Sub-Orbital / Impact:** If Periapsis altitude drops below `0 km`, the orbit turns red, marks the surface **Impact** point, and pauses playback if the spacecraft hits the surface.

---

## 4. KSP-Style Maneuver Planner & 3D Burn Gizmo

Switch to the **Maneuvers** tab on the left dock—or simply **click anywhere along the 3D orbit curve**—to place an impulsive maneuver node!

### Placing & Chaining Burn Nodes
- **Click on Orbit:** Clicking any orbit places a node at the **next future passage** through that point. When a predicted post-burn trajectory (amber dashed curve) exists, clicking it chains a **second sequential burn** (ideal for building a 2-burn Hohmann transfer!).
- **Quick-Add Buttons:** Click **`+ Pe`**, **`+ Ap`**, **`+ AN`**, **`+ DN`**, or **`+ Now`** in the Maneuvers tab to snap a node directly to Periapsis, Apoapsis, Ascending/Descending Node, or the spacecraft's current position.
- **Stepping Orbits:** Use **`−1 Orbit`** / **`+1 Orbit`** or the **Burn Epoch** slider to move a burn forward or backward in time.

### Dragging the 6-Axis VNB Gizmo (3D or Sliders)
When a node is selected, its 6 orthogonal **VNB (KSP)** handles appear in 3D space (matched by precision sliders in the Maneuvers tab):
- **Prograde / Retrograde** *(Green cones)*: Fires along/opposite your velocity vector—raises or lowers the **opposite side** of the orbit.
- **Normal / Anti-Normal** *(Magenta triangles)*: Fires perpendicular to the orbital plane—tilts inclination (cheapest at Apoapsis!).
- **Radial Out / Radial In** *(Cyan discs)*: Fires outward/inward in-plane perpendicular to velocity—rotates the orbit's orientation ($\omega$).
- **Micro-Precision:** Hold **`Shift`** while dragging any 3D handle for $0.1\times$ fine-tuning.

### Reversible Playback & Baking Burns
- Press **`Space`** to animate your spacecraft right through planned burns—and **reverse time** or scrub backward across a burn to cleanly revert to the pre-burn orbit!
- Click **Bake Burn** when you want to collapse executed/planned burns into a fresh baseline orbit (fully undoable with **`Ctrl + Z`**).

---

## 5. Live KaTeX Math Bridge, Deltas & 2D Ground Track

![KSP-Style VNB Maneuver Planner and Natural Earth 110m 2D Ground Track](./docs/screenshots/workbench-dark-groundtrack.png)

- **Comparison Deltas (Right Panel):** Whenever a maneuver node is planned or a ghost orbit is pinned/active, the right panel automatically computes live **$\Delta Pe$, $\Delta Ap$, $\Delta T$, $\Delta i$, $\Delta e$, and $\Delta\varepsilon$**.
- **Live Math Tab & Interactive Reference Guide (Right Panel):** Click **Live Math** to inspect real-time KaTeX-rendered astrodynamics equations (Vis-Viva, Specific Energy, Kepler's 3rd Law, Angular Momentum, Polar Conic equation, and VNB flight-path angle notes) populated with live values from your orbit. **Click any readout card in Intuition & Data, any equation header, or any variable chip (`μ`, `r`, `a`, `p`, `e`, `ν`, `γ`)** to open a dedicated Equations & Variables Reference tab scrolled directly to that concept's plain-English explanation and intuition tip.
- **Synchronized 2D Ground Track (`Ground Track` button or `G`):** Opens a collapsible `2:1` **Natural Earth 110m Equirectangular (Plate Carrée)** world map (with interior borders, spherical anti-meridian clipping, and matching 3D Earth texture) at the bottom showing your sub-satellite point, visibility horizon circle, past track, configurable future tracks (`1×`–`3×` orbits), and pinned ghost ground tracks—100% offline. For non-Earth bodies (Moon, Mars, Venus, Jupiter), renders a clean body-tinted lat/lon graticule. **Drag the horizontal divider bar** between the 3D view and Ground Track to resize their relative heights (or double-click it to reset).

---

## 6. Guided Lessons, Educator Builder & Stateless Sharing

### Interactive UI Tour (`UI Tour`) & On-Demand `Show me` Spotlights
- Click the highlighted **`UI Tour`** button in the Top Bar (or inside the **Lessons** drawer) for a quick **8-stop guided spotlight walkthrough** of the 3D Viewport, Orbital Elements, Maneuvers, Intuition & Math cards, Ground Track / V-Bar Plot, and Playback Controls.
- Inside any active lesson, click **`Show me`** next to any step to highlight the exact slider, button, or readout referenced by that step (auto-switching the relevant dock or tab for you).

### Guided Interactive Lessons (`Lessons` Button — 27 Lessons across 5 Learning Tracks)
TrajectoryStudio includes **27 progressive, hands-on lessons** organized into **5 Learning Tracks** (filterable by track with live per-track completion progress bars, tolerance validation, progressive hints, and local persistence):
- **Fundamentals (4):**
  1. **Shape & Size ($a, e$)** — Stretch a circle into a target ellipse.
  2. **Tilting & Twisting in 3D ($i, \Omega, \omega$)** — Orient an orbital plane in 3D space.
  3. **Your First Burn: Circularize!** — Use a Prograde maneuver node at Apoapsis.
  16. **Coming Home: The De-Orbit Burn** — Discover why a gentle `~−150 m/s` Retrograde tap drops a `7.7 km/s` LEO satellite into atmospheric re-entry.
- **Maneuvers & Transfers (6):**
  4. **The Hohmann Transfer (LEO $\rightarrow$ GEO)** — Chain two Prograde burns within a $\Delta v$ budget.
  5. **Why Plane Changes Are Expensive** — Compare Periapsis vs. Apoapsis Normal burns.
  17. **Escape Velocity & The Oberth Effect** — Experience why firing at Periapsis unlocks hyperbolic escape (`e > 1`) where the exact same burn at Apoapsis stays trapped!
  18. **Radial Burns: Twisting an Orbit in Place** — Fire a pure Radial-Out impulse to rotate your Line of Apsides (`ω`) and reshape eccentricity while keeping orbital period unchanged.
  19. **Real-World GTO $\rightarrow$ GEO: The Combined Burn Trick** — Beat the cost of separate burns by combining Prograde + Anti-Normal diagonally at GTO Apogee (`28.5° → 0°`).
  20. **Beating Hohmann: The Bi-Elliptic Transfer** — Outperform a 2-burn Hohmann transfer on a high-ratio orbit (`r_2 / r_1 = 16`) with a 3-burn Bi-Elliptic climb!
- **Mission Ops & Ground Tracks (6):**
  6. **Ground Tracks: Park Over One Longitude (GEO)** — Collapse a sinusoidal ground track into a figure-8 and then a stationary dot.
  8. **Sun-Synchronous Orbit ($J_2$ Precession)** *(Advanced)* — Tilt a 700 km LEO retrograde under numerical $J_2$ RK45 gravity until nodal drift $\dot{\Omega}$ hits $+0.986^\circ/\text{day}$.
  12. **Station-Keeping Against Atmospheric Drag (LEO)** *(Advanced)* — Rescue a 225 km VLEO satellite from re-entry under $J_2$ + US Standard Atmosphere 1976 drag.
  21. **The Molniya Orbit ($63.4^\circ$ Critical Inclination)** *(Advanced)* — Design a 12-hour high-dwell Arctic orbit with frozen $J_2$ apsidal drift (`|ω̇| ≤ 0.08 °/day`).
  22. **Ground Station Pass: Talk to Svalbard!** — Tilt an equatorial LEO polar to establish high-elevation (`≥ 25°`) Arctic Line-of-Sight passes over Svalbard (`78.2°N`).
  23. **Survive the Dark: Beat Earth's Eclipse!** — Orient Inclination and RAAN into a Dawn–Dusk terminator plane to reach `≥ 98%` Sunlit Fraction.
- **Rendezvous & Proximity Ops (6):**
  7. **Phasing & Orbital Rendezvous** — Burn Retrograde to drop into a faster phasing orbit and intercept a moving target spacecraft.
  14. **Artemis III: Orion $\rightarrow$ Starship HLS LEO Rendezvous** *(Advanced)* — Execute a 2-burn Retrograde Hohmann descent from `440 km` to `381 km` (`< 5 km`, `v_rel < 10 m/s`).
  15. **Proximity Ops: The Counter-Intuitive V-Bar Hop** *(Advanced)* — Discover live in the `V-Bar / R-Bar` plot why firing **Retrograde** moves you *forward* toward a station!
  25. **Apollo 11: Lunar Orbit Rendezvous (Moon SOI)** *(Advanced)* — Brake Prograde (`~+23.4 m/s`) at `111 km` Apolune on LM *Eagle*'s ascent ellipse to match CSM *Columbia* in Moon SOI.
  26. **Inspect the Station: The 2:1 Safety Ellipse ("Football")** *(Advanced)* — Fire a gentle Radial-In pulse (`~−3.4 m/s`) from V-Bar station-keeping to enter a zero-drift 2:1 fly-around outside the `4×2 km` Approach Ellipsoid.
  27. **Co-Elliptic Approach & Terminal Initiation (TI Burn)** *(Advanced)* — Ride a Gemini/Shuttle co-elliptic rail `15 km` below the station and fire the precision `~+4.2 m/s` TI Prograde burn into `< 1 km` intercept!
- **Lunar & Deep Space (5):**
  9. **Lunar Gravity-Assist Flyby (Patched Conics)** *(Advanced)* — Tune a mid-course correction burn to dive into the Moon's SOI for a $\ge 40^\circ$ hyperbolic slingshot.
  10. **Interplanetary Slingshot (Earth $\rightarrow$ Mars)** *(Advanced)* — Use a tiny deep-space correction burn ($\le 150\text{ m/s}$) in Heliocentric Ecliptic J2000 to harvest $\ge 1.80\text{ km/s}$ of free gravity-assist $\Delta v$ at Mars.
  11. **Lagrange Points & $L_4$ Trojan Stability (CR3BP)** *(Advanced)* — Slide a spacecraft out of lunar scattering into the equilateral $L_4/L_5$ sanctuary in the Co-Rotating Earth–Moon frame.
  13. **Apollo Trans-Earth Injection: Fly Home from the Moon!** *(Advanced)* — Fire your far-side TEI burn (`~+920 m/s` Prograde) from circular `111 km` Low Lunar Orbit to escape Moon SOI into Earth's re-entry corridor.
  24. **Lunar Orbit Insertion: Capturing Apollo 8!** *(Advanced)* — Fire the `LOI-1` Retrograde burn (`~−920 m/s`) at `111 km` far-side Perilune in lunar radio blackout to capture into circular Low Lunar Orbit!

*(Lessons never override your Dark/Light theme or reduced-motion preferences; clicking **Exit** unlocks the full sandbox.)*

### Educator Scenario Builder (`Author` Button)
- Customize the **Scenario Title** and **Student Instructions** (rendered safely as plain text).
- Pin the current orbit as a **Target Goal Orbit** (with optional **Moving Target Spacecraft** animation for rendezvous labs).
- Enforce granular **Control Locks** (e.g., lock all 6 COEs to require maneuver nodes, or lock individual elements).
- Save scenarios to your browser library or click **Share Link** to distribute them.

### Stateless URL & `.trajectory.json` Sharing (`Share` Button)
- Generates a compressed, self-contained **`#s=...`** URL that restores your exact orbit, maneuvers, locks, and instructions with zero backend.
- Enforces a **4,000-character safe URL ceiling** with an automatic **Download `.trajectory.json`** fallback for complex scenarios, plus schema-validated JSON import.

---

## 7. Advanced Mode: Presets, TLE / SGP4, $J_2$, Patched Conics & CR3BP Lagrange Points

![Apollo 8 Lunar Free-Return and LOI-1 Capture](./docs/screenshots/apollo8-lunar-freereturn.png)

![Earth-Moon CR3BP L2 3D Northern Halo Orbit in Co-Rotating Frame](./docs/screenshots/cr3bp-l2-halo.png)

Click the **Basic / Advanced** toggle in the top bar to unlock **Advanced Mode** (revealing the **`Presets / TLE`** drawer):
- **Idealized CR3BP, Lagrange Points ($L_1$–$L_5$) & Co-Rotating Frame:** Switch to **`CR3BP (L₁–L₅)`** (or load the **$L_2$ 3D Northern Halo**, **$L_4$ Trojan Tadpole**, or **$L_1$ Gateway Lyapunov** presets) to explore three-body dynamics in a circular coplanar Earth–Moon system where $L_1$–$L_5$ are strictly stationary and the **Jacobi Constant ($C_J$)** is conserved (`< 1e-6` over 100 days). Toggle between **Adaptive Dormand-Prince RK45** and **4th-Order Symplectic Yoshida** integration (both running off-thread in the Web Worker), and switch live between **Co-Rotating** and **Inertial** camera frames!
- **Celestial Body Systems & Hierarchical Patched Conics:** Switch seamlessly between **Earth Only**, **Earth–Moon**, **CR3BP ($L_1$–$L_5$)**, and **Solar System (Ecliptic J2000)**!
  - In **Earth–Moon**, the Moon's orbit, Ascending/Descending Nodes (`Moon AN` / `Moon DN`), and translucent Sphere of Influence (`66,180 km`) render continuously.
  - In **Solar System**, Venus, Earth, Mars, and Jupiter orbit in Heliocentric Ecliptic J2000 with planetary axial obliquities and exact Ecliptic $\leftrightarrow$ Equatorial coordinate transforms at SOI entry/exit.
  - Use the **Focus Body Pill** in the top-left of the viewport (or **Inspect Flyby** in the right-panel Patched Conics card) to shift the floating-origin camera onto Moon, Mars, or Jupiter for zero-jitter hyperbolic flyby inspection, complete with turning angle $\delta = 2\arcsin(1/e)$, $v_\infty$, and gravity-assist $\Delta v$.
- **LEO & Lunar Mission Operations (`Track ▾`, `Shadow`, Atmospheric Drag):**
  - **Ground Stations & NASA DSN (`Track ▾` in top-left overlay bar):** Track your spacecraft from **Cape Canaveral (KSC)**, **Houston**, **Svalbard**, **Kourou**, **DSN Goldstone / Madrid / Canberra**, or **NASA DSN Auto**. View the rotating 3D station pin, live green/red 3D Line-of-Sight beam, lunar far-side **LUNAR BLACKOUT** occultation alerts, elevation/azimuth/slant-range/light-time telemetry, clickable upcoming **AOS/LOS passes**, and visibility footprints on the 2D Ground Track map!
  - **3D Earth & Moon Shadow (`Shadow` in top-left overlay bar):** Toggle the true anti-solar cylindrical umbra cone behind Earth and the Moon to inspect **`SUNLIT` / `EARTH UMBRA` / `LUNAR UMBRA`** status and **Sunlit Fraction (%)** per orbit.
  - **Atmospheric Drag & LEO Decay (Inside `Presets / TLE` → Physics Engine):** Toggle **Atmospheric Drag (US Standard Atmosphere 1976)** and tune the ballistic factor $C_D A / m$ (`0.005–0.20 m²/kg`) to watch Very Low Earth Orbits visibly spiral into atmospheric re-entry while inspecting live air density $\rho(h)$ and decay (`km/day`).
- **Orbital Rendezvous & Proximity Operations (RPO):**
  - **Multi-Target Rendezvous & Phasing (Earth LEO & Moon SOI):** Load **Artemis III — Dual-Lander LEO Rendezvous** (`Orion 555 km → Blue Moon Mk2 440 km → Starship V3 HLS 381 km`), **Crew Dragon → ISS Rendezvous**, or **Apollo 11 Lunar Orbit Rendezvous (LOR)**—or click **`+ Target`** in the **Rendezvous & Intercept** right-panel card to spawn your own moving target spacecraft by altitude and phase angle! Switch between active targets, adjust the `1×–5×` orbit lookahead, inspect dual 3D Closest Approach (CA) intercept chevrons, and click **`Match Vel @ CA`** to drop an exact velocity-matching braking burn.
  - **2D `V-Bar / R-Bar` Relative Motion Plot:** Click **`V-Bar / R-Bar Plot`** (or switch tabs in the bottom panel) to watch your Chaser approach in the Target's exact rotating LVLH frame alongside NASA's **`4×2 km` Approach Ellipsoid** and **`200 m` Keep-Out Sphere**.
  - **3D Target LVLH Proximity Camera (`3D LVLH Prox`):** Toggle **`3D LVLH Prox`** in the top-left overlay bar (or **`3D LVLH View`** in the Rendezvous card) to lock the 3D floating-origin camera directly onto the Target (`1 unit = 1 km`, zero jitter down to `80 m`) with 3D Approach Ellipsoid, Keep-Out Sphere, and color-coded `V-Bar / R-Bar / C-Bar` axes.
  - **Clohessy–Wiltshire (CW) 2-Burn Targeting:** When within `< 250 km` of a target in sandbox mode, choose a transfer time (`15m | 30m | 45m | 60m`) in the **CW 2-Burn Targeting** box and click **Apply CW 2-Burn Intercept** to compute and place both the departure burn and arrival velocity-matching burn atomically!
  - **Quick Reference — Understanding V-Bar, R-Bar & C-Bar (Target LVLH Frame):**
    In orbital rendezvous, watching two spacecraft orbit Earth at `7.7 km/s` makes relative motion hard to judge. Mission control therefore locks onto the **Target spacecraft at `(0, 0, 0)`** in its rotating **LVLH (Local Vertical, Local Horizontal)** frame (also called **RIC**):

    | Axis | Full Name | Direction | Operational Meaning |
    | :--- | :--- | :--- | :--- |
    | **V-Bar** | **Velocity Vector Bar** (`+Î`, horizontal) | Along the Target's orbital velocity (`+V-Bar` = ahead of target, `−V-Bar` = behind target) | Standard approach & docking corridor for visiting vehicles (e.g., Crew Dragon forward docking port, Soyuz, Orion). A spacecraft parked on the V-Bar at the exact same altitude stays stationary relative to the target. |
    | **R-Bar** | **Radius Vector Bar** (`+R̂`, vertical) | Radially outward from planet center through the Target (`+R-Bar` = zenith / above target, `−R-Bar` = nadir / below target) | Used for **R-Bar approaches from below (`−R-Bar`)** (Space Shuttle, Cygnus, HTV). Approaching from below provides **passive natural braking**: if thrusters fail, orbital mechanics gently pulls the chaser backward and safely clear of the station. |
    | **C-Bar** | **Cross-Track Bar** (`+Ĉ`, out-of-plane) | Perpendicular to the Target's orbital plane along angular momentum $\vec{h}$ | Measures plane mismatch ($\Delta i$ or $\Delta\Omega$). Out-of-plane error oscillates back and forth across `C = 0` twice per orbit independently of in-plane V-Bar/R-Bar motion. |

    - **Approach Ellipsoid (AE) & Keep-Out Sphere (KOS):** The dashed `4 km × 2 km` oval around the Target is NASA's **Approach Ellipsoid** (stretched 2:1 along V-Bar to match natural relative motion; entering requires Flight Director approval). The inner `200 m` circle is the **Keep-Out Sphere**, reserved strictly for final docking corridors.
    - **Three Counter-Intuitive Rules of V-Bar & R-Bar Flying:**
      1. *Co-Elliptic Drift:* Sitting **below** the Target (`−R-Bar`) puts you in a faster orbit, so you steadily drift **forward** (`+V-Bar`, right) at $\dot{y} \approx -\frac{3}{2} n x$. Sitting **above** (`+R-Bar`) makes you drift **backward** (`−V-Bar`, left).
      2. *The V-Bar Braking Paradox:* If you are parked behind a station (`−V-Bar`) and fire **Prograde** straight at it, you gain orbital energy, rise into a higher, slower orbit (`+R-Bar`), and curve **up and backward** away from the station! To move *forward* along the V-Bar, tap **Retrograde** to dip briefly below (`−R-Bar`) and hop forward (try **Lesson 15**!).
      3. *2:1 Safety Ellipse ("Football"):* Adding tiny eccentricity at the exact same semi-major axis creates a closed, fuel-free `2:1` oval (`2×` wider along V-Bar than R-Bar) that loops passively around the Target forever—ideal for safe inspection outside the AE!
- **Real-World & Multi-Body Orbit Library (26 Presets):** One-click presets for **Artemis III — Dual-Lander LEO Rendezvous**, **Crew Dragon → ISS Rendezvous**, **Apollo 11 Lunar Orbit Rendezvous (LOR)**, **2:1 Safety Ellipse ("Football" Fly-Around)**, **Co-Elliptic Approach (R-Bar / V-Bar)**, **ISS (SGP4)**, **Sun-Synchronous ($J_2$ Precession)**, **VLEO Atmospheric Drag Decay (225 km)**, **Hubble**, **GPS (MEO)**, **GEO**, **Molniya ($63.43^\circ$)**, **GTO**, **Artemis I — Lunar Powered Flyby & DRO**, **Artemis II — Crewed Lunar Free-Return Flyby**, **Apollo 8 — Lunar Free-Return & LOI-1 Capture**, **Apollo Trans-Earth Injection (TEI) Return**, **Lunar South Pole Frozen Relay (Artemis ELFO)**, **NASA Artemis / Lunar Gateway 9:2 Southern NRHO**, **Lunar Flyby & Gravity Assist**, **Earth $\rightarrow$ Mars Encounter**, **Jupiter Gravity-Assist Slingshot**, **Earth–Moon $L_2$ 3D Northern Halo**, **$L_4$ Trojan Tadpole**, **$L_1$ Gateway Lyapunov**, and **Translunar Injection**.
- **NORAD TLE Import (Vallado SGP4):** Paste any 2-line or 3-line TLE (with strict modulo-10 checksum validation). SGP4 orbits display read-only osculating elements and stale-epoch warnings ($> 14\text{ days}$); click **Convert Snapshot to Sandbox Orbit** anytime to extract $(\vec{r}, \vec{v})$ for free COE editing or maneuver planning.
- **$J_2$ Oblateness Numerical Engine (Web Worker RK45):** Switch between analytical Two-Body Keplerian and numerical $J_2$ gravity to observe real-time nodal precession ($\dot{\Omega}$) and apsidal drift ($\dot{\omega}$) off the main UI thread. Try loading **Sun-Synchronous Orbit**, increasing Time Warp to `20000×`, and watching the orbit precess off the static Keplerian ghost!

---

## 8. Comparison Ghosts, Overlays & Time Controls

- **Automatic Baseline Ghost:** Whenever you drag a slider, your original orbit stays visible as a **dashed ghost curve** until you release—making cause-and-effect unmistakable.
- **Pin Comparison Ghosts:** Click **Pin Current** (bottom of the left panel) to snapshot up to 5 reference orbits and keep them overlaid while you experiment.
- **Overlays Menu (Top-Left):** Switch between **Full Geometry** and **Minimal** presets, or toggle individual guides (Equatorial Plane, Orbital Plane fill, Vernal Equinox $\Upsilon$, Line of Nodes, Line of Apsides, Angle Arcs, $\vec{r}/\vec{v}$ vectors, $\vec{h}/\vec{e}$ vectors, **SOI Spheres**, and 3D Labels).
- **Playback & Time Warp (Bottom Center):**
  - **Play / Pause** (**`Space`**) animates the spacecraft and planetary/lunar motion.
  - **Rewind / Fast-Forward** adjusts signed time-warp from `-5000×` to `+20000×` in single-body mode (and up to **`-500k×` to `+1M×`** in multi-body Earth–Moon and Solar System modes).
  - **Reset Time** rewinds the clock to the initial epoch without losing your orbit edits.
  - **Auto-Pause on Edit:** Dragging a slider while playing temporarily pauses the clock so the spacecraft never fights your drag, then resumes on release.

---

## 9. Classroom, Presentation & Print-Friendly Light Mode

![Print-Friendly High-Contrast Light Diagram Mode with Live KaTeX Math](./docs/screenshots/workbench-light-math.png)

- **Light Diagram Mode (`Light` / `Dark` button in Top Bar):** Switches between **Mission-Control Dark Space** and **High-Contrast Print-Friendly Light Diagram Mode** (clean off-white paper background, dark technical ink lines, crisp labels—ideal for lecture slides, projectors, and lab reports).
- **Presentation Mode (`Present` button or `P`):** Hides the left and right panels for an uncluttered full-screen 3D demonstration view.

---

## 10. Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| **`Space`** | Play / Pause simulation |
| **`R`** | Reset camera to default 3D view |
| **`G`** | Toggle Synchronized 2D Ground Track Map |
| **`P`** | Toggle Presentation / Classroom Mode |
| **`Ctrl + Z`** *(or `Cmd + Z`)* | Undo last edit (one full slider drag = 1 Undo step) |
| **`Ctrl + Y`** *(or `Ctrl + Shift + Z`)* | Redo |
| **`Enter` / `Esc`** | Commit or cancel typed value in a numeric input box |

---

## 11. Five Quick Experiments to Try Right Now

1. **Watch Kepler's 2nd Law in Action:**
   Set **Eccentricity ($e$)** to `0.60`, press **`Space`** to play, and watch the green velocity vector $\vec{v}$ and **Speed ($v$)** on the right panel surge dramatically as the spacecraft whips around **Periapsis (`Pe`)** and slows to a crawl at **Apoapsis (`Ap`)**.
2. **Pin & Tilt:**
   Click **Pin Current** to leave a dashed ghost of your orbit, then drag **Inclination ($i$)** to `90°` (Polar) and `150°` (Retrograde) while switching to the **Equator** camera preset.
3. **Break Out to Hyperbolic Escape:**
   Click **Pin Current**, then slowly drag **Eccentricity ($e$)** past `1.00` to `1.45`. Watch the ellipse stretch open into a hyperbola, notice how $a$ turns negative and $v_\infty$ appears, and press **`Ctrl + Z`** to snap back cleanly.
4. **Understand Orbital Degeneracies:**
   Drag **Eccentricity ($e$)** down to `0.000` (watch `Pe`/`Ap` disappear and read the $\omega$ note), then drag **Inclination ($i$)** to `0.0°` (watch `AN`/`DN` disappear and read the $\Omega$ note).
5. **Inspect a Lunar or Jupiter Gravity-Assist Flyby (Advanced Mode):**
   Toggle **Advanced** $\rightarrow$ open **Presets / TLE** $\rightarrow$ load **Lunar Flyby & Gravity Assist** or **Jupiter Gravity-Assist Slingshot**. Watch the emerald SOI encounter segment bend around the target body, check the turning angle $\delta$ and free gravity-assist $\Delta v$, and click **Inspect Flyby** to jump straight into a zero-jitter close-up!

---

## 12. Roadmap & Upcoming Features

- **Milestones 1–4c + LEO & Lunar Ops + RPO Pack + 27-Lesson Curriculum & UI Tour *(Complete — All Features Live)*:** Interactive 3D viewport with planet-aware Chase camera, screen-constant 3D markers, and 100% offline Natural Earth 110m & Selenographic Lunar Maria/Crater surface maps; Universal Variable Kepler physics, 6 COE playground with hover spotlighting, KSP-style 3D VNB Maneuver Planner, Live KaTeX Math Bridge + Anchored Reference Guide, Comparison Deltas, **8-Stop Interactive UI Tour & On-Demand `Show me` Lesson Spotlights**, **27 Guided Interactive Lessons across 5 Learning Tracks**, **Multi-Target Rendezvous & Phasing (Earth LEO & Moon SOI, KSP CA Chevrons, Match Vel @ CA, Target Spawner)**, **Zoomable/Pannable 2D `V-Bar / R-Bar` LVLH Relative Motion Plot & Floating-Origin 3D Target LVLH Proximity Camera (NASA AE & KOS)**, **Interactive Clohessy–Wiltshire 2-Burn Targeting**, **LEO & NASA DSN Ground Station Visibility / Pass Predictor / Lunar Occultation**, **3D Earth & Moon Umbra Shadow + Sunlit Fraction**, **Atmospheric Drag & LEO Decay (US Std Atmosphere 1976)**, **Educator Scenario Builder**, **Stateless URL / `.trajectory.json` Sharing**, **Advanced Mode** with **26 curated presets**, **Vallado SGP4 TLEs**, **$J_2$ + Drag RK45 Web Worker**, **Hierarchical Patched Conics (Earth–Moon & Solar System Ecliptic J2000)**, **Idealized CR3BP / General N-Body (RK45 + 4th-Order Yoshida Symplectic), Analytical $L_1$–$L_5$ Lagrange Points, Jacobi Constant $C_J$ & Co-Rotating Frame**, and **Client-Side Diagnostic Logging**.
