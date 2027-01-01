import { test, expect, ajouter, retirer, sansCode, valider, montrerCode, quantiteListe, toast, bouton, remplir, lire, ligne, surAccueil, pret, menu } from './outils.js';

const PLAQ = { nom: 'Plaquettes avant', vehicules: 'Clio 4', quantite: 3 };

test('ajouter sans code : nouvelle pièce', async ({ page }) => {
  await ajouter(page); await sansCode(page);
  await page.getByLabel('Nom de la pièce').fill('Filtre à huile');
  await bouton(page, 'Nouvelle pièce : Filtre à huile').click();
  await bouton(page, 'Plus').click();
  await bouton(page, 'Enregistrer').click();
  await surAccueil(page);
  await toast(page, 'Ajouté : 2 × Filtre à huile');
  await quantiteListe(page, 'Filtre à huile', 2);
  const d = await lire(page);
  expect(d.pieces[0].codeInterne).toBe('SG-000001');
  expect(d.mouvements).toMatchObject([{ type: 'ajout', delta: 2, avant: 0, apres: 2, nom: 'Filtre à huile' }]);
  await page.reload(); await pret(page);
  await quantiteListe(page, 'Filtre à huile', 2);
});

test('retirer sans code', async ({ page }) => {
  await remplir(page, [PLAQ]);
  await retirer(page); await sansCode(page);
  await page.getByLabel('Nom de la pièce').fill('plaq');
  await page.locator('#vue [data-piece]').click();
  await valider(page);
  await toast(page, 'Retiré : 1 × Plaquettes avant. Stock : 2');
  await quantiteListe(page, 'Plaquettes', 2);
});

test('ajouter et retirer avec un code connu', async ({ page }) => {
  await remplir(page, [{ ...PLAQ, code: '3200000000012' }]);
  await montrerCode(page, '3200000000012');
  await ajouter(page);
  await expect(page.locator('#vue [data-valider]')).toHaveText('AJOUTER 1');
  await valider(page); await surAccueil(page);
  await quantiteListe(page, 'Plaquettes', 4);
  await retirer(page);
  await bouton(page, 'Plus').click();
  await valider(page); await surAccueil(page);
  await quantiteListe(page, 'Plaquettes', 2);
});

test('code inconnu : fiche courte déjà remplie', async ({ page }) => {
  await montrerCode(page, '3200000000029');
  await ajouter(page);
  await expect(page.getByText('Nouveau code : 3200000000029')).toBeVisible();
  await page.getByLabel('Nom', { exact: true }).fill('Bougie');
  await bouton(page, 'Enregistrer').click();
  await surAccueil(page);
  expect((await lire(page)).pieces[0]).toMatchObject({ nom: 'Bougie', code: '3200000000029', quantite: 1, etat: 'neuf' });
});

test('code inconnu : associer à une pièce existante', async ({ page }) => {
  await remplir(page, [PLAQ]);
  await montrerCode(page, '3200000000036');
  await ajouter(page);
  await bouton(page, 'C’est une pièce déjà connue').click();
  await page.locator('#vue [data-piece]').click();
  await valider(page); await surAccueil(page);
  await quantiteListe(page, 'Plaquettes', 4);
  const d = await lire(page);
  expect(d.pieces).toHaveLength(1);
  expect(d.pieces[0].code).toBe('3200000000036');
});

test('associer un code plus tard, depuis la fiche', async ({ page }) => {
  await remplir(page, [PLAQ]);
  await montrerCode(page, 'ABC-123');
  await ligne(page, 'Plaquettes').click();
  await bouton(page, 'Associer un code-barres').click();
  await expect(page.getByText('ABC-123')).toBeVisible();
  expect((await lire(page)).pieces[0].code).toBe('ABC-123');
});

test('retirer un code inconnu', async ({ page }) => {
  await montrerCode(page, '999');
  await retirer(page);
  await expect(page.getByRole('heading', { name: 'Code inconnu' })).toBeVisible();
});

test('le code interne d’une étiquette est reconnu', async ({ page }) => {
  await remplir(page, [PLAQ]);
  await montrerCode(page, 'SG-000001');
  await retirer(page); await valider(page);
  await surAccueil(page);
  await quantiteListe(page, 'Plaquettes', 2);
});

test('stock insuffisant : bloqué partout', async ({ page }) => {
  await remplir(page, [PLAQ]);
  await retirer(page); await sansCode(page);
  await page.locator('#vue [data-piece]').click();
  await page.getByLabel('Quantité', { exact: true }).fill('4');
  await expect(page.getByRole('alert')).toHaveText('Stock insuffisant : il en reste seulement 3.');
  await expect(page.locator('#vue [data-valider]')).toBeDisabled();
  // Même en contournant l'écran, la base refuse et n'écrit rien. Deux retraits simultanés non plus.
  const r = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    const [p] = await db.listerPieces();
    const essais = await Promise.allSettled([2, 2, 4].map((n) => db.bougerStock(p.id, -n, crypto.randomUUID())));
    return { etats: essais.map((e) => e.status), q: (await db.listerPieces())[0].quantite, m: (await db.exporter()).mouvements.length };
  });
  expect(r).toEqual({ etats: ['fulfilled', 'rejected', 'rejected'], q: 1, m: 2 });
});

test('un double appui ne compte qu’une fois', async ({ page }) => {
  await remplir(page, [PLAQ]);
  await retirer(page); await sansCode(page);
  await page.locator('#vue [data-piece]').click();
  await page.locator('#vue [data-valider]').evaluate((b) => { b.click(); b.click(); b.click(); });
  await surAccueil(page);
  await quantiteListe(page, 'Plaquettes', 2);
  // + de la fiche
  await ligne(page, 'Plaquettes').click();
  await page.waitForTimeout(600);
  await bouton(page, 'Ajouter 1').dblclick();
  await expect(page.locator('output')).toHaveText('3');
  await page.waitForTimeout(600);
  await expect(page.locator('output')).toHaveText('3');
  await bouton(page, 'Retirer 1').click();
  await expect(page.locator('output')).toHaveText('2');
  // Enregistrement d'une nouvelle pièce
  await page.goBack(); await surAccueil(page);
  await ajouter(page); await sansCode(page);
  await page.getByLabel('Nom de la pièce').fill('Rotule');
  await bouton(page, 'Nouvelle pièce : Rotule').click();
  await bouton(page, 'Enregistrer').evaluate((b) => { b.click(); b.click(); });
  await surAccueil(page);
  await expect(ligne(page, 'Rotule')).toHaveCount(1);
  // Même identifiant d'opération envoyé deux fois à la base
  const q = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    const p = (await db.listerPieces()).find((x) => x.nom === 'Rotule'), id = crypto.randomUUID();
    await Promise.all([db.bougerStock(p.id, 5, id), db.bougerStock(p.id, 5, id)]);
    return (await db.listerPieces()).find((x) => x.nom === 'Rotule').quantite;
  });
  expect(q).toBe(6);
});

test('annuler un retrait, un ajout, une création', async ({ page }) => {
  await remplir(page, [PLAQ]);
  await ligne(page, 'Plaquettes').click();
  await bouton(page, 'Retirer 1').click();
  await expect(page.locator('output')).toHaveText('2');
  await bouton(page, 'Annuler').click();
  await expect(page.locator('output')).toHaveText('3');
  await toast(page, 'Annulé');
  await page.goBack();
  await ajouter(page); await sansCode(page);
  await page.getByLabel('Nom de la pièce').fill('Erreur');
  await bouton(page, 'Nouvelle pièce : Erreur').click();
  await bouton(page, 'Enregistrer').click();
  await expect(ligne(page, 'Erreur')).toHaveCount(1);
  await bouton(page, 'Annuler').click();
  await expect(ligne(page, 'Erreur')).toHaveCount(0);
  await menu(page, 'Historique');
  await expect(page.locator('#vue li')).toHaveCount(5);
  await expect(page.locator('#vue li').first()).toContainText('Annulation');
});

test('le bouton Annuler reste 10 secondes', async ({ page }) => {
  await remplir(page, [PLAQ]);
  await ligne(page, 'Plaquettes').click();
  await bouton(page, 'Retirer 1').click();
  await expect(bouton(page, 'Annuler')).toBeVisible();
  await page.waitForTimeout(9000);
  await expect(bouton(page, 'Annuler')).toBeVisible();
  await expect(bouton(page, 'Annuler')).toBeHidden({ timeout: 2500 });
});

test('annulation refusée si les pièces sont déjà sorties', async ({ page }) => {
  await remplir(page, [{ ...PLAQ, quantite: 0 }]);
  const r = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    const [p] = await db.listerPieces();
    const a = await db.bougerStock(p.id, 2, crypto.randomUUID());
    await db.bougerStock(p.id, -1, crypto.randomUUID());
    const e = await db.annulerMouvement(a.mouvement.id).catch((x) => x.message);
    return { e, q: (await db.listerPieces())[0].quantite };
  });
  expect(r.q).toBe(1);
  expect(r.e).toContain('Annulation impossible');
});

test('doublons : les pièces ressemblantes sont proposées', async ({ page }) => {
  await remplir(page, [PLAQ, { nom: 'Filtre à air' }]);
  await ajouter(page); await sansCode(page);
  await page.getByLabel('Nom de la pièce').fill('plaquete AVANTS');
  await expect(page.locator('#vue [data-piece]')).toHaveCount(1);
  await page.locator('#vue [data-piece]').click();
  await valider(page); await surAccueil(page);
  await quantiteListe(page, 'Plaquettes', 4);
  expect((await lire(page)).pieces).toHaveLength(2);
});

test('neuf et occasion : deux stocks, choix au scan', async ({ page }) => {
  await remplir(page, [{ ...PLAQ, code: '3200000000012' }]);
  await montrerCode(page, '3200000000012');
  await ajouter(page);
  await bouton(page, 'Ajouter en occasion (stock séparé)').click();
  await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Plaquettes avant');
  await bouton(page, 'Enregistrer').click();
  await surAccueil(page);
  await expect(ligne(page, 'Plaquettes')).toHaveCount(2);
  await retirer(page);
  await expect(page.getByRole('heading', { name: 'Neuf ou occasion ?' })).toBeVisible();
  await bouton(page, 'OCCASION', false).click();
  await valider(page); await surAccueil(page);
  await expect(ligne(page, 'OCCASION')).toHaveCount(0); // épuisée : plus dans la liste
  expect((await lire(page)).pieces.map((p) => [p.etat, p.quantite]).sort()).toEqual([['neuf', 3], ['occasion', 0]]);
  // Même code et même état : refusé
  const e = await page.evaluate(async () => (await import('/js/db.js')).creerPiece({ nom: 'X', code: '3200000000012', quantite: 1 }, 'a').catch((x) => x.message));
  expect(e).toContain('déjà utilisé');
});

test('modifier et supprimer une fiche', async ({ page }) => {
  await remplir(page, [PLAQ]);
  await ligne(page, 'Plaquettes').click();
  await bouton(page, 'Modifier').click();
  await page.getByLabel('Quantité', { exact: true }).fill('7');
  await page.getByLabel('Prix de vente (€)').fill('abc');
  await bouton(page, 'Enregistrer').click();
  await expect(page.getByRole('alert')).toContainText('Prix de vente incorrect');
  await page.getByLabel('Prix de vente (€)').fill('24,9');
  await page.getByLabel('Emplacement').fill('B2');
  await bouton(page, 'Enregistrer').click();
  await expect(page.locator('output')).toHaveText('7');
  await expect(page.getByText('24,90 €')).toBeVisible();
  expect((await lire(page)).mouvements.find((m) => m.type === 'correction')).toMatchObject({ avant: 3, apres: 7 });
  await bouton(page, 'Supprimer la pièce').click();
  await bouton(page, 'Non, revenir').click();
  await expect(page.locator('output')).toHaveText('7');
  await bouton(page, 'Supprimer la pièce').click();
  await bouton(page, 'Supprimer').click();
  await surAccueil(page);
  await expect(page.getByText('Aucune pièce pour l’instant')).toBeVisible();
  expect((await lire(page)).mouvements).toHaveLength(3);
});

test('caméra refusée : message clair, « Sans code » reste possible', async ({ page }) => {
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('', 'NotAllowedError'); }; });
  await ajouter(page);
  await expect(page.getByText('Caméra bloquée')).toBeVisible();
  await sansCode(page);
  await expect(page.getByLabel('Nom de la pièce')).toBeFocused();
});

test('« Sans code » reste visible au scan, même avec le message Annuler', async ({ page }) => {
  await remplir(page, [PLAQ]);
  await ligne(page, 'Plaquettes').click();
  await bouton(page, 'Retirer 1').click();
  await toast(page, 'Retiré');
  await page.goBack();
  await ajouter(page);
  await expect(bouton(page, 'Annuler')).toBeVisible();
  await bouton(page, 'Sans code').click({ timeout: 2000 }); // échoue si quelque chose le recouvre
  await expect(page.getByLabel('Nom de la pièce')).toBeVisible();
});

test('AJOUTER puis RETIRER sans code : un seul écran s’ouvre, le bon', async ({ page }) => {
  await remplir(page, [PLAQ]);
  for (const ouvrir of [ajouter, retirer, ajouter, retirer]) {
    await ouvrir(page); await sansCode(page);
    await page.getByLabel('Nom de la pièce').fill('plaquettes');
    await page.locator('#vue [data-piece]').click();
    await expect(page.locator('#vue [data-valider]')).toHaveText(ouvrir === ajouter ? 'AJOUTER 1' : 'RETIRER 1');
    expect(await page.evaluate(() => history.state.prof)).toBe(2);
    await valider(page); await surAccueil(page);
  }
  await quantiteListe(page, 'Plaquettes', 3);
});
