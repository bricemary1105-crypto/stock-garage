// SEUL module qui touche aux données (IndexedDB).
// Pour ajouter une synchronisation plus tard, c'est ici, et nulle part ailleurs.

const NOM_BASE = 'stock-garage';
const VERSION_BASE = 1; // Pour changer la structure : augmenter, et AJOUTER une étape dans onupgradeneeded.
export const VERSION_SAUVEGARDE = 1;
export const QUANTITE_MAX = 99999;
const CHAMPS_TEXTE = ['code', 'reference', 'vehicules', 'fournisseur', 'emplacement'];
const CHAMPS_PRIX = ['prixAchat', 'prixVente'];
const TYPES = ['ajout', 'retrait', 'correction', 'inventaire', 'annulation', 'suppression'];

/** Erreur à montrer telle quelle à l'utilisateur. */
export class ErreurStock extends Error {}

let connexion = null;

function ouvrir() {
  connexion ??= new Promise((ok, ko) => {
    const r = indexedDB.open(NOM_BASE, VERSION_BASE);
    r.onupgradeneeded = (e) => {
      const db = r.result;
      if (e.oldVersion < 1) {
        const p = db.createObjectStore('pieces', { keyPath: 'id' });
        // Une pièce sans code n'a pas la propriété « code » : elle est alors absente de l'index.
        p.createIndex('codeEtat', ['code', 'etat'], { unique: true });
        p.createIndex('codeInterne', 'codeInterne', { unique: true });
        const m = db.createObjectStore('mouvements', { keyPath: 'id' });
        m.createIndex('date', 'date');
        m.createIndex('pieceId', 'pieceId');
        db.createObjectStore('comptages', { keyPath: 'pieceId' });
        db.createObjectStore('meta', { keyPath: 'cle' });
      }
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => { db.close(); connexion = null; };
      db.onclose = () => { connexion = null; };
      ok(db);
    };
    r.onerror = () => { connexion = null; ko(r.error); };
  });
  return connexion;
}

const req = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });

// Tout ce que fait « action » réussit en entier, ou rien n'est écrit.
async function transaction(magasins, mode, action) {
  for (let essai = 0; ; essai++) {
    try {
      const db = await ouvrir();
      return await new Promise((ok, ko) => {
        const t = db.transaction(magasins, mode, { durability: 'strict' });
        let resultat, erreur;
        t.oncomplete = () => ok(resultat);
        t.onabort = () => ko(erreur || t.error || new Error('Écriture interrompue'));
        action((nom) => t.objectStore(nom)).then(
          (r) => { resultat = r; },
          (e) => { erreur = e; try { t.abort(); } catch { /* déjà interrompue */ } },
        );
      });
    } catch (e) {
      // iOS coupe parfois la base en arrière-plan : on rouvre une fois.
      // Sans risque de doublon, car chaque opération porte un identifiant unique.
      if (essai === 0 && ['InvalidStateError', 'UnknownError'].includes(e?.name)) { connexion = null; continue; }
      if (e?.name === 'QuotaExceededError') throw new ErreurStock('Téléphone plein : rien n’a été enregistré. Libérez de la place.');
      throw e;
    }
  }
}

const lireMeta = async (s, cle) => (await req(s('meta').get(cle)))?.valeur;
const ecrireMeta = (s, cle, valeur) => req(s('meta').put({ cle, valeur }));

// ---------- Contrôle des champs ----------

function entier(v, min, libelle) {
  if (!Number.isInteger(v) || v < min || v > QUANTITE_MAX) {
    throw new ErreurStock(`${libelle} : entrez un nombre entier entre ${min} et ${QUANTITE_MAX}.`);
  }
  return v;
}

function nettoyer(brut) {
  const p = { nom: String(brut.nom ?? '').trim().slice(0, 200), etat: brut.etat ?? 'neuf' };
  if (!p.nom) throw new ErreurStock('Le nom est obligatoire.');
  if (!['neuf', 'occasion'].includes(p.etat)) throw new ErreurStock('État inconnu.');
  for (const c of CHAMPS_TEXTE) {
    const v = String(brut[c] ?? '').trim().slice(0, 500);
    if (v) p[c] = v;
  }
  for (const c of CHAMPS_PRIX) {
    const v = brut[c];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new ErreurStock('Prix incorrect. Exemple : 24,90');
    p[c] = Math.round(v * 100) / 100;
  }
  return p;
}

async function refuserCodeDejaPris(s, p) {
  if (!p.code) return;
  const autre = await req(s('pieces').index('codeEtat').get([p.code, p.etat]));
  if (autre && autre.id !== p.id) throw new ErreurStock(`Ce code est déjà utilisé par « ${autre.nom} » (${autre.etat}).`);
}

// ---------- Écriture commune ----------

function mouvement(piece, type, avant, apres, opId, extra) {
  return {
    id: opId, date: new Date().toISOString(), pieceId: piece.id, nom: piece.nom, etat: piece.etat,
    type, delta: apres - avant, avant, apres, ...extra,
  };
}

// Si un inventaire est en cours et que la pièce est déjà comptée, le comptage suit les
// ajouts et retraits : l'écart affiché reste juste.
async function suivreComptage(s, pieceId, calcul) {
  const c = await req(s('comptages').get(pieceId));
  if (c) await req(s('comptages').put({ ...c, compte: Math.max(0, calcul(c.compte)) }));
}

const STOCK = ['pieces', 'mouvements', 'comptages', 'meta'];

// ---------- Pièces ----------

export const listerPieces = () => transaction(['pieces'], 'readonly', (s) => req(s('pieces').getAll()));

export function creerPiece(brut, opId) {
  const propre = nettoyer(brut);
  const quantite = entier(brut.quantite, 0, 'Quantité');
  return transaction(STOCK, 'readwrite', async (s) => {
    const deja = await req(s('mouvements').get(opId));
    if (deja) return { piece: await req(s('pieces').get(deja.pieceId)), mouvement: deja };
    const numero = ((await lireMeta(s, 'compteurCode')) ?? 0) + 1;
    await ecrireMeta(s, 'compteurCode', numero);
    const piece = {
      ...propre, id: crypto.randomUUID(), quantite,
      codeInterne: `SG-${String(numero).padStart(6, '0')}`, creeLe: new Date().toISOString(),
    };
    await refuserCodeDejaPris(s, piece);
    const m = mouvement(piece, 'ajout', 0, quantite, opId, { creation: true });
    await req(s('pieces').add(piece));
    await req(s('mouvements').add(m));
    return { piece, mouvement: m };
  });
}

/** Ajoute (delta > 0) ou retire (delta < 0). Le même opId n'est jamais compté deux fois. */
export function bougerStock(pieceId, delta, opId) {
  entier(Math.abs(delta), 1, 'Quantité');
  return transaction(STOCK, 'readwrite', async (s) => {
    const piece = await req(s('pieces').get(pieceId));
    if (!piece) throw new ErreurStock('Cette pièce n’existe plus.');
    const deja = await req(s('mouvements').get(opId));
    if (deja) return { piece, mouvement: deja };
    const avant = piece.quantite, apres = avant + delta;
    if (apres < 0) throw new ErreurStock(messageInsuffisant(avant));
    if (apres > QUANTITE_MAX) throw new ErreurStock(`Le stock ne peut pas dépasser ${QUANTITE_MAX}.`);
    piece.quantite = apres;
    const m = mouvement(piece, delta > 0 ? 'ajout' : 'retrait', avant, apres, opId);
    await req(s('pieces').put(piece));
    await req(s('mouvements').add(m));
    await suivreComptage(s, pieceId, (c) => c + delta);
    return { piece, mouvement: m };
  });
}

export const messageInsuffisant = (stock) =>
  stock === 0 ? 'Stock insuffisant : il n’en reste plus.' : `Stock insuffisant : il en reste seulement ${stock}.`;

/** Annule un ajout ou un retrait. Renvoie la pièce, ou null si sa création est annulée. */
export function annulerMouvement(mouvementId) {
  return transaction(STOCK, 'readwrite', async (s) => {
    const m = await req(s('mouvements').get(mouvementId));
    if (!m) throw new ErreurStock('Cette opération n’existe plus.');
    const piece = await req(s('pieces').get(m.pieceId));
    if (m.annule) return { pieceId: m.pieceId, piece: piece ?? null };
    if (!piece) throw new ErreurStock('Annulation impossible : la pièce a été supprimée.');
    const avant = piece.quantite, apres = avant - m.delta;
    if (apres < 0) throw new ErreurStock('Annulation impossible : ces pièces sont déjà sorties du stock.');
    piece.quantite = apres;
    await req(s('mouvements').put({ ...m, annule: true }));
    await req(s('mouvements').add(mouvement(piece, 'annulation', avant, apres, crypto.randomUUID())));
    const nombre = await req(s('mouvements').index('pieceId').count(piece.id));
    if (m.creation && nombre === 2) {
      await req(s('pieces').delete(piece.id));
      await req(s('comptages').delete(piece.id));
      return { pieceId: piece.id, piece: null };
    }
    await req(s('pieces').put(piece));
    await suivreComptage(s, piece.id, (c) => c - m.delta);
    return { pieceId: piece.id, piece };
  });
}

/** Modifie la fiche. « quantite » n'est à donner que si l'utilisateur l'a changée. */
export function modifierPiece(id, brut, quantite, opId) {
  const propre = nettoyer(brut);
  if (quantite !== undefined) entier(quantite, 0, 'Quantité');
  return transaction(STOCK, 'readwrite', async (s) => {
    const ancienne = await req(s('pieces').get(id));
    if (!ancienne) throw new ErreurStock('Cette pièce n’existe plus.');
    const avant = ancienne.quantite, apres = quantite ?? avant;
    const { codeInterne, creeLe } = ancienne;
    const piece = { ...propre, id, codeInterne, creeLe, quantite: apres };
    await refuserCodeDejaPris(s, piece);
    await req(s('pieces').put(piece));
    if (apres !== avant && !(await req(s('mouvements').get(opId)))) {
      await req(s('mouvements').add(mouvement(piece, 'correction', avant, apres, opId)));
      await suivreComptage(s, id, () => apres);
    }
    return piece;
  });
}

export function associerCode(id, code) {
  return transaction(['pieces'], 'readwrite', async (s) => {
    const piece = await req(s('pieces').get(id));
    if (!piece) throw new ErreurStock('Cette pièce n’existe plus.');
    piece.code = String(code).trim();
    if (!piece.code) throw new ErreurStock('Code vide.');
    await refuserCodeDejaPris(s, piece);
    await req(s('pieces').put(piece));
    return piece;
  });
}

export function supprimerPiece(id) {
  return transaction(STOCK, 'readwrite', async (s) => {
    const piece = await req(s('pieces').get(id));
    if (!piece) return;
    await req(s('pieces').delete(id));
    await req(s('comptages').delete(id));
    await req(s('mouvements').add(mouvement(piece, 'suppression', piece.quantite, 0, crypto.randomUUID())));
  });
}

// ---------- Historique ----------

/** Du plus récent au plus ancien. */
export function lireHistorique(debut, nombre) {
  return transaction(['mouvements'], 'readonly', (s) => new Promise((ok, ko) => {
    const liste = [];
    let saute = debut === 0;
    const r = s('mouvements').index('date').openCursor(null, 'prev');
    r.onerror = () => ko(r.error);
    r.onsuccess = () => {
      const c = r.result;
      if (!c || liste.length === nombre) return ok(liste);
      if (!saute) { saute = true; c.advance(debut); return; }
      liste.push(c.value);
      c.continue();
    };
  }));
}

// ---------- Inventaire ----------

export const lireInventaire = () => transaction(['meta', 'comptages'], 'readonly', async (s) => {
  const debut = await lireMeta(s, 'inventaire');
  return debut ? { debut, comptages: await req(s('comptages').getAll()) } : null;
});

export const demarrerInventaire = () => transaction(['meta', 'comptages'], 'readwrite', async (s) => {
  if (await lireMeta(s, 'inventaire')) return;
  await req(s('comptages').clear());
  await ecrireMeta(s, 'inventaire', new Date().toISOString());
});

export function compterPiece(pieceId, compte) {
  entier(compte, 0, 'Quantité comptée');
  return transaction(['pieces', 'meta', 'comptages'], 'readwrite', async (s) => {
    if (!(await lireMeta(s, 'inventaire'))) throw new ErreurStock('Aucun inventaire en cours.');
    if (!(await req(s('pieces').get(pieceId)))) throw new ErreurStock('Cette pièce n’existe plus.');
    await req(s('comptages').put({ pieceId, compte, date: new Date().toISOString() }));
  });
}

export const abandonnerInventaire = () => transaction(['meta', 'comptages'], 'readwrite', async (s) => {
  await req(s('comptages').clear());
  await req(s('meta').delete('inventaire'));
});

/** Corrige tous les écarts d'un coup. Les pièces non comptées ne changent pas. */
export const validerInventaire = () => transaction(STOCK, 'readwrite', async (s) => {
  if (!(await lireMeta(s, 'inventaire'))) return 0;
  let corrections = 0;
  for (const c of await req(s('comptages').getAll())) {
    const piece = await req(s('pieces').get(c.pieceId));
    if (!piece || piece.quantite === c.compte) continue;
    const avant = piece.quantite;
    piece.quantite = c.compte;
    await req(s('pieces').put(piece));
    await req(s('mouvements').add(mouvement(piece, 'inventaire', avant, c.compte, crypto.randomUUID())));
    corrections++;
  }
  await req(s('comptages').clear());
  await req(s('meta').delete('inventaire'));
  return corrections;
});

// ---------- Sauvegarde ----------

const photographier = async (s) => ({
  format: 'stock-garage', version: VERSION_SAUVEGARDE, date: new Date().toISOString(),
  compteurCode: (await lireMeta(s, 'compteurCode')) ?? 0,
  inventaire: (await lireMeta(s, 'inventaire')) ?? null,
  pieces: await req(s('pieces').getAll()),
  mouvements: await req(s('mouvements').getAll()),
  comptages: await req(s('comptages').getAll()),
});

export const exporter = () => transaction(STOCK, 'readonly', photographier);

export const noterSauvegarde = (date) => transaction(['meta'], 'readwrite', (s) => ecrireMeta(s, 'derniereSauvegarde', date));

export const infosSauvegarde = () => transaction(['meta'], 'readonly', async (s) => ({
  derniere: await lireMeta(s, 'derniereSauvegarde'),
  copie: (await lireMeta(s, 'copieAvantImport'))?.date,
}));

/** Contrôle un fichier AVANT toute écriture. Lève une ErreurStock s'il est invalide. */
export function verifierSauvegarde(brut) {
  const refus = (raison) => { throw new ErreurStock(`Fichier refusé : ${raison}. Votre stock n’a pas changé.`); };
  if (brut?.format !== 'stock-garage' || !Array.isArray(brut.pieces) || !Array.isArray(brut.mouvements)) {
    refus('ce n’est pas une sauvegarde de cette appli');
  }
  if (brut.version !== VERSION_SAUVEGARDE) refus('il vient d’une autre version de l’appli');
  const dateOk = (d) => typeof d === 'string' && !Number.isNaN(Date.parse(d));
  if (!dateOk(brut.date)) refus('la date est illisible');

  const ids = new Set(), internes = new Set(), codes = new Set();
  let compteur = Number.isInteger(brut.compteurCode) ? brut.compteurCode : 0;
  const pieces = brut.pieces.map((b, i) => {
    let p;
    try { p = { ...nettoyer(b ?? {}), quantite: entier(b.quantite, 0, 'Quantité') }; }
    catch { refus(`la pièce n° ${i + 1} est incorrecte`); }
    if (typeof b.id !== 'string' || !b.id || ids.has(b.id)) refus(`la pièce « ${p.nom} » a un identifiant incorrect`);
    if (typeof b.codeInterne !== 'string' || !b.codeInterne || internes.has(b.codeInterne)) refus(`la pièce « ${p.nom} » a un code interne incorrect`);
    const cle = p.code && JSON.stringify([p.code, p.etat]);
    if (cle && codes.has(cle)) refus(`le code ${p.code} est en double`);
    ids.add(b.id); internes.add(b.codeInterne); if (cle) codes.add(cle);
    compteur = Math.max(compteur, Number(/^SG-(\d+)$/.exec(b.codeInterne)?.[1] ?? 0));
    return { ...p, id: b.id, codeInterne: b.codeInterne, creeLe: dateOk(b.creeLe) ? b.creeLe : brut.date };
  });

  const idsMouvements = new Set();
  const mouvements = brut.mouvements.map((m) => {
    if (typeof m?.id !== 'string' || idsMouvements.has(m.id) || !dateOk(m.date) || !TYPES.includes(m.type)
      || ![m.delta, m.avant, m.apres].every(Number.isInteger)) refus('l’historique est abîmé');
    idsMouvements.add(m.id);
    return {
      id: m.id, date: m.date, pieceId: String(m.pieceId), nom: String(m.nom), etat: String(m.etat), type: m.type,
      delta: m.delta, avant: m.avant, apres: m.apres,
      ...(m.creation && { creation: true }), ...(m.annule && { annule: true }),
    };
  });

  const inventaire = dateOk(brut.inventaire) ? brut.inventaire : null;
  const comptages = !inventaire || !Array.isArray(brut.comptages) ? [] : brut.comptages
    .filter((c) => ids.has(c?.pieceId) && Number.isInteger(c.compte) && c.compte >= 0 && c.compte <= QUANTITE_MAX)
    .map((c) => ({ pieceId: c.pieceId, compte: c.compte, date: dateOk(c.date) ? c.date : brut.date }));
  return { date: brut.date, compteurCode: compteur, inventaire, pieces, mouvements, comptages };
}

async function remplacer(s, d) {
  // Copie de l'ancien stock d'abord, dans la même transaction.
  await ecrireMeta(s, 'copieAvantImport', await photographier(s));
  for (const nom of ['pieces', 'mouvements', 'comptages']) {
    await req(s(nom).clear());
    await Promise.all(d[nom].map((x) => req(s(nom).add(x))));
  }
  await ecrireMeta(s, 'compteurCode', d.compteurCode);
  if (d.inventaire) await ecrireMeta(s, 'inventaire', d.inventaire);
  else await req(s('meta').delete('inventaire'));
}

/** Remplace tout le stock par une sauvegarde contrôlée. */
export function importer(brut) {
  const d = verifierSauvegarde(brut);
  return transaction(STOCK, 'readwrite', async (s) => {
    await remplacer(s, d);
    await ecrireMeta(s, 'derniereSauvegarde', d.date);
  });
}

/** Remet le stock d'avant le dernier import (et inversement si on recommence). */
export const revenirAvantImport = () => transaction(STOCK, 'readwrite', async (s) => {
  const copie = await lireMeta(s, 'copieAvantImport');
  if (!copie) throw new ErreurStock('Aucune copie disponible.');
  await remplacer(s, verifierSauvegarde(copie));
  await req(s('meta').delete('derniereSauvegarde')); // le rappel de sauvegarde redevient prudent
});

/** Demande au navigateur de ne jamais effacer les données tout seul. */
export async function protegerStockage() {
  try { return (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false; }
  catch { return false; }
}
