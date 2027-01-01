// Outils communs : écrans, messages, état en mémoire.
import * as db from './db.js';
import { indexer } from './recherche.js';

export const $ = (sel, dans = document) => dans.querySelector(sel);

// ---------- HTML sûr : tout texte inséré est échappé ----------
class Brut { constructor(t) { this.t = t; } }
export const brut = (t) => new Brut(t);
const echapper = (v) => {
  if (v instanceof Brut) return v.t;
  if (Array.isArray(v)) return v.map(echapper).join('');
  if (v === undefined || v === null || v === false) return '';
  return String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
};
export const html = (morceaux, ...valeurs) =>
  new Brut(morceaux.reduce((r, m, i) => r + echapper(valeurs[i - 1]) + m));
export const poser = (el, contenu) => { el.innerHTML = echapper(contenu); };

// ---------- Stock en mémoire (copie de lecture ; la base reste la référence) ----------
export const stock = new Map(); // id → { piece, index }
const comparer = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' }).compare;
let triee = null;

export async function chargerStock() {
  const pieces = await db.listerPieces();
  stock.clear();
  for (const p of pieces) stock.set(p.id, { piece: p, index: indexer(p) });
  triee = null;
}
export function retenir(piece) { stock.set(piece.id, { piece, index: indexer(piece) }); triee = null; }
export function oublier(id) { stock.delete(id); triee = null; }
export const elements = () => (triee ??= [...stock.values()].sort((a, b) =>
  comparer(a.piece.nom, b.piece.nom) || comparer(a.piece.etat, b.piece.etat)));
export const pieceDe = (id) => stock.get(id)?.piece;
export function piecesDuCode(code) {
  const c = code.trim();
  return elements().map((e) => e.piece).filter((p) => p.code === c || p.codeInterne === c.toUpperCase());
}

// ---------- Écrans ----------
// Chaque écran est une fonction (params, zone, signal). « signal » est interrompu quand on le quitte.
const ecrans = {};
export const ecran = (nom, dessiner) => { ecrans[nom] = dessiner; };
let quitter = new AbortController();
let hautAccueil = 0;
export let surAccueil = () => {};
export const definirAccueil = (f) => { surAccueil = f; };

function afficher() {
  const { vue = 'accueil', params = {} } = history.state ?? {};
  const accueil = $('#accueil'), ancienne = $('#vue');
  // Zone neuve à chaque écran : les actions de l'écran précédent disparaissent avec lui.
  const zone = ancienne.cloneNode(false);
  if (!accueil.hidden) hautAccueil = scrollY;
  quitter.abort();
  quitter = new AbortController();
  document.querySelectorAll('dialog').forEach((d) => d.close());
  zone.className = '';
  ancienne.replaceWith(zone);
  const chezMoi = vue === 'accueil' || !ecrans[vue];
  accueil.hidden = !chezMoi;
  zone.hidden = chezMoi;
  document.dispatchEvent(new Event('ecran'));
  if (chezMoi) { surAccueil(); scrollTo(0, hautAccueil); return; }
  scrollTo(0, 0);
  Promise.resolve(ecrans[vue](params, zone, quitter.signal)).catch(signaler);
}

export function aller(vue, params = {}, { remplacer = false } = {}) {
  const prof = (history.state?.prof ?? 0) + (remplacer ? 0 : 1);
  history[remplacer ? 'replaceState' : 'pushState']({ vue, params, prof }, '');
  afficher();
}
export const retour = () => history.back();
export function versAccueil() {
  const prof = history.state?.prof ?? 0;
  if (prof) history.go(-prof); else afficher();
}
export const redessiner = afficher;
export function demarrerEcrans() {
  history.scrollRestoration = 'manual';
  history.replaceState({ vue: 'accueil', prof: 0 }, '');
  addEventListener('popstate', afficher);
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-retour]')) retour(); });
  afficher();
}

export const entete = (titre) => html`<header class="entete">
  <button class="carre" data-retour aria-label="Retour">←</button><h1>${titre}</h1></header>`;

export const badge = (p) => p.etat === 'occasion' && html`<span class="badge">OCCASION</span>`;
export const enStock = (p) => p.quantite > 0;
// Une pièce à 0 n'affiche jamais « 0 », mais « Épuisée ».
export const lignePiece = (p, droite = enStock(p) ? html`<span class="qte">${p.quantite}</span>` : html`<span class="epuisee">Épuisée</span>`) => html`
  <li><button class="ligne" data-piece="${p.id}"><span><strong>${p.nom} ${badge(p)}</strong>
  <small>${[p.vehicules, p.reference, p.emplacement].filter(Boolean).join(' · ')}</small></span>${droite}</button></li>`;

export const surPiece = (el, action) => el.addEventListener('click', (e) => {
  const b = e.target.closest('[data-piece]');
  if (b) action(pieceDe(b.dataset.piece));
});

// ---------- Clavier ----------
// Repère le clavier du téléphone, qu'il recouvre la page (Chrome, Safari) ou qu'il la rétrécisse (autres).
export function surveillerClavier() {
  const vue = window.visualViewport;
  let largeur = 0, hauteurMax = 0;
  const mesurer = () => {
    if (innerWidth !== largeur) { largeur = innerWidth; hauteurMax = 0; } // rotation
    const visible = vue ? vue.height * vue.scale : innerHeight;
    hauteurMax = Math.max(hauteurMax, innerHeight, visible);
    const saisie = document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea');
    const ouvert = Boolean(saisie) && hauteurMax - visible > 150;
    document.documentElement.classList.toggle('clavier', ouvert);
    document.documentElement.style.setProperty('--clavier', `${ouvert ? Math.max(0, Math.round(innerHeight - visible)) : 0}px`);
  };
  mesurer();
  (vue ?? window).addEventListener('resize', mesurer);
  const plusTard = () => setTimeout(mesurer, 300);
  for (const evenement of ['focusin', 'focusout', 'ecran']) document.addEventListener(evenement, plusTard);
  // Toucher un bouton de la barre ne ferme pas le clavier : sinon la barre bougerait sous le doigt et l'appui se perdrait.
  document.addEventListener('mousedown', (e) => { if (e.target.closest?.('.clavier .bas button')) e.preventDefault(); });
}

// ---------- Messages ----------
let minuterie;
export function toast(texte, { annuler, rate = false } = {}) {
  $('#toast')?.remove();
  clearTimeout(minuterie);
  const t = document.createElement('div');
  t.id = 'toast';
  if (rate) t.className = 'rate';
  poser(t, html`<p>${texte}</p>${annuler && html`<button>Annuler</button><i></i>`}`);
  // Dans une boîte de dialogue ouverte, le message doit rester visible au-dessus.
  ($('dialog[open]') ?? document.body).append(t);
  $('#annonce-etat').textContent = texte;
  if (annuler) $('button', t).onclick = () => { t.remove(); clearTimeout(minuterie); annuler(); };
  minuterie = setTimeout(() => t.remove(), annuler ? 10000 : 5000);
}

export function signaler(e) {
  if (!(e instanceof db.ErreurStock)) console.error(e);
  toast(e instanceof db.ErreurStock ? e.message : 'Une erreur est survenue. Rien n’a été enregistré. Réessayez.', { rate: true });
}

/** Boîte de confirmation. Renvoie true seulement si l'utilisateur confirme. */
export function confirmer(titre, texte, oui, { danger = false } = {}) {
  return new Promise((ok) => {
    const d = document.createElement('dialog');
    poser(d, html`<h1>${titre}</h1><p>${texte}</p>
      <button class="large principal ${danger ? 'rouge' : 'sombre'}" value="oui">${oui}</button>
      <button class="large principal" value="non">Non, revenir</button>`);
    d.addEventListener('click', (e) => { if (e.target.value) d.close(e.target.value); });
    d.addEventListener('close', () => { d.remove(); ok(d.returnValue === 'oui'); });
    document.body.append(d);
    d.showModal();
  });
}

export async function copier(texte) {
  try { await navigator.clipboard.writeText(texte); } catch {
    const z = document.createElement('textarea');
    z.value = texte;
    ($('dialog[open]') ?? document.body).append(z);
    z.select();
    const ok = document.execCommand('copy');
    z.remove();
    if (!ok) return toast('La copie n’a pas marché. Appuyez longuement sur le texte pour le copier.', { rate: true });
  }
  toast('Texte copié');
}

/** Empêche un double appui : le bouton est bloqué tant que l'action n'est pas finie. */
export async function uneFois(bouton, action) {
  if (bouton.disabled) return;
  bouton.disabled = true;
  try { return await action(); } catch (e) { signaler(e); } finally { bouton.disabled = false; }
}

/** Gros compteur − [n] +. Renvoie une fonction qui lit la valeur (NaN si incorrecte). */
export function compteur(zone, { min, surChangement = () => {} }) {
  const champ = $('input', zone);
  const lire = () => (/^\d{1,5}$/.test(champ.value.trim()) && Number(champ.value) >= min ? Number(champ.value) : NaN);
  zone.addEventListener('click', (e) => {
    const pas = Number(e.target.closest('[data-pas]')?.dataset.pas);
    if (!pas) return;
    champ.value = Math.min(db.QUANTITE_MAX, Math.max(min, (Number(champ.value) || 0) + pas));
    surChangement(lire());
  });
  champ.addEventListener('focus', () => champ.select());
  champ.addEventListener('input', () => surChangement(lire()));
  surChangement(lire());
  return lire;
}
export const htmlCompteur = (valeur, libelle) => html`<div class="compteur">
  <button type="button" data-pas="-1" aria-label="Moins">−</button>
  <input inputmode="numeric" autocomplete="off" maxlength="5" aria-label="${libelle}" value="${valeur}">
  <button type="button" data-pas="1" aria-label="Plus">+</button></div>`;
