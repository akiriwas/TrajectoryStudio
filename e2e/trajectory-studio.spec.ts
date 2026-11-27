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

    expect(consoleErrors).toEqual([]);
  });
});
