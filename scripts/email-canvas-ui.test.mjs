import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const route = 'src/app/email-canvas-preview-local/page.tsx';
const source = `import {EmailPreviewCanvas} from '@/components/admin/EmailPreviewCanvas';
export default function Page(){return <main style={{paddingTop:500,paddingBottom:1000}}><div style={{maxWidth:700,margin:'auto'}}><EmailPreviewCanvas html={'<!doctype html><html><body style="margin:0"><div style="height:1800px;background:linear-gradient(#301d35,#df30d9);color:white;padding:30px;box-sizing:border-box">Email preview</div></body></html>'}/></div></main>}`;
assert.ok(!fs.existsSync(route), 'Do not overwrite an existing preview');
fs.mkdirSync('src/app/email-canvas-preview-local', { recursive: true });
fs.writeFileSync(route, source);
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage();
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await page.goto('http://localhost:3000/email-canvas-preview-local');
    if (response.status() !== 404) break;
    await page.waitForTimeout(1500);
  }
  const canvas = page.getByRole('region');
  await canvas.waitFor();
  await page.waitForFunction(() => document.querySelector('iframe')?.style.height === '1800px');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.getByRole('button', { name: 'Canvas', exact: true }).click();
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 400); });
    await page.getByRole('button', { name: 'Ajustar', exact: true }).click();
    await page.waitForTimeout(400);
    const box = await canvas.boundingBox();
    const frame = canvas.locator('iframe');
    const before = await frame.boundingBox();
    const scroll = await page.evaluate(() => window.scrollY);
    await page.mouse.move(box.x + 80, box.y + 150);
    await page.mouse.down();
    await page.mouse.move(box.x + 140, box.y + 70, { steps: 10 });
    await page.mouse.up();
    const after = await frame.boundingBox();
    assert.ok(Math.abs(after.x - before.x - 60) < 2);
    assert.ok(Math.abs(after.y - before.y + 80) < 2);
    assert.equal(await page.evaluate(() => window.scrollY), scroll, 'Canvas drag must not move page');
    await page.mouse.wheel(0, -250);
    await page.waitForTimeout(200);
    assert.ok((await frame.boundingBox()).width > after.width);
    assert.equal(await page.evaluate(() => window.scrollY), scroll, 'Canvas wheel must not move page');
    const transform = await frame.evaluate(el => el.style.transform);
    await page.getByRole('button', { name: 'Rolagem', exact: true }).click();
    const legacy = page.locator('iframe').last();
    await legacy.evaluate(el => new Promise(resolve => {
      if (el.contentDocument?.readyState === 'complete') resolve();
      else el.addEventListener('load', resolve, { once: true });
    }));
    const legacyBox = await legacy.boundingBox();
    await page.mouse.move(legacyBox.x + 100, legacyBox.y + 150);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(250);
    assert.ok(await legacy.evaluate(el => el.contentWindow.scrollY > 0), 'Legacy preview scrolls internally');
    const pageScroll = await page.evaluate(() => window.scrollY);
    await legacy.evaluate(el => el.contentWindow.scrollTo(0, 10000));
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => window.scrollY), pageScroll, 'No scroll chaining at iframe bottom');
    await page.screenshot({ path: `test-results/email-scroll-${width}.png` });
    await page.getByRole('button', { name: 'Canvas', exact: true }).click();
    assert.equal(await frame.evaluate(el => el.style.transform), transform, 'Switching preserves canvas position');
    assert.equal(await page.getByRole('button', { name: 'Canvas', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.waitForTimeout(350);
    await page.screenshot({ path: `test-results/email-canvas-${width}.png` });
    console.log(JSON.stringify({ width, isolatedDrag: true, isolatedWheel: true, legacyScroll: true, preservedView: true }));
  }
} finally {
  await browser?.close();
  if (fs.readFileSync(route, 'utf8') === source) fs.unlinkSync(route);
}
