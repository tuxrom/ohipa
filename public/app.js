import { extraire } from './lecture.js';
import { afficher, modifier, rafraichir, reprendre } from './perso.js';
import { affinite, motifsDe, nettoyerProfil, profilVide, simplifier, texteCherche } from './affinite.js';
import { activer, desactiver, empechement, essayer } from './alertes.js';
import { adresseCandidature, courriel } from './postuler.js';

const $ = s => document.querySelector(s);
const PAR_PAGE = 60;
const PROCHE = 7;         // jours restants à partir desquels une date limite est mise en avant
const etroit = matchMedia('(max-width: 1000px)');
const sombre = matchMedia('(prefers-color-scheme: dark)');

const lireStock = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch { return defaut; } };
const ecrireStock = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); return true; } catch { return false; /* stockage désactivé : réglages non conservés */ } };

const reglages = { vue: 'toutes', domaine: '', lieu: '', contrat: '', nonLues: false, closes: false, tri: 'recentes', masquees: [], taille: 1, ...lireStock('ohipa.reglages', {}) };
const repere = lireStock('ohipa.visite', null) ?? Date.now(); // ce qui arrive après est « nouveau »
const lues = new Set(lireStock('ohipa.lues', []));
let recherche = '', motsCherches = [], donnees = null, affichees = PAR_PAGE, relance = 0;
let sources = new Map(), nomsSources = new Map(), domaines = new Map(), contrats = new Map(), secteurs = new Map(), motifs = [];
let ordre = [];        // offres de la liste affichée, pour passer de l'une à l'autre
let ouverte = null;    // offre affichée à droite

function el(nom, props = {}, ...enfants) {
  const n = Object.assign(document.createElement(nom), props);
  n.append(...enfants.filter(e => e != null && e !== '' && e !== false));
  return n;
}
const SVG = 'http://www.w3.org/2000/svg';
function icone(nom) {
  const svg = document.createElementNS(SVG, 'svg'), use = document.createElementNS(SVG, 'use');
  svg.setAttribute('class', 'i'); svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `#i-${nom}`);
  svg.append(use);
  return svg;
}
const nb = n => n.toLocaleString('fr-FR');
const pluriel = (n, mot) => `${nb(n)} ${mot}${n > 1 ? 's' : ''}`;
const estNouvelle = o => o.vu > repere && !lues.has(o.cle);
const garderLues = () => ecrireStock('ohipa.lues', [...lues].slice(-6000));

/** Le texte, avec les mots cherchés entourés d'un <mark>, sans tenir compte des accents. */
function surligner(texte) {
  if (!motsCherches.length) return [texte];
  let plat = '';
  const origine = [];
  for (let i = 0; i < texte.length; i++) for (const c of simplifier(texte[i])) { plat += c; origine.push(i); }
  const zones = [];
  for (const m of motsCherches) for (let i = plat.indexOf(m); i >= 0; i = plat.indexOf(m, i + m.length)) zones.push([origine[i], origine[i + m.length - 1] + 1]);
  zones.sort((a, b) => a[0] - b[0]);
  const res = [];
  let fin = 0;
  for (const [d, f] of zones) {
    if (f <= fin) continue;
    res.push(texte.slice(fin, Math.max(d, fin)), el('mark', {}, texte.slice(Math.max(d, fin), f)));
    fin = f;
  }
  return [...res, texte.slice(fin)];
}
const estGardee = o => donnees.perso.favoris.some(f => f.cle === o.cle);

// Tout ce qui se cherche dans une offre, calculé une fois par chargement.
const plats = new WeakMap();
function plat(o) {
  if (!plats.has(o)) plats.set(o, texteCherche(o, contrats, nomsSources));
  return plats.get(o);
}
const motsDe = o => motifs.filter(m => m.re.test(plat(o))).map(m => m.mot);

// ---------------------------------------------------------------- dates

let fJour, fHeure, fTitre, fLong;
const fEcheance = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const fCourt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
function preparerFormats(timeZone) {
  fJour = new Intl.DateTimeFormat('en-CA', { timeZone });
  fHeure = new Intl.DateTimeFormat('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit' });
  fLong = new Intl.DateTimeFormat('fr-FR', { timeZone, day: 'numeric', month: 'long', year: 'numeric' });
  fTitre = new Intl.DateTimeFormat('fr-FR', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
const majuscule = s => s[0].toUpperCase() + s.slice(1);
function nomJour(ts) {
  const j = fJour.format(ts), nom = fTitre.format(ts);
  if (j === fJour.format(Date.now())) return `Aujourd’hui, ${nom}`;
  if (j === fJour.format(Date.now() - 86_400_000)) return `Hier, ${nom}`;
  return majuscule(nom);
}
/** La source donne-t-elle une vraie date de publication ? Sinon on dit d'où vient la date. */
const datation = o => ({ publication: 'Publiée le', avant: 'Publiée avant le', document: 'Fiche datée du', reperage: 'Repérée le' })[o.dateType] + ` ${fLong.format(o.ts)}`;
const jourEcrit = j => fEcheance.format(new Date(j));
const reste = o => o.limite ? Math.round((new Date(o.limite) - new Date(donnees.jour)) / 86_400_000) : null;
const estClose = o => !!(o.retiree || o.termine) || o.limite && reste(o) < 0;
function delai(n) { return n === 0 ? 'dernier jour' : n === 1 ? 'demain' : `dans ${n} jours`; }

const lieuDe = o => (o.communes.length ? [...o.communes, ...o.iles.filter(i => !/^(Tahiti)$/.test(i) && !o.communes.includes(i))] : o.iles.length ? o.iles : o.archipels).join(', ');

// ---------------------------------------------------------------- réglages, annonces, données personnelles

function regler(modif) {
  Object.assign(reglages, modif);
  ecrireStock('ohipa.reglages', reglages);
  affichees = PAR_PAGE;
  dessiner({ haut: true });
  if (modif.masquees) synchroniser();
}

/** Message bref en bas de l'écran, avec une action facultative. duree 0 : reste affiché. */
let finAnnonce = 0, sujetAnnonce = '';
function annoncer(texte, { action, faire, duree = 6000, sujet = '' } = {}) {
  const e = $('#annonce'), [t, b] = e.children;
  clearTimeout(finAnnonce);
  sujetAnnonce = sujet;
  t.textContent = texte;
  b.hidden = !action;
  b.textContent = action ?? '';
  b.onclick = () => { taire(); faire?.(); };
  e.hidden = false;
  if (duree) finAnnonce = setTimeout(taire, duree);
}
function taire(sujet) {
  if (typeof sujet === 'string' && sujet !== sujetAnnonce) return;
  $('#annonce').hidden = true;
  sujetAnnonce = '';
}

/** Offres enregistrées et mots suivis restent dans ce navigateur : le serveur peut être partagé. */
const lirePerso = () => lireStock('ohipa.perso', {});
function chargerPerso() {
  // Avant, ils étaient dans donnees/perso.json : on les reprend une fois.
  if (donnees.ancienPerso && !lireStock('ohipa.repris', false) && ecrireStock('ohipa.perso', reprendre(lirePerso(), donnees.ancienPerso))) ecrireStock('ohipa.repris', true);
  const garde = lirePerso();
  if (garde.favoris?.length) ecrireStock('ohipa.perso', rafraichir(garde, donnees.offres));
  montrerPerso();
}
function montrerPerso() {
  donnees.perso = donnees.maj ? afficher(lirePerso(), donnees.offres) : rafraichir(lirePerso(), donnees.offres);
  preparerMots();
}
function redessinerPerso() {
  montrerPerso();
  dessiner();
  if (ouverte) dessinerGarder();
  synchroniser();
}
function modifierPerso(m) {
  if (!ecrireStock('ohipa.perso', modifier(lirePerso(), m))) { annoncer('Modification non enregistrée : ce navigateur refuse de garder des données.'); return false; }
  redessinerPerso();
  return true;
}
// Modification faite dans un autre onglet.
addEventListener('storage', e => { if (donnees && (e.key === 'ohipa.perso' || e.key === null)) redessinerPerso(); });
function basculerGarde(o) {
  const garde = estGardee(o);
  if (!modifierPerso(garde ? { retirer: o.cle } : { ajouter: o })) return;
  annoncer(garde ? 'Offre retirée des enregistrées' : 'Offre enregistrée', { action: 'Annuler', faire: () => modifierPerso(garde ? { ajouter: o } : { retirer: o.cle }) });
}
function preparerMots() {
  motifs = motifsDe(donnees.perso.mots);
}

// ---------------------------------------------------------------- lecture d'avance

let survol = 0, pause = 0;
const cartes = new WeakMap();   // élément affiché -> offre
const preparees = new Map();    // clé -> heure de la demande
function preparer(liste, urgent = false) {
  const cles = liste.filter(o => o && !(Date.now() - preparees.get(o.cle) < 50 * 60_000)).map(o => o.cle);
  if (!cles.length) return;
  if (urgent) cles.forEach(c => preparees.set(c, Date.now()));
  fetch('/api/preparer', { method: 'PUT', body: JSON.stringify({ cles, urgent }) }).catch(() => {}); // simple avance : le clic refera la demande
}
/** Après une pause, demande les premières offres réellement à l'écran. */
function preparerVisibles() {
  clearTimeout(pause);
  pause = setTimeout(() => {
    if (document.hidden) return;
    const { top, bottom } = $('#liste').getBoundingClientRect(), vues = [];
    for (const li of document.querySelectorAll('.offre')) {
      const r = li.getBoundingClientRect();
      if (r.bottom > top && r.top < bottom) vues.push(cartes.get(li));
    }
    preparer(vues.slice(0, 12));
  }, 800);
}
$('#liste').addEventListener('scroll', preparerVisibles, { passive: true });

// ---------------------------------------------------------------- liste

function lienOffre(o, ...contenu) {
  return el('a', { href: o.lien, target: '_blank', rel: 'noopener noreferrer', onclick: e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return; // nouvel onglet : on laisse le navigateur faire
    e.preventDefault();
    ouvrir(o);
  }, onpointerenter: () => { survol = setTimeout(() => preparer([o], true), 80); }, onpointerleave: () => clearTimeout(survol) }, ...contenu);
}

function echeance(o) {
  if (o.retiree) return el('span', { className: 'echeance close' }, 'Retirée du site');
  if (o.termine) return el('span', { className: 'echeance close' }, 'Recrutement terminé');
  if (!o.limite) return null;
  const n = reste(o);
  if (n < 0) return el('span', { className: 'echeance close' }, `Close depuis le ${fCourt.format(new Date(o.limite))}`);
  return el('span', { className: `echeance${n <= PROCHE ? ' proche' : ''}` }, n <= PROCHE && icone('delai'), `Jusqu’au ${fCourt.format(new Date(o.limite))}`, n <= PROCHE && ` · ${delai(n)}`);
}
const etiquetteSecteur = o => el('span', { className: `secteur s-${o.secteur}` }, secteurs.get(o.secteur));

function boutonGarder(o) {
  const garde = estGardee(o), nom = garde ? 'Retirer des offres enregistrées' : 'Enregistrer l’offre';
  return el('button', { className: 'garder', title: nom, ariaLabel: nom, ariaPressed: String(garde), onclick: () => basculerGarde(o) }, icone('garder'));
}

function carte(o) {
  const mots = motsDe(o), lieu = lieuDe(o);
  const li = el('li', { className: `offre${lues.has(o.cle) ? ' lue' : ''}${estClose(o) ? ' close' : ''}` },
    el('h3', {}, lienOffre(o, ...surligner(o.titre))),
    boutonGarder(o),
    (o.employeur || lieu) && el('p', { className: 'qui' }, o.employeur && el('b', {}, ...surligner(o.employeur)), o.employeur && lieu && ' · ', ...surligner(lieu)),
    el('p', { className: 'details' },
      estNouvelle(o) && el('span', { className: 'nouvelle' }, 'Nouvelle'),
      etiquetteSecteur(o), o.contrat && el('span', { className: 'puce' }, contrats.get(o.contrat)), echeance(o),
      ...mots.map(m => el('span', { className: 'puce mot' }, m)),
      el('span', { className: 'origine' }, sources.get(o.source)?.nom ?? o.source)));
  li.dataset.cle = o.cle;
  if (o.cle === ouverte?.cle) li.setAttribute('aria-current', 'true');
  cartes.set(li, o);
  return li;
}

function remplir(zone, liste) {
  const tri = triActif(), parLimite = tri === 'limite';
  const groupes = ['Autres offres', 'Correspondent en partie à votre profil', 'Correspondent à votre profil'];
  let groupe = null, ol;
  for (const o of liste.slice(0, affichees)) {
    const g = tri === 'profil' ? rangProfil(o) : parLimite ? o.limite ?? '' : fJour.format(o.ts);
    if (g !== groupe) {
      groupe = g;
      const n = parLimite && g ? reste(o) : 0;
      zone.append(el('p', { className: 'jour' }, tri === 'profil' ? groupes[g] : !parLimite ? nomJour(o.ts) : !g ? 'Date limite non précisée' : `Jusqu’au ${jourEcrit(g)}${n >= 0 && n <= 31 ? `, ${delai(n)}` : ''}`), ol = el('ol'));
    }
    ol.append(carte(o));
  }
  if (liste.length > affichees) zone.append(el('button', { className: 'bouton plus', onclick: () => { affichees += PAR_PAGE; dessiner(); } }, 'Afficher plus'));
}

const trouvee = o => { const t = plat(o); return motsCherches.every(m => t.includes(m)); };
const CRITERES = {
  domaine: o => o.domaine === reglages.domaine,
  contrat: o => (o.contrat ?? '-') === reglages.contrat,
  lieu: o => { const [genre, nom] = [reglages.lieu[0], reglages.lieu.slice(2)]; return genre === 'a' ? o.archipels.includes(nom) : genre === 'i' ? o.iles.includes(nom) : !o.archipels.length; },
};
/** Applique les filtres choisis, sauf celui qu'on nomme (pour compter ce que chacun de ses choix donnerait). */
const filtrer = (liste, sauf) => liste.filter(o => Object.entries(CRITERES).every(([nom, f]) => nom === sauf || !reglages[nom] || f(o)));

function listeDeBase(vue) {
  if (vue === 'gardees') return donnees.perso.favoris.filter(trouvee);
  return donnees.offres.filter(o => sources.has(o.source) && !reglages.masquees.includes(o.source)
    && (reglages.closes || !estClose(o)) && (!reglages.nonLues || !lues.has(o.cle) || o.cle === ouverte?.cle)
    && (vue === 'suivis' ? motsDe(o).length : vue === 'toutes' || o.secteur === vue) && trouvee(o));
}
const TRIS = {
  recentes: (a, b) => b.ts - a.ts || b.vu - a.vu,
  // D'abord les dates à venir, de la plus proche à la plus lointaine, puis les offres sans date, puis les closes.
  limite: (a, b) => rangLimite(a) - rangLimite(b) || (a.limite ?? '').localeCompare(b.limite ?? '') || b.ts - a.ts,
  profil: (a, b) => rangProfil(b) - rangProfil(a) || TRIS.recentes(a, b),
};
/** Un mot suivi vaut une correspondance : c'est aussi ce que les notifications annoncent. */
const rangProfil = o => motsDe(o).length ? 2 : affinite(o, profil);
const sansProfil = () => profilVide(profil) && !motifs.length;
const triActif = () => reglages.tri === 'profil' && sansProfil() ? 'recentes' : reglages.tri;
const rangLimite = o => estClose(o) ? 2 : o.limite ? 0 : 1;

const filtresActifs = () => !!(reglages.domaine || reglages.lieu || reglages.contrat || reglages.nonLues || recherche);
function effacerFiltres() {
  $('#recherche').value = '';
  noterRecherche();
  regler({ domaine: '', lieu: '', contrat: '', nonLues: false });
}

function toutMarquerLu() {
  const neuves = ordre.filter(o => !lues.has(o.cle)).map(o => o.cle);
  neuves.forEach(c => lues.add(c));
  garderLues();
  dessiner();
  annoncer(`${pluriel(neuves.length, 'offre')} marquée${neuves.length > 1 ? 's' : ''} comme lue${neuves.length > 1 ? 's' : ''}`, { action: 'Annuler', faire: () => { neuves.forEach(c => lues.delete(c)); garderLues(); dessiner(); } });
}

function rienTrouve(vue) {
  const vide = (texte, ...suite) => el('div', { className: 'vide' }, texte, ...suite);
  if (donnees.enCours && !donnees.maj) return vide('Lecture des sources en cours…');
  if (vue === 'gardees' && !donnees.perso.favoris.length) return vide('Le marque-page d’une offre la garde ici, même après son retrait du site.');
  if (vue === 'suivis' && !motifs.length) return '';
  const toutLu = reglages.nonLues && !reglages.domaine && !reglages.lieu && !reglages.contrat && !recherche;
  return vide(toutLu ? 'Vous avez tout lu ici.' : 'Aucune offre ne correspond à ces filtres.',
    filtresActifs() && el('button', { className: 'bouton', onclick: effacerFiltres }, toutLu ? 'Revoir les offres lues' : 'Effacer les filtres'));
}

function gestionMots() {
  const { mots } = donnees.perso;
  const champ = el('input', { id: 'mot', placeholder: 'comptable, Raiatea, stage…', ariaLabel: 'Mot ou expression à suivre', maxLength: 60 });
  return el('div', { className: 'gestion' },
    el('p', {}, 'Toutes les offres qui contiennent l’un de ces mots.'),
    el('form', { onsubmit: e => {
      e.preventDefault();
      const neufs = champ.value.split(',').map(m => m.trim()).filter(Boolean);
      if (!neufs.length) return;
      champ.value = '';
      modifierPerso({ mots: [...mots, ...neufs] });
      $('#mot')?.focus();
    } }, champ, el('button', { className: 'bouton' }, 'Suivre')),
    mots.length > 0 && el('div', { className: 'puces' }, ...mots.map(m => el('button', { title: 'Ne plus suivre', ariaLabel: `Ne plus suivre ${m}`, onclick: () => modifierPerso({ mots: mots.filter(x => x !== m) }) }, `${m} ×`))));
}

function gestionGardees(liste) {
  return el('div', { className: 'gestion' }, el('div', {}, el('button', { className: 'bouton', onclick: async () => {
    const texte = liste.map(o => [o.titre, [o.employeur, lieuDe(o), contrats.get(o.contrat)].filter(Boolean).join(', '), o.limite && `Date limite : ${jourEcrit(o.limite)}`, o.lien].filter(Boolean).join('\n')).join('\n\n');
    try { await navigator.clipboard.writeText(texte); annoncer(`${pluriel(liste.length, 'offre')} copiée${liste.length > 1 ? 's' : ''}, à coller dans votre message`); } catch { annoncer('Copie refusée par le navigateur'); }
  } }, 'Copier la liste pour un e-mail')));
}

function dessinerVues(vue) {
  const visibles = donnees.offres.filter(o => !reglages.masquees.includes(o.source) && !estClose(o)), neuves = visibles.filter(estNouvelle);
  const pastille = liste => liste.length ? el('span', { className: 'pastille', title: pluriel(liste.length, 'nouvelle') }, liste.length > 99 ? '99+' : String(liste.length)) : null;
  const liste = [['toutes', 'Toutes', pastille(neuves)], ...[...secteurs].map(([id, nom]) => [id, nom, pastille(neuves.filter(o => o.secteur === id))]),
    ['suivis', 'Mots suivis', pastille(motifs.length ? neuves.filter(o => motsDe(o).length) : [])],
    ['gardees', 'Enregistrées', donnees.perso.favoris.length ? el('span', { className: 'nb' }, String(donnees.perso.favoris.length)) : null]];
  const zone = $('#vues');
  // Boutons mis à jour sans être reconstruits, pour garder le focus.
  if (!zone.childElementCount) zone.replaceChildren(...liste.map(([v]) => el('button', { onclick: () => { if (etroit.matches && ouverte) fermer(); regler({ vue: v }); } })));
  liste.forEach(([v, nom, marque], i) => { zone.children[i].replaceChildren(nom, ...(marque ? [marque] : [])); zone.children[i].setAttribute('aria-pressed', v === vue); });
}

function dessinerSelects(base) {
  const option = (valeur, nom, n) => el('option', { value: valeur }, n == null ? nom : `${nom} (${nb(n)})`);
  const poser = (id, cle, ...options) => {
    const s = $(id);
    s.replaceChildren(...options);
    s.value = reglages[cle];
    s.classList.toggle('actif', !!reglages[cle]);
  };
  const compter = (sauf, valeurs) => { const m = new Map(); for (const o of filtrer(base, sauf)) for (const v of new Set(valeurs(o))) m.set(v, (m.get(v) ?? 0) + 1); return m; };
  const garde = (m, cle, v) => m.has(v) || reglages[cle] === v; // le choix en cours reste proposé, même à zéro
  const parDomaine = compter('domaine', o => [o.domaine]), parContrat = compter('contrat', o => [o.contrat ?? '-']);
  const parLieu = compter('lieu', o => o.archipels.length ? [...o.archipels.map(a => `a:${a}`), ...o.iles.map(i => `i:${i}`)] : ['x:']);
  poser('#f-domaine', 'domaine', option('', 'Métier'), ...[...domaines].filter(([d]) => garde(parDomaine, 'domaine', d)).map(([d, nom]) => option(d, nom, parDomaine.get(d) ?? 0)));
  poser('#f-contrat', 'contrat', option('', 'Contrat'), ...[...contrats].filter(([c]) => garde(parContrat, 'contrat', c)).map(([c, nom]) => option(c, nom, parContrat.get(c) ?? 0)),
    ...garde(parContrat, 'contrat', '-') ? [option('-', 'Contrat non précisé', parContrat.get('-') ?? 0)] : []);
  poser('#f-lieu', 'lieu', option('', 'Île'), ...donnees.archipels.filter(([a, iles]) => garde(parLieu, 'lieu', `a:${a}`) || iles.some(i => garde(parLieu, 'lieu', `i:${i}`))).map(([a, iles]) => {
    const g = el('optgroup', { label: a }, option(`a:${a}`, `${a} : tout`, parLieu.get(`a:${a}`) ?? 0), ...iles.filter(i => garde(parLieu, 'lieu', `i:${i}`)).map(i => option(`i:${i}`, i, parLieu.get(`i:${i}`) ?? 0)));
    return g;
  }), ...garde(parLieu, 'lieu', 'x:') ? [option('x:', 'Lieu non précisé', parLieu.get('x:') ?? 0)] : []);
}

function dessiner({ haut = false } = {}) {
  if (!donnees) return;
  const { vue } = reglages, base = listeDeBase(vue);
  const liste = (vue === 'gardees' ? base : filtrer(base)).toSorted(TRIS[triActif()]);
  dessinerVues(vue);
  $('#filtres').hidden = vue === 'gardees';
  // Une liste déroulante ouverte ne doit pas être reconstruite sous la souris.
  if (haut || !document.activeElement?.matches('#filtres select')) dessinerSelects(base);
  $('#non-lues').checked = reglages.nonLues;
  $('#closes').checked = reglages.closes;
  $('#tri').value = reglages.tri;
  $('#effacer').hidden = !filtresActifs();
  $('#nombre').textContent = pluriel(liste.length, 'offre');
  $('#tout-lu').hidden = vue === 'gardees' || !liste.some(o => !lues.has(o.cle));

  const zone = $('#liste'), defilement = haut ? 0 : zone.scrollTop, saisie = $('#mot')?.value;
  const actif = zone.contains(document.activeElement) ? document.activeElement : null;
  const focus = actif && { cle: actif.closest('.offre')?.dataset.cle, garder: actif.classList.contains('garder') };
  ordre = liste;
  zone.replaceChildren(...[vue === 'suivis' && gestionMots(), vue === 'gardees' && liste.length > 0 && gestionGardees(liste)].filter(Boolean));
  if (liste.length) remplir(zone, liste); else zone.append(rienTrouve(vue));
  if (saisie && $('#mot')) $('#mot').value = saisie;
  zone.scrollTop = defilement;
  if (focus?.cle) viser(focus.cle, focus.garder);
  if (ouverte) situerDansListe(); else dessinerAccueil();
  preparerVisibles();
}

const carteDe = cle => [...document.querySelectorAll('.offre')].find(x => x.dataset.cle === cle);
/** Remet le focus clavier sur une offre après une mise à jour de la liste. */
const viser = (cle, garder) => carteDe(cle)?.querySelector(garder ? '.garder' : 'h3 a')?.focus({ preventScroll: true });

// ---------------------------------------------------------------- volet de droite

/** Sans offre ouverte, le volet montre les candidatures qui ferment bientôt. */
function dessinerAccueil() {
  const bientot = donnees.offres.filter(o => o.limite && !estClose(o) && reste(o) <= 21 && !reglages.masquees.includes(o.source)).sort(TRIS.limite).slice(0, 12);
  $('#accueil').replaceChildren(el('h2', {}, 'À saisir bientôt'),
    el('p', {}, bientot.length ? 'Les candidatures qui ferment dans les trois semaines. Toutes les sources ne donnent pas de date limite.' : 'Aucune date limite connue dans les trois semaines. Choisissez une offre pour la lire ici.'),
    bientot.length > 0 && el('ol', {}, ...bientot.map(o => {
      const n = reste(o);
      return el('li', { className: n <= PROCHE ? 'proche' : '' }, el('span', { className: 'compte-jours', title: `Jusqu’au ${jourEcrit(o.limite)}` }, el('b', {}, fCourt.format(new Date(o.limite))), delai(n)),
        el('div', {}, lienOffre(o, o.titre), el('p', {}, [o.employeur, lieuDe(o)].filter(Boolean).join(' · '))));
    })));
}

function dessinerGarder() {
  const g = estGardee(ouverte), b = $('#l-garder');
  b.title = b.ariaLabel = g ? 'Retirer des offres enregistrées' : 'Enregistrer l’offre';
  b.setAttribute('aria-pressed', g);
}
function situerDansListe() {
  const i = ordre.findIndex(o => o.cle === ouverte.cle);
  $('#l-position').textContent = i < 0 ? '' : `${nb(i + 1)} / ${nb(ordre.length)}`;
  $('#l-avant').disabled = i <= 0;
  $('#l-apres').disabled = i < 0 || i >= ordre.length - 1;
  return i;
}

/** Boutons du haut : l'e-mail quand l'annonce donne une adresse de candidature, sinon le site. */
let adresse = null;
function dessinerActions(o) {
  const close = estClose(o), parMail = adresse && !close, site = $('#l-original'), mail = $('#l-courriel');
  mail.hidden = !parMail;
  if (parMail) { mail.href = courriel(adresse, o); mail.title = `Écrire à ${adresse}`; }
  site.href = o.lien;
  site.classList.toggle('principal', !parMail);
  site.classList.toggle('second', !!parMail);
  site.firstElementChild.textContent = estPdf(o) ? 'Ouvrir la fiche' : close || parMail ? 'Voir sur le site' : 'Postuler sur le site';
  site.ariaLabel = site.title = site.firstElementChild.textContent;
}
const estPdf = o => /\.pdf$/i.test(new URL(o.lien).pathname);
async function copierAdresse() {
  try { await navigator.clipboard.writeText(adresse); annoncer('Adresse copiée'); } catch { annoncer('Copie refusée par le navigateur'); }
}

function dessinerFiche(o) {
  dessinerActions(o);
  const s = sources.get(o.source), n = reste(o);
  $('#l-meta').replaceChildren(etiquetteSecteur(o), el('span', {}, `${s?.nom ?? o.source} · ${s?.officiel ? 'source officielle' : 'site privé'}`));
  $('#l-titre').textContent = o.titre;
  $('#l-date').textContent = datation(o);
  $('#l-etat').replaceChildren(...o.retiree ? [avis('Cette offre n’est plus dans la liste du site : elle a sans doute été pourvue ou retirée.')]
    : o.termine ? [avis('Ce recrutement est terminé : le site en a publié les résultats.')]
    : n < 0 && o.limite ? [avis(`Les candidatures sont closes depuis le ${jourEcrit(o.limite)}.`)] : []);
  const lieu = o.archipels.length && [lieuDe(o), ...o.communes.length && o.iles.includes('Tahiti') ? ['Tahiti'] : [], ...o.iles.length && !o.archipels.includes('Îles du Vent') ? o.archipels : []].join(', ');
  const champs = [['Employeur', o.employeur], ['Lieu', lieu], ['Contrat', contrats.get(o.contrat)],
    ['Date limite', o.limite ? el('span', { className: n >= 0 && n <= PROCHE ? 'proche' : '' }, `${jourEcrit(o.limite)}${n >= 0 ? `, ${delai(n)}` : ''}`) : el('span', { className: 'absent' }, 'Non précisée par la source')],
    ['Poste vacant le', o.vacance && jourEcrit(o.vacance)], [o.secteur === 'communes' ? 'Spécialité' : 'Métier', o.metier && simplifier(o.metier) !== simplifier(o.titre) && o.metier], ['Catégorie', o.categorie], ['Référence', o.reference], ['N° de poste', o.poste],
    ['Candidature par e-mail', adresse && !estClose(o) && el('button', { className: 'copier', title: 'Copier l’adresse', onclick: copierAdresse }, adresse)]];
  $('#l-champs').replaceChildren(...champs.filter(c => c[1]).map(([nom, v]) => el('div', {}, el('dt', {}, nom), el('dd', {}, v))));
}

function ouvrir(o) {
  if (ouverte) carteDe(ouverte.cle)?.removeAttribute('aria-current');
  ouverte = o;
  lues.delete(o.cle); lues.add(o.cle);
  garderLues();
  taire();
  $('#accueil').hidden = true;
  $('#fiche').hidden = false;
  document.body.classList.add('lecture');
  adresse = adresseCandidature(o.resume ?? '');
  dessinerFiche(o);
  dessinerGarder();
  const i = situerDansListe();
  if (i >= affichees) { affichees = i + PAR_PAGE; dessiner(); }
  const li = carteDe(o.cle);
  li?.classList.add('lue');
  li?.querySelector('.nouvelle')?.remove();
  li?.setAttribute('aria-current', 'true');
  li?.scrollIntoView({ block: 'nearest' });
  if (etroit.matches && !history.state?.lecture) history.pushState({ lecture: true }, '');
  $('#lecteur').scrollTop = 0;
  $('#l-article').focus({ preventScroll: true });
  chargerTexte(o).then(() => { if (ouverte === o) preparer([ordre[i + 1], ordre[i - 1]], true); });
}

const avis = (...t) => el('p', { className: 'avis' }, ...t);
let adressePdf = null;
function oublierPdf() { if (adressePdf) URL.revokeObjectURL(adressePdf); adressePdf = null; }

/** Certaines pages sont des formulaires : « libellé, valeur ». On les resserre et on ôte les rubriques vides. */
function resserrer(contenu) {
  for (const h of contenu.querySelectorAll('h3, h4')) {
    const v = h.nextElementSibling, apres = v?.nextElementSibling;
    if (!v?.matches('p') || apres && !apres.matches('h2, h3, h4')) continue;
    const t = v.textContent.trim();
    if (/^(néant|non renseigné)?$/i.test(t)) { h.remove(); v.remove(); }
    else if (t.length < 90) { v.prepend(el('b', {}, h.textContent.trim())); v.className = 'ligne'; h.remove(); }
  }
  return contenu;
}

/** Le texte avec une coupure entre les blocs : « rh@exemple.pf » ne doit pas se coller à la ligne suivante. */
function texteLignes(contenu) {
  const copie = contenu.cloneNode(true);
  for (const e of copie.querySelectorAll('br, p, li, h2, h3, td, th, div, blockquote')) e.after('\n');
  return copie.textContent;
}

async function lireFiche(o) {
  const r = await fetch(`/api/document?cle=${encodeURIComponent(o.cle)}`);
  if (!r.ok) throw Object.assign(new Error((await r.json()).erreur), { site: true });
  return r.blob();
}

async function chargerTexte(o) {
  const corps = $('#l-corps'), chemin = `/api/lecture?cle=${encodeURIComponent(o.cle)}`;
  oublierPdf();
  corps.replaceChildren(...[o.resume && el('p', {}, o.resume), el('div', { className: 'squelette', role: 'status', ariaLabel: 'Chargement de l’offre' }, ...Array.from({ length: 7 }, () => el('i')))].filter(Boolean));
  const indisponible = erreur => [avis(`Offre complète indisponible : ${erreur}. Ouvrez-la sur le site avec le bouton en haut.`), o.resume && el('p', {}, o.resume),
    !/refuse|n’existe plus|pas un PDF/.test(erreur) && el('button', { className: 'bouton', onclick: () => chargerTexte(o) }, 'Réessayer')];
  let noeuds, pdf = null;
  try {
    const page = estPdf(o) ? { document: true } : await fetch(chemin).then(r => r.json());
    if (page.document) {
      try { pdf = await lireFiche(o); } catch (e) { if (!e.site) throw e; noeuds = indisponible(e.message); }
    } else if (page.erreur) noeuds = indisponible(page.erreur);
    else if (page.sansTexte) noeuds = [o.resume && el('p', {}, o.resume), avis('Cette source ne donne qu’un extrait. Le texte complet est chez l’employeur ou son partenaire : passez par le bouton en haut.')];
    else {
      const { contenu, longueur, controle } = extraire(page, o.titre);
      if (ouverte === o) adresse = adresseCandidature(texteLignes(contenu)) ?? adresse;
      noeuds = controle ? [avis('Ce site demande une vérification humaine avant de montrer le texte. Ouvrez l’offre sur le site avec le bouton en haut.'), o.resume && el('p', {}, o.resume)]
        : longueur < 40 ? [avis('La page ne contient pas de texte lisible ici. Ouvrez-la sur le site avec le bouton en haut.'), o.resume && el('p', {}, o.resume), ...contenu.childNodes] : [...resserrer(contenu).childNodes];
      // La page donne parfois ce que la liste ne disait pas : date limite, lieu, contrat.
      if (ouverte === o) dessinerFiche(page.offre ?? o);
    }
  } catch { noeuds = [avis(`${COUPURE} Le texte de cette offre n’est pas gardé sur cet appareil.`), o.resume && el('p', {}, o.resume)]; }
  if (ouverte !== o) return; // une autre offre a été ouverte entre-temps
  if (pdf) {
    adressePdf = URL.createObjectURL(pdf);
    noeuds = [el('iframe', { className: 'pdf', title: `Fiche de l’offre : ${o.titre}`, src: `${adressePdf}#navpanes=0&view=FitH` })];
  }
  corps.replaceChildren(...noeuds.filter(Boolean));
}

function voisine(pas) {
  const suivante = ouverte && ordre[ordre.findIndex(o => o.cle === ouverte.cle) + pas];
  if (suivante) ouvrir(suivante);
}
function regleTaille(pas) {
  reglages.taille = Math.min(1.5, Math.max(.8, Math.round((reglages.taille + pas) * 10) / 10));
  ecrireStock('ohipa.reglages', reglages);
  $('#lecteur').style.setProperty('--taille', reglages.taille);
}
regleTaille(0);

function fermer({ retour = false } = {}) {
  if (!ouverte) return;
  const { cle } = ouverte;
  ouverte = null;
  oublierPdf();
  $('#l-corps').replaceChildren();
  $('#fiche').hidden = true;
  $('#accueil').hidden = false;
  document.body.classList.remove('lecture');
  if (!retour && history.state?.lecture) history.back();
  dessiner();
  viser(cle);
}
// Sur un petit écran, l'offre occupe tout l'écran : « Précédent » la referme.
addEventListener('popstate', () => { if (ouverte && !history.state?.lecture) fermer({ retour: true }); });
if (history.state?.lecture) history.replaceState(null, ''); // page rechargée pendant une lecture

$('#l-fermer').onclick = () => fermer();
$('#l-avant').onclick = () => voisine(-1);
$('#l-apres').onclick = () => voisine(1);
$('#l-moins').onclick = () => regleTaille(-.1);
$('#l-plus').onclick = () => regleTaille(.1);
$('#l-garder').onclick = () => basculerGarde(ouverte);

// ---------------------------------------------------------------- en-tête, sources, thème

function dessinerEtat() {
  const pannes = donnees.sources.filter(s => s.ok === false).length, b = $('#actualiser');
  document.body.classList.toggle('en-cours', donnees.enCours);
  b.disabled = donnees.enCours;
  $('#heure').textContent = donnees.maj ? fHeure.format(donnees.maj) : '';
  b.title = b.ariaLabel = donnees.enCours ? 'Actualisation en cours' : `Actualiser (mis à jour à ${fHeure.format(donnees.maj)})`;
  $('#pannes').hidden = !pannes;
  $('#pannes').textContent = pannes;
  $('#ouvrir-sources').title = $('#ouvrir-sources').ariaLabel = pannes ? `Sources, ${pannes} en panne` : 'Sources';
}

function dessinerSources() {
  const enLigne = new Map();
  for (const o of donnees.offres) if (!estClose(o)) enLigne.set(o.source, (enLigne.get(o.source) ?? 0) + 1);
  const site = (nom, url) => el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, nom);
  $('#liste-sources').replaceChildren(...donnees.secteurs.flatMap(([id, nom]) => [
    el('h3', {}, nom),
    ...donnees.sources.filter(s => s.secteur === id).map(s => {
      const coche = el('input', { type: 'checkbox', id: `s-${s.id}`, checked: !reglages.masquees.includes(s.id),
        onchange: e => regler({ masquees: e.target.checked ? reglages.masquees.filter(x => x !== s.id) : [...reglages.masquees, s.id] }) });
      const n = enLigne.get(s.id) ?? 0;
      const etat = s.ok === false ? `En panne : ${s.erreur}` : !s.ok && !n ? 'Pas encore lue' : n ? pluriel(n, 'offre') : 'Aucune offre ouverte en ce moment';
      return el('div', { className: 'source' }, coche,
        el('label', { htmlFor: `s-${s.id}` }, s.nom, el('small', { className: s.ok === false ? 'souci' : '' }, `${s.officiel ? 'Officiel' : 'Site privé'} · ${etat}`)), site('Ouvrir le site', s.site));
    }),
  ]), el('h3', {}, 'Sites à consulter directement'), el('p', { className: 'aide' }, 'ʻOhipa ne lit pas ces sites. Leurs offres n’apparaissent pas dans la liste.'),
  ...donnees.aConsulter.map(s => el('div', { className: 'source ailleurs' }, el('span', {}, s.nom, el('small', {}, s.raison)), site('Ouvrir le site', s.url))));
}

// ---------------------------------------------------------------- profil et notifications

let profil = nettoyerProfil(lireStock('ohipa.profil', {}));
const alertes = { actif: false, nouvelles: true, limites: true, ...lireStock('ohipa.alertes', {}) };

function changerProfil(modif) {
  profil = nettoyerProfil({ ...profil, ...modif });
  ecrireStock('ohipa.profil', profil);
  if (!sansProfil()) reglages.tri = 'profil';   // choisir ses critères, c'est vouloir les voir à l'œuvre
  regler({});
  dessinerProfil();
  synchroniser();
}
const basculer = (liste, v) => liste.includes(v) ? liste.filter(x => x !== v) : [...liste, v];

function dessinerProfil() {
  const actif = document.activeElement?.dataset.choix;
  const choix = (cle, valeurs) => el('div', { className: 'puces choisir' }, ...valeurs.map(([v, nom]) => {
    const b = el('button', { ariaPressed: String(profil[cle].includes(v)), onclick: () => changerProfil({ [cle]: basculer(profil[cle], v) }) }, nom);
    b.dataset.choix = `${cle} ${v}`;
    return b;
  }));
  const nomLieu = l => l.split('/')[1] ?? `${l} : tout`;
  const ajout = el('select', { ariaLabel: 'Ajouter un lieu', onchange: e => changerProfil({ lieux: [...profil.lieux, e.target.value] }) }, el('option', { value: '' }, 'Ajouter une île ou un archipel'),
    ...donnees.archipels.map(([a, iles]) => el('optgroup', { label: a }, ...[a, ...iles.map(i => `${a}/${i}`)].filter(l => !profil.lieux.includes(l)).map(l => el('option', { value: l }, nomLieu(l))))));
  ajout.dataset.choix = 'lieu';
  $('#p-criteres').replaceChildren(el('h3', {}, 'Métiers'), choix('domaines', donnees.domaines),
    el('h3', {}, 'Lieux'), ajout, profil.lieux.length > 0 && choix('lieux', profil.lieux.map(l => [l, `${nomLieu(l)} ×`])) || '',
    el('h3', {}, 'Contrats'), choix('contrats', donnees.contrats));
  if (actif) [...document.querySelectorAll('#p-criteres [data-choix]')].find(e => e.dataset.choix === actif)?.focus();
}

const criteres = () => ({ nouvelles: alertes.nouvelles, limites: alertes.limites, mots: donnees.perso.mots, profil, masquees: reglages.masquees, gardees: donnees.perso.favoris.filter(o => !estClose(o)).map(o => o.cle) });

function dessinerAlertes(message) {
  const non = empechement();
  $('#a-actif').checked = alertes.actif && !non;
  $('#a-actif').disabled = !!non;
  $('#a-choix').hidden = !alertes.actif || !!non;
  $('#a-nouvelles').checked = alertes.nouvelles;
  $('#a-limites').checked = alertes.limites;
  $('#a-etat').textContent = message ?? (non || !alertes.actif ? non
    : alertes.nouvelles && sansProfil() ? 'Choisissez un métier, un lieu ou un contrat, ou suivez un mot : sans cela, aucune nouvelle offre ne sera annoncée.'
    : `Envoyées entre 7 h et 20 h, heure de Tahiti.${LOCAL ? ' « Lancer Ohipa » doit tourner sur ce poste.' : ''}`);
}
function reglerAlertes(modif, message) {
  Object.assign(alertes, modif);
  ecrireStock('ohipa.alertes', alertes);
  dessinerAlertes(message);
}
async function basculerAlertes(e) {
  const veut = e.target.checked;
  e.target.disabled = true;
  try {
    if (veut) await activer(criteres()); else await desactiver();
    reglerAlertes({ actif: veut });
  } catch (x) { console.warn(x); dessinerAlertes(empechement() || `Notifications ${veut ? 'non activées' : 'toujours actives'} : ${x.message}.`); }
}

/** Tient le serveur au courant des critères, un peu après le dernier changement. */
let attenteSynchro = 0, dernierEnvoi = '';
function synchroniser() {
  if (!alertes.actif || empechement() || Notification.permission !== 'granted') return;
  clearTimeout(attenteSynchro);
  attenteSynchro = setTimeout(async () => {
    const c = criteres(), envoi = JSON.stringify(c);
    if (envoi === dernierEnvoi) return;
    try { await activer(c); dernierEnvoi = envoi; } catch (e) { console.warn('Critères de notification non transmis :', e.message); }
  }, 1500);
}

function ouvrirProfil() {
  if (!donnees) return;
  dessinerProfil();
  dessinerAlertes();
  $('#profil').showModal();
}
$('#ouvrir-profil').onclick = ouvrirProfil;
$('#fermer-profil').onclick = () => $('#profil').close();
$('#profil').addEventListener('close', () => { if (reglages.tri === 'profil' && sansProfil()) regler({ tri: 'recentes' }); });
$('#a-actif').onchange = basculerAlertes;
$('#a-nouvelles').onchange = e => { reglerAlertes({ nouvelles: e.target.checked }); synchroniser(); };
$('#a-limites').onchange = e => { reglerAlertes({ limites: e.target.checked }); synchroniser(); };
$('#a-essai').onclick = async () => {
  try { await essayer(); dessinerAlertes('Essai envoyé : il s’affiche d’ici une minute.'); } catch (e) { dessinerAlertes(`Essai non envoyé : ${e.message}.`); }
};

/** Suite d'un clic sur une notification. */
function suivreNotification({ cle, sujet }) {
  if (cle) {
    const o = donnees.offres.find(x => x.cle === cle) ?? donnees.perso.favoris.find(x => x.cle === cle);
    if (o) ouvrir(o); else annoncer('Cette offre n’est plus disponible.');
  } else if (sujet === 'nouvelles') { if (ouverte) fermer(); regler({ vue: 'toutes', tri: 'profil' }); }
}
navigator.serviceWorker?.addEventListener('message', e => { charger().then(() => { if (donnees) suivreNotification(e.data ?? {}); }); });
function suivreAdresse() {
  const p = new URLSearchParams(location.search);
  if (!p.has('offre') && !p.has('pour-moi')) return;
  history.replaceState(null, '', '/');
  suivreNotification({ cle: p.get('offre'), sujet: p.has('pour-moi') ? 'nouvelles' : '' });
}

function dessinerTheme() {
  const mode = document.documentElement.dataset.theme ?? (sombre.matches ? 'sombre' : 'clair');
  const b = $('#theme');
  b.dataset.mode = mode;
  b.title = b.ariaLabel = mode === 'sombre' ? 'Passer en thème clair' : 'Passer en thème sombre';
  $('meta[name=theme-color]').content = getComputedStyle($('.entete')).backgroundColor;   // barre de l'application installée
}
$('#theme').onclick = () => {
  const choix = $('#theme').dataset.mode === 'sombre' ? 'clair' : 'sombre';
  document.documentElement.dataset.theme = choix;
  try { localStorage.setItem('ohipa.theme', choix); } catch { /* choix valable pour cette visite */ }
  dessinerTheme();
};
sombre.addEventListener('change', dessinerTheme);
dessinerTheme();

// Sur le poste où il tourne, ʻOhipa se relance ; ailleurs, c'est la connexion ou le serveur qui manque.
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const COUPURE = LOCAL ? 'ʻOhipa est arrêté. Relancez « Lancer Ohipa ».' : 'Pas de connexion à ʻOhipa.';

function annoncerCoupure() {
  annoncer(donnees?.maj ? `${COUPURE} Offres du ${fLong.format(donnees.maj)} à ${fHeure.format(donnees.maj)}.` : COUPURE, { duree: 0, sujet: 'arret' });
}

async function charger() {
  clearTimeout(relance);
  try {
    const r = await fetch(`/api/offres?version=${encodeURIComponent(donnees?.version ?? '')}`);
    if (!r.ok) throw new Error(r.status);
    const neuves = await r.json(), copie = r.headers.has('X-Hors-Ligne');   // copie gardée par hors-ligne.js
    if (copie && donnees) throw new Error('hors ligne');
    if (copie) Object.assign(neuves, { version: '', enCours: false, jour: new Intl.DateTimeFormat('en-CA', { timeZone: neuves.fuseau }).format(Date.now()) });
    else taire('arret');
    if (neuves.inchange) donnees.enCours = neuves.enCours;
    else {
      const connues = donnees && new Set(donnees.offres.map(o => o.cle));
      donnees = neuves;
      sources = new Map(donnees.sources.map(s => [s.id, s]));
      nomsSources = new Map(donnees.sources.map(s => [s.id, s.nom]));
      domaines = new Map(donnees.domaines);
      contrats = new Map(donnees.contrats);
      secteurs = new Map(donnees.secteurs);
      preparerFormats(donnees.fuseau);
      chargerPerso();
      // Ne pas déplacer la liste sous les yeux de quelqu'un qui la parcourt : on propose les nouveautés.
      const parcourt = ordre.length && ($('#liste').scrollTop > 40 || ouverte);
      const n = parcourt && connues ? listeDeBase(reglages.vue).filter(o => !connues.has(o.cle)).length : 0;
      if (!parcourt) dessiner();
      else if (n) annoncer(n > 1 ? `${nb(n)} nouvelles offres` : '1 nouvelle offre', { action: 'Afficher', faire: () => dessiner({ haut: true }), duree: 0 });
      if ($('#sources').open) dessinerSources();
      if (!connues) suivreAdresse();
      synchroniser();
    }
    dessinerEtat();
    if (copie) annoncerCoupure();
  } catch (e) {
    if (e.message !== 'hors ligne') console.error(e);
    if (donnees) { donnees.enCours = false; dessinerEtat(); }
    document.body.classList.remove('en-cours');
    annoncerCoupure();
    $('#actualiser').disabled = false;
  }
  relance = setTimeout(charger, donnees?.enCours ? 2000 : 60_000);
}

$('#actualiser').onclick = async () => {
  await fetch('/api/actualiser', { method: 'POST' }).catch(() => {}); // charger() affiche la panne éventuelle
  charger();
};
function noterRecherche() {
  recherche = $('#recherche').value.trim();
  motsCherches = simplifier(recherche).split(/\s+/).filter(Boolean);
}
let attenteSaisie = 0;
$('#recherche').oninput = () => {
  clearTimeout(attenteSaisie);
  attenteSaisie = setTimeout(() => { noterRecherche(); affichees = PAR_PAGE; dessiner({ haut: true }); }, 120);
};
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]') || e.target.closest?.('input, textarea, select')) return;
  if (e.key === '/') { e.preventDefault(); $('#recherche').select(); }
  else if (e.key === 'Escape') fermer();
  else if (e.key === 'ArrowLeft') voisine(-1);
  else if (e.key === 'ArrowRight') voisine(1);
});
for (const [id, cle] of [['#f-domaine', 'domaine'], ['#f-lieu', 'lieu'], ['#f-contrat', 'contrat']]) $(id).onchange = e => regler({ [cle]: e.target.value });
$('#tri').onchange = e => { regler({ tri: e.target.value }); if (reglages.tri === 'profil' && sansProfil()) ouvrirProfil(); };
$('#non-lues').onchange = e => regler({ nonLues: e.target.checked });
$('#closes').onchange = e => regler({ closes: e.target.checked });
$('#effacer').onclick = effacerFiltres;
$('#tout-lu').onclick = toutMarquerLu;
$('#ouvrir-sources').onclick = () => { if (donnees) { dessinerSources(); $('#sources').showModal(); } };
$('#fermer-sources').onclick = () => $('#sources').close();
document.addEventListener('visibilitychange', () => { if (!document.hidden) charger(); });
addEventListener('pagehide', () => ecrireStock('ohipa.visite', Date.now()));
charger();

// ---------------------------------------------------------------- application installable

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/hors-ligne.js').catch(e => console.warn('Mode hors ligne indisponible :', e.message));
let invite = null;   // proposée par Chrome et Edge quand l'installation est possible
addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; $('#installer').hidden = false; });
addEventListener('appinstalled', () => { $('#installer').hidden = true; });
$('#installer').onclick = async () => {
  $('#installer').hidden = true;   // une invite ne sert qu'une fois ; le navigateur en redonne une si l'on refuse
  await invite?.prompt();
  invite = null;
};
