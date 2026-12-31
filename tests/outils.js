import { test as base, expect } from '@playwright/test';
export { expect };

export const test = base.extend({
  page: async ({ page }, use) => {
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    // Fausse caméra : « window.codeVu » est le code devant l'objectif.
    await page.addInitScript(() => {
      window.codeVu = null;
      const media = { getUserMedia: async () => {
        window.camerasOuvertes = (window.camerasOuvertes ?? 0) + 1;
        const piste = { stop() {}, readyState: 'live', muted: false };
        return { getTracks: () => [piste], getVideoTracks: () => [piste] };
      } };
      Object.defineProperty(navigator, 'mediaDevices', { value: media, configurable: true });
      Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { set() {}, get: () => null });
      HTMLMediaElement.prototype.play = async () => {};
      Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { get: () => 4 });
      window.BarcodeDetector = class {
        static getSupportedFormats = async () => ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code'];
        detect = async () => (window.codeVu ? [{ rawValue: window.codeVu, format: 'ean_13' }] : []);
      };
    });
    await page.goto('/');
    await pret(page);
    await use(page);
    expect(erreurs, 'erreurs JavaScript').toEqual([]);
  },
});

export const pret = (page) => page.waitForSelector('html[data-pret]', { state: 'attached' });
export const bouton = (page, nom, exact = true) => page.getByRole('button', { name: nom, exact });
export const ajouter = (page) => page.locator('#btn-ajouter').click();
export const retirer = (page) => page.locator('#btn-retirer').click();
export const valider = (page) => page.locator('#vue [data-valider]').click();
export const sansCode = (page) => bouton(page, 'Sans code').click();
export const montrerCode = (page, code) => page.evaluate((c) => { window.codeVu = c; }, code);
export const ligne = (page, nom) => page.locator('#liste [data-piece]').filter({ hasText: nom });
export const quantiteListe = (page, nom, n) => expect(ligne(page, nom).locator('.qte')).toHaveText(String(n));
export const surAccueil = (page) => expect(page.locator('#accueil')).toBeVisible();
export const toast = (page, texte) => expect(page.locator('#toast')).toContainText(texte);
export const menu = async (page, nom) => { await page.locator('#btn-menu').click(); await bouton(page, nom).click(); };

/** Prépare le stock directement par le module de données, puis recharge. */
export async function remplir(page, pieces) {
  await page.evaluate(async (l) => {
    const db = await import('/js/db.js');
    for (const p of l) await db.creerPiece({ quantite: 1, ...p }, crypto.randomUUID());
  }, pieces);
  await page.reload();
  await pret(page);
}
export const lire = (page) => page.evaluate(async () => (await import('/js/db.js')).exporter());
