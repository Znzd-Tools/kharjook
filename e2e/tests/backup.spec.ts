import { gunzipSync } from 'node:zlib';
import { dbRows, expect, open, test } from './fixtures';

test('backup: settings link downloads a full gzip JSON of the user data', async ({ page }) => {
  await open(page, '/settings');
  const link = page.getByRole('link', { name: /دانلود پشتیبان کامل/ });
  await expect(link).toHaveAttribute('href', '/api/backup');

  const res = await page.request.get('/api/backup');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-disposition']).toMatch(/kharjook-backup-.*\.json\.gz/);
  const body = JSON.parse(gunzipSync(await res.body()).toString('utf8')) as {
    app: string;
    counts: Record<string, number>;
    tables: Record<string, { user_id: string }[]>;
  };
  expect(body.app).toBe('kharjook');
  expect(body.counts.transactions).toBe((await dbRows('transactions')).length);
  expect(body.tables.wallets!.length).toBeGreaterThan(0);
  // Secrets are not in the file.
  expect(Object.keys(body.tables)).not.toContain('mcp_tokens');
  expect(Object.keys(body.tables)).not.toContain('telegram_connections');
});

test('backup needs a signed-in user', async ({ playwright }) => {
  const anon = await playwright.request.newContext({ baseURL: 'http://localhost:3100', storageState: { cookies: [], origins: [] } });
  const res = await anon.get('/api/backup', { maxRedirects: 0 });
  // Signed out: the login redirect or 401 — never a backup file.
  expect(res.headers()['content-type'] ?? '').not.toContain('gzip');
  expect(res.headers()['content-disposition'] ?? '').not.toContain('kharjook-backup');
  await anon.dispose();
});
