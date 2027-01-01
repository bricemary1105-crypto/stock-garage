// Accueil, ajouter, retirer et fiche d'une pièce.
import * as db from './db.js';
import { chercher, memeNom, ressemblantes, motsUtiles } from './recherche.js';
import { annonce, lirePrix, nombreFr, prix } from './textes.js';
import { allumerLampe, lampePossible, messageCamera, scanner } from './scan.js';
import {
  $, aller, badge, chargerStock, compteur, confirmer, copier, definirAccueil, demarrerEcrans, ecran, elements, enStock, entete,
  html, htmlCompteur, lignePiece, oublier, pieceDe, piecesDuCode, poser, redessiner, retenir, retour, signaler, surPiece, surveillerClavier, toast,
  uneFois, versAccueil,
} from './base.js';
import { bandeauSauvegarde } from './menu.js';

const stockChange = () => document.dispatchEvent(new Event('stock'));
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const nomComplet = (p) => p.nom + (p.etat === 'occasion' ? ' (occasion)' : '');

// ---------- Confirmation avec Annuler pendant 10 secondes ----------
function confirmerMouvement({ piece, mouvement: m }) {
  const quoi = m.type === 'retrait' ? 'Retiré' : 'Ajouté';
  toast(`✓ ${quoi} : ${Math.abs(m.delta)} × ${nomComplet(piece)}. ${enStock(piece) ? `Stock : ${piece.quantite}` : 'Pièce épuisée'}`, {
    annuler: async () => {
      try {
        const r = await db.annulerMouvement(m.id);
        if (r.piece) retenir(r.piece); else oublier(r.pieceId);
        stockChange();
        toast(r.piece ? `Annulé. Stock de ${nomComplet(r.piece)} : ${r.piece.quantite}` : 'Annulé. La pièce n’a pas été créée.');
      } catch (e) { signaler(e); }
    },
  });
}

// ---------- Accueil ----------
// La liste se dessine par morceaux : l'écran s'ouvre vite, même avec 1000 pièces.
const MORCEAU = 60;
let trouves = [], affichees = MORCEAU;

// Rien en stock pour cette recherche : épuisée, ou inconnue ?
const reponseVide = (resultats) => (resultats.length
  ? html`<strong>Non, plus en stock</strong><br><small class="discret">${resultats.slice(0, 3).map((e) => nomComplet(e.piece)).join(', ')}${resultats.length > 3 && '…'}</small>`
  : 'Aucune pièce trouvée. Essayez avec moins de mots.');

function dessinerListe() {
  if ($('#accueil').hidden) return;
  const question = $('#recherche').value;
  const tous = elements(), resultats = chercher(tous, question);
  const nombre = tous.filter((e) => enStock(e.piece)).length;
  trouves = resultats.filter((e) => enStock(e.piece));
  let resume = nombre ? pluriel(nombre, 'pièce') : '';
  if (motsUtiles(question).length) resume = trouves.length ? pluriel(trouves.length, 'résultat') : '';
  $('#resume').textContent = resume;
  poser($('#liste'), trouves.length ? trouves.slice(0, affichees).map((e) => lignePiece(e.piece)) : html`<li class="vide">${
    !tous.length ? 'Aucune pièce pour l’instant. Touchez AJOUTER pour commencer.'
      : !motsUtiles(question).length ? 'Plus aucune pièce en stock. Les anciennes sont dans Menu, Pièces épuisées.'
        : reponseVide(resultats)}</li>`);
}
definirAccueil(() => { dessinerListe(); bandeauSauvegarde($('#bandeaux')).catch(console.error); });
document.addEventListener('stock', dessinerListe);
const observateur = new IntersectionObserver((entrees) => {
  if (!entrees.at(-1).isIntersecting || affichees >= trouves.length) return;
  const suite = document.createElement('template');
  poser(suite, trouves.slice(affichees, affichees + MORCEAU).map((x) => lignePiece(x.piece)));
  affichees += MORCEAU;
  $('#liste').append(suite.content);
  surveillerFin(); // se redéclenche si la fin est toujours proche
}, { rootMargin: '1500px' });
function surveillerFin() { observateur.unobserve($('#fin-liste')); observateur.observe($('#fin-liste')); }
surveillerFin();

$('#btn-ajouter').onclick = () => aller('scan', { but: 'ajouter' });
$('#btn-retirer').onclick = () => aller('scan', { but: 'retirer' });
$('#btn-menu').onclick = () => aller('menu');
$('#recherche').oninput = () => { affichees = MORCEAU; dessinerListe(); };
$('#recherche').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
surPiece($('#liste'), (p) => aller('fiche', { id: p.id }));

// ---------- Scan ----------
const TITRES = { ajouter: 'Ajouter', retirer: 'Retirer', compter: 'Inventaire', associer: 'Associer un code' };

// La lampe s'allume à chaque scan. Si on l'éteint, elle reste éteinte jusqu'à la fermeture de l'appli.
let lampeVoulue = true;

ecran('scan', async ({ but, id }, zone, signal) => {
  zone.className = 'scan';
  poser(zone, html`<video muted playsinline autoplay></video>${entete(TITRES[but])}
    <div class="viseur"><div></div></div>
    <p class="message" role="status">Visez le code-barres</p>
    <button class="large" data-lampe hidden>Allumer la lampe</button>
    ${but !== 'associer' && html`<div class="bas"><button class="sans-code">Sans code</button></div>`}`);
  if (but !== 'associer') $('.sans-code', zone).onclick = () => aller('sanscode', { but }, { remplacer: true });
  try {
    const piste = await scanner($('video', zone), signal, (code) => traiterCode(code, but, id));
    if (!piste || signal.aborted) return;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && (piste.readyState === 'ended' || piste.muted)) redessiner();
    }, { signal });
    if (!(await lampePossible(piste, signal))) return;
    const b = $('[data-lampe]', zone);
    const regler = async (allumee) => {
      const ok = await allumerLampe(piste, allumee);
      b.textContent = ok && allumee ? 'Éteindre la lampe' : 'Allumer la lampe';
      b.hidden = false;
      return ok;
    };
    b.onclick = () => uneFois(b, async () => {
      lampeVoulue = b.textContent === 'Allumer la lampe';
      if (!(await regler(lampeVoulue))) toast('La lampe ne répond pas sur ce téléphone.', { rate: true });
    });
    await regler(lampeVoulue);
  } catch (e) {
    if (!signal.aborted) $('.message', zone).textContent = messageCamera(e);
  }
});

const suite = (but, id) => (but === 'compter' ? aller('compter', { id }) : aller('quantite', { id, sens: but }));

function traiterCode(code, but, id) {
  if (but === 'associer') return associer(id, code);
  const pieces = piecesDuCode(code);
  if (pieces.length === 1) suite(but, pieces[0].id);
  else if (pieces.length) aller('choix', { but, code });
  else if (but === 'ajouter') aller('formulaire', { code });
  else aller('inconnu', { but, code });
}

ecran('choix', ({ but, code }, zone) => {
  poser(zone, html`${entete('Neuf ou occasion ?')}<p>${piecesDuCode(code)[0]?.nom}</p>
    ${piecesDuCode(code).map((p) => html`<button class="large geant" data-piece="${p.id}">
      ${p.etat === 'neuf' ? 'NEUF' : 'OCCASION'}<small class="discret">${enStock(p) ? `En stock : ${p.quantite}` : 'Épuisée'}</small></button>`)}`);
  surPiece(zone, (p) => suite(but, p.id));
});

ecran('inconnu', ({ but, code }, zone) => {
  poser(zone, html`${entete('Code inconnu')}
    <div class="carte"><p>Le code <strong>${code}</strong> ne correspond à aucune pièce.</p></div>
    <button class="large principal sombre" data-rescan>Scanner à nouveau</button>
    <button class="large principal" data-nom>Chercher par le nom</button>`);
  $('[data-rescan]', zone).onclick = retour;
  $('[data-nom]', zone).onclick = () => aller('sanscode', { but }, { remplacer: true });
});

async function associer(id, code) {
  const p = pieceDe(id);
  if (!p) return versAccueil();
  if (p.code && p.code !== code
    && !(await confirmer('Remplacer le code ?', `« ${p.nom} » a déjà le code ${p.code}.\nNouveau code : ${code}`, 'Remplacer'))) return retour();
  try {
    retenir(await db.associerCode(id, code));
    toast('✓ Code associé');
  } catch (e) { signaler(e); }
  retour();
}

// ---------- Sans code : on tape le nom ----------
ecran('sanscode', ({ but, code }, zone, signal) => {
  const creer = but === 'ajouter';
  poser(zone, html`${entete(but === 'associer' ? 'Associer à quelle pièce ?' : `${TITRES[but]} sans code`)}
    <input type="search" aria-label="Nom de la pièce" placeholder="Nom de la pièce" autocomplete="off" autocorrect="off" spellcheck="false">
    ${creer && html`<div class="bas" hidden><button data-nouvelle></button><button class="vert" data-reprendre hidden></button></div>`}
    <p class="discret" role="status"></p><ul class="liste"></ul>`);
  const champ = $('input', zone), nouvelle = $('[data-nouvelle]', zone), reprendre = $('[data-reprendre]', zone);
  let ancienne; // pièce épuisée qui porte exactement ce nom
  const dessiner = () => {
    const nom = champ.value.trim();
    const tous = elements();
    const resultats = creer && nom ? ressemblantes(tous, nom) : chercher(tous, nom);
    // Une pièce épuisée n'apparaît que si elle peut servir : pour la remettre en stock ou lui lier un code.
    const avecEpuisees = but === 'associer' || (but === 'compter' && motsUtiles(nom).length) || (creer && nom);
    const liste = avecEpuisees ? resultats : resultats.filter((e) => enStock(e.piece));
    if (creer) {
      const memes = nom ? tous.filter((e) => memeNom(e.piece.nom, nom)) : [];
      ancienne = memes.length === 1 && !enStock(memes[0].piece) ? memes[0].piece : null;
      $('.bas', zone).hidden = !nom;
      reprendre.hidden = !ancienne;
      nouvelle.className = ancienne ? '' : 'vert';
      nouvelle.textContent = ancienne ? 'Nouvelle pièce' : `Nouvelle pièce : ${nom}`;
      reprendre.textContent = 'Reprendre';
    }
    $('[role=status]', zone).textContent = creer && nom && liste.length ? 'Déjà connue ? Touchez la pièce :'
      : liste.length || creer ? '' : resultats.length && nom ? `Non, plus en stock : ${resultats.slice(0, 3).map((e) => nomComplet(e.piece)).join(', ')}` : 'Aucune pièce trouvée.';
    poser($('.liste', zone), liste.slice(0, 60).map((e) => lignePiece(e.piece)));
  };
  champ.oninput = dessiner;
  document.addEventListener('stock', dessiner, { signal });
  if (creer) {
    nouvelle.onclick = () => aller('formulaire', { nom: champ.value.trim() });
    reprendre.onclick = () => suite(but, ancienne.id);
  }
  surPiece(zone, async (p) => {
    if (but !== 'associer') return suite(but, p.id);
    if (p.code && !(await confirmer('Remplacer le code ?', `« ${p.nom} » a déjà le code ${p.code}.\nNouveau code : ${code}`, 'Remplacer'))) return;
    try {
      retenir(await db.associerCode(p.id, code));
      aller('quantite', { id: p.id, sens: 'ajouter' });
    } catch (e) { signaler(e); }
  });
  dessiner();
  champ.focus();
});

// ---------- Quantité, puis valider ----------
ecran('quantite', ({ id, sens }, zone, signal) => {
  const p = pieceDe(id);
  if (!p) return versAccueil();
  const retrait = sens === 'retirer';
  const autreEtat = p.etat === 'neuf' ? 'occasion' : 'neuf';
  const jumelle = !p.code || piecesDuCode(p.code).length > 1;
  poser(zone, html`${entete(retrait ? 'Retirer' : 'Ajouter')}
    <div class="carte"><h1>${p.nom} ${badge(p)}</h1>
      <p class="discret">${[p.vehicules, p.reference, p.emplacement].filter(Boolean).join(' · ')}</p>
      <p>En stock : <strong data-stock></strong></p></div>
    ${htmlCompteur(1, 'Quantité')}
    <p class="erreur" role="alert"></p>
    <div class="bas"><button class="${retrait ? 'rouge' : 'vert'}" data-valider></button></div>
    ${!retrait && (p.code ? !jumelle : true) && html`<button class="large" data-autre>Ajouter en ${autreEtat} (stock séparé)</button>`}`);
  const bouton = $('[data-valider]', zone);
  const opId = crypto.randomUUID(); // un écran = une seule opération possible
  const verifier = (n) => {
    const stock = pieceDe(id)?.quantite ?? 0;
    $('[data-stock]', zone).textContent = stock || 'épuisée';
    const erreur = Number.isNaN(n) ? 'Entrez une quantité d’au moins 1.'
      : retrait && n > stock ? db.messageInsuffisant(stock) : '';
    $('.erreur', zone).textContent = erreur;
    bouton.disabled = Boolean(erreur);
    bouton.textContent = `${retrait ? 'RETIRER' : 'AJOUTER'}${Number.isNaN(n) ? '' : ` ${n}`}`;
  };
  const lire = compteur($('.compteur', zone), { min: 1, surChangement: verifier });
  document.addEventListener('stock', () => verifier(lire()), { signal });
  let fait = false;
  bouton.onclick = async () => {
    const n = lire();
    if (fait || Number.isNaN(n)) return;
    fait = true;
    try {
      const r = await db.bougerStock(id, retrait ? -n : n, opId);
      retenir(r.piece);
      confirmerMouvement(r);
      versAccueil();
    } catch (e) { fait = false; signaler(e); }
  };
  const autre = $('[data-autre]', zone);
  if (autre) autre.onclick = () => aller('formulaire', { modele: id, etat: autreEtat });
});

// ---------- Formulaire : nouvelle pièce ou modification ----------
const champ = (nom, libelle, valeur, extra) => html`<label class="champ">${libelle}
  <input name="${nom}" value="${valeur}" maxlength="${nom === 'nom' ? 200 : 500}" autocomplete="off" ${extra}></label>`;

ecran('formulaire', ({ id, code, nom, modele, etat }, zone) => {
  const existante = id && pieceDe(id);
  if (id && !existante) return versAccueil();
  const base = existante || { ...(modele && pieceDe(modele)), ...(code && { code }), ...(nom && { nom }) };
  const etatInitial = etat ?? base.etat ?? 'neuf';
  const decimal = html`inputmode="decimal"`;
  poser(zone, html`${entete(existante ? 'Modifier la pièce' : 'Nouvelle pièce')}
    ${code && html`<div class="carte"><p>Nouveau code : <strong>${code}</strong></p>
      ${elements().length > 0 && html`<button type="button" class="large" data-associer>C’est une pièce déjà connue</button>`}</div>`}
    <form novalidate>
      ${champ('nom', 'Nom', base.nom)}
      <div data-doublons></div>
      <fieldset><legend>État</legend><div class="choix">
        ${['neuf', 'occasion'].map((e) => html`<label><input type="radio" name="etat" value="${e}" ${e === etatInitial && html`checked`}><span>${e === 'neuf' ? 'Neuf' : 'Occasion'}</span></label>`)}
      </div></fieldset>
      <strong>Quantité</strong>${htmlCompteur(existante ? existante.quantite : 1, 'Quantité')}
      <details ${existante && html`open`}><summary>Plus de détails (facultatif)</summary>
        ${champ('code', 'Code-barres', base.code)}
        ${champ('reference', 'Référence constructeur', base.reference)}
        ${champ('vehicules', 'Véhicules compatibles', base.vehicules)}
        ${champ('emplacement', 'Emplacement', base.emplacement)}
        ${champ('fournisseur', 'Fournisseur', base.fournisseur)}
        ${champ('prixAchat', 'Prix d’achat (€)', base.prixAchat !== undefined && nombreFr(base.prixAchat), decimal)}
        ${champ('prixVente', 'Prix de vente (€)', base.prixVente !== undefined && nombreFr(base.prixVente), decimal)}
      </details>
      <div class="bas"><p class="erreur" role="alert"></p><button class="vert">Enregistrer</button></div>
    </form>`);
  const f = $('form', zone), bouton = $('.bas button', zone);
  const opId = crypto.randomUUID();
  const lire = compteur($('.compteur', zone), { min: 0 });

  if (!existante && !modele) {
    const doublons = $('[data-doublons]', zone);
    f.elements.nom.oninput = () => {
      const liste = ressemblantes(elements(), f.elements.nom.value, 3);
      poser(doublons, liste.length > 0 && html`<p class="discret">Déjà connue ? Touchez la pièce :</p>
        <ul class="liste">${liste.map((e) => lignePiece(e.piece))}</ul>`);
    };
    f.elements.nom.oninput();
    doublons.addEventListener('click', async (e) => {
      const p = pieceDe(e.target.closest('[data-piece]')?.dataset.piece);
      e.preventDefault(); // un bouton dans un formulaire l'enverrait
      if (!p) return;
      if (code && !p.code) {
        if (await confirmer('Associer le code ?', `Le code ${code} sera lié à « ${nomComplet(p)} ».`, 'Associer')) {
          try { retenir(await db.associerCode(p.id, code)); } catch (err) { return signaler(err); }
        }
      }
      aller('quantite', { id: p.id, sens: 'ajouter' });
    });
  }
  const lier = $('[data-associer]', zone);
  if (lier) lier.onclick = () => aller('sanscode', { but: 'associer', code });

  let fait = false;
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (fait) return;
    const erreur = $('.erreur', zone);
    erreur.textContent = '';
    const d = Object.fromEntries(new FormData(f));
    const quantite = lire();
    d.prixAchat = lirePrix(d.prixAchat);
    d.prixVente = lirePrix(d.prixVente);
    const refuser = (texte, nomChamp) => {
      erreur.textContent = texte;
      const c = f.elements[nomChamp] ?? $('.compteur input', zone);
      if (c.closest('details')) c.closest('details').open = true;
      c.focus();
    };
    if (!d.nom.trim()) return refuser('Entrez le nom de la pièce.', 'nom');
    if (Number.isNaN(quantite)) return refuser('Entrez une quantité : 0 ou plus.', null);
    if (Number.isNaN(d.prixAchat)) return refuser('Prix d’achat incorrect. Exemple : 24,90', 'prixAchat');
    if (Number.isNaN(d.prixVente)) return refuser('Prix de vente incorrect. Exemple : 24,90', 'prixVente');
    fait = true;
    bouton.disabled = true;
    try {
      if (existante) {
        retenir(await db.modifierPiece(id, d, quantite === existante.quantite ? undefined : quantite, opId));
        toast('✓ Pièce enregistrée');
        retour();
      } else {
        const r = await db.creerPiece({ ...d, quantite }, opId);
        retenir(r.piece);
        confirmerMouvement(r);
        versAccueil();
      }
    } catch (err) {
      fait = false;
      bouton.disabled = false;
      if (err instanceof db.ErreurStock) erreur.textContent = err.message; else signaler(err);
    }
  };
  if (!existante && !base.nom) f.elements.nom.focus();
});

// ---------- Fiche ----------
const DETAILS = [['Référence constructeur', 'reference'], ['Véhicules compatibles', 'vehicules'], ['Emplacement', 'emplacement'],
  ['Fournisseur', 'fournisseur'], ['Prix d’achat', 'prixAchat', prix], ['Prix de vente', 'prixVente', prix],
  ['Code-barres', 'code'], ['Code interne', 'codeInterne']];

ecran('fiche', ({ id }, zone, signal) => {
  let dernierAppui = -Infinity, occupe = false;
  const dessiner = () => {
    const p = pieceDe(id);
    if (!p) return versAccueil();
    poser(zone, html`${entete(html`${p.nom} ${badge(p)}`)}
      <div class="carte"><div class="compteur">
        <button data-delta="-1" aria-label="Retirer 1" ${p.quantite === 0 && html`disabled`}>−</button>
        <output aria-label="Quantité en stock">${p.quantite}</output>
        <button data-delta="1" aria-label="Ajouter 1">+</button></div>
        ${!enStock(p) && html`<p class="epuisee">Épuisée : elle n’est plus dans la liste du stock.</p>`}</div>
      <div class="carte"><dl>${DETAILS.filter(([, c]) => p[c] !== undefined).map(([l, c, f]) => html`<div><dt>${l}</dt><dd>${f ? f(p[c]) : p[c]}</dd></div>`)}</dl></div>
      <button class="large sombre" data-modifier>Modifier</button>
      <button class="large" data-annonce>Texte de l’annonce</button>
      <button class="large" data-code>${p.code ? 'Changer le code-barres' : 'Associer un code-barres'}</button>
      <button class="large" data-etiquette>Imprimer une étiquette</button>
      <button class="large danger" data-supprimer>Supprimer la pièce</button>`);
  };
  dessiner();
  document.addEventListener('stock', dessiner, { signal });
  zone.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    const p = pieceDe(id);
    if (!b || !p) return;
    if (b.dataset.delta) {
      // Deux appuis en moins d'une demi-seconde = un double appui involontaire.
      if (occupe || e.timeStamp - dernierAppui < 500) return;
      dernierAppui = e.timeStamp;
      occupe = true;
      try {
        const r = await db.bougerStock(id, Number(b.dataset.delta), crypto.randomUUID());
        retenir(r.piece);
        stockChange();
        confirmerMouvement(r);
      } catch (err) { signaler(err); } finally { occupe = false; }
    } else if ('modifier' in b.dataset) aller('formulaire', { id });
    else if ('code' in b.dataset) aller('scan', { but: 'associer', id });
    else if ('etiquette' in b.dataset) aller('etiquettes', { id });
    else if ('annonce' in b.dataset) montrerAnnonce(p);
    else if ('supprimer' in b.dataset) {
      if (!(await confirmer('Supprimer cette pièce ?', `« ${nomComplet(p)} », ${p.quantite} en stock.\nElle ne pourra pas être récupérée. Son historique reste visible.`, 'Supprimer', { danger: true }))) return;
      uneFois(b, async () => { await db.supprimerPiece(id); oublier(id); toast('Pièce supprimée'); versAccueil(); });
    }
  }, { signal });
});

function montrerAnnonce(p) {
  const { titre, description } = annonce(p);
  const d = document.createElement('dialog');
  poser(d, html`<h1>${titre}</h1><p>${description}</p>
    <button class="large principal sombre" data-copier>Copier</button><button class="large" data-fermer>Fermer</button>`);
  $('[data-copier]', d).onclick = () => copier(`${titre}\n\n${description}`);
  $('[data-fermer]', d).onclick = () => d.close();
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}

// ---------- Démarrage ----------
try {
  await chargerStock();
  demarrerEcrans();
  surveillerClavier();
  document.documentElement.dataset.pret = '1';
} catch (e) {
  console.error(e);
  poser($('#accueil'), html`<div class="vide"><h1>Le stock ne s’ouvre pas</h1>
    <p>Vos données ne sont pas effacées. Fermez complètement l’appli, puis rouvrez-la. La navigation privée n’est pas possible.</p></div>`);
}
db.protegerStockage();

document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return;
  try { await chargerStock(); stockChange(); } catch (e) { console.error(e); }
});

if ('serviceWorker' in navigator) {
  const dejaInstallee = Boolean(navigator.serviceWorker.controller);
  const proposer = (sw) => {
    if (!sw || !dejaInstallee) return;
    const z = document.createElement('div');
    z.className = 'bandeau';
    poser(z, html`<p>Nouvelle version prête.</p><button>Mettre à jour</button>`);
    $('button', z).onclick = () => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      sw.postMessage('activer');
    };
    $('#bandeaux').before(z);
  };
  navigator.serviceWorker.register('./sw.js').then((r) => {
    if (r.waiting) proposer(r.waiting);
    r.addEventListener('updatefound', () => {
      const sw = r.installing;
      sw.addEventListener('statechange', () => { if (sw.state === 'installed') proposer(sw); });
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(console.error);
}
