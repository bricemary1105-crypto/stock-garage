// Menu : historique, inventaire, étiquettes, sauvegarde.
import * as db from './db.js';
import { chercher } from './recherche.js';
import { csv } from './textes.js';
import {
  $, aller, badge, chargerStock, compteur, confirmer, ecran, elements, enStock, entete, oublier, html, htmlCompteur, brut, lignePiece,
  pieceDe, poser, retour, signaler, stock, surPiece, toast, uneFois, versAccueil,
} from './base.js';

const SEMAINE = 7 * 24 * 3600 * 1000;
const dateCourte = new Intl.DateTimeFormat('fr-BE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dater = (iso) => dateCourte.format(new Date(iso));
const signe = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

ecran('menu', (_, zone) => {
  poser(zone, html`${entete('Menu')}${[['historique', 'Historique'], ['epuisees', 'Pièces épuisées'], ['inventaire', 'Inventaire'], ['etiquettes', 'Étiquettes'], ['sauvegarde', 'Sauvegarde']]
    .map(([v, t]) => html`<button class="large principal" data-vers="${v}">${t}</button>`)}`);
  zone.querySelectorAll('[data-vers]').forEach((b) => { b.onclick = () => aller(b.dataset.vers); });
});

// ---------- Historique ----------
const LIBELLES = { ajout: 'Ajout', retrait: 'Retrait', correction: 'Correction', inventaire: 'Inventaire', annulation: 'Annulation', suppression: 'Suppression' };

ecran('historique', async (_, zone, signal) => {
  poser(zone, html`${entete('Historique')}<ul class="liste"></ul><button class="large" hidden>Voir plus</button>`);
  const ul = $('ul', zone), plus = $(':scope > button', zone), PAGE = 100;
  let debut = 0;
  const suivre = async () => {
    const lot = await db.lireHistorique(debut, PAGE);
    if (signal.aborted) return;
    debut += lot.length;
    plus.hidden = lot.length < PAGE;
    const morceau = document.createElement('template');
    poser(morceau, lot.map((m) => html`<li class="carte ligne"><span><strong>${m.nom} ${badge(m)}</strong>
      <small>${dater(m.date)} · ${LIBELLES[m.type]}${m.creation && ' (nouvelle pièce)'}${m.annule && ' · annulé ensuite'}</small></span>
      <span class="qte">${signe(m.delta)}</span></li>`));
    ul.append(morceau.content);
    if (!debut) poser(ul, html`<li class="vide">Aucun mouvement pour l’instant.</li>`);
  };
  plus.onclick = () => uneFois(plus, suivre);
  await suivre();
});

// ---------- Pièces épuisées ----------
ecran('epuisees', (_, zone, signal) => {
  const dessiner = () => {
    const l = elements().map((e) => e.piece).filter((p) => !enStock(p));
    poser(zone, html`${entete('Pièces épuisées')}
      <p class="discret">${l.length ? 'Touchez une pièce pour voir sa fiche ou la remettre en stock.' : 'Aucune pièce épuisée.'}</p>
      <ul class="liste">${l.map((p) => html`${lignePiece(p)}<li><button class="large danger" style="margin:0" data-supprimer="${p.id}" aria-label="Supprimer ${p.nom}">Supprimer définitivement</button></li>`)}</ul>`);
  };
  dessiner();
  document.addEventListener('stock', dessiner, { signal });
  zone.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.piece) return aller('fiche', { id: b.dataset.piece });
    const p = b?.dataset.supprimer && pieceDe(b.dataset.supprimer);
    if (!p || !(await confirmer('Supprimer définitivement ?', `« ${p.nom}${p.etat === 'occasion' ? ' (occasion)' : ''} »\nSa fiche ne pourra pas être récupérée. Son historique reste visible.`, 'Supprimer', { danger: true }))) return;
    uneFois(b, async () => { await db.supprimerPiece(p.id); oublier(p.id); toast('Pièce supprimée'); dessiner(); });
  }, { signal });
});

// ---------- Inventaire ----------
ecran('inventaire', async (_, zone, signal) => {
  const dessiner = async () => {
    const inv = await db.lireInventaire();
    if (signal.aborted) return;
    if (!inv) {
      poser(zone, html`${entete('Inventaire')}<div class="carte"><p>Comptez vos pièces. L’appli montre les écarts, et ne corrige rien sans votre accord.</p>
        <p>Vous pouvez vous arrêter et reprendre plus tard.</p></div>
        <button class="large principal sombre" data-debut ${!stock.size && html`disabled`}>Commencer</button>`);
      return;
    }
    const comptes = new Map(inv.comptages.map((c) => [c.pieceId, c.compte]));
    const faites = elements().map((e) => e.piece).filter((p) => comptes.has(p.id));
    // Une pièce épuisée n'est pas à compter, mais on peut la chercher si on la retrouve.
    const aCompter = elements().map((e) => e.piece).filter((p) => enStock(p) && !comptes.has(p.id)).length;
    const ecarts = faites.filter((p) => comptes.get(p.id) !== p.quantite);
    const ligne = (p) => lignePiece(p, html`<span class="qte">${comptes.has(p.id) ? comptes.get(p.id) : '…'}</span>`);
    poser(zone, html`${entete('Inventaire')}
      <p>Commencé le ${dater(inv.debut)}. <strong data-avance>${faites.length} sur ${faites.length + aCompter} comptées</strong></p>
      <button class="large principal sombre" data-scan>Scanner</button>
      <button class="large" data-pause>Pause</button>
      <h2>Écarts (${ecarts.length})</h2>
      ${ecarts.length ? html`<ul class="liste" data-ecarts>${ecarts.map((p) => lignePiece(p, html`<span class="qte zero">${signe(comptes.get(p.id) - p.quantite)}</span>`))}</ul>
        <p class="discret">Touchez une pièce pour la recompter.</p>` : html`<p class="discret">${faites.length ? 'Aucun écart sur les pièces comptées.' : 'Rien de compté pour l’instant.'}</p>`}
      <button class="large principal vert" data-valider ${!faites.length && html`disabled`}>${ecarts.length ? `Corriger ${ecarts.length} écart${ecarts.length > 1 ? 's' : ''} et terminer` : 'Terminer l’inventaire'}</button>
      <h2>Compter sans scanner</h2>
      <input type="search" placeholder="Chercher une pièce" aria-label="Chercher une pièce" autocomplete="off">
      <label class="case"><input type="checkbox" checked><span>Seulement les pièces à compter</span></label>
      <ul class="liste" data-pieces></ul>
      <button class="large danger" data-abandon>Abandonner l’inventaire</button>`);
    const champ = $('input[type=search]', zone), reste = $('input[type=checkbox]', zone);
    const lister = () => {
      const l = chercher(elements(), champ.value).map((e) => e.piece).filter((p) => (!reste.checked || !comptes.has(p.id)) && (enStock(p) || comptes.has(p.id) || champ.value.trim()));
      poser($('[data-pieces]', zone), l.length ? [l.slice(0, 100).map(ligne),
        l.length > 100 && html`<li class="discret">… et ${l.length - 100} autres. Cherchez par le nom.</li>`] : html`<li class="discret">Aucune pièce ici.</li>`);
    };
    champ.oninput = lister;
    reste.onchange = lister;
    lister();
    zone.dataset.resume = JSON.stringify({ ecarts: ecarts.length, reste: aCompter });
  };
  await dessiner();
  document.addEventListener('stock', () => dessiner().catch(signaler), { signal });

  zone.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.piece) aller('compter', { id: b.dataset.piece });
    else if ('scan' in b.dataset) aller('scan', { but: 'compter' });
    else if ('pause' in b.dataset) { toast('Inventaire en pause. Reprenez-le dans Menu, Inventaire.'); versAccueil(); }
    else if ('debut' in b.dataset) uneFois(b, async () => { await db.demarrerInventaire(); await dessiner(); });
    else if ('abandon' in b.dataset) {
      if (!(await confirmer('Abandonner l’inventaire ?', 'Les comptages seront effacés. Le stock ne change pas.', 'Abandonner', { danger: true }))) return;
      uneFois(b, async () => { await db.abandonnerInventaire(); await dessiner(); });
    } else if ('valider' in b.dataset) {
      const { ecarts, reste } = JSON.parse(zone.dataset.resume);
      const texte = [ecarts ? `${ecarts} pièce${ecarts > 1 ? 's' : ''} : la quantité sera remplacée par celle que vous avez comptée.` : 'Aucune correction à faire.',
        reste > 0 && `${reste} non comptée${reste > 1 ? 's' : ''} : leur stock ne change pas.`].filter(Boolean).join('\n');
      if (!(await confirmer('Terminer l’inventaire ?', texte, ecarts ? 'Corriger et terminer' : 'Terminer'))) return;
      uneFois(b, async () => {
        const n = await db.validerInventaire();
        await chargerStock();
        toast(`✓ Inventaire terminé : ${n} correction${n > 1 ? 's' : ''}`);
        versAccueil();
      });
    }
  }, { signal });
});

ecran('compter', async ({ id }, zone, signal) => {
  const p = pieceDe(id), inv = await db.lireInventaire();
  if (signal.aborted) return;
  if (!p || !inv) return versAccueil();
  const deja = inv.comptages.find((c) => c.pieceId === id)?.compte;
  poser(zone, html`${entete('Compter')}
    <div class="carte"><h1>${p.nom} ${badge(p)}</h1><p class="discret">${[p.vehicules, p.reference, p.emplacement].filter(Boolean).join(' · ')}</p>
      <p>Stock enregistré : <strong>${p.quantite || 'épuisée'}</strong></p>${deja !== undefined && html`<p>Déjà compté : <strong>${deja}</strong></p>`}</div>
    <strong>Quantité réelle au total</strong>${htmlCompteur(deja ?? 1, 'Quantité comptée')}
    <p class="erreur" role="alert"></p>
    <div class="bas"><button class="sombre" data-valider>Valider</button></div>`);
  const b = $('[data-valider]', zone);
  const lire = compteur($('.compteur', zone), { min: 0, surChangement: (n) => {
    b.disabled = Number.isNaN(n);
    $('.erreur', zone).textContent = Number.isNaN(n) ? 'Entrez une quantité : 0 ou plus.' : '';
  } });
  let fait = false;
  b.onclick = async () => {
    if (fait) return;
    fait = true;
    try {
      const n = lire();
      await db.compterPiece(id, n);
      const ecart = n - (pieceDe(id)?.quantite ?? 0);
      toast(`✓ Compté : ${n}. ${ecart ? `Écart : ${signe(ecart)}` : 'Aucun écart'}`);
      retour();
    } catch (e) { fait = false; signaler(e); }
  };
});

// ---------- Étiquettes ----------
ecran('etiquettes', ({ id }, zone) => {
  const choix = new Map(id ? [[id, 1]] : []); // id → nombre d'étiquettes
  poser(zone, html`${entete('Étiquettes')}
    <p class="discret">24 étiquettes par feuille A4.</p>
    <button class="large principal sombre" data-imprimer></button>
    <input type="search" style="margin-top:12px" placeholder="Chercher une pièce" aria-label="Chercher une pièce" autocomplete="off">
    <button class="large" data-tout>Tout cocher</button><ul class="liste"></ul>`);
  const champ = $('input', zone), bouton = $('[data-imprimer]', zone), ul = $('ul', zone);
  const visibles = () => {
    const l = chercher(elements(), champ.value).map((e) => e.piece).filter((p) => enStock(p) || p.id === id);
    return id ? l.sort((a, b) => (b.id === id) - (a.id === id)) : l;
  };
  const total = () => {
    const n = [...choix.values()].reduce((a, b) => a + b, 0);
    bouton.disabled = !n;
    bouton.textContent = n ? `Imprimer ${n} étiquette${n > 1 ? 's' : ''}` : 'Cochez des pièces';
  };
  const dessiner = () => {
    poser(ul, visibles().map((p) => html`<li class="case carte" data-id="${p.id}"><input type="checkbox" aria-label="${p.nom}" ${choix.has(p.id) && html`checked`}>
      <span><strong>${p.nom} ${badge(p)}</strong><br><small class="discret">${p.codeInterne}</small></span>
      <input type="number" inputmode="numeric" min="1" max="99" aria-label="Nombre d’étiquettes" value="${choix.get(p.id) ?? 1}"></li>`));
    total();
  };
  champ.oninput = dessiner;
  ul.oninput = (e) => {
    const li = e.target.closest('[data-id]'), nombre = $('[type=number]', li), coche = $('[type=checkbox]', li);
    if (e.target === nombre) coche.checked = true;
    if (coche.checked) choix.set(li.dataset.id, Math.min(99, Math.max(1, parseInt(nombre.value, 10) || 1)));
    else choix.delete(li.dataset.id);
    total();
  };
  $('[data-tout]', zone).onclick = () => {
    const l = visibles(), toutes = l.every((p) => choix.has(p.id));
    for (const p of l) if (toutes) choix.delete(p.id); else if (!choix.has(p.id)) choix.set(p.id, 1);
    dessiner();
  };
  bouton.onclick = () => uneFois(bouton, async () => {
    const { default: qrcode } = await import('../vendor/qrcode.mjs');
    poser($('#impression'), [...choix].flatMap(([pid, n]) => {
      const p = pieceDe(pid);
      if (!p) return [];
      const qr = qrcode(0, 'M');
      qr.addData(p.codeInterne);
      qr.make();
      const e = html`<div class="etiquette">${brut(qr.createSvgTag({ scalable: true, margin: 2 }))}<div><strong>${p.nom}</strong>
        <span>${p.etat === 'neuf' ? 'Neuf' : 'Occasion'}${p.reference && ` · ${p.reference}`}</span>
        ${p.emplacement && html`<span>Emplacement : ${p.emplacement}</span>`}<span>${p.codeInterne}</span></div></div>`;
      return Array(n).fill(e);
    }));
    window.print();
  });
  dessiner();
});

// ---------- Sauvegarde ----------
const jour = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-JJ

/** Partage (Drive, mail, Fichiers…) si le téléphone le permet, sinon téléchargement. false = abandonné. */
async function donnerFichier(nom, contenu, type) {
  const fichier = new File([contenu], nom, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [fichier] })) {
    try { await navigator.share({ files: [fichier] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(fichier);
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
  return true;
}

export async function bandeauSauvegarde(zone) {
  const { derniere } = await db.infosSauvegarde();
  const plusAncienne = elements().reduce((m, e) => (e.piece.creeLe < m ? e.piece.creeLe : m), new Date().toISOString());
  const retard = stock.size > 0 && Date.now() - Date.parse(derniere ?? plusAncienne) > SEMAINE;
  if (!retard) return zone.replaceChildren();
  poser(zone, html`<div class="bandeau"><p>${derniere ? 'Dernière sauvegarde : plus de 7 jours.' : 'Votre stock n’a jamais été sauvegardé.'}</p><button>Sauvegarder</button></div>`);
  $('button', zone).onclick = () => aller('sauvegarde');
}

ecran('sauvegarde', async (_, zone, signal) => {
  const dessiner = async () => {
    const [{ derniere, copie }, protege] = await Promise.all([db.infosSauvegarde(), db.protegerStockage()]);
    if (signal.aborted) return;
    poser(zone, html`${entete('Sauvegarde')}
      <div class="carte"><p>Dernière sauvegarde : <strong>${derniere ? dater(derniere) : 'jamais'}</strong></p>
        <p class="discret">Gardez le fichier ailleurs que sur ce téléphone : mail, Drive, ordinateur.</p>
        ${!protege && html`<p class="discret">Ce navigateur ne garantit pas de garder les données. Installez l’appli sur l’écran d’accueil et sauvegardez souvent.</p>`}</div>
      <button class="large principal sombre" data-json>Sauvegarder tout</button>
      <button class="large" data-csv>Exporter pour Excel (CSV)</button>
      <h2>Restaurer</h2>
      <button class="large" data-choisir>Importer une sauvegarde</button>
      <input type="file" accept=".json,application/json" hidden>
      ${copie && html`<button class="large" data-revenir>Revenir au stock d’avant l’import</button>`}`);
  };
  await dessiner();
  const remplace = async (message) => {
    await chargerStock();
    toast(message);
    versAccueil();
  };
  zone.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('json' in b.dataset) uneFois(b, async () => {
      const d = await db.exporter();
      if (!(await donnerFichier(`stock-garage-${jour()}.json`, JSON.stringify(d), 'application/json'))) return;
      await db.noterSauvegarde(d.date);
      toast('✓ Sauvegarde créée');
      await dessiner();
    });
    else if ('csv' in b.dataset) uneFois(b, () => donnerFichier(`stock-garage-${jour()}.csv`, csv(elements().map((x) => x.piece)), 'text/csv'));
    else if ('choisir' in b.dataset) $('[type=file]', zone).click();
    else if ('revenir' in b.dataset) uneFois(b, async () => {
      if (!(await confirmer('Revenir en arrière ?', 'Le stock d’avant le dernier import remplacera le stock actuel.', 'Revenir au stock d’avant', { danger: true }))) return;
      await db.revenirAvantImport();
      await remplace('✓ Ancien stock remis en place');
    });
  }, { signal });
  zone.addEventListener('change', async (e) => {
    const fichier = e.target.files?.[0];
    if (!fichier) return;
    try {
      // Lire AVANT de vider le champ : sinon certains navigateurs coupent l'accès au fichier.
      const texte = await fichier.text().catch(() => '');
      e.target.value = '';
      let contenu;
      try { contenu = JSON.parse(texte); } catch { throw new db.ErreurStock('Fichier illisible. Choisissez une sauvegarde .json de cette appli.'); }
      const d = db.verifierSauvegarde(contenu);
      const somme = (l) => l.reduce((n, p) => n + p.quantite, 0);
      const actuel = elements().map((x) => x.piece);
      const ok = await confirmer('Remplacer tout le stock ?', [
        `Sauvegarde du ${dater(d.date)} :`,
        `${d.pieces.length} fiche(s), ${somme(d.pieces)} pièce(s) en stock, ${d.mouvements.length} ligne(s) d’historique.`, '',
        'Stock actuel, qui sera remplacé :',
        `${actuel.length} fiche(s), ${somme(actuel)} pièce(s) en stock.`,
      ].join('\n'), 'Remplacer', { danger: true });
      if (!ok) return;
      await db.importer(contenu);
      await remplace('✓ Sauvegarde importée');
    } catch (err) { signaler(err); }
  }, { signal });
});
