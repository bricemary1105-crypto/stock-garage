import { test, expect, remplir, ligne, bouton, ajouter, retirer, sansCode, toast, surAccueil } from './outils.js';

const LISTE = Array.from({ length: 14 }, (_, i) => ({ nom: `Pièce ${String(i + 1).padStart(2, '0')}`, quantite: 5 }));
const cadre = (page, sel) => page.locator(sel).boundingBox();
// Clavier qui recouvre la page (Chrome et Safari) : seule la zone visible diminue.
const clavier = (page, ouvert) => page.evaluate((o) => {
  const v = window.visualViewport;
  if (o) Object.defineProperty(v, 'height', { value: innerHeight - 290, configurable: true }); else delete v.height;
  v.dispatchEvent(new Event('resize'));
}, ouvert);

for (const [l, h] of [[320, 568], [360, 640], [430, 932]]) {
  test(`barre du bas sur écran ${l} × ${h}`, async ({ page }) => {
    await page.setViewportSize({ width: l, height: h });
    await remplir(page, LISTE);
    const a = await cadre(page, '#btn-ajouter'), r = await cadre(page, '#btn-retirer');
    expect(a.y).toBe(r.y);
    expect(Math.abs(a.width - r.width)).toBeLessThan(1);
    expect(a.width).toBeGreaterThan(l * 0.43);
    expect(a.height).toBeGreaterThanOrEqual(72);
    expect(a.x).toBeLessThan(r.x);
    expect(a.y + a.height).toBeLessThanOrEqual(h);
    expect(a.y).toBeGreaterThan(h - 110);
    // Tout en bas de la liste : même place pour la barre, dernière pièce entièrement visible.
    await page.evaluate(() => scrollTo(0, 1e6));
    await expect.poll(async () => (await cadre(page, '#btn-ajouter')).y).toBe(a.y);
    const d = await page.locator('#liste li').last().boundingBox();
    expect(d.y + d.height).toBeLessThanOrEqual((await cadre(page, '#accueil .bas')).y);
    expect((await cadre(page, '#recherche')).y).toBeLessThan(60); // recherche en haut, toujours là
  });
}

test('le message Annuler est juste au-dessus de la barre', async ({ page }) => {
  await remplir(page, LISTE);
  const verifier = async (barre) => {
    const t = await cadre(page, '#toast'), b = await cadre(page, barre);
    expect(b.y - (t.y + t.height)).toBeGreaterThanOrEqual(0);
    expect(b.y - (t.y + t.height)).toBeLessThan(20);
  };
  await retirer(page); await sansCode(page);
  await ligneVue(page, 'Pièce 01').click();
  await page.locator('#vue [data-valider]').click();
  await surAccueil(page); await toast(page, 'Retiré');
  await verifier('#accueil .bas');
  await page.evaluate(() => scrollTo(0, 1e6));
  const d = await page.locator('#liste li').last().boundingBox();
  expect(d.y + d.height).toBeLessThanOrEqual((await cadre(page, '#toast')).y);
  await ajouter(page);
  await verifier('#vue .bas');
});
const ligneVue = (page, nom) => page.locator('#vue [data-piece]').filter({ hasText: nom });

test('« Sans code » et Valider sont en bas', async ({ page }) => {
  await remplir(page, LISTE);
  const h = page.viewportSize().height;
  const enBas = async (l) => { const b = await l.boundingBox(); expect(b.y).toBeGreaterThan(h - 110); expect(b.y + b.height).toBeLessThanOrEqual(h); };
  for (const ouvrir of [ajouter, retirer]) {
    await ouvrir(page);
    await enBas(bouton(page, 'Sans code'));
    await sansCode(page);
    if (ouvrir === ajouter) await page.getByLabel('Nom de la pièce').fill('piece 01');
    await ligneVue(page, 'Pièce 01').click();
    await enBas(page.locator('#vue [data-valider]'));
    await page.goBack(); await page.goBack(); await surAccueil(page);
  }
});

test('clavier ouvert : la barre ne gêne pas la saisie', async ({ page }) => {
  await remplir(page, LISTE);
  // Accueil : la barre s'efface, puis revient.
  await page.locator('#recherche').focus();
  await clavier(page, true);
  await expect(page.locator('#accueil .bas')).toBeHidden();
  await page.locator('#recherche').fill('piece 03');
  await expect(ligne(page, 'Pièce 03')).toBeVisible();
  await clavier(page, false);
  await expect(page.locator('#accueil .bas')).toBeVisible();
  // Quantité : Valider suit le champ, au-dessus du clavier, sans le recouvrir.
  await retirer(page); await sansCode(page);
  await ligneVue(page, 'Pièce 01').click();
  await page.getByLabel('Quantité', { exact: true }).focus();
  await clavier(page, true);
  const c = await page.getByLabel('Quantité', { exact: true }).boundingBox(), v = await cadre(page, '#vue [data-valider]');
  expect(v.y).toBeGreaterThanOrEqual(c.y + c.height);
  expect(v.y + v.height).toBeLessThanOrEqual(page.viewportSize().height - 290);
  await page.getByLabel('Quantité', { exact: true }).fill('2');
  await page.locator('#vue [data-valider]').click({ delay: 600 }); // appui long, avec des gants
  await surAccueil(page);
  await toast(page, 'Retiré : 2');
});

test('clavier qui rétrécit la page : la barre s’efface aussi', async ({ page }) => {
  await remplir(page, LISTE);
  const t = page.viewportSize();
  await page.locator('#recherche').focus();
  await page.setViewportSize({ width: t.width, height: t.height - 290 });
  await expect(page.locator('#accueil .bas')).toBeHidden();
  await page.setViewportSize(t);
  await expect(page.locator('#accueil .bas')).toBeVisible();
});
