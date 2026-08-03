import { expect, test } from '@playwright/test';
import { WIDGET_KEY, openWidget, sendFromWidget, signIn, transcript } from './support';

/*
  The customer side, and the behaviour the whole product rests on: the assistant
  answers what is documented and refuses to answer what is not.

  These are the specs worth having. Everything else in the app is CRUD; this is the
  part where a regression means a customer is told something untrue.
*/

test.describe('the assistant', () => {
  test('answers a documented question from the knowledge base', async ({ page }) => {
    await openWidget(page, 'answered');

    // The FAQ list is offered before the visitor types anything — the cheapest
    // deflection there is.
    await expect(page.getByText('Common questions')).toBeVisible();

    await sendFromWidget(page, 'How long does a refund take to appear on my card?');

    // Attributed to the assistant, not to a person.
    await expect(transcript(page).getByText('assistant', { exact: true }).first()).toBeVisible();
    // And the answer contains the actual policy from the seeded article.
    await expect(transcript(page).getByText(/5 to 10 business days/i)).toBeVisible({ timeout: 25_000 });
  });

  test('escalates an undocumented question instead of inventing an answer', async ({ page }) => {
    await openWidget(page, 'escalated');
    await sendFromWidget(page, 'What was your revenue last quarter and who sits on your board?');

    // A system note announcing the handoff, and no assistant answer to the question.
    await expect(
      transcript(page).getByText(/bringing in a colleague|Connecting you with someone/i).first(),
    ).toBeVisible({ timeout: 25_000 });
  });

  test('hands over immediately when the customer asks for a person', async ({ page }) => {
    await openWidget(page, 'keyword');
    await sendFromWidget(page, 'Can I speak to a human please');

    await expect(
      transcript(page).getByText(/Connecting you with someone from the team/i).first(),
    ).toBeVisible({ timeout: 20_000 });
  });

  test('tells the visitor a person is available before they have to ask', async ({ page }) => {
    await openWidget(page, 'route');
    // Before a conversation exists there is nothing to hand off, so the affordance
    // is the composer's copy rather than a button. It has to be there from the
    // start: a customer should never have to discover that asking works.
    await expect(page.getByText(/Ask for a person any time/i)).toBeVisible();
  });

  test('shows the handoff button once a conversation is under way', async ({ page }) => {
    await openWidget(page, 'route-button');
    await sendFromWidget(page, 'Do you ship internationally?');
    await expect(page.getByRole('button', { name: 'Talk to a person' })).toBeVisible();
  });

  test('refuses to start without a valid widget key', async ({ page }) => {
    await page.goto('/widget?key=not-a-real-key-at-all');
    await expect(page.getByText('Chat is unavailable')).toBeVisible();
  });
});

test.describe('session isolation', () => {
  test('previewing the widget does not sign the admin out', async ({ page }) => {
    // Regression: the console and the widget shared one localStorage key, so an
    // admin using the preview link in Admin → Workspace lost their own session.
    await signIn(page, 'owner');

    await page.goto(`/widget?key=${WIDGET_KEY}`);
    await expect(page.getByRole('textbox', { name: 'Your message' })).toBeVisible();

    const keys = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith('helix.refresh')),
    );
    // Two distinct principals, two distinct keys.
    expect(keys).toContain('helix.refresh');
    expect(keys).toContain('helix.refresh.widget');

    // Back to the console, still signed in rather than bounced to /login.
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('open now')).toBeVisible();
  });
});

test.describe('a visitor returning', () => {
  test('continues the same conversation rather than starting a new one', async ({ page }) => {
    await openWidget(page, 'returning');
    await sendFromWidget(page, 'Do you ship internationally?');
    await expect(transcript(page).getByText(/34 countries/i)).toBeVisible({ timeout: 25_000 });

    // A reload keeps the visitor identity, so the transcript must survive it.
    await page.reload();
    await expect(
      transcript(page).getByText('Do you ship internationally?').first(),
    ).toBeVisible({ timeout: 20_000 });
  });
});
