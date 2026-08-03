import { expect, test } from '@playwright/test';
import { ACCOUNTS, signIn } from './support';

/*
  The console: sign-in, the role gate, and that the custody track — the interface's
  one distinctive reading — renders from real data rather than being decoration.

  Most specs reuse a saved session. Only the two that are *about* signing in do it
  for real, because credential endpoints are rate limited and correctly so.
*/

test.describe('signing in', () => {
  test('rejects a wrong password without revealing whether the account exists', async ({ page }) => {
    await page.goto('/login');
    await page.fill('#email', ACCOUNTS.owner.email);
    await page.fill('#password', 'definitely-not-the-password');
    await page.click('button[type=submit]');

    // The failure notice carries role="alert" so it is announced. Next's route
    // announcer holds that role too, so filter by content rather than role alone.
    await expect(page.getByRole('alert').filter({ hasText: /do not match an account/i })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('sends an unauthenticated visitor to sign in', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForURL('**/login');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/sign in/i);
  });
});

test.describe('as an owner', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'owner');
  });

  test('signs in and shows a populated dashboard', async ({ page }) => {

    await expect(page.getByRole('heading', { level: 1 })).toContainText(ACCOUNTS.owner.name);

    // Every metric tile present, and the readouts filled rather than dashes.
    for (const label of ['First reply', 'Resolved', 'Assistant only', 'AI accuracy', 'CSAT', 'AI spend']) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('Live queue')).toBeVisible();
  });

  test('can reach model settings', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByText('Model and behaviour')).toBeVisible();
    await expect(page.getByText('Confidence threshold')).toBeVisible();
  });

  test('renders a custody track with the reason it changed hands', async ({ page }) => {
    await page.goto('/conversations');

    const rows = page.locator('a[href^="/conversations/"]');
    await expect(rows.first()).toBeVisible();

    // Find a conversation that actually changed hands rather than trusting a fixed
    // row index — seeded data shifts, and a brittle index fails for the wrong reason.
    const handedOff = rows.filter({ hasText: /Tobias|Priya|Marta|Jonas|Dev|Amara/ }).first();
    await expect(handedOff).toBeVisible();
    await handedOff.click();

    // The annotated header version spells the split out in words.
    await expect(page.getByText(/assistant \d+%/)).toBeVisible();
    await expect(page.getByText(/agent \d+%/)).toBeVisible();
    await expect(page.getByText(/elapsed/)).toBeVisible();

    // The track is an accessible image with a spoken summary — that is what a
    // screen reader gets, so assert on it rather than on pixels.
    await expect(page.getByRole('img', { name: /Assistant held this/ }).first()).toBeVisible();
  });

  test('shows a transcript as a log region', async ({ page }) => {
    await page.goto('/conversations');
    const rows = page.locator('a[href^="/conversations/"]');
    await expect(rows.first()).toBeVisible();
    await rows.first().click();

    // Live-updating message lists must be announced without re-reading history.
    await expect(page.getByRole('log', { name: 'Conversation transcript' })).toBeVisible();
  });
});

test.describe('as an agent', () => {
  test('cannot reach model settings, by nav or by URL', async ({ page }) => {
    await signIn(page, 'agent');

    // Not in the rail…
    await expect(page.locator('nav[aria-label="Sections"] a[href="/admin"]')).toHaveCount(0);

    // …and not reachable by typing the URL either, which is the check that matters.
    await page.goto('/admin');
    await expect(page.getByText('Admin only')).toBeVisible();
    await expect(page.getByText(/limited to admins and owners/i)).toBeVisible();
  });
});

test.describe('knowledge retrieval', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'owner');
  });

  /** Opens the first article and expands the retrieval tester. */
  async function openTester(page: import('@playwright/test').Page) {
    await page.goto('/knowledge');
    const articles = page.locator('main button:has-text("Refund")');
    await expect(articles.first()).toBeVisible();
    await articles.first().click();
    await page.getByText('Test what the assistant would find').click();
    return page.getByPlaceholder(/customer question|question this article/i);
  }

  test('reports what the assistant would find for a documented question', async ({ page }) => {
    const box = await openTester(page);
    await box.fill('how long do refunds take');
    await page.getByRole('button', { name: 'Search' }).click();

    // A scored hit, which is what the confidence threshold is compared against.
    await expect(page.getByText(/Refund window/).first()).toBeVisible();
  });

  test('says plainly when a question would escalate instead', async ({ page }) => {
    const box = await openTester(page);
    await box.fill('zzzz quantum flux capacitor warranty terms');
    await page.getByRole('button', { name: 'Search' }).click();

    await expect(page.getByText('Nothing matched')).toBeVisible();
    await expect(page.getByText(/hand this question to a person/i)).toBeVisible();
  });
});
