export type ReferenceCategory =
  | 'Equations'
  | 'Orbital Variables & Telemetry'
  | 'The 6 Orbital Elements'
  | 'Maneuver Reference Frames'
  | 'Rendezvous & Proximity Operations (RPO)';

export interface ReferenceVariableLink {
  readonly symbolTex: string;
  readonly name: string;
  readonly targetId: string;
}

export interface ReferenceEntry {
  readonly id: string;
  readonly category: ReferenceCategory;
  readonly title: string;
  readonly symbolTex?: string;
  readonly units?: string;
  readonly formulaTex?: string;
  readonly summary: string;
  readonly plainEnglish: string;
  readonly intuitionTip: string;
  readonly variables?: readonly ReferenceVariableLink[];
  readonly relatedIds?: readonly string[];
}

export const REFERENCE_CATEGORIES: readonly ReferenceCategory[] = [
  'Equations',
  'Orbital Variables & Telemetry',
  'The 6 Orbital Elements',
  'Maneuver Reference Frames',
  'Rendezvous & Proximity Operations (RPO)',
];

export const REFERENCE_ENTRIES: readonly ReferenceEntry[] = [
  // ===================== EQUATIONS =====================
  {
    id: 'vis-viva',
    category: 'Equations',
    title: 'Vis-Viva Equation (Orbital Speed)',
    formulaTex: String.raw`v = \sqrt{\mu\left(\frac{2}{r} - \frac{1}{a}\right)}`,
    units: 'm/s (or km/s)',
    summary: 'Computes a spacecraft’s exact orbital speed at any distance r from the central body.',
    plainEnglish:
      '“Vis-viva” is Latin for “living force” (kinetic energy). This equation comes directly from conservation of mechanical energy: as gravity pulls a spacecraft closer to a planet (smaller r), gravitational potential energy converts into kinetic energy, making speed v climb sharply.',
    intuitionTip:
      'If you know only two numbers—how high you are right now (r) and the overall size of your orbit (a)—you immediately know your exact speed. For a circular orbit (r = a), this simplifies to v = √(μ / r). For a parabolic escape (a → ∞), it becomes escape velocity v_esc = √(2μ / r)!',
    variables: [
      { symbolTex: 'v', name: 'Instantaneous orbital speed', targetId: 'orbital-speed' },
      { symbolTex: String.raw`\mu`, name: 'Standard gravitational parameter (GM)', targetId: 'gravitational-parameter' },
      { symbolTex: 'r', name: 'Distance from planet center', targetId: 'current-altitude' },
      { symbolTex: 'a', name: 'Semi-major axis', targetId: 'semi-major-axis' },
    ],
    relatedIds: ['specific-energy', 'escape-speed', 'periapsis', 'apoapsis'],
  },
  {
    id: 'specific-energy',
    category: 'Equations',
    title: 'Specific Mechanical Energy (ε)',
    symbolTex: String.raw`\varepsilon`,
    formulaTex: String.raw`\varepsilon = \frac{v^2}{2} - \frac{\mu}{r} = -\frac{\mu}{2a}`,
    units: 'J/kg (displayed as MJ/kg)',
    summary: 'Total energy (kinetic + gravitational potential) per kilogram of spacecraft mass—constant along any unpowered Keplerian orbit.',
    plainEnglish:
      'Specific energy tells you immediately whether a spacecraft is trapped in orbit or escaping into deep space. Because gravitational potential energy (−μ/r) is negative, bound orbits have negative ε. Adding velocity (burning Prograde) raises ε toward zero and beyond.',
    intuitionTip:
      'Sign rule: ε < 0 is a bound Circle/Ellipse (a > 0); ε = 0 is a Parabolic escape boundary (e = 1); ε > 0 is a Hyperbolic escape trajectory (a < 0, e > 1). Because Δε ≈ v·Δv, firing your engine at Periapsis (where v is highest) gives you more energy per m/s of fuel—the famous Oberth Effect!',
    variables: [
      { symbolTex: String.raw`\varepsilon`, name: 'Specific mechanical energy', targetId: 'specific-energy' },
      { symbolTex: 'v', name: 'Orbital speed', targetId: 'orbital-speed' },
      { symbolTex: String.raw`\mu`, name: 'Gravitational parameter', targetId: 'gravitational-parameter' },
      { symbolTex: 'r', name: 'Distance from planet center', targetId: 'current-altitude' },
      { symbolTex: 'a', name: 'Semi-major axis', targetId: 'semi-major-axis' },
    ],
    relatedIds: ['vis-viva', 'semi-major-axis', 'escape-speed'],
  },
  {
    id: 'kepler-third-law',
    category: 'Equations',
    title: 'Kepler’s 3rd Law (Orbital Period)',
    symbolTex: 'T',
    formulaTex: String.raw`T = 2\pi\sqrt{\frac{a^3}{\mu}}`,
    units: 'seconds (displayed as h m s)',
    summary: 'Exact time required to complete one full closed orbit—depends ONLY on semi-major axis a and central body μ.',
    plainEnglish:
      'Remarkably, orbital period does NOT depend on eccentricity e or inclination i! A circular orbit with radius 12,000 km and a wildly stretched ellipse with semi-major axis 12,000 km take the exact same time to complete one lap.',
    intuitionTip:
      'Because T grows as a^(3/2), higher orbits take dramatically longer to complete a lap. That’s the secret of orbital rendezvous (Lesson 7): to catch a spacecraft ahead of you, burn Retrograde to shrink a—your shorter period lets you lap them from below!',
    variables: [
      { symbolTex: 'T', name: 'Orbital period', targetId: 'orbital-period' },
      { symbolTex: 'a', name: 'Semi-major axis', targetId: 'semi-major-axis' },
      { symbolTex: String.raw`\mu`, name: 'Gravitational parameter', targetId: 'gravitational-parameter' },
    ],
    relatedIds: ['orbital-period', 'semi-major-axis'],
  },
  {
    id: 'angular-momentum',
    category: 'Equations',
    title: 'Specific Angular Momentum (h)',
    symbolTex: 'h',
    formulaTex: String.raw`\vec{h} = \vec{r} \times \vec{v}, \qquad h = \|\vec{h}\| = \sqrt{\mu p} = r\,v\cos\gamma`,
    units: 'm²/s (displayed as km²/s)',
    summary: 'Measures the rotational “sweep” of the orbit per kilogram; its direction defines the orbital plane normal.',
    plainEnglish:
      'In a two-body orbit, gravity always pulls straight toward the center of the planet, so it exerts zero torque. That means the vector h = r × v stays completely frozen in both length and direction forever! Its fixed direction is why an orbit stays flat in a single plane, and its constant magnitude is Kepler’s 2nd Law (equal areas in equal times).',
    intuitionTip:
      'For the same semi-major axis a, a circular orbit has the MAXIMUM possible angular momentum, while a highly eccentric orbit has smaller h (and dives closer to the planet at Periapsis).',
    variables: [
      { symbolTex: 'h', name: 'Specific angular momentum', targetId: 'angular-momentum' },
      { symbolTex: String.raw`\vec{r}`, name: 'Position vector from planet center', targetId: 'current-altitude' },
      { symbolTex: String.raw`\vec{v}`, name: 'Velocity vector', targetId: 'orbital-speed' },
      { symbolTex: 'p', name: 'Semi-latus rectum', targetId: 'semi-latus-rectum' },
      { symbolTex: String.raw`\gamma`, name: 'Flight path angle', targetId: 'flight-path-angle' },
    ],
    relatedIds: ['semi-latus-rectum', 'inclination', 'flight-path-angle'],
  },
  {
    id: 'conic-equation',
    category: 'Equations',
    title: 'Polar Conic Trajectory Equation',
    formulaTex: String.raw`r(\nu) = \frac{p}{1 + e\cos\nu} = \frac{a(1 - e^2)}{1 + e\cos\nu}`,
    units: 'meters (displayed as km)',
    summary: 'Describes the exact radial distance r of every possible two-body orbit (circle, ellipse, parabola, hyperbola) as a function of true anomaly ν.',
    plainEnglish:
      'Every unpowered two-body trajectory is a conic section with the central planet sitting at one focus. Plug in ν = 0° (cos 0° = +1) to get the closest approach r_p = p/(1+e); plug in ν = 180° (cos 180° = −1) to get the farthest point r_a = p/(1−e).',
    intuitionTip:
      'Watch what happens when e ≥ 1: the denominator 1 + e·cos(ν) hits zero at the asymptote angle ν_∞ = arccos(−1/e). That’s why hyperbolic spacecraft can never exist at ν = 180°—they escape out to infinity before ever turning back!',
    variables: [
      { symbolTex: 'r', name: 'Radial distance from planet center', targetId: 'current-altitude' },
      { symbolTex: 'p', name: 'Semi-latus rectum', targetId: 'semi-latus-rectum' },
      { symbolTex: 'e', name: 'Eccentricity', targetId: 'eccentricity' },
      { symbolTex: String.raw`\nu`, name: 'True anomaly', targetId: 'true-anomaly' },
    ],
    relatedIds: ['semi-latus-rectum', 'eccentricity', 'true-anomaly', 'periapsis', 'apoapsis'],
  },

  // ===================== VARIABLES & TELEMETRY =====================
  {
    id: 'gravitational-parameter',
    category: 'Orbital Variables & Telemetry',
    title: 'Standard Gravitational Parameter (μ)',
    symbolTex: String.raw`\mu = G M`,
    units: 'm³/s² (or km³/s²)',
    summary: 'Product of the universal gravitational constant G and the central body’s mass M.',
    plainEnglish:
      'Astrodynamics always uses μ = GM instead of G and M separately because we can measure GM for planets to far higher accuracy than G alone. For Earth, μ ≈ 398,600.44 km³/s² (3.986004418 × 10¹⁴ m³/s²).',
    intuitionTip:
      'Think of μ as the “gravity strength” of the central planet. Bigger μ means faster circular orbital speeds and shorter orbital periods at the same distance.',
    relatedIds: ['vis-viva', 'kepler-third-law', 'escape-speed'],
  },
  {
    id: 'periapsis',
    category: 'Orbital Variables & Telemetry',
    title: 'Periapsis (Pe) & Periapsis Altitude',
    symbolTex: String.raw`r_p = \frac{p}{1 + e} = a(1 - e)`,
    units: 'km (altitude = r_p − R_body)',
    summary: 'The lowest, closest point of an orbit to the central body (and the point where the spacecraft travels fastest).',
    plainEnglish:
      'Around Earth it is also called Perigee; around the Sun, Perihelion; around the Moon, Perilune. Periapsis Altitude is height above the planet’s equatorial radius (6,378 km for Earth). If Periapsis Altitude drops ≤ 0 km, the trajectory intersects the planet’s surface (sub-orbital impact!).',
    intuitionTip:
      'Periapsis is the best place to fire Prograde to raise Apoapsis or escape (maximum Oberth Effect!), and the worst (most expensive) place to change inclination.',
    relatedIds: ['apoapsis', 'semi-major-axis', 'eccentricity', 'vis-viva'],
  },
  {
    id: 'apoapsis',
    category: 'Orbital Variables & Telemetry',
    title: 'Apoapsis (Ap) & Apoapsis Altitude',
    symbolTex: String.raw`r_a = \frac{p}{1 - e} = a(1 + e)`,
    units: 'km (altitude = r_a − R_body)',
    summary: 'The highest, farthest point of a closed orbit from the central body (and the point where the spacecraft travels slowest).',
    plainEnglish:
      'Around Earth it is called Apogee; around the Sun, Aphelion. Open escape trajectories (parabolic e = 1 or hyperbolic e > 1) never turn around, so they have no finite Apoapsis (displayed as ∞ Escape).',
    intuitionTip:
      'Apoapsis is the cheapest place to perform a plane change (Normal/Anti-Normal burn) because orbital speed v is at its minimum—and the standard place to fire Prograde to circularize an orbit!',
    relatedIds: ['periapsis', 'semi-major-axis', 'vnb-frame'],
  },
  {
    id: 'orbital-period',
    category: 'Orbital Variables & Telemetry',
    title: 'Orbital Period (T)',
    symbolTex: 'T',
    units: 'hours, minutes, seconds',
    summary: 'Time for one full revolution around the central body (infinite for parabolic/hyperbolic escape).',
    plainEnglish:
      'Low Earth Orbit (~400 km, ISS) takes ~92 minutes per lap. A Geostationary orbit (a ≈ 42,164 km) takes exactly 23h 56m 04s—one Earth sidereal rotation—so it hovers over a single spot on Earth’s equator.',
    intuitionTip:
      'Want to match Earth’s rotation on the 2D Ground Track? Tune a until Orbital Period reads 23h 56m 04s!',
    relatedIds: ['kepler-third-law', 'semi-major-axis'],
  },
  {
    id: 'current-altitude',
    category: 'Orbital Variables & Telemetry',
    title: 'Current Altitude & Radius (r)',
    symbolTex: String.raw`h_{\text{alt}} = r - R_{\text{body}}`,
    units: 'km',
    summary: 'Height above the central body’s surface; orbital equations always use radius r measured from the planet’s CENTER.',
    plainEnglish:
      'A classic beginner mistake is plugging altitude (e.g., 400 km) directly into Vis-Viva or Kepler’s 3rd Law! Gravity acts from the center of the planet, so r = R_body + altitude (for Earth, 6,378 km + 400 km = 6,778 km).',
    intuitionTip:
      'Notice in the Live Math tab that TrajectoryStudio displays r measured from Earth’s center so you can verify the exact numbers in Vis-Viva.',
    relatedIds: ['vis-viva', 'periapsis', 'apoapsis'],
  },
  {
    id: 'orbital-speed',
    category: 'Orbital Variables & Telemetry',
    title: 'Instantaneous Orbital Speed (v)',
    symbolTex: String.raw`v = \|\vec{v}\|`,
    units: 'km/s (or m/s)',
    summary: 'Magnitude of the spacecraft’s inertial velocity vector right now.',
    plainEnglish:
      'In a circular orbit, speed stays constant all the way around. In an elliptical orbit, speed continually trades off with altitude: fastest at Periapsis, slowest at Apoapsis (Kepler’s 2nd Law).',
    intuitionTip:
      'Counter-intuitive orbital fact: higher circular orbits actually move SLOWER than lower ones! The ISS in LEO moves at ~7.66 km/s, while a GEO satellite 90× higher moves at only ~3.07 km/s.',
    relatedIds: ['vis-viva', 'escape-speed', 'specific-energy'],
  },
  {
    id: 'escape-speed',
    category: 'Orbital Variables & Telemetry',
    title: 'Local Escape Speed (v_esc)',
    symbolTex: String.raw`v_{\text{esc}} = \sqrt{\frac{2\mu}{r}} = \sqrt{2}\,v_{\text{circ}}`,
    units: 'km/s',
    summary: 'Minimum speed needed at your current radius r to break free of the planet’s gravity forever (reaching ε = 0, e = 1).',
    plainEnglish:
      'Whenever your current speed v equals v_esc, your orbit opens into a parabola (e = 1). Exceeding v_esc puts you on a hyperbola (e > 1) with leftover hyperbolic excess speed v_∞ = √(v² − v_esc²) even infinitely far away.',
    intuitionTip:
      'From any circular orbit, you only need to multiply your speed by √2 ≈ 1.414 (an extra +41.4% Δv) to escape the planet completely!',
    relatedIds: ['vis-viva', 'specific-energy', 'eccentricity'],
  },
  {
    id: 'flight-path-angle',
    category: 'Orbital Variables & Telemetry',
    title: 'Flight Path Angle (γ)',
    symbolTex: String.raw`\gamma = \operatorname{atan2}(\vec{r}\cdot\vec{v},\, h)`,
    units: 'degrees',
    summary: 'Angle between the spacecraft’s velocity vector and the local horizontal (perpendicular to r).',
    plainEnglish:
      'Tells you whether the spacecraft is climbing or descending: γ = 0° means moving purely horizontally (always true everywhere on a circle, and at Periapsis & Apoapsis of any ellipse); γ > 0° means climbing outward toward Apoapsis; γ < 0° means falling inward toward Periapsis.',
    intuitionTip:
      'γ is also the exact angle between the KSP VNB Radial-Out handle (b̂, perpendicular to velocity) and the pure outward position direction (r̂).',
    relatedIds: ['angular-momentum', 'vnb-frame', 'periapsis', 'apoapsis'],
  },
  {
    id: 'semi-latus-rectum',
    category: 'Orbital Variables & Telemetry',
    title: 'Semi-Latus Rectum (p)',
    symbolTex: String.raw`p = \frac{h^2}{\mu} = r_p(1 + e)`,
    units: 'km',
    summary: 'The orbit’s radial distance at true anomaly ν = ±90°—a universal size parameter that never blows up at e = 1.',
    plainEnglish:
      'While semi-major axis a jumps to infinity for a parabola (e = 1) and turns negative for a hyperbola (e > 1), the semi-latus rectum p stays strictly positive and well-behaved for EVERY conic section. It is directly tied to angular momentum via p = h²/μ.',
    intuitionTip:
      'For a circle, p = r = a. For a parabola, p = 2·r_p. In the Polar Conic equation r(ν) = p / (1 + e·cos ν), p sets the overall scale of the curve.',
    relatedIds: ['conic-equation', 'angular-momentum', 'periapsis'],
  },

  // ===================== 6 ORBITAL ELEMENTS =====================
  {
    id: 'semi-major-axis',
    category: 'The 6 Orbital Elements',
    title: 'Semi-Major Axis (a)',
    symbolTex: 'a = \\frac{r_p + r_a}{2}',
    units: 'km',
    summary: 'Half the longest diameter of an ellipse—defines both orbital energy and orbital period.',
    plainEnglish:
      'For closed orbits (0 ≤ e < 1), a is positive and equals the average of Periapsis and Apoapsis radii. For hyperbolic escape trajectories (e > 1), convention defines a < 0 so that ε = −μ/(2a) remains positive! When e ≥ 1, TrajectoryStudio switches the primary slider to Periapsis Radius r_p while displaying signed a < 0.',
    intuitionTip:
      'Change a to make the orbit bigger or smaller (and slower or faster in period).',
    relatedIds: ['kepler-third-law', 'specific-energy', 'periapsis', 'apoapsis'],
  },
  {
    id: 'eccentricity',
    category: 'The 6 Orbital Elements',
    title: 'Eccentricity (e)',
    symbolTex: String.raw`e = \frac{r_a - r_p}{r_a + r_p}`,
    units: 'dimensionless (≥ 0)',
    summary: 'Measures how elongated or stretched the orbit is from a perfect circle.',
    plainEnglish:
      'e = 0 is a circle; 0 < e < 1 is an ellipse; e = 1 is a parabola (exact escape); e > 1 is a hyperbola (flyby or fast escape). In TrajectoryStudio, dragging e past 1.0 holds Periapsis r_p fixed so the ellipse smoothly opens into an escape trajectory.',
    intuitionTip:
      'When e = 0 (circular), Periapsis and Apoapsis merge—every point is equally close, so Argument of Periapsis (ω) becomes geometrically undefined.',
    relatedIds: ['conic-equation', 'periapsis', 'arg-periapsis'],
  },
  {
    id: 'inclination',
    category: 'The 6 Orbital Elements',
    title: 'Inclination (i)',
    symbolTex: 'i',
    units: 'degrees [0°, 180°]',
    summary: 'Tilt angle between the central body’s equatorial plane and the orbital plane.',
    plainEnglish:
      'i = 0° orbits eastward directly above the equator; 0° < i < 90° is prograde inclined (e.g., ISS at 51.6°); i = 90° is a polar orbit passing over both poles; 90° < i ≤ 180° is retrograde (orbiting westward against the planet’s rotation).',
    intuitionTip:
      'On a 2D Ground Track map, inclination i sets the maximum north and south latitude the satellite ever reaches (for prograde orbits, max latitude = i; for retrograde, 180° − i).',
    relatedIds: ['raan', 'angular-momentum', 'vnb-frame'],
  },
  {
    id: 'raan',
    category: 'The 6 Orbital Elements',
    title: 'Longitude of Ascending Node / RAAN (Ω)',
    symbolTex: String.raw`\Omega`,
    units: 'degrees [0°, 360°)',
    summary: 'Swivel angle in the equatorial plane from the Vernal Equinox (Υ) to where the orbit crosses northward through the equator (AN).',
    plainEnglish:
      'Right Ascension of the Ascending Node (RAAN) rotates your entire tilted orbital plane around the North–South spin axis without changing its tilt i or shape. If the orbit is flat on the equator (i = 0° or 180°), there is no equator crossing, so Ω is geometrically undefined.',
    intuitionTip:
      'Switch to the Polar (top-down) camera preset and drag Ω—you’ll immediately see the orbit swivel like a tilted hula hoop around Earth’s North Pole!',
    relatedIds: ['inclination', 'arg-periapsis'],
  },
  {
    id: 'arg-periapsis',
    category: 'The 6 Orbital Elements',
    title: 'Argument of Periapsis (ω)',
    symbolTex: String.raw`\omega`,
    units: 'degrees [0°, 360°)',
    summary: 'In-plane rotation angle measured from the Ascending Node (AN) to Periapsis (Pe).',
    plainEnglish:
      'Once i and Ω fix the flat plane of your orbit in 3D space, ω spins the ellipse inside that plane. For example, Russian Molniya satellites set ω = 270° so Periapsis is in the southern hemisphere and Apoapsis hangs slowly over northern latitudes for 8+ hours.',
    intuitionTip:
      'When e = 0 (circular), there is no closest point, so ω becomes undefined. Use the Plane camera preset and drag ω to watch the ellipse spin flat inside its plane.',
    relatedIds: ['eccentricity', 'raan', 'true-anomaly'],
  },
  {
    id: 'true-anomaly',
    category: 'The 6 Orbital Elements',
    title: 'True Anomaly (ν)',
    symbolTex: String.raw`\nu`,
    units: 'degrees',
    summary: 'The spacecraft’s current angular position along its orbit measured from Periapsis (Pe).',
    plainEnglish:
      'The first 5 elements (a, e, i, Ω, ω) freeze the shape and orientation of the orbital track; the 6th element, True Anomaly (ν), tells you where the spacecraft actually is on that track right now. ν = 0° is Periapsis; ν = 180° is Apoapsis.',
    intuitionTip:
      'Press Space to play—only ν changes continuously over time in an unperturbed two-body orbit, sweeping fastest near 0° and slowest near 180°!',
    relatedIds: ['conic-equation', 'periapsis', 'apoapsis'],
  },

  // ===================== MANEUVER FRAMES =====================
  {
    id: 'vnb-frame',
    category: 'Maneuver Reference Frames',
    title: 'VNB Maneuver Frame (KSP Burn Axes)',
    symbolTex: String.raw`(\hat{v},\,\hat{n},\,\hat{b})`,
    formulaTex: String.raw`\hat{v} = \frac{\vec{v}}{\|\vec{v}\|}, \qquad \hat{n} = \frac{\vec{r} \times \vec{v}}{\|\vec{r} \times \vec{v}\|}, \qquad \hat{b} = \hat{v} \times \hat{n}`,
    units: 'Δv in m/s',
    summary: 'The 3 strictly orthogonal axes attached to your spacecraft’s burn node: Prograde (v̂), Normal (n̂), and Radial Out (b̂).',
    plainEnglish:
      'TrajectoryStudio uses the VNB (Velocity–Normal–Binormal) convention—the exact orthogonal frame used by Kerbal Space Program’s maneuver nodes. Prograde (+v̂) always points straight along velocity (maximizing energy gain), Normal (+n̂) points perpendicular to the orbital plane along angular momentum h, and Radial Out (+b̂ = v̂ × n̂) stays strictly 90° to both in the orbital plane.',
    intuitionTip:
      'On circular orbits, VNB is identical to the RTN/LVLH frame. On eccentric orbits, b̂ differs from the pure outward radius r̂ by the flight-path angle γ—keeping all 6 gizmo handles cleanly perpendicular!',
    variables: [
      { symbolTex: String.raw`\hat{v}`, name: 'Prograde (+) / Retrograde (−)', targetId: 'orbital-speed' },
      { symbolTex: String.raw`\hat{n}`, name: 'Normal (+) / Anti-Normal (−)', targetId: 'angular-momentum' },
      { symbolTex: String.raw`\hat{b}`, name: 'Radial Out (+) / Radial In (−)', targetId: 'flight-path-angle' },
      { symbolTex: String.raw`\gamma`, name: 'Flight path angle', targetId: 'flight-path-angle' },
    ],
    relatedIds: ['flight-path-angle', 'specific-energy', 'inclination'],
  },
  // ===================== RENDEZVOUS & PROXIMITY OPERATIONS =====================
  {
    id: 'lvlh-frame',
    category: 'Rendezvous & Proximity Operations (RPO)',
    title: 'LVLH / RIC Frame (Target-Centered Coordinate System)',
    symbolTex: String.raw`(\hat{R},\,\hat{I},\,\hat{C})`,
    formulaTex: String.raw`\hat{R} = \frac{\vec{r}_t}{\|\vec{r}_t\|}, \qquad \hat{C} = \frac{\vec{r}_t \times \vec{v}_t}{\|\vec{r}_t \times \vec{v}_t\|}, \qquad \hat{I} = \hat{C} \times \hat{R}`,
    units: 'meters / km relative to Target (0, 0, 0)',
    summary: 'The rotating Local Vertical, Local Horizontal (LVLH / RIC) frame centered on a Target spacecraft (ISS, Blue Moon, Starship) used for all Rendezvous & Proximity Operations.',
    plainEnglish:
      'Watching two spacecraft race around Earth at 7.7 km/s makes small relative separations impossible to judge in inertial space. Mission Control instead locks the origin (0, 0, 0) onto the Target spacecraft and rotates the axes once per orbit: R-Bar (+R̂, Local Vertical) points radially outward away from the planet, V-Bar (+Î, Local Horizontal) points forward along the Target’s velocity, and C-Bar (+Ĉ, Cross-Track) points perpendicular to the Target’s orbital plane.',
    intuitionTip:
      'Think of sitting in a window of the ISS looking forward along your orbit: straight ahead is +V-Bar, straight behind is −V-Bar, straight up toward deep space is +R-Bar, straight down toward Earth is −R-Bar, and straight out the side windows is ±C-Bar!',
    variables: [
      { symbolTex: String.raw`\hat{I}`, name: 'V-Bar (Along-Track / Velocity Vector)', targetId: 'v-bar' },
      { symbolTex: String.raw`\hat{R}`, name: 'R-Bar (Radial / Radius Vector)', targetId: 'r-bar' },
      { symbolTex: String.raw`\hat{C}`, name: 'C-Bar (Cross-Track / Out-of-Plane)', targetId: 'c-bar' },
    ],
    relatedIds: ['v-bar', 'r-bar', 'c-bar', 'approach-ellipsoid-kos', 'clohessy-wiltshire'],
  },
  {
    id: 'v-bar',
    category: 'Rendezvous & Proximity Operations (RPO)',
    title: 'V-Bar (Velocity Vector / Along-Track Axis)',
    symbolTex: String.raw`\pm\text{V-Bar}\;(\hat{I})`,
    formulaTex: String.raw`y = (\vec{r}_c - \vec{r}_t) \cdot \hat{I}, \qquad \dot{y}_{\text{co-elliptic}} \approx -\frac{3}{2}\,n\,x`,
    units: 'meters / km (+ ahead, − behind)',
    summary: 'The horizontal axis pointing along the Target spacecraft’s orbital velocity vector (+V-Bar ahead of the Target, −V-Bar trailing behind it).',
    plainEnglish:
      '“V-Bar” is NASA shorthand for the Velocity vector bar (written +V-Bar ahead of the target and −V-Bar behind it). Because every point along the V-Bar lies at the same orbital altitude and period as the Target (for a circular target orbit), a chaser can park motionless anywhere along the V-Bar with zero fuel—making ±V-Bar the standard station-keeping and docking corridor for Crew Dragon, Soyuz, and Orion.',
    intuitionTip:
      'The famous V-Bar Braking Paradox: if you are parked behind a station (−V-Bar) and fire Prograde (+V-Bar) straight toward it, you gain energy, climb into a HIGHER, SLOWER orbit (+R-Bar), and curve UP and BACKWARD away from the station! To hop forward along the V-Bar, fire a tiny Retrograde burn—you dip briefly below (−R-Bar) into a faster orbit and swing straight forward onto the target (try Lesson 15!).',
    variables: [
      { symbolTex: 'y', name: 'V-Bar along-track separation (+ ahead, − behind)', targetId: 'v-bar' },
      { symbolTex: 'x', name: 'R-Bar radial separation (+ above, − below)', targetId: 'r-bar' },
      { symbolTex: 'n', name: 'Target mean motion √(μ/r³)', targetId: 'orbital-period' },
    ],
    relatedIds: ['r-bar', 'lvlh-frame', 'approach-ellipsoid-kos', 'clohessy-wiltshire'],
  },
  {
    id: 'r-bar',
    category: 'Rendezvous & Proximity Operations (RPO)',
    title: 'R-Bar (Radius Vector / Radial Axis)',
    symbolTex: String.raw`\pm\text{R-Bar}\;(\hat{R})`,
    formulaTex: String.raw`x = (\vec{r}_c - \vec{r}_t) \cdot \hat{R}, \qquad \ddot{x} = 2n\dot{y} + 3n^2 x`,
    units: 'meters / km (+ zenith/above, − nadir/below)',
    summary: 'The vertical axis pointing radially outward from the planet’s center through the Target (+R-Bar above/zenith, −R-Bar below/nadir toward the planet).',
    plainEnglish:
      '“R-Bar” is NASA shorthand for the Radius vector bar. Because lower orbits travel faster and have shorter periods than higher orbits, staying below the Target (−R-Bar) causes a Chaser to steadily overtake it (+V-Bar drift), while sitting above (+R-Bar) makes the Chaser fall steadily behind (−V-Bar drift).',
    intuitionTip:
      'Why did the Space Shuttle, Cygnus, and HTV approach the ISS straight up the −R-Bar from below? Passive Natural Braking! As you climb upward from below, Coriolis acceleration naturally slows your upward closing speed—if your thrusters fail completely, orbital mechanics gently bends your trajectory backward and safely clear of the station with zero collision risk!',
    variables: [
      { symbolTex: 'x', name: 'R-Bar radial offset (+ above, − below)', targetId: 'r-bar' },
      { symbolTex: 'y', name: 'V-Bar along-track offset', targetId: 'v-bar' },
      { symbolTex: 'n', name: 'Target mean motion √(μ/r³)', targetId: 'orbital-period' },
    ],
    relatedIds: ['v-bar', 'lvlh-frame', 'approach-ellipsoid-kos', 'clohessy-wiltshire'],
  },
  {
    id: 'c-bar',
    category: 'Rendezvous & Proximity Operations (RPO)',
    title: 'C-Bar (Cross-Track / Out-of-Plane Axis)',
    symbolTex: String.raw`\pm\text{C-Bar}\;(\hat{C})`,
    formulaTex: String.raw`z = (\vec{r}_c - \vec{r}_t) \cdot \hat{C}, \qquad \ddot{z} + n^2 z = 0`,
    units: 'meters / km (+ along orbital normal ĥ)',
    summary: 'The out-of-plane axis perpendicular to the Target’s orbital plane, measuring inclination (Δi) and nodal (ΔΩ) mismatch.',
    plainEnglish:
      'In linearized relative motion, cross-track (C-Bar) motion is completely decoupled from in-plane V-Bar and R-Bar motion—it behaves like a simple pendulum oscillating back and forth across C = 0 once every orbital period (crossing the Target’s orbital plane twice per orbit).',
    intuitionTip:
      'Always match orbital planes (zero out C-Bar wobble with a Normal / Anti-Normal burn at the plane crossing) before attempting final proximity docking. In the 2D V-Bar / R-Bar plot, watch the live C: readout in the header—if it turns amber (> 500 m), switch to 3D LVLH Prox to see your out-of-plane tilt!',
    variables: [
      { symbolTex: 'z', name: 'C-Bar out-of-plane offset', targetId: 'c-bar' },
      { symbolTex: String.raw`\hat{C}`, name: 'Target orbital angular momentum direction', targetId: 'angular-momentum' },
      { symbolTex: 'n', name: 'Target mean motion √(μ/r³)', targetId: 'orbital-period' },
    ],
    relatedIds: ['lvlh-frame', 'v-bar', 'r-bar', 'inclination'],
  },
  {
    id: 'approach-ellipsoid-kos',
    category: 'Rendezvous & Proximity Operations (RPO)',
    title: 'Approach Ellipsoid (AE), Keep-Out Sphere (KOS) & 2:1 Safety Ellipse',
    symbolTex: String.raw`4\times 2\,\text{km AE}\;\cdot\;200\,\text{m KOS}`,
    formulaTex: String.raw`\left(\frac{y}{2000\,\text{m}}\right)^2 + \left(\frac{x}{1000\,\text{m}}\right)^2 + \left(\frac{z}{1000\,\text{m}}\right)^2 \le 1`,
    units: 'meters / km around Target',
    summary: 'NASA’s standard ISS/Gateway proximity safety volumes and the fuel-free 2:1 “Football” fly-around ellipse rendered in TrajectoryStudio’s 2D & 3D LVLH views.',
    plainEnglish:
      'Every visiting spacecraft approaching the International Space Station or Lunar Gateway obeys two nested safety volumes centered on the Target: (1) the 4 km × 2 km × 2 km Approach Ellipsoid (AE)—elongated 2:1 along the V-Bar to mirror natural orbital mechanics—which requires explicit Flight Director “Go” before crossing; and (2) the 200 m radius Keep-Out Sphere (KOS), which may only be entered inside narrow, actively monitored docking corridors.',
    intuitionTip:
      'Load the “2:1 Safety Ellipse (Football Fly-Around)” preset! Matching the Target’s exact semi-major axis (so your period is identical) with a tiny eccentricity mismatch creates a closed 2:1 ellipse (2× wider along V-Bar than R-Bar) that loops passively around the station forever outside the Approach Ellipsoid—using zero propellant!',
    relatedIds: ['v-bar', 'r-bar', 'lvlh-frame', 'clohessy-wiltshire'],
  },
  {
    id: 'clohessy-wiltshire',
    category: 'Equations',
    title: 'Clohessy–Wiltshire (Hill’s) Relative Motion Equations',
    symbolTex: String.raw`\ddot{x} - 2n\dot{y} - 3n^2 x = 0`,
    formulaTex: String.raw`\ddot{x} - 2n\dot{y} - 3n^2 x = 0, \qquad \ddot{y} + 2n\dot{x} = 0, \qquad \ddot{z} + n^2 z = 0`,
    units: 'x = R-Bar, y = V-Bar, z = C-Bar, n = √(μ/r³)',
    summary: 'Linearized equations of relative motion in a circular Target’s LVLH frame explaining V-Bar hops, co-elliptic drift, and 2:1 safety ellipses.',
    plainEnglish:
      'Published in 1960 for early orbital rendezvous planning, the Clohessy–Wiltshire (CW) equations capture the coupled Coriolis (2n) and gravity-gradient (3n²) accelerations felt by a nearby chaser. Out-of-plane cross-track motion (z) is a simple harmonic oscillator decoupled from in-plane motion (x, y).',
    intuitionTip:
      'Why does burning Prograde (+V-Bar) toward a station make you move UP and BACKWARD? Because +ẏ immediately triggers an upward Coriolis force (+2nẏ in ẍ) that lifts you into a higher, slower orbit!',
    variables: [
      { symbolTex: 'x', name: 'R-Bar radial offset', targetId: 'r-bar' },
      { symbolTex: 'y', name: 'V-Bar along-track offset', targetId: 'v-bar' },
      { symbolTex: 'z', name: 'C-Bar cross-track offset', targetId: 'c-bar' },
      { symbolTex: 'n', name: 'Target mean motion', targetId: 'orbital-period' },
    ],
    relatedIds: ['v-bar', 'r-bar', 'c-bar', 'lvlh-frame', 'approach-ellipsoid-kos'],
  },
];

export function getReferenceUrl(anchorId: string): string {
  return `?view=reference#${encodeURIComponent(anchorId)}`;
}
