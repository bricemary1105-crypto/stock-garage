import { test, expect, remplir, ligne, bouton, ajouter, retirer, sansCode, valider, montrerCode, quantiteListe, surAccueil, menu, lire, toast } from './outils.js';

const FILTRE = { nom: 'Filtre à huile', quantite: 1, code: '3200000000018', vehicules: 'Clio 4', emplacement: 'B2', prixVente: 12 };
const BOUGIE = { nom: 'Bougie', quantite: 4 };
const epuiser = async (page) => {
  await montrerCode(page, FILTRE.code);
  await retirer(page); await valider(page);
  await surAccueil(page);
  await expect(ligne(page, 'Filtre')).toHaveCount(0);
};

test('une pièce qui passe à 0 quitte la liste, Annuler la fait revenir', async ({ page }) => {
  await remplir(page, [FILTRE, BOUGIE]);
  await epuiser(page);
  await toast(page, 'Pièce épuisée');
  await expect(page.locator('#liste li')).toHaveCount(1);
  await expect(page.locator('#resume')).toHaveText('1 pièce');
  await bouton(page, 'Annuler').click();
  await quantiteListe(page, 'Filtre', 1);
  await epuiser(page);
  const d = await lire(page);
  expect(d.pieces.find((p) => p.nom === FILTRE.nom)).toMatchObject({ ...FILTRE, quantite: 0 });
  expect(d.mouvements.filter((m) => m.nom === FILTRE.nom)).toHaveLength(4);
});

test('recherche d’une pièce épuisée : « Non, plus en stock »', async ({ page }) => {
  await remplir(page, [{ ...FILTRE, quantite: 0 }, BOUGIE]);
  await page.locator('#recherche').fill('Est-ce que j’ai un filtre pour Clio 4 ?');
  await expect(page.locator('#liste')).toContainText('Non, plus en stock');
  await expect(page.locator('#liste [data-piece]')).toHaveCount(0);
  await page.locator('#recherche').fill('alternateur');
  await expect(page.locator('#liste')).toContainText('Aucune pièce trouvée');
  await page.locator('#recherche').fill('');
  await retirer(page); await sansCode(page);
  await expect(page.locator('#vue [data-piece]')).toHaveCount(1);
  await page.getByLabel('Nom de la pièce').fill('filtre');
  await expect(page.locator('#vue [role=status]')).toContainText('Non, plus en stock');
  await expect(page.locator('#vue [data-piece]')).toHaveCount(0);
});

test('rescanner une pièce épuisée reprend toutes ses infos', async ({ page }) => {
  await remplir(page, [FILTRE, BOUGIE]);
  const avant = (await lire(page)).pieces.find((p) => p.nom === FILTRE.nom);
  await epuiser(page);
  await ajouter(page);
  await expect(page.locator('#vue h1').last()).toContainText('Filtre à huile');
  await bouton(page, 'Plus').click();
  await valider(page); await surAccueil(page);
  await quantiteListe(page, 'Filtre', 2);
  const d = await lire(page);
  expect(d.pieces).toHaveLength(2);
  expect(d.pieces.find((p) => p.nom === FILTRE.nom)).toEqual({ ...avant, quantite: 2 });
});

test('retaper le nom d’une pièce épuisée reprend sa fiche', async ({ page }) => {
  await remplir(page, [{ ...FILTRE, quantite: 0 }]);
  await ajouter(page); await sansCode(page);
  await page.getByLabel('Nom de la pièce').fill('filtres a HUILE');
  await expect(page.locator('#vue [data-piece]')).toContainText('Épuisée');
  expect((await page.locator('#vue .bas').boundingBox()).height).toBeLessThan(102); // une seule hauteur de barre
  await bouton(page, 'Reprendre').click();
  await valider(page); await surAccueil(page);
  await quantiteListe(page, 'Filtre', 1);
  expect((await lire(page)).pieces).toMatchObject([{ ...FILTRE, quantite: 1 }]);
});

test('page « Pièces épuisées » : revoir, supprimer après confirmation', async ({ page }) => {
  await remplir(page, [{ ...FILTRE, quantite: 0 }, BOUGIE, { nom: 'Rotule', quantite: 0 }]);
  await menu(page, 'Pièces épuisées');
  await expect(page.locator('#vue [data-piece]')).toHaveCount(2);
  await expect(page.locator('#vue .qte')).toHaveCount(0); // jamais de « 0 »
  await page.locator('#vue [data-piece]').first().click();
  await expect(page.getByText('B2')).toBeVisible();
  await page.goBack();
  await bouton(page, 'Supprimer Filtre à huile').click();
  await bouton(page, 'Non, revenir').click();
  await expect(page.locator('#vue [data-piece]')).toHaveCount(2);
  await bouton(page, 'Supprimer Filtre à huile').click();
  await bouton(page, 'Supprimer').click();
  await expect(page.locator('#vue [data-piece]')).toHaveCount(1);
  const d = await lire(page);
  expect(d.pieces.map((p) => p.nom).sort()).toEqual(['Bougie', 'Rotule']);
  expect(d.mouvements.some((m) => m.nom === FILTRE.nom)).toBe(true);
});
