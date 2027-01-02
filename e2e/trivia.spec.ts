import { test, expect } from '@playwright/test';
import {
  confirmCookbookLogin,
  openLoginNameEntry,
  seedLocalOnlyMode,
  waitForHomeMainHeading,
} from './fixtures';

const loginAndOpenTrivia = async (
  page: import('@playwright/test').Page,
  triviaSeed?: Array<{
    id: string;
    question: string;
    options: string[];
    answer: string;
    contributor: string;
    created_at: string;
  }>
) => {
  await page.goto('/');
  await page.evaluate(seed => {
    localStorage.clear();
    localStorage.setItem('schafer_onboarding_done', 'true');
    if (seed) {
      localStorage.setItem('schafer_db_trivia', JSON.stringify(seed));
    }
  }, triviaSeed);
  // Preview builds may bootstrap Firebase from env; force the local data layer
  // so the seeded trivia is what the quiz actually uses.
  await seedLocalOnlyMode(page);
  await page.reload();

  await openLoginNameEntry(page, 'new');
  await page.getByPlaceholder(/your name/i).fill('Alice');
  await page.getByRole('button', { name: /^continue$/i }).click();
  await confirmCookbookLogin(page);
  await waitForHomeMainHeading(page);
  await page.getByRole('button', { name: 'Family', exact: true }).first().click();
  await page
    .getByRole('button', { name: /^Trivia/i })
    .first()
    .click();
};

test.describe('Trivia', () => {
  test('shows trivia view (start screen or empty state)', async ({ page }) => {
    await loginAndOpenTrivia(page);

    await expect(
      page
        .getByRole('heading', { name: /Test your legacy knowledge|The Quiz Archive is Empty/i })
        .first()
    ).toBeVisible({ timeout: 5000 });
  });

  test('shows start screen and begins quiz when trivia exists', async ({ page }) => {
    await loginAndOpenTrivia(page, [
      {
        id: 't1',
        question: 'What is the capital of France?',
        options: ['London', 'Paris', 'Berlin', 'Madrid'],
        answer: 'Paris',
        contributor: 'Admin',
        created_at: new Date().toISOString(),
      },
    ]);

    await expect(page.getByText(/Family Heritage Quiz/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: /Test your legacy knowledge/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Begin The Challenge/i })).toBeVisible();

    await page.getByRole('button', { name: /Begin The Challenge/i }).click();

    await expect(page.getByRole('heading', { name: 'What is the capital of France?' })).toBeVisible(
      { timeout: 3000 }
    );
    await expect(page.getByRole('group', { name: /Answer options/i })).toBeVisible();
  });

  test('selects answer and advances to next question', async ({ page }) => {
    await loginAndOpenTrivia(page, [
      {
        id: 't1',
        question: 'Q1?',
        options: ['A', 'B', 'C', 'D'],
        answer: 'B',
        contributor: 'Admin',
        created_at: new Date().toISOString(),
      },
      {
        id: 't2',
        question: 'Q2?',
        options: ['X', 'Y', 'Z', 'W'],
        answer: 'X',
        contributor: 'Admin',
        created_at: new Date().toISOString(),
      },
    ]);

    await page.getByRole('button', { name: /Begin The Challenge/i }).click();
    await page.getByRole('button', { name: /B: B/ }).click();

    // Feedback alert is shown briefly (~1.5s) before auto-advance; assert the next question instead.
    await expect(page.getByText('Q2?')).toBeVisible({ timeout: 5000 });
  });

  test('shows results at end of quiz', async ({ page }) => {
    await loginAndOpenTrivia(page, [
      {
        id: 't1',
        question: 'Single Q?',
        options: ['Yes', 'No', 'Maybe', 'N/A'],
        answer: 'Yes',
        contributor: 'Admin',
        created_at: new Date().toISOString(),
      },
    ]);

    await page.getByRole('button', { name: /Begin The Challenge/i }).click();
    await page.getByRole('button', { name: /A: Yes/ }).click();

    await expect(page.getByRole('heading', { name: /Legacy Challenge Complete/i })).toBeVisible({
      timeout: 5000,
    });
  });

  test('family leaderboard panel is visible after finishing a quiz', async ({ page }) => {
    // Offline/local mode � leaderboard should render its shell with an
    // "Unavailable offline" message since Firebase isn't configured.
    await loginAndOpenTrivia(page, [
      {
        id: 't1',
        question: 'Leaderboard Q?',
        options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
        answer: 'Alpha',
        contributor: 'Admin',
        created_at: new Date().toISOString(),
      },
    ]);

    // Visible on the start screen as well.
    await expect(page.getByTestId('family-leaderboard')).toBeVisible();
    await expect(page.getByText(/Family Leaderboard/i).first()).toBeVisible();

    await page.getByRole('button', { name: /Begin The Challenge/i }).click();
    await page.getByRole('button', { name: /A: Alpha/ }).click();

    await expect(page.getByRole('heading', { name: /Legacy Challenge Complete/i })).toBeVisible({
      timeout: 5000,
    });
    // Panel shell still present on the results screen.
    await expect(page.getByTestId('family-leaderboard')).toBeVisible();
    // Expand the collapsed panel; offline mode surfaces the unavailable copy.
    await page
      .getByTestId('family-leaderboard')
      .getByRole('button', { name: /Family Leaderboard/i })
      .click();
    await expect(page.getByText(/Leaderboard unavailable offline/i)).toBeVisible();
  });

  test('keyboard 1-4 selects option', async ({ page }) => {
    await loginAndOpenTrivia(page, [
      {
        id: 't1',
        question: 'Keyboard test?',
        options: ['First', 'Second', 'Third', 'Fourth'],
        answer: 'Third',
        contributor: 'Admin',
        created_at: new Date().toISOString(),
      },
    ]);

    await page.getByRole('button', { name: /Begin The Challenge/i }).click();
    await page.keyboard.press('3');

    await expect(page.getByRole('alert')).toBeVisible({ timeout: 3000 });
    await expect(page.getByRole('button', { name: /C: Third .*Correct answer/i })).toBeVisible();
  });
});
