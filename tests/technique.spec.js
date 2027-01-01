import { test as brut } from '@playwright/test';
import { test, expect, remplir, pret, ajouter, sansCode, bouton, quantiteListe, surAccueil, ligne, lire } from './outils.js';
import { serveur, remplacerVersion } from './serveur.js';
import { ean13, ean8, code128, code39 } from './codes.js';

test('hors ligne : tout marche après la 1re visite', async ({ page, context, browserName }) => {
  brut.skip(browserName === 'webkit', 'service worker testé sur Edge');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload(); await pret(page);
  await ajouter(page); await sansCode(page);
  await page.getByLabel('Nom de la pièce').fill('Durite');
  await bouton(page, 'Nouvelle pièce : Durite').click();
  await bouton(page, 'Enregistrer').click();
  await surAccueil(page);
  await page.reload(); await pret(page);
  await quantiteListe(page, 'Durite', 1);
  // ZXing et les étiquettes aussi, alors qu'ils n'ont jamais servi.
  expect(await page.evaluate(async () => [(await fetch('vendor/zxing.min.js')).ok, (await fetch('vendor/qrcode.mjs')).ok])).toEqual([true, true]);
});

test('une mise à jour de l’appli garde le stock', async ({ page, browserName }) => {
  brut.skip(browserName === 'webkit', 'service worker testé sur Edge');
  await new Promise((r) => { serveur.listen(0, '127.0.0.1', r); });
  await page.goto(`http://localhost:${serveur.address().port}/`); await pret(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await remplir(page, [{ nom: 'Turbo', quantite: 4 }]);
  await page.evaluate(async () => { const db = await import('/js/db.js'); const [p] = await db.listerPieces(); await db.bougerStock(p.id, -1, crypto.randomUUID()); });
  const avant = await lire(page);
  remplacerVersion('nouvelle');
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await Promise.all([page.waitForEvent('load'), bouton(page, 'Mettre à jour').click()]);
  await pret(page);
  await quantiteListe(page, 'Turbo', 3);
  expect({ ...(await lire(page)), date: 0 }).toEqual({ ...avant, date: 0 }); // pièces et historique identiques
  await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['stock-garage-code-nouvelle']);
  serveur.close();
});

test('1000 pièces : rapide', async ({ page, browserName }) => {
  await page.evaluate(async () => {
    const db = await import('/js/db.js'), date = new Date().toISOString();
    const pieces = Array.from({ length: 1000 }, (_, i) => ({ id: `p${i}`, nom: `Pièce ${['filtre', 'disque', 'bougie', 'rotule'][i % 4]} ${i}`, etat: i % 5 ? 'neuf' : 'occasion',
      quantite: 1 + (i % 9), code: String(3200000000000 + i), codeInterne: `SG-${String(i + 1).padStart(6, '0')}`, vehicules: `Clio ${i % 5}`, emplacement: `B${i % 30}`, creeLe: date }));
    await db.importer({ format: 'stock-garage', version: 1, date, pieces, mouvements: [] });
  });
  if (browserName === 'chromium') await page.evaluate(() => navigator.serviceWorker.ready);
  const durees = [];
  for (let i = 0; i < 3; i++) {
    await page.reload(); await pret(page);
    durees.push(await page.evaluate(async () => { await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); return performance.now(); }));
  }
  console.log('  démarrage avec 1000 pièces (ms) :', durees.map(Math.round).join(', '));
  expect(Math.min(...durees)).toBeLessThan(1000);
  // En descendant, toutes les pièces finissent par s'afficher ; au retour d'une fiche, on retrouve sa place.
  await expect.poll(async () => { await page.evaluate(() => scrollTo(0, 1e7)); return page.locator('#liste li').count(); }, { timeout: 15000, intervals: [50] }).toBe(1000);
  await page.locator('#liste [data-piece]').last().scrollIntoViewIfNeeded();
  const haut = await page.evaluate(() => scrollY);
  await page.locator('#liste [data-piece]').last().click();
  await page.goBack();
  await expect(page.locator('#accueil')).toBeVisible();
  expect(Math.abs(await page.evaluate(() => scrollY) - haut)).toBeLessThan(5);
  const ms = await page.evaluate(() => { const c = document.querySelector('#recherche'), t = performance.now(); c.value = 'filtre clio 4'; c.dispatchEvent(new Event('input')); return performance.now() - t; });
  console.log('  recherche (ms) :', Math.round(ms));
  expect(ms).toBeLessThan(200);
  await expect(page.locator('#liste li')).toHaveCount(50);
  await expect(ligne(page, 'filtre 4').first()).toBeVisible();
});

test('ZXing lit les vrais formats, et n’est chargé qu’au besoin', async ({ page }) => {
  expect(await page.evaluate(() => typeof window.ZXing)).toBe('undefined');
  const codes = { 3200000000018: ean13('3200000000018'), 96385074: ean8('96385074'), 'GDB1330-A': code128('GDB1330-A'), 'A-1234': code39('A-1234') };
  for (const [texte, modules] of Object.entries(codes)) {
    const lu = await page.evaluate(async (m) => {
      delete window.BarcodeDetector;
      const { lireImage } = await import('/js/scan.js');
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1280, 720); x.fillStyle = '#000';
      [...m].forEach((b, i) => { if (b === '1') x.fillRect(200 + i * 4, 250, 4, 200); });
      return (await lireImage(c))?.code;
    }, modules);
    expect(lu).toBe(texte);
  }
});

test('boutons assez gros, sans débordement', async ({ page }) => {
  await remplir(page, [{ nom: 'Plaquettes avant très long nom avecunmotinterminablequidepasseraitdelecran', code: '1', vehicules: 'Clio 4', quantite: 99999 }]);
  await page.setViewportSize({ width: 320, height: 568 });
  const verifier = async (nom) => {
    const r = await page.evaluate(() => ({
      large: document.documentElement.scrollWidth, petits: [...document.querySelectorAll('button')].filter((b) => b.checkVisibility() && b.getBoundingClientRect().height < 56).map((b) => b.textContent),
    }));
    expect(r, nom).toEqual({ large: 320, petits: [] });
  };
  await verifier('accueil');
  await ligne(page, 'Plaquettes').click(); await verifier('fiche');
  await bouton(page, 'Modifier').click(); await verifier('formulaire');
  await page.goBack(); await page.goBack();
  await ajouter(page); await expect(bouton(page, 'Sans code')).toBeInViewport(); await verifier('scan');
});

