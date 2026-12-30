import { test, expect } from '@playwright/test';
import { loginAsWithFirebaseEmulator, openLoginNameEntry, seedFirebaseEmulatorConfig } from './fixtures';

const useEmulator = process.env.VITE_FIREBASE_USE_EMULATOR === 'true';

test.describe('Grocery cloud sync (Firestore emulator)', () => {
  test.skip(!useEmulator, 'Requires VITE_FIREBASE_USE_EMULATOR=true (CI e2e job)');

  test('hydrates grocery list from remote for the same authenticated session and isolates other anonymous sessions', async ({ browser }) => {
    const uniqueItem = `Sync test ${Date.now()}`;

    const deviceA = await browser.newContext();
    const pageA = await deviceA.newPage();
    await loginAsWithFirebaseEmulator(pageA, 'GrocerySyncUser');

    await pageA.getByRole('button', { name: /^Groceries$/i }).click();
    await pageA.getByLabel(/Add an item to your grocery list/i).fill(uniqueItem);
    await pageA.getByRole('button', { name: /^Add$/i }).click();
    await expect(pageA.getByText(uniqueItem)).toBeVisible();

    // Debounced remote write (750ms) + emulator round-trip buffer
    await pageA.waitForTimeout(2500);

    // Clear localStorage on the same authenticated browser context (preserving
    // the Firebase Anonymous Auth UID in IndexedDB) and verify hydration from
    // Firestore `userPrefs/{uid}`.
    await pageA.evaluate(() => localStorage.clear());
    await seedFirebaseEmulatorConfig(pageA);
    await pageA.evaluate(() => localStorage.setItem('schafer_onboarding_done', 'true'));
    await pageA.reload();

    await openLoginNameEntry(pageA, 'returning');
    await pageA.getByPlaceholder(/your name/i).fill('GrocerySyncUser');
    await pageA.getByRole('button', { name: /^continue$/i }).click();

    await pageA.getByRole('button', { name: /^Groceries$/i }).click({ timeout: 15000 });
    await expect(pageA.getByText(uniqueItem)).toBeVisible({ timeout: 15000 });

    // A separate unauthenticated browser context gets its own anonymous UID and
    // must not inherit deviceA's UID-keyed preferences just by typing the same name.
    const deviceB = await browser.newContext();
    const pageB = await deviceB.newPage();
    await loginAsWithFirebaseEmulator(pageB, 'GrocerySyncUser');
    await pageB.getByRole('button', { name: /^Groceries$/i }).click({ timeout: 15000 });
    await expect(pageB.getByText(uniqueItem)).not.toBeVisible();

    await deviceA.close();
    await deviceB.close();
  });
});
