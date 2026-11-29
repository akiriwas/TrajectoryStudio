import { test, expect } from '@playwright/test';

test.describe('TrajectoryStudio M1 & M2 E2E Smoke & Interaction Tests', () => {
  test('renders 3D viewport, supports COE editing, hyperbolic escape, maneuvers, KaTeX Math, Ground Track, Undo/Redo, and Light Mode', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');

    // 1. 3D viewport & WebGL canvas mounted
    await expect(page.getByTestId('viewport-3d').locator('canvas')).toBeVisible();
    await expect(page.getByTestId('conic-badge')).toHaveText('ELLIPTIC');

    // 2. Edit eccentricity to hyperbolic escape (1.45) via numeric input & Undo
    const eInput = page.getByLabel('Eccentricity numeric value ()');
    await eInput.click();
    await eInput.fill('1.45');
    await eInput.press('Enter');
    await expect(page.getByTestId('conic-badge')).toContainText('HYPERBOLIC');

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('conic-badge')).toHaveText('ELLIPTIC');

    // 3. M2: Switch to Maneuvers tab, add burn at Periapsis, apply +600 m/s Prograde
    await page.getByRole('tab', { name: /Maneuvers/i }).click();
    await page.getByTestId('add-node-periapsis').click();
    const proInput = page.getByLabel('Prograde numeric value (m/s)');
    await proInput.click();
    await proInput.fill('600');
    await proInput.press('Enter');

    await expect(page.getByTestId('total-dv-readout')).toContainText('600.0 m/s');
    await expect(page.getByTestId('comparison-deltas')).toBeVisible();

    // 4. M2: Open Synchronized 2D Ground Track Map & verify drag/keyboard splitter resizing
    await page.getByRole('button', { name: /Ground Track/i }).click();
    await expect(page.getByTestId('ground-track-canvas')).toBeVisible();
    const resizer = page.getByTestId('ground-track-resizer');
    await expect(resizer).toBeVisible();
    const heightBefore = (await page.getByTestId('ground-track-panel').boundingBox())!.height;
    await resizer.focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    const heightAfter = (await page.getByTestId('ground-track-panel').boundingBox())!.height;
    expect(heightAfter).toBeGreaterThan(heightBefore + 30);
    await resizer.dblclick();
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'test-results/m2-maneuver-groundtrack-dark.png' });

    // 5. M2: Switch Right Dock to Live Math (KaTeX) & toggle Light Diagram Mode
    await page.getByTestId('tab-live-math').click();
    await expect(page.locator('.katex').first()).toBeVisible();
    await page.getByRole('button', { name: /Switch to Light Diagram Mode/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/m2-light-math.png' });

    // 6. Toggle Presentation Mode hides side docks
    const presentBtn = page.getByRole('button', { name: /Present/i });
    await presentBtn.click();
    await expect(page.getByTestId('ground-track-panel')).toBeHidden();
    await presentBtn.click();
    await expect(page.getByTestId('ground-track-panel')).toBeVisible();

    // 6b. Switch to Chase camera on far side of Earth (nu = 180 deg) -> unobstructed planet-aware chase!
    await page.getByRole('button', { name: /Switch to Dark Space Mode/i }).click();
    await page.getByRole('button', { name: 'Close Ground Track' }).click();
    await page.getByRole('tab', { name: /6 Elements/i }).click();
    const nuInput = page.getByLabel('True Anomaly numeric value (deg)');
    await nuInput.click();
    await nuInput.fill('180');
    await nuInput.press('Enter');
    await page.getByRole('button', { name: 'Chase', exact: true }).click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'test-results/chase-camera-far-side.png' });

    // 7. Open About modal & verify author / Gemini credits
    await page.getByTestId('btn-about').click();
    await expect(page.getByTestId('about-modal')).toBeVisible();
    await expect(page.getByTestId('about-modal')).toContainText('Anton Kiriwas');
    await expect(page.getByTestId('about-modal')).toContainText('antonkiriwas.com');
    await expect(page.getByTestId('about-modal')).toContainText('akiriwas@gmail.com');
    await expect(page.getByTestId('about-modal')).toContainText('Google Gemini');
    await page.screenshot({ path: 'test-results/about-modal.png' });
    await page.getByTestId('close-about-modal').click();
    await expect(page.getByTestId('about-modal')).toBeHidden();

    expect(consoleErrors).toEqual([]);
  });

  test('M3: completes Lesson 1, authors a locked Educator Scenario, round-trips via #s= Share URL, and rejects malformed JSON', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');

    // 1. Open Lessons drawer & start Lesson 1 (Shape & Size)
    await page.getByTestId('btn-lessons').click();
    await expect(page.getByTestId('lessons-drawer')).toBeVisible();
    await page.getByTestId('launch-lesson-1-shape-size').click();
    await expect(page.getByTestId('active-lesson-card')).toBeVisible();

    // Solve Lesson 1: a = 14000 km, e = 0.40
    const aInput = page.getByLabel('Semi-Major Axis numeric value (km)');
    await aInput.click();
    await aInput.fill('14000');
    await aInput.press('Enter');

    const eInput = page.getByLabel('Eccentricity numeric value ()');
    await eInput.click();
    await eInput.fill('0.40');
    await eInput.press('Enter');

    await expect(page.getByTestId('lesson-complete-banner')).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/m3-lesson-complete.png' });

    // 2. Open Educator Builder, customize title & lock all COEs
    await page.getByTestId('btn-educator').click();
    await expect(page.getByTestId('educator-drawer')).toBeVisible();
    const titleInput = page.getByTestId('educator-title-input');
    await titleInput.fill('Physics 101: Circularize Lab');
    await page.getByTestId('lock-coe.all').check();

    // 3. Open Share Modal, test malformed JSON rejection, then copy #s= URL
    await page.getByTestId('btn-share').click();
    await expect(page.getByTestId('share-modal')).toBeVisible();
    await page.getByTestId('import-json-textarea').fill('{invalid json');
    await page.getByTestId('import-json-btn').click();
    await expect(page.getByTestId('import-error-msg')).toContainText('INVALID_JSON');

    const shareUrl = await page.getByTestId('share-url-input').inputValue();
    expect(shareUrl).toContain('#s=');

    // 4. Open shared URL in a fresh navigation and verify exact restoration + locked controls!
    const hashPart = shareUrl.slice(shareUrl.indexOf('#s='));
    await page.goto(`/${hashPart}`);
    await expect(page.getByTestId('scenario-title')).toHaveText('Physics 101: Circularize Lab');
    await expect(page.getByLabel('Eccentricity numeric value ()')).toBeDisabled();

    expect(consoleErrors).toEqual([]);
  });

  test('Reference Guide: clicking a metric or equation opens anchored explanation page in a new tab', async ({
    page,
    context,
  }) => {
    await page.goto('/');

    // Click Periapsis Alt card in Intuition & Data -> opens new tab at ?view=reference#periapsis
    const [refPage1] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('metric-link-periapsis').click(),
    ]);
    await refPage1.waitForLoadState();
    expect(refPage1.url()).toContain('?view=reference#periapsis');
    await expect(refPage1.getByTestId('ref-section-periapsis')).toBeVisible();
    await refPage1.close();

    // Switch to Live Math and click Vis-Viva Equation -> opens new tab at ?view=reference#vis-viva
    await page.getByTestId('tab-live-math').click();
    const [refPage2] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('eq-link-vis-viva').click(),
    ]);
    await refPage2.waitForLoadState();
    expect(refPage2.url()).toContain('?view=reference#vis-viva');
    await expect(refPage2.getByTestId('ref-section-vis-viva')).toBeVisible();
    await expect(refPage2.locator('.katex').first()).toBeVisible();
    await refPage2.close();
  });

  test('M4a: toggles Advanced Mode, runs Sun-Synchronous J2 RK45 Worker, imports ISS TLE (SGP4), and converts to Sandbox', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');

    // Presets button hidden in Basic mode
    await expect(page.getByTestId('btn-presets')).toBeHidden();

    // Enable Advanced Mode -> reveals Presets / TLE drawer
    await page.getByTestId('toggle-advanced-mode').click();
    await expect(page.getByTestId('btn-presets')).toBeVisible();
    await page.getByTestId('btn-presets').click();
    await expect(page.getByTestId('presets-drawer')).toBeVisible();

    // 1. Load Sun-Synchronous Orbit (J2 RK45 Web Worker)
    await page.getByTestId('load-preset-sso-j2').click();
    await expect(page.getByTestId('j2-precession-card')).toBeVisible();
    await expect(page.getByTestId('j2-precession-card')).toContainText('+0.98');
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'test-results/m4a-advanced-j2-sso.png' });

    // 2. Open Presets / TLE drawer & import ISS TLE in SGP4 mode
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('import-tle-btn').click();
    await expect(page.getByTestId('sgp4-readonly-banner')).toBeVisible();
    await expect(page.getByLabel('Eccentricity numeric value ()')).toBeDisabled();

    // 3. Convert SGP4 snapshot to editable Sandbox Orbit
    await page.getByTestId('coe-convert-sgp4-btn').click();
    await expect(page.getByTestId('sgp4-readonly-banner')).toBeHidden();
    await expect(page.getByLabel('Eccentricity numeric value ()')).toBeEnabled();

    expect(consoleErrors).toEqual([]);
  });

  test('M4b: runs Earth–Moon Lunar Flyby & Solar System Mars Encounter Patched Conics with floating-origin focus switching', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');

    // 1. Enable Advanced Mode & load Earth–Moon Lunar Flyby (Patched Conics)
    await page.getByTestId('toggle-advanced-mode').click();
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-lunar-flyby').click();

    await expect(page.getByTestId('patched-conics-card')).toBeVisible();
    await expect(page.getByTestId('patched-conics-card')).toContainText('Moon Hyperbolic Flyby');
    await expect(page.getByTestId('focus-body-bar')).toBeVisible();
    await expect(page.getByTestId('active-soi-badge')).toHaveText('Earth SOI');
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/m4b-earth-moon-flyby.png' });

    // 2. Click "Inspect Flyby" -> jumps into Moon's SOI & focuses Moon floating-origin camera!
    await page.getByTestId('jump-flyby-moon').click();
    await expect(page.getByTestId('active-soi-badge')).toHaveText('Moon SOI');
    await expect(page.getByTestId('conic-badge')).toContainText('HYPERBOLIC');
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/m4b-moon-soi-closeup.png' });

    // 3. Load Earth -> Mars Interplanetary Encounter (Solar System Ecliptic J2000)
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-mars-transfer').click();
    await expect(page.getByTestId('patched-conics-card')).toContainText('Mars Hyperbolic Flyby');
    await expect(page.getByTestId('active-soi-badge')).toHaveText('Sun SOI');
    await expect(page.getByTestId('focus-body-mars')).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/m4b-solar-mars-encounter.png' });

    // 4. Inspect Mars Flyby (Ecliptic -> Mars Equatorial 25.19° obliquity)
    await page.getByTestId('jump-flyby-mars').click();
    await expect(page.getByTestId('active-soi-badge')).toHaveText('Mars SOI');

    // 5. Launch Advanced Lesson 9 (Lunar Gravity-Assist Flyby) & solve with +110 m/s Prograde MCC
    await page.getByTestId('btn-lessons').click();
    await expect(page.getByTestId('launch-lesson-9-lunar-gravity-assist')).toBeVisible();
    await page.getByTestId('launch-lesson-9-lunar-gravity-assist').click();
    await expect(page.getByTestId('active-lesson-card')).toContainText('Lunar Gravity-Assist Flyby');
    await page.getByRole('tab', { name: /Maneuvers/i }).click();
    const proInput = page.getByLabel('Prograde numeric value (m/s)');
    await proInput.click();
    await proInput.fill('110');
    await proInput.press('Enter');
    await expect(page.getByTestId('lesson-complete-banner')).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('M4c: runs Earth–Moon CR3BP L2 3D Halo & L4 Yoshida Tadpole, toggles Inertial/Co-Rotating frame, and solves Lesson 11', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');

    // 1. Enable Advanced Mode & load Earth–Moon L2 3D Northern Halo Orbit (CR3BP RK45 Worker)
    await page.getByTestId('toggle-advanced-mode').click();
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-cr3bp-l2-halo').click();

    await expect(page.getByTestId('cr3bp-jacobi-card')).toBeVisible();
    await expect(page.getByTestId('frame-toggle-bar')).toBeVisible();
    await expect(page.getByTestId('jacobi-value')).toContainText('3.');
    // Focus Moon to capture crisp 3D Halo loop behind the Moon!
    await page.getByTestId('focus-body-moon').click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'test-results/m4c-cr3bp-l2-halo.png' });

    // 2. Toggle Inertial <-> Co-Rotating frame
    await page.getByTestId('frame-inertial').click();
    await page.getByTestId('frame-corotating').click();

    // 3. Load Earth–Moon L4 Trojan Tadpole (4th-Order Yoshida Symplectic)
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-cr3bp-l4-tadpole').click();
    await expect(page.getByTestId('cr3bp-jacobi-card')).toContainText('L₄');
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'test-results/m4c-cr3bp-l4-tadpole.png' });

    // 4. Launch Advanced Lesson 11 (Lagrange Points & L4 Trojan Stability) & solve by setting nu = 60 deg!
    await page.getByTestId('btn-lessons').click();
    await page.getByTestId('launch-lesson-11-lagrange-stability').click();
    await expect(page.getByTestId('active-lesson-card')).toContainText('Lagrange Points');
    const nuInput = page.getByLabel('True Anomaly numeric value (deg)');
    await nuInput.click();
    await nuInput.fill('60');
    await nuInput.press('Enter');
    await expect(page.getByTestId('lesson-complete-banner')).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('LEO & Lunar Ops: enables Ground Station / NASA DSN tracking & 3D Earth/Moon Umbra Shadow with live pass & eclipse telemetry', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');

    // 1. Enable Cape Canaveral Ground Station + 3D Earth Shadow + Ground Track in LEO/MEO
    await page.getByTestId('btn-ground-station-menu').click();
    await page.getByTestId('station-opt-ksc').click();
    await expect(page.getByTestId('ground-station-card')).toBeVisible();
    await expect(page.getByTestId('ground-station-card')).toContainText('KSC');

    await page.getByTestId('btn-toggle-shadow').click();
    await expect(page.getByTestId('eclipse-card')).toBeVisible();
    await expect(page.getByTestId('eclipse-card')).toContainText('%');

    await page.getByRole('button', { name: /Ground Track/i }).click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'test-results/ops-leo-station-shadow.png' });

    // 2. Load Apollo 8 & switch to NASA DSN Auto (3-dish lunar tracking!)
    await page.getByRole('button', { name: 'Close Ground Track' }).click();
    await page.getByTestId('toggle-advanced-mode').click();
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-apollo-8').click();
    await page.getByTestId('btn-ground-station-menu').click();
    await page.getByTestId('station-opt-dsn-auto').click();
    await expect(page.getByTestId('ground-station-card')).toContainText('DSN');

    expect(consoleErrors).toEqual([]);
  });

  test('LEO Drag & Cislunar Pack: runs VLEO Atmospheric Drag Decay, NASA Artemis 9:2 Southern NRHO, and solves Lesson 13 (Apollo TEI Return)', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');

    // 1. Load VLEO Atmospheric Drag Decay (225 km) & verify live decay + re-entry telemetry
    await page.getByTestId('toggle-advanced-mode').click();
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-leo-drag-decay').click();

    await expect(page.getByTestId('drag-decay-card')).toBeVisible();
    await expect(page.getByTestId('drag-status-badge')).toHaveText('RE-ENTRY PREDICTED');
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'docs/screenshots/leo-drag-decay.png' });

    // 2. Load NASA Artemis / Lunar Gateway 9:2 Southern NRHO (auto-focuses Moon in Co-Rotating CR3BP!)
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-artemis-nrho').click();
    await expect(page.getByTestId('cr3bp-jacobi-card')).toBeVisible();
    await expect(page.getByTestId('jacobi-value')).toContainText('3.');
    // Enable NASA DSN Auto tracking to show uninterrupted lunar Earth link on the Artemis NRHO screenshot!
    await page.getByTestId('btn-ground-station-menu').click();
    await page.getByTestId('station-opt-dsn-auto').click();
    await expect(page.getByTestId('ground-station-card')).toContainText('DSN');
    await page.waitForTimeout(900);
    await page.screenshot({ path: 'docs/screenshots/artemis-gateway-nrho.png' });

    // 3. Load Artemis I (130 km OPF + 54,000 km DRO) & Artemis II (7,500 km Crewed Free-Return)
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-artemis-1').click();
    await expect(page.getByTestId('patched-conics-card')).toBeVisible();
    await page.getByTestId('focus-body-moon').click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'docs/screenshots/artemis-1-dro.png' });

    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-artemis-2').click();
    await expect(page.getByTestId('patched-conics-card')).toContainText('Moon Hyperbolic Flyby');

    // 4. Launch Advanced Lesson 13 (Apollo Trans-Earth Injection Return) & solve with +920 m/s Prograde!
    await page.getByTestId('btn-lessons').click();
    await page.getByTestId('launch-lesson-13-apollo-tei-home').click();
    await expect(page.getByTestId('active-lesson-card')).toContainText('Apollo Trans-Earth Injection');
    await page.getByRole('tab', { name: /Maneuvers/i }).click();
    const proInput = page.getByLabel('Prograde numeric value (m/s)');
    await proInput.click();
    await proInput.fill('920');
    await proInput.press('Enter');
    await expect(page.getByTestId('lesson-complete-banner')).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('RPO Sprint 1: runs Artemis III Dual-Lander LEO Rendezvous (Blue Moon + Starship) & Apollo 11 Lunar Orbit Rendezvous with Match Velocity', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');

    // 1. Load Artemis III — Dual-Lander LEO Rendezvous (Orion 555 km -> Blue Moon 440 km + Starship 381 km)
    await page.getByTestId('toggle-advanced-mode').click();
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-artemis-3').click();

    await expect(page.getByTestId('rendezvous-card')).toBeVisible();
    await expect(page.getByTestId('rpo-target-artemis3-blue-moon')).toBeVisible();
    await expect(page.getByTestId('rpo-target-artemis3-starship')).toBeVisible();
    // Phase 1 burns bring Orion right onto Blue Moon (< 100 m)!
    await expect(page.getByTestId('rpo-ca-distance')).toContainText('m');
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'docs/screenshots/artemis-3-leo-rendezvous.png' });

    // Switch Active Target to SpaceX Starship V3 HLS (381 km) for Phase 2!
    await page.getByTestId('rpo-target-artemis3-starship').click();
    await page.getByTestId('rpo-lookahead-3').click();
    await expect(page.getByTestId('rpo-ca-distance')).toContainText('km');

    // 2. Load Apollo 11 Lunar Orbit Rendezvous (Moon SOI) & click Match Velocity @ CA!
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-apollo-11-lor').click();
    await expect(page.getByTestId('rendezvous-card')).toBeVisible();
    await expect(page.getByTestId('rpo-target-apollo11-csm-columbia')).toBeVisible();
    await expect(page.getByTestId('rpo-match-velocity')).toBeVisible();

    await page.getByTestId('rpo-match-velocity').click();
    // After applying exact braking burn, relative velocity at CA drops to ~0.0 m/s!
    await expect(page.getByTestId('rpo-ca-vrel')).toContainText('0.0 m/s');

    // 3. RPO Sprint 2: Load 2:1 Safety Ellipse ("Football" Fly-Around) -> auto-opens V-Bar / R-Bar LVLH plot!
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-rpo-football').click();
    await expect(page.getByTestId('relative-motion-canvas')).toBeVisible();
    await expect(page.getByTestId('rpo-lvlh-readout')).toContainText('R:');
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'docs/screenshots/rpo-vbar-rbar-plot.png' });

    // Switch to Live Math tab and verify Clohessy-Wiltshire equation card renders!
    await page.getByTestId('tab-live-math').click();
    await expect(page.getByTestId('eq-link-clohessy-wiltshire')).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('RPO Sprint 3: 3D Target LVLH Proximity Camera, CW 2-Burn Targeting, and Lesson 15 V-Bar Hop', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');

    // 1. Load 2:1 Safety Ellipse ("Football" Fly-Around) in Advanced Mode
    await page.getByTestId('toggle-advanced-mode').click();
    await page.getByTestId('btn-presets').click();
    await page.getByTestId('load-preset-rpo-football').click();
    await expect(page.getByTestId('rendezvous-card')).toBeVisible();
    await expect(page.getByTestId('relative-motion-canvas')).toBeVisible();

    // 1b. Verify V-Bar / R-Bar plot zoom-in, zoom-out, sub-km 300m docking zoom, Now & Auto reset!
    await page.getByTestId('rpo-zoom-in').click();
    await expect(page.getByTestId('rpo-zoom-readout')).toBeVisible();
    await page.getByTestId('rpo-scale-300m').click();
    await expect(page.getByTestId('rpo-zoom-readout')).toHaveText('±300m');
    await page.getByTestId('rpo-zoom-now').click();
    await expect(page.getByTestId('rpo-zoom-readout')).toBeHidden();
    await page.getByTestId('rpo-zoom-auto').click();

    // 2. Engage Floating-Origin 3D Target LVLH Proximity Camera (1 unit = 1 km, AE + KOS)
    const lvlhBtn = page.getByTestId('btn-toggle-lvlh-3d');
    await expect(lvlhBtn).toBeVisible();
    await lvlhBtn.click();
    await expect(lvlhBtn).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(550);
    await page.screenshot({ path: 'docs/screenshots/rpo-3d-lvlh-prox.png' });

    // 2b. Click V/R-Bar Guide link -> opens Reference Guide scrolled to V-Bar / R-Bar / C-Bar / AE+KOS
    const [rpoRefPage] = await Promise.all([
      page.context().waitForEvent('page'),
      page.getByTestId('rpo-ref-guide-link').click(),
    ]);
    await rpoRefPage.waitForLoadState();
    expect(rpoRefPage.url()).toContain('?view=reference#v-bar');
    await expect(rpoRefPage.getByTestId('ref-section-v-bar')).toBeVisible();
    await expect(rpoRefPage.getByTestId('ref-section-r-bar')).toBeVisible();
    await expect(rpoRefPage.getByTestId('ref-section-c-bar')).toBeVisible();
    await expect(rpoRefPage.getByTestId('ref-section-approach-ellipsoid-kos')).toBeVisible();
    await rpoRefPage.close();

    // 3. Apply Clohessy-Wiltshire 2-Burn Intercept (30 min transfer) -> closes inside < 1 km!
    await expect(page.getByTestId('cw-targeting-box')).toBeVisible();
    await page.getByTestId('cw-time-30').click();
    await page.getByTestId('apply-cw-2burn').click();
    await expect(page.getByTestId('rpo-ca-distance')).toContainText('m');
    await expect(page.getByTestId('rpo-ca-distance')).not.toContainText('km');

    // 4. Launch Lesson 15 (Proximity Ops: The Counter-Intuitive V-Bar Hop) & solve with -0.5 m/s Retrograde!
    await page.getByTestId('btn-lessons').click();
    await expect(page.getByTestId('launch-lesson-15-vbar-hop')).toBeVisible();
    await page.getByTestId('launch-lesson-15-vbar-hop').click();
    await expect(page.getByTestId('active-lesson-card')).toContainText('V-Bar Hop');
    await expect(page.getByTestId('relative-motion-canvas')).toBeVisible();

    await page.getByRole('tab', { name: /Maneuvers/i }).click();
    const proInput = page.getByLabel('Prograde numeric value (m/s)');
    await proInput.click();
    await proInput.fill('-0.5');
    await proInput.press('Enter');
    await expect(page.getByTestId('lesson-complete-banner')).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('Sprint 0: runs interactive UI Tour from Top Bar and triggers on-demand Show Me lesson spotlights', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');

    // 1. Click prominent UI Tour button in Top Bar -> opens Step 1 of 8 spotlight overlay
    await expect(page.getByTestId('btn-ui-tour')).toBeVisible();
    await page.getByTestId('btn-ui-tour').click();
    await expect(page.getByTestId('ui-tour-overlay')).toBeVisible();
    await expect(page.getByTestId('ui-tour-card')).toContainText('Step 1 of 8');

    // Advance to Step 3 (Left Dock) and capture visual verification screenshot
    await page.getByTestId('ui-tour-next').click();
    await page.getByTestId('ui-tour-next').click();
    await expect(page.getByTestId('ui-tour-card')).toContainText('Step 3 of 8');
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/sprint0-ui-tour.png' });

    // Step through to final step (Step 8) and click Open Lessons
    for (let i = 0; i < 5; i++) {
      await page.getByTestId('ui-tour-next').click();
    }
    await expect(page.getByTestId('ui-tour-card')).toContainText('Step 8 of 8');
    await page.getByTestId('ui-tour-open-lessons').click();
    await expect(page.getByTestId('ui-tour-overlay')).toBeHidden();
    await expect(page.getByTestId('lessons-drawer')).toBeVisible();

    // 2. Launch Lesson 3 (Your First Burn) -> NO auto-beacon until user clicks "Show me"!
    await page.getByTestId('launch-lesson-3-circularize').click();
    await expect(page.getByTestId('active-lesson-card')).toBeVisible();
    await expect(page.getByTestId('ui-spotlight-beacon')).toBeHidden();

    // Click "Show me" on Step 1 -> auto-switches Left Dock to Maneuvers & spotlights "+ Ap"!
    await page.getByTestId('lesson-step-show-0').click();
    await expect(page.getByTestId('ui-spotlight-beacon')).toBeVisible();
    await expect(page.getByTestId('ui-spotlight-beacon')).toContainText('+ Ap Burn Button');
    await expect(page.getByTestId('add-node-apoapsis')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/sprint0-show-me-beacon.png' });

    // 3. Sprint 1: Open Lessons Drawer, filter by Fundamentals track, launch & solve Lesson 16 (De-Orbit Burn)!
    await page.getByTestId('btn-lessons').click();
    await expect(page.getByTestId('track-filter-fundamentals')).toBeVisible();
    await page.getByTestId('track-filter-fundamentals').click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'test-results/sprint1-lessons-tracks.png' });
    await expect(page.getByTestId('launch-lesson-16-deorbit-burn')).toBeVisible();
    await expect(page.getByTestId('launch-lesson-4-hohmann')).toBeHidden();

    await page.getByTestId('launch-lesson-16-deorbit-burn').click();
    await expect(page.getByTestId('active-lesson-card')).toContainText('De-Orbit Burn');
    const deorbitPro = page.getByLabel('Prograde numeric value (m/s)');
    await deorbitPro.click();
    await deorbitPro.fill('-150');
    await deorbitPro.press('Enter');
    await expect(page.getByTestId('lesson-complete-banner')).toBeVisible();

    // 4. Sprint 3: Launch Lesson 23 (Beat Eclipse) -> auto-enables 3D Shadow; Launch Lesson 24 (Apollo 8 LOI) -> auto-focuses Moon + DSN Auto!
    await page.getByTestId('btn-lessons').click();
    await page.getByTestId('track-filter-mission_ops').click();
    await page.getByTestId('launch-lesson-23-beat-eclipse').click();
    await expect(page.getByTestId('eclipse-card')).toBeVisible();

    await page.getByTestId('btn-lessons').click();
    await page.getByTestId('track-filter-lunar_deep_space').click();
    await page.getByTestId('launch-lesson-24-apollo-8-loi').click();
    await expect(page.getByTestId('ground-station-card')).toContainText('DSN');
    const loiPro = page.getByLabel('Prograde numeric value (m/s)');
    await loiPro.click();
    await loiPro.fill('-920');
    await loiPro.press('Enter');
    await expect(page.getByTestId('lesson-complete-banner')).toBeVisible();

    // 5. Sprint 4: Filter RPO track (6 lessons), launch & solve Lesson 27 (Co-Elliptic TI Burn)!
    await page.getByTestId('btn-lessons').click();
    await page.getByTestId('track-filter-rpo').click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'test-results/sprint4-rpo-track.png' });
    await expect(page.getByTestId('launch-lesson-25-apollo-11-lor')).toBeVisible();
    await expect(page.getByTestId('launch-lesson-26-safety-ellipse')).toBeVisible();
    await expect(page.getByTestId('launch-lesson-27-coelliptic-ti')).toBeVisible();

    await page.getByTestId('launch-lesson-27-coelliptic-ti').click();
    await expect(page.getByTestId('relative-motion-canvas')).toBeVisible();
    const tiPro = page.getByLabel('Prograde numeric value (m/s)');
    await tiPro.click();
    await tiPro.fill('4.23');
    await tiPro.press('Enter');
    await expect(page.getByTestId('lesson-complete-banner')).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
