import { test, expect, ajouter, retirer, bouton, surAccueil } from './outils.js';

const avecLampe = (page, { refuse = false } = {}) => page.evaluate((r) => {
  window.lampe = [];
  navigator.mediaDevices.getUserMedia = async () => {
    const debut = performance.now();
    const piste = {
      readyState: 'live', muted: false, stop() { window.lampe.push('arrêt'); },
      getCapabilities: () => (performance.now() - debut > 200 ? { torch: true } : {}), // annoncée avec un peu de retard
      applyConstraints: async ({ advanced }) => {
        const t = advanced.find((x) => 'torch' in x);
        if (t && r) throw new Error('refusé');
        if (t) window.lampe.push(t.torch);
      },
    };
    return { getTracks: () => [piste], getVideoTracks: () => [piste] };
  };
}, refuse);
const etats = (page) => page.evaluate(() => window.lampe);

test('la lampe s’allume toute seule au scan et s’éteint en quittant', async ({ page }) => {
  await avecLampe(page);
  for (const ouvrir of [ajouter, retirer]) {
    await page.evaluate(() => { window.lampe.length = 0; });
    await ouvrir(page);
    await expect(bouton(page, 'Éteindre la lampe')).toBeVisible();
    await expect(bouton(page, 'Sans code')).toBeInViewport();
    expect(await etats(page)).toEqual([true]);
    await page.goBack(); await surAccueil(page);
    expect(await etats(page)).toEqual([true, 'arrêt']);
  }
});

test('lampe éteinte à la main : elle le reste au scan suivant', async ({ page }) => {
  await avecLampe(page);
  await ajouter(page);
  await bouton(page, 'Éteindre la lampe').click();
  await expect(bouton(page, 'Allumer la lampe')).toBeVisible();
  await page.goBack(); await surAccueil(page);
  await ajouter(page);
  await expect(bouton(page, 'Allumer la lampe')).toBeVisible();
  expect(await etats(page)).toEqual([true, false, 'arrêt', false]);
  await bouton(page, 'Allumer la lampe').click();
  await expect(bouton(page, 'Éteindre la lampe')).toBeVisible();
});

test('lampe refusée ou absente : le scan marche quand même', async ({ page }) => {
  await ajouter(page); // caméra sans lampe
  await expect(bouton(page, 'Sans code')).toBeVisible();
  await page.waitForTimeout(400);
  await expect(page.locator('[data-lampe]')).toBeHidden();
  await page.goBack(); await surAccueil(page);
  await avecLampe(page, { refuse: true });
  await ajouter(page);
  await expect(bouton(page, 'Allumer la lampe')).toBeVisible();
  await page.evaluate(() => { window.codeVu = '3200000000018'; });
  await expect(page.getByText('Nouveau code : 3200000000018')).toBeVisible();
});
