import { test, expect } from '@playwright/test';
import { loginAs, openFirstRecipeCardInMainGrid, recipeCardOpenInMainGrid } from './fixtures';

/** Recipe modal exposes aria-label + aria-labelledby on the root; AX name resolves to recipe title via labelledby. */
function recipeDetailsDialog(page: import('@playwright/test').Page) {
  return page.locator('[role="dialog"][aria-label="Recipe details"]');
}

test.describe('Recipe modal', () => {
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await loginAs(page, 'Alice');
  });

  test('opens when clicking a recipe card', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);

    await expect(recipeDetailsDialog(page)).toBeVisible({ timeout: 3000 });
    await expect(
      recipeDetailsDialog(page).getByRole('button', { name: /Close recipe/i })
    ).toBeVisible();
  });

  test('shows recipe details', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);

    await expect(recipeDetailsDialog(page)).toBeVisible();
    await expect(
      recipeDetailsDialog(page).getByRole('heading', { level: 2 }).first()
    ).toBeVisible();
  });

  test('closes on close button', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);
    await expect(recipeDetailsDialog(page)).toBeVisible();

    await recipeDetailsDialog(page)
      .getByRole('button', { name: /Close recipe/i })
      .click();
    await expect(recipeDetailsDialog(page)).not.toBeVisible({ timeout: 2000 });
  });

  test('closes from the breadcrumb and shows related destinations', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);
    const dialog = recipeDetailsDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('recipe-related-nav')).toBeVisible();
    await expect(dialog.getByTestId('recipe-related-meal-plan')).toBeVisible();
    await dialog.getByTestId('recipe-breadcrumb-back').click();
    await expect(dialog).not.toBeVisible({ timeout: 2000 });
  });

  test('closes on Escape key', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);
    await expect(recipeDetailsDialog(page)).toBeVisible();

    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    await expect(recipeDetailsDialog(page)).not.toBeVisible({ timeout: 2000 });
  });

  test('deep link opens recipe modal directly', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await loginAs(page, 'Alice');

    // Dynamically look up the id for Festive Apple Dip from the rendered
    // recipe cards so the test does not depend on a specific seed id that
    // may change if recipes.json is reorganised.
    const festiveCard = recipeCardOpenInMainGrid(page)
      .filter({ has: page.getByAltText('Festive Apple Dip', { exact: true }) })
      .first();
    await festiveCard.waitFor({ state: 'visible', timeout: 5000 });
    // Click the card to trigger the hash update, then read the hash.
    await festiveCard.click();
    await expect(recipeDetailsDialog(page)).toBeVisible({ timeout: 5000 });
    const recipeId = await page.evaluate(() => {
      const m = window.location.hash.match(/^#recipe\/(.+)$/);
      if (!m) return null;
      return decodeURIComponent(m[1].replace(/\/cook\/?$/i, ''));
    });
    expect(recipeId).toBeTruthy();
    // Close modal, then navigate directly via hash to simulate deep-link entry.
    await recipeDetailsDialog(page)
      .getByRole('button', { name: /Close recipe/i })
      .click();
    await expect(recipeDetailsDialog(page)).not.toBeVisible({ timeout: 2000 });

    await page.goto('/#recipe/' + encodeURIComponent(recipeId!));
    await page.reload();

    await expect(recipeDetailsDialog(page)).toBeVisible({ timeout: 5000 });
    await expect(
      recipeDetailsDialog(page).getByRole('heading', { name: 'Festive Apple Dip' })
    ).toBeVisible();
  });

  test('deep link with /cook opens cook mode', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await loginAs(page, 'Alice');

    const festiveCard = recipeCardOpenInMainGrid(page)
      .filter({ has: page.getByAltText('Festive Apple Dip', { exact: true }) })
      .first();
    await festiveCard.waitFor({ state: 'visible', timeout: 5000 });
    await festiveCard.click();
    await expect(recipeDetailsDialog(page)).toBeVisible({ timeout: 5000 });
    const recipeId = await page.evaluate(() => {
      const m = window.location.hash.match(/^#recipe\/(.+)$/);
      if (!m) return null;
      return decodeURIComponent(m[1].replace(/\/cook\/?$/i, ''));
    });
    expect(recipeId).toBeTruthy();
    await recipeDetailsDialog(page)
      .getByRole('button', { name: /Close recipe/i })
      .click();
    await expect(recipeDetailsDialog(page)).not.toBeVisible({ timeout: 2000 });

    await page.goto(`/#recipe/${encodeURIComponent(recipeId!)}/cook`);
    await page.reload();

    await expect(page.getByRole('application', { name: /Cook mode:/i })).toBeVisible({
      timeout: 10000,
    });
    await expect(recipeDetailsDialog(page)).toHaveCount(0);
  });

  test('share and print actions are reachable from the More menu', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);
    await expect(recipeDetailsDialog(page)).toBeVisible();

    // Share/Print/Email moved into the bottom-bar overflow menu (More actions).
    await recipeDetailsDialog(page)
      .getByRole('button', { name: /^More actions$/i })
      .click();

    await expect(
      page
        .getByRole('menuitem', { name: /Share recipe:/i })
        .or(page.getByRole('menuitem', { name: /Email recipe/i }))
        .first()
    ).toBeVisible({ timeout: 2000 });

    await expect(page.getByRole('menuitem', { name: /^Print recipe$/ })).toBeVisible({
      timeout: 2000,
    });
  });

  test('Share tab offers Send to family text and email invites', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);
    const dialog = recipeDetailsDialog(page);
    await expect(dialog).toBeVisible();

    await dialog.getByRole('tab', { name: 'Share' }).click();
    await expect(dialog.getByRole('heading', { name: /share with family/i })).toBeVisible();
    await expect(dialog.getByRole('heading', { name: /send to family/i })).toBeVisible();

    const textLink = dialog.getByRole('link', { name: /text recipe invite/i });
    const emailLink = dialog.getByRole('link', { name: /email recipe invite/i });
    await expect(textLink).toBeVisible();
    await expect(emailLink).toBeVisible();

    const smsHref = await textLink.getAttribute('href');
    const mailHref = await emailLink.getAttribute('href');
    expect(smsHref).toMatch(/^sms:/);
    expect(mailHref).toMatch(/^mailto:/);

    const smsBody = decodeURIComponent((smsHref ?? '').replace(/^sms:[&?]body=/, ''));
    const mailBody = new URL(mailHref ?? 'mailto:').searchParams.get('body') ?? '';
    expect(smsBody).toMatch(/heirloom recipe/i);
    expect(mailBody).toMatch(/heirloom recipe/i);
    expect(smsBody).toContain('/share/recipe/');
    expect(mailBody).toContain('/share/recipe/');

    const shareUrl = await dialog.getByTestId('share-copy-link').getAttribute('data-share-url');
    expect(shareUrl).toContain('/share/recipe/');
  });

  test('More menu Send to family opens the Share tab invites', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);
    const dialog = recipeDetailsDialog(page);
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: /^More actions$/i }).click();
    await page.getByRole('menuitem', { name: /send to family/i }).click();

    await expect(dialog.getByRole('tab', { name: 'Share' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(dialog.getByTestId('send-to-family')).toBeVisible();
    await expect(dialog.getByRole('link', { name: /text recipe invite/i })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /email recipe invite/i })).toBeVisible();
  });

  test('Cook tab shows progress and step-by-step entry', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);
    await expect(recipeDetailsDialog(page)).toBeVisible();
    await recipeDetailsDialog(page).getByRole('tab', { name: 'Cook' }).click();
    await expect(recipeDetailsDialog(page).getByTestId('recipe-cook-tab-start')).toBeVisible();
    await expect(recipeDetailsDialog(page).getByRole('progressbar')).toBeVisible();
  });

  test('shows Family Notes section on the Read tab', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);
    await expect(recipeDetailsDialog(page)).toBeVisible();
    // Notes live inside a collapsed <details> on the Read tab.
    await recipeDetailsDialog(page)
      .getByText(/Notes, ratings, and sharing/i)
      .click();
    await expect(
      recipeDetailsDialog(page).getByRole('region', { name: /Family notes/i })
    ).toBeVisible({
      timeout: 5000,
    });
  });

  test('browse contributor closes modal and filters recipes', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);
    await expect(recipeDetailsDialog(page)).toBeVisible();
    const contributorBtn = recipeDetailsDialog(page).getByTestId('recipe-modal-browse-contributor');
    await expect(contributorBtn).toBeVisible();
    const contributorName = (await contributorBtn.textContent())?.replace(/^By\s+/i, '').trim();
    expect(contributorName).toBeTruthy();
    await contributorBtn.click();
    await expect(recipeDetailsDialog(page)).not.toBeVisible({ timeout: 3000 });
    await expect(
      page.getByText(
        new RegExp(`From ${contributorName!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'s kitchen`, 'i')
      )
    ).toBeVisible({ timeout: 5000 });
  });

  test('print card shows the recipe and hides navigation when printing', async ({ page }) => {
    await openFirstRecipeCardInMainGrid(page);
    const dialog = recipeDetailsDialog(page);
    await expect(dialog).toBeVisible();
    const title = (await dialog.getByRole('heading', { level: 2 }).first().textContent())?.trim();
    expect(title).toBeTruthy();
    await expect(dialog.getByTestId('recipe-print-button')).toBeVisible();

    await page.emulateMedia({ media: 'print' });
    const card = page.getByTestId('recipe-print-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText(title!);
    await expect(card.getByRole('button')).toHaveCount(0);
    await expect(page.getByTestId('recipe-print-button')).toBeHidden();
  });
});
