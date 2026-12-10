import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('ships the standalone RTL download page within its byte budget with portable links', () => {
  const html = readFileSync(new URL('../../public/download.html', import.meta.url));
  expect(html.byteLength).toBeLessThan(30_000);
  const page = html.toString('utf8');
  expect(page).toContain('<html lang="fa-AF" dir="rtl">');
  expect(page).toContain('href="./"');
  expect(page).toContain('href="https://github.com/najiballahhaqmal568-hub/Kankor/releases/latest/download/kankor.apk"');
  expect(page).not.toMatch(/<script[^>]+src=|<link[^>]+stylesheet/i);
});
