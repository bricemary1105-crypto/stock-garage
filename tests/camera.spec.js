// Vraie chaîne caméra → ZXing → fiche, avec une vidéo d'un code-barres à la place de l'objectif.
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { ajouter, pret } from './outils.js';
import { ean13, video } from './codes.js';

const fichier = join(tmpdir(), `stock-garage-camera-${process.pid}.y4m`);
test.skip(({ browserName }) => browserName === 'webkit', 'fausse caméra disponible seulement sur Edge');
test.use({ permissions: ['camera'], launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${fichier}`] } });
test.beforeAll(() => writeFileSync(fichier, video(ean13('3200000000018'))));
test.afterAll(() => rmSync(fichier, { force: true }));

test('scan de bout en bout avec ZXing', async ({ page }) => {
  await page.addInitScript(() => { delete window.BarcodeDetector; });
  await page.goto('/'); await pret(page);
  await ajouter(page);
  await expect(page.getByText('Nouveau code : 3200000000018')).toBeVisible({ timeout: 15000 });
});
