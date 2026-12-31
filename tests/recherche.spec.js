import { test, expect, remplir, ligne, bouton } from './outils.js';

test('recherche écrite', async ({ page }) => {
  await remplir(page, [
    { nom: 'Plaquettes avant', vehicules: 'Clio 4', reference: '77 01 207 484', emplacement: 'B2', fournisseur: 'Bosch' },
    { nom: 'Plaquettes arrière', vehicules: 'Peugeot 407' },
    { nom: 'Phare gauche', vehicules: 'Mégane III' },
    { nom: 'Essuie-glace', vehicules: 'Clio 3' },
  ]);
  const cas = [
    ['Est-ce que j’ai des plaquettes pour Clio 4 ?', ['Plaquettes avant']],
    ['est-ce que j\'ai encore une plaquette', ['Plaquettes arrière', 'Plaquettes avant']],
    ['PLAQUETTE ARRIERE', ['Plaquettes arrière']], ['phares megane 3', ['Phare gauche']], ['7701207484', ['Plaquettes avant']],
    ['clio4', ['Plaquettes avant']], ['clio iv', ['Plaquettes avant']], ['bosch', ['Plaquettes avant']], ['b2', ['Plaquettes avant']], ['essuie glaces', ['Essuie-glace']],
    ['alternateur', []], ['', ['Essuie-glace', 'Phare gauche', 'Plaquettes arrière', 'Plaquettes avant']],
  ];
  for (const [question, attendu] of cas) {
    await page.locator('#recherche').fill(question);
    expect((await page.locator('#liste strong').allTextContents()).map((t) => t.trim()), question).toEqual(attendu);
  }
});

test('un nom avec du HTML est affiché tel quel', async ({ page }) => {
  await remplir(page, [{ nom: '<img src=x onerror=alert(1)> "joint" & \'co\'' }]);
  await expect(ligne(page, '<img src=x onerror=alert(1)> "joint" & \'co\'')).toBeVisible();
  await expect(page.locator('#liste img')).toHaveCount(0);
});

test('texte de l’annonce : champs vides ignorés, bouton Copier', async ({ page }) => {
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copie = t; } } }); });
  await remplir(page, [{ nom: 'Alternateur', etat: 'occasion', reference: 'A123', vehicules: 'Golf 7', prixVente: 85.5, prixAchat: 40, fournisseur: 'Secret' }, { nom: 'Vis' }]);
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copie = t; } } }); });
  await ligne(page, 'Alternateur').click();
  await bouton(page, 'Texte de l’annonce').click();
  await bouton(page, 'Copier').click();
  await expect(page.locator('#toast')).toContainText('Texte copié');
  expect(await page.evaluate(() => window.copie)).toBe('Alternateur - Golf 7 - A123 - occasion\n\nÀ vendre : Alternateur\nÉtat : occasion\nRéférence constructeur : A123\nVéhicules compatibles : Golf 7\nPrix : 85,50 €');
  await bouton(page, 'Fermer').click();
  await page.goBack();
  await ligne(page, 'Vis').click();
  await bouton(page, 'Texte de l’annonce').click();
  await expect(page.locator('dialog p')).toHaveText('À vendre : Vis\nÉtat : neuf');
});
