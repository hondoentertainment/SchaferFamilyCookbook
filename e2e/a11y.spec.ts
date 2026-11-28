import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { cookbookSearch, loginAs, openRecipeCardInMainGridByTitle } from './fixtures';

async function expectNoSeriousViolations(page: Page, include: string) {
  const results = await new AxeBuilder({ page }).include(include).analyze();
  const blocking = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
}

test.describe('Axe checks', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await loginAs(page, 'Alice');
  });

  test('bottom nav has no serious axe violations', async ({ page }) => {
    const nav = page.getByTestId('bottom-nav');
    test.skip(!(await nav.isVisible()), 'Bottom nav is hidden from the md breakpoint up');
    await expectNoSeriousViolations(page, '[data-testid="bottom-nav"]');
  });

  test('site search results have no serious axe violations', async ({ page }) => {
    await cookbookSearch(page).fill('pie');
    await expect(page.getByTestId('site-search-results')).toBeVisible();
    await expectNoSeriousViolations(page, '[data-testid="site-search-results"]');
  });

  test('recipe modal has no serious axe violations', async ({ page }) => {
    await openRecipeCardInMainGridByTitle(page, 'Festive Apple Dip');
    const dialog = page.locator('[role="dialog"][aria-label="Recipe details"]');
    await expect(dialog).toBeVisible();
    await expectNoSeriousViolations(page, '[role="dialog"][aria-label="Recipe details"]');
  });

  test('cook mode has no serious axe violations', async ({ page }) => {
    await openRecipeCardInMainGridByTitle(page, 'Festive Apple Dip');
    const dialog = page.locator('[role="dialog"][aria-label="Recipe details"]');
    await dialog.getByRole('button', { name: /Start Cook/i }).click();
    const cook = page.getByRole('application', { name: /Cook mode:/i });
    await expect(cook).toBeVisible({ timeout: 5000 });
    await expectNoSeriousViolations(page, '[role="application"]');
  });
});
