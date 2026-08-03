import { expect, type Page } from '@playwright/test';

/** Accounts created by `npm run seed`. */
export const ACCOUNTS = {
  owner: { email: 'amara@northwind.test', name: 'Amara' },
  admin: { email: 'dev@northwind.test', name: 'Dev' },
  supervisor: { email: 'marta@northwind.test', name: 'Marta' },
  agent: { email: 'tobias@northwind.test', name: 'Tobias' },
} as const;

export const PASSWORD = 'helix-demo-2026';

export const WIDGET_KEY = 'wk_demo_northwind_supply_key_01';

export async function signIn(page: Page, who: keyof typeof ACCOUNTS = 'owner'): Promise<void> {
  await page.goto('/login');
  await page.fill('#email', ACCOUNTS[who].email);
  await page.fill('#password', PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForURL('**/dashboard');
  // The shell restores the session before rendering, so wait for something only a
  // signed-in page shows rather than a fixed delay.
  await expect(page.getByText('open now')).toBeVisible();
}

/**
 * Opens the widget as a brand-new visitor.
 *
 * A fresh `externalId` per call matters: opening a conversation deliberately
 * reuses the caller's existing open one, so reusing a visitor would hand back a
 * conversation another spec had already escalated.
 */
export async function openWidget(page: Page, label: string): Promise<void> {
  const visitor = `e2e_${label}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await page.addInitScript(
    ([key, id]) => {
      // The widget reads this before its session exchange; seeding it keeps the
      // visitor identity under the spec's control.
      window.localStorage.setItem(`helix.visitor.${String(key).slice(-8)}`, String(id));
    },
    [WIDGET_KEY, visitor],
  );
  await page.goto(`/widget?key=${WIDGET_KEY}`);
  await expect(page.getByRole('textbox', { name: 'Your message' })).toBeVisible();
}

export async function sendFromWidget(page: Page, text: string): Promise<void> {
  const box = page.getByRole('textbox', { name: 'Your message' });
  await box.fill(text);
  await box.press('Enter');
  // Scoped to the transcript log. Unscoped, the same string can also match the
  // FAQ button that offers that question and the textarea still holding it.
  await expect(transcript(page).getByText(text, { exact: false }).first()).toBeVisible();
}

/** The widget's message log — the scope for anything about what was said. */
export function transcript(page: Page) {
  return page.getByRole('log', { name: 'Conversation' });
}
