import { readFile } from 'node:fs/promises';
import { test, expect, remplir, ligne, bouton, menu, lire, valider, montrerCode, quantiteListe, surAccueil, pret } from './outils.js';

const TROIS = [{ nom: 'Amortisseur', quantite: 5, code: '111' }, { nom: 'Bougie', quantite: 8 }, { nom: 'Courroie', quantite: 2 }];

test('inventaire : écarts, pause, reprise, validation', async ({ page }) => {
  await remplir(page, TROIS);
  await menu(page, 'Inventaire');
  await bouton(page, 'Commencer').click();
  await montrerCode(page, '111');
  await bouton(page, 'Scanner').click();
  await expect(page.getByText('Stock enregistré : 5')).toBeVisible();
  await page.evaluate(() => { window.codeVu = null; });
  await page.getByLabel('Quantité comptée').fill('4');
  await valider(page);
  await expect(page.locator('.scan')).toBeVisible(); // prêt pour la pièce suivante
  await page.goBack();
  await expect(page.locator('[data-ecarts]')).toContainText('−1');
  await page.locator('[data-pieces] [data-piece]').filter({ hasText: 'Bougie' }).click();
  await page.getByLabel('Quantité comptée').fill('8');
  await valider(page);
  await expect(page.locator('[data-avance]')).toHaveText('2 sur 3 comptées');
  await bouton(page, 'Pause').click();
  await surAccueil(page);
  await quantiteListe(page, 'Amortisseur', 5); // rien n'est corrigé

  // Pendant la pause : une bougie déjà comptée sort du stock. Aucun écart ne doit apparaître.
  await ligne(page, 'Bougie').click();
  await bouton(page, 'Retirer 1').click();
  await expect(page.locator('output')).toHaveText('7');
  await page.reload(); await pret(page);
  await menu(page, 'Inventaire');
  await expect(page.locator('[data-ecarts] li')).toHaveCount(1);
  await bouton(page, 'Corriger 1 écart et terminer').click();
  await expect(page.locator('dialog')).toContainText('1 non comptée');
  await bouton(page, 'Non, revenir').click();
  expect((await lire(page)).pieces.find((p) => p.nom === 'Amortisseur').quantite).toBe(5);
  await bouton(page, 'Corriger 1 écart et terminer').click();
  await bouton(page, 'Corriger et terminer').click();
  await surAccueil(page);
  await quantiteListe(page, 'Amortisseur', 4);
  await quantiteListe(page, 'Bougie', 7);
  await quantiteListe(page, 'Courroie', 2);
  const d = await lire(page);
  expect(d.mouvements.filter((m) => m.type === 'inventaire')).toMatchObject([{ nom: 'Amortisseur', avant: 5, apres: 4 }]);
  expect(d.inventaire).toBeNull();
});

test('export puis import : tout revient, et retour en arrière possible', async ({ page }, info) => {
  await remplir(page, [{ nom: 'Éclairage; "xénon"', quantite: 2, code: '0123456789012', prixAchat: 12.5, vehicules: 'C3' }, { nom: 'Bougie', etat: 'occasion' }]);
  const avant = await lire(page);
  // Le partage du téléphone n'existe pas ici : on force le téléchargement.
  await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
  await menu(page, 'Sauvegarde');
  let [t] = await Promise.all([page.waitForEvent('download'), bouton(page, 'Sauvegarder tout').click()]);
  expect(t.suggestedFilename()).toMatch(/^stock-garage-\d{4}-\d\d-\d\d\.json$/);
  const chemin = info.outputPath('sauvegarde.json');
  await t.saveAs(chemin);
  const fichier = { name: 'sauvegarde.json', mimeType: 'application/json', buffer: await readFile(chemin) };
  await expect(page.getByText('Dernière sauvegarde : jamais')).toBeHidden();

  [t] = await Promise.all([page.waitForEvent('download'), bouton(page, 'Exporter pour Excel (CSV)').click()]);
  const cheminCsv = info.outputPath('stock.csv');
  await t.saveAs(cheminCsv);
  const texte = await readFile(cheminCsv, 'utf8');
  expect(texte.startsWith('\uFEFFNom;État;Quantité;')).toBe(true);
  expect(texte).toContain('"Éclairage; ""xénon""";neuf;2;"=""0123456789012""";SG-000001;;C3;;12,5;;\r\n');

  // Le stock change, puis on importe.
  await page.evaluate(async () => {
    const db = await import('/js/db.js');
    for (const p of await db.listerPieces()) await db.supprimerPiece(p.id);
    await db.creerPiece({ nom: 'Autre', quantite: 9 }, crypto.randomUUID());
  });
  await page.reload(); await pret(page);
  await menu(page, 'Sauvegarde');
  await page.setInputFiles('input[type=file]', fichier);
  await expect(page.locator('dialog')).toContainText('2 fiche(s), 3 pièce(s) en stock');
  await expect(page.locator('dialog')).toContainText('1 fiche(s), 9 pièce(s) en stock');
  await bouton(page, 'Non, revenir').click();
  expect((await lire(page)).pieces).toHaveLength(1);
  await page.setInputFiles('input[type=file]', fichier);
  await bouton(page, 'Remplacer').click();
  await surAccueil(page);
  await quantiteListe(page, 'Éclairage', 2);
  const apres = await lire(page);
  const trier = (l) => [...l].sort((a, b) => a.id.localeCompare(b.id));
  expect(trier(apres.pieces)).toEqual(trier(avant.pieces));
  expect(trier(apres.mouvements)).toEqual(trier(avant.mouvements));

  await menu(page, 'Sauvegarde');
  await bouton(page, 'Revenir au stock d’avant l’import').click();
  await bouton(page, 'Revenir au stock d’avant').click();
  await surAccueil(page);
  await quantiteListe(page, 'Autre', 9);
});

test('import : fichiers abîmés refusés sans toucher au stock', async ({ page }) => {
  await remplir(page, TROIS);
  const bon = await lire(page);
  await menu(page, 'Sauvegarde');
  const abimer = (f) => { const d = structuredClone(bon); f(d); return JSON.stringify(d); };
  for (const contenu of ['pas du json', '{}', 'null', abimer((d) => { d.pieces[0].quantite = -1; }), abimer((d) => { d.pieces[1].id = d.pieces[0].id; }),
    abimer((d) => { d.version = 99; }), abimer((d) => { d.mouvements[0].delta = 'x'; }), abimer((d) => { d.pieces[0].code = '111'; d.pieces[1].code = '111'; })]) {
    await page.setInputFiles('input[type=file]', { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(contenu) });
    await expect(page.locator('#toast.rate')).toBeVisible();
    await page.evaluate(() => document.querySelector('#toast').remove());
    await expect(page.locator('dialog')).toHaveCount(0);
  }
  expect((await lire(page)).pieces).toEqual(bon.pieces);
});

test('rappel après 7 jours sans sauvegarde', async ({ page }) => {
  await remplir(page, TROIS);
  await expect(page.locator('#bandeaux .bandeau')).toHaveCount(0);
  const noter = (jours) => page.evaluate(async (j) => (await import('/js/db.js')).noterSauvegarde(new Date(Date.now() - j * 864e5).toISOString()), jours);
  await noter(8); await page.reload();
  await expect(page.locator('#bandeaux')).toContainText('plus de 7 jours');
  await noter(6); await page.reload(); await pret(page);
  await page.waitForTimeout(300);
  await expect(page.locator('#bandeaux .bandeau')).toHaveCount(0);
});

test('étiquettes QR : plusieurs sur une feuille A4', async ({ page, browserName }, info) => {
  await remplir(page, TROIS);
  await page.evaluate(() => { window.print = () => { window.imprime = true; }; });
  await menu(page, 'Étiquettes');
  await expect(page.locator('[data-imprimer]')).toBeDisabled();
  await bouton(page, 'Tout cocher').click();
  await page.locator('[data-id]').first().getByRole('spinbutton').fill('22');
  await bouton(page, 'Imprimer 24 étiquettes').click();
  await expect.poll(() => page.evaluate(() => window.imprime)).toBe(true);
  await expect(page.locator('.etiquette svg')).toHaveCount(24);
  // Le QR imprimé est relu par ZXing.
  const lu = await page.evaluate(async () => {
    delete window.BarcodeDetector;
    const { lireImage } = await import('/js/scan.js');
    const svg = document.querySelector('.etiquette svg').cloneNode(true);
    svg.setAttribute('width', 300); svg.setAttribute('height', 300);
    const img = new Image();
    img.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 400;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 400, 400); x.drawImage(img, 50, 50, 300, 300);
    return (await lireImage(c))?.code;
  });
  expect(lu).toBe('SG-000001');
  if (browserName === 'chromium') {
    const pdf = await page.pdf({ path: info.outputPath('etiquettes.pdf'), preferCSSPageSize: true });
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  }
});

test('historique : page par page', async ({ page }) => {
  await remplir(page, [{ nom: 'Vis', quantite: 0 }]);
  await page.evaluate(async () => {
    const db = await import('/js/db.js'); const [p] = await db.listerPieces();
    for (let i = 0; i < 120; i++) await db.bougerStock(p.id, 1, crypto.randomUUID());
  });
  await menu(page, 'Historique');
  await expect(page.locator('#vue li')).toHaveCount(100);
  await bouton(page, 'Voir plus').click();
  await expect(page.locator('#vue li')).toHaveCount(121);
  await expect(bouton(page, 'Voir plus')).toBeHidden();
  await toastAbsent(page);
});
const toastAbsent = (page) => expect(page.locator('#toast')).toHaveCount(0);
