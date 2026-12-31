// Dessine les icônes (npm run icones).
import { chromium } from '@playwright/test';
const n = await chromium.launch({ channel: 'msedge' });
const page = await n.newPage();
for (const [nom, t, e] of [['icone-180', 180, 1], ['icone-192', 192, 1], ['icone-512', 512, 1], ['icone-masque-512', 512, 0.78]]) {
  await page.setViewportSize({ width: t, height: t });
  await page.setContent(`<body style="margin:0"><svg width="${t}" height="${t}" viewBox="0 0 100 100" style="display:block"><rect width="100" height="100" fill="#1c2530"/>
  <g transform="translate(50 50) scale(${e}) translate(-50 -50)" fill="none" stroke-linejoin="round" stroke-width="5">
  <path d="M50 16 80 32v36L50 84 20 68V32z" stroke="#fff"/><path d="M20 32l30 16 30-16M50 48v36" stroke="#fff"/><path d="M35 24l30 16v12" stroke="#4ade80"/></g></svg>`);
  await page.screenshot({ path: `docs/icons/${nom}.png` });
}
await n.close();
