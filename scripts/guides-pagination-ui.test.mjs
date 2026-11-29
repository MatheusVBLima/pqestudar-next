import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.goto('http://localhost:3000/guias', { waitUntil: 'networkidle' });
  const cookie = page.getByRole('button', { name: 'Apenas Necessários', exact: true });
  if (await cookie.isVisible()) await cookie.click();
  const list = page.locator('[data-guide-list]');
  await list.waitFor();
  const cards = list.locator('h2,h3');
  assert.equal(await cards.count(), 10);
  const firstTitles = await list.locator('h2,h3').allTextContents();
  await page.getByRole('navigation', { name: 'Paginação de guias — fim' }).getByRole('button', { name: 'Próxima página', exact: true }).click();
  assert.equal(await list.getByRole('button', { name: 'Página 2', exact: true }).first().getAttribute('aria-current'), 'page');
  assert((await cards.count()) > 0 && (await cards.count()) <= 10);
  const secondTitles = await list.locator('h2,h3').allTextContents();
  assert(secondTitles.every(title => !firstTitles.includes(title)), 'Pages must not repeat guides');
  assert((await list.boundingBox()).y >= 0, 'Page change returns to list start');
  await page.getByRole('button', { name: 'Benefícios', exact: true }).click();
  assert.match(await list.getByRole('status').innerText(), /^1–/);
  await page.getByRole('button', { name: 'Todas', exact: true }).click();
  assert.equal(await cards.count(), 10);
  fs.mkdirSync('test-results/guides-pagination', { recursive: true });
  await list.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await page.screenshot({ path: 'test-results/guides-pagination/desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await list.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: 'test-results/guides-pagination/mobile.png' });
  await list.getByRole('button', { name: 'Próxima página', exact: true }).first().click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  console.log('PASS: 10 guides, distinct pages, category resets, scroll position, mobile navigation without overflow.');
} finally { await browser.close(); }
