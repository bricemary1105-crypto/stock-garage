// Recherche écrite : sans accents, majuscules ni pluriels, et sans les mots inutiles.

const MOTS_INUTILES = new Set(`a ai as avez avons au aux avec besoin bonjour ce cela cet cette cherche chercher combien
d dans de des dispo disponible du elle elles en encore est et faut il ils j je l la le les ma me mes moi mon n ne nous on ont ou
par piece pieces pour qu que quel quelle quelles quels qui reste s se si stock sur svp t te toi trouve tu un une veux voir
voiture voitures vous y`.split(/\s+/));
const ROMAINS = { ii: '2', iii: '3', iv: '4', vi: '6', vii: '7' };

const plat = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/œ/g, 'oe').replace(/æ/g, 'ae');
const singulier = (m) => (m.length >= 4 && /^[a-z]+[sx]$/.test(m) ? m.slice(0, -1) : m);
const decouper = (t) => plat(t).match(/[a-z0-9]+/g) ?? [];
const mot = (m) => ROMAINS[m] ?? singulier(m);

/** Mots utiles d'une question. */
export const motsUtiles = (question) => decouper(question).filter((m) => !MOTS_INUTILES.has(m)).map(mot);

/** Même nom, sans tenir compte des accents, majuscules et pluriels. */
export const memeNom = (a, b) => decouper(a).map(mot).join(' ') === decouper(b).map(mot).join(' ');

/** Prépare une pièce une seule fois, pour chercher vite ensuite. */
export function indexer(piece) {
  const champs = [piece.nom, piece.reference, piece.vehicules, piece.fournisseur, piece.emplacement, piece.code, piece.codeInterne];
  const mots = new Set();
  for (const c of champs) {
    for (const m of decouper(c)) {
      mots.add(mot(m));
      // « Clio4 » se trouve aussi avec « clio 4 ».
      if (/[a-z]\d|\d[a-z]/.test(m)) for (const bout of m.match(/[a-z]+|\d+/g)) mots.add(mot(bout));
    }
  }
  return { mots: [...mots], colles: champs.map((c) => decouper(c).join('')).filter(Boolean) };
}

function contient(index, m) {
  // Un petit nombre doit être exact : « Clio 4 » ne doit pas trouver « 407 ».
  if (/^\d{1,2}$/.test(m)) return index.mots.includes(m);
  if (index.mots.some((x) => x.startsWith(m) || (m.length >= 3 && x.includes(m)))) return true;
  return m.length >= 3 && /\d/.test(m) && index.colles.some((c) => c.includes(m));
}

/** elements : [{ piece, index }]. Garde ceux qui contiennent tous les mots utiles. */
export function chercher(elements, question) {
  const mots = motsUtiles(question);
  if (!mots.length) return elements;
  // Référence tapée avec des espaces : « 77 01 207 484 ».
  const colle = decouper(question).join('');
  return elements.filter(({ index }) => mots.every((m) => contient(index, m))
    || (colle.length >= 5 && /\d{3}/.test(colle) && index.colles.some((c) => c.includes(colle))));
}

// Une seule lettre fausse, en trop ou oubliée.
function presque(a, b) {
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/** Pièces ressemblantes, pour éviter les doublons : au moins la moitié des mots en commun. */
export function ressemblantes(elements, nom, max = 6) {
  const mots = motsUtiles(nom);
  if (!mots.length || mots.join('').length < 2) return [];
  return elements
    .map((e) => ({ e, n: mots.filter((m) => contient(e.index, m) || e.index.mots.some((x) => presque(m, x))).length }))
    .filter(({ n }) => n * 2 >= mots.length && n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map(({ e }) => e);
}
