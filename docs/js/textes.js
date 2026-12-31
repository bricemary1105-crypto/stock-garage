// Textes produits par l'appli : prix, annonce, CSV.

const euros = new Intl.NumberFormat('fr-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
export const prix = (n) => `${Number.isInteger(n) ? n : euros.format(n)} €`;
export const nombreFr = (n) => String(n).replace('.', ',');

/** « 24,90 » → 24.9 ; vide → undefined ; illisible → NaN. */
export function lirePrix(texte) {
  const t = String(texte).replace(/[\s€]/g, '').replace(',', '.');
  if (!t) return undefined;
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}

export function annonce(p) {
  const etat = p.etat === 'neuf' ? 'neuf' : 'occasion';
  const titre = [p.nom, p.vehicules, p.reference, etat].filter(Boolean).join(' - ');
  const description = [
    `À vendre : ${p.nom}`,
    `État : ${etat}`,
    p.reference && `Référence constructeur : ${p.reference}`,
    p.vehicules && `Véhicules compatibles : ${p.vehicules}`,
    p.prixVente !== undefined && `Prix : ${prix(p.prixVente)}`,
  ].filter(Boolean).join('\n');
  return { titre, description };
}

const COLONNES = [
  ['Nom', 'nom'], ['État', 'etat'], ['Quantité', 'quantite'], ['Code-barres', 'code'], ['Code interne', 'codeInterne'],
  ['Référence constructeur', 'reference'], ['Véhicules compatibles', 'vehicules'], ['Fournisseur', 'fournisseur'],
  ['Prix d’achat', 'prixAchat'], ['Prix de vente', 'prixVente'], ['Emplacement', 'emplacement'],
];

function cellule(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return nombreFr(v);
  let t = String(v);
  // Longs numéros et zéros de tête : sans cela, Excel les abîme (3,2E+12).
  if (/^(0\d+|\d{12,})$/.test(t)) t = `="${t}"`;
  // Un texte qui ressemble à une formule ne doit pas être exécuté par Excel.
  else if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export function csv(pieces) {
  const lignes = [COLONNES.map(([titre]) => titre), ...pieces.map((p) => COLONNES.map(([, c]) => cellule(p[c])))];
  return '\uFEFF' + lignes.map((l) => l.join(';')).join('\r\n') + '\r\n';
}
