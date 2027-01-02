import { test, expect, type Page } from '@playwright/test';
import { cookbookSearch, loginAs } from './fixtures';

/** Header "Me" is hidden on small screens; the bottom nav owns that tab. */
async function openProfile(page: Page) {
  const headerProfile = page.getByTestId('nav-profile');
  if (await headerProfile.isVisible()) {
    await headerProfile.click();
    return;
  }
  await page.getByTestId('bottom-nav-profile').click();
}

test.describe('Tab navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await loginAs(page, 'Alice');
  });

  test('shows the five primary nav tabs and no More menu', async ({ page }) => {
    const headerNav = page.getByRole('navigation', { name: 'Main navigation' }).first();
    const bottomNav = page.getByTestId('bottom-nav');
    if (await bottomNav.isVisible()) {
      await expect(page.getByTestId('bottom-nav-home')).toBeVisible();
      await expect(page.getByTestId('bottom-nav-recipes')).toBeVisible();
      await expect(page.getByTestId('bottom-nav-family')).toBeVisible();
      await expect(page.getByTestId('bottom-nav-grocery')).toBeVisible();
      await expect(page.getByTestId('bottom-nav-profile')).toBeVisible();
      await expect(page.getByTestId('bottom-nav-index')).toHaveCount(0);
    } else {
      await expect(page.getByRole('button', { name: 'Home', exact: true })).toBeVisible();
      await expect(headerNav.getByRole('button', { name: 'Recipes', exact: true })).toBeVisible();
      await expect(headerNav.getByRole('button', { name: 'A–Z', exact: true })).toHaveCount(0);
      await expect(headerNav.getByRole('button', { name: 'Family', exact: true })).toBeVisible();
      await expect(headerNav.getByRole('button', { name: 'Groceries', exact: true })).toBeVisible();
      await expect(headerNav.getByRole('button', { name: 'Me', exact: true })).toBeVisible();
    }
    await expect(page.getByRole('button', { name: 'More sections' })).toHaveCount(0);
  });

  test('A–Z lives under Recipes and keeps Recipes current', async ({ page }) => {
    const headerNav = page.getByRole('navigation', { name: 'Main navigation' });
    await headerNav.getByRole('button', { name: 'Recipes', exact: true }).click();
    const recipesSubNav = page.getByRole('region', { name: 'Recipe browsing navigation' });
    await expect(recipesSubNav.getByTestId('section-subnav-hub')).toContainText('Browse');
    await recipesSubNav.getByRole('button', { name: 'A–Z', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Archival Index/i })).toBeVisible({
      timeout: 10000,
    });
    await expect(headerNav.getByRole('button', { name: 'Recipes', exact: true })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });

  test('Family stays current when switching to Trivia', async ({ page }) => {
    const headerNav = page.getByRole('navigation', { name: 'Main navigation' });
    await headerNav.getByRole('button', { name: 'Family', exact: true }).click();
    await page
      .getByRole('region', { name: 'Family hub navigation' })
      .getByRole('button', { name: /^Trivia\b/ })
      .click();
    await expect(headerNav.getByRole('button', { name: 'Family', exact: true })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });

  test('mobile bottom nav shows five tabs without A–Z', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByTestId('bottom-nav-profile')).toBeVisible();
    await expect(page.getByTestId('bottom-nav-index')).toHaveCount(0);
    await expect(page.getByTestId('header-location')).toBeVisible();
    await expect(page.getByTestId('header-location')).toHaveText('Home');
    await page.getByTestId('bottom-nav-family').click();
    await expect(page.getByTestId('header-location')).toHaveText('Family · Gallery');
    await expect(page.getByTestId('bottom-nav-family')).toHaveAttribute('aria-current', 'page');
  });

  test('Recipes tab still has its editorial masthead', async ({ page }) => {
    await expect(
      page.getByRole('heading', { name: /Find something worth cooking tonight/i })
    ).toBeVisible();
    await expect(cookbookSearch(page)).toBeVisible();
  });

  test('navigates to Gallery tab', async ({ page }) => {
    await page.getByRole('button', { name: 'Family', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Family Gallery' })).toBeVisible();
    await expect(
      page
        .getByRole('heading', { name: 'Want to add photos?' })
        .or(page.getByRole('heading', { name: 'The gallery awaits your memories' }))
        .first()
    ).toBeVisible();
  });

  test('navigates to Profile tab', async ({ page }) => {
    await openProfile(page);
    await expect(page.getByRole('heading', { name: /^Identity$/i })).toBeVisible({ timeout: 5000 });
  });

  test('can log out', async ({ page }) => {
    await page.getByRole('button', { name: /Log out/i }).click();
    await expect(page.getByRole('heading', { name: /who's cooking/i })).toBeVisible({
      timeout: 3000,
    });
    // Two-step welcome screen: the name field appears after choosing a path.
    await expect(page.getByTestId('login-intent-new')).toBeVisible();
    await expect(page.getByTestId('login-intent-returning')).toBeVisible();
  });

  test('Help wayfinding returns to Home', async ({ page }) => {
    await openProfile(page);
    await page.getByRole('button', { name: /Open Help and shortcuts/i }).click();
    await expect(page.getByTestId('help-wayfinding')).toBeVisible({ timeout: 5000 });
    await page
      .getByTestId('help-wayfinding')
      .getByRole('button', { name: /^Home\b/ })
      .click();
    await expect(
      page
        .locator('#main-content-home')
        .getByRole('heading', { level: 1 })
        .filter({ hasText: /Good (morning|afternoon|evening)|Late night/i })
    ).toBeVisible();
  });

  test('logo link returns to Home', async ({ page }) => {
    await page.getByRole('button', { name: 'Family', exact: true }).click();
    await page.getByRole('button', { name: /go to home/i }).click();
    await expect(
      page
        .locator('#main-content-home')
        .getByRole('heading', { level: 1 })
        .filter({ hasText: /Good (morning|afternoon|evening)|Late night/i })
    ).toBeVisible();
  });
});
