// ʻOhipa : serveur local, sans dépendance. Lancer avec « node serveur.mjs ».
import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import tls from 'node:tls';
import dns from 'node:dns/promises';
import net from 'node:net';
import { abreger, cleLien, FUSEAU, jourLocal, lireDate, lireJour } from './analyse.mjs';
import { aDesDetails, details, lire, montrer } from './extracteurs.mjs';
import { aAnnoncer, clePublique, creerCles, lireAbonne, noterAnnonce, pousser } from './notifications.mjs';
import { ARCHIPELS, contrat, CONTRATS, domaine, DOMAINES, situer } from './referentiel.mjs';

const [vMaj, vMin] = process.versions.node.split('.').map(Number);
if (vMaj < 22 || vMaj === 22 && vMin < 19) { console.error(`Node.js 22.19 ou plus récent est nécessaire (version installée : ${process.versions.node}). https://nodejs.org`); process.exit(1); }

// Réseau d'entreprise filtré (Zscaler…) : son certificat est connu de Windows, pas de Node.
// On ajoute donc les certificats du système ; la vérification reste active.
if (tls.setDefaultCACertificates) {
  tls.setDefaultCACertificates([...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])]);
}

const PORT = Number(process.env.PORT) || 4181;
const ADRESSE = `http://localhost:${PORT}`;
const JOUR = 86_400_000;
const INTERVALLE = 30 * 60_000;   // actualisation automatique : les offres changent peu dans la journée
const REPOS = 60_000;             // délai minimal entre deux actualisations manuelles
const DELAI = 25_000;
const SIMULTANES = 8;
const OUBLI = 30 * JOUR;          // une offre retirée ou close reste consultable ce temps-là
const FICHES_PAR_TOUR = 80;       // pages d'offres lues pour compléter les champs, à chaque actualisation
const REESSAI = 6 * 3600_000;     // une fiche en échec trois fois est retentée après ce délai
const FICHE_VALABLE = 3 * JOUR;   // au-delà, la page est relue : une date limite peut changer
const TAILLE_MAX = 25_000_000;
const PAGE_VALABLE = 60 * 60_000; // durée de vie d'une page lue
const MEMOIRE_PAGES = 60_000_000; // caractères gardés au total
const PREPARATIONS = 3;           // pages lues d'avance en même temps
const ABONNES_MAX = 5000;
const NUIT = [20, 7];             // heures de Tahiti entre lesquelles aucune notification ne part

const ici = f => new URL(f, import.meta.url);
const SECTEURS = [['pays', 'Pays'], ['communes', 'Communes'], ['etat', 'État'], ['prive', 'Privé']];

const { sources, aConsulter } = JSON.parse(await readFile(ici('./sources.json'), 'utf8'));
for (const s of sources) {
  if (!s.id || !s.nom || !s.url || !SECTEURS.some(([r]) => r === s.secteur)) throw new Error(`sources.json : entrée incomplète ${JSON.stringify(s)}`);
}
const parId = new Map(sources.map(s => [s.id, s]));

const metierDe = (o, s) => { const d = domaine(o.titre, o.metier); return d === 'autre' && s.domaine || d; };
let offres = new Map();           // clé -> offre
let parcours = {};                // source paginée -> date du dernier parcours complet
const etats = new Map(sources.map(s => [s.id, { ok: null, erreur: null }]));
let maj = null, enCours = null, debut = 0, version = 0;

try {
  const c = JSON.parse(await readFile(ici('./donnees/offres.json'), 'utf8'));
  offres = new Map(c.offres.filter(o => parId.has(o.source)).map(o => [o.cle, { ...o, domaine: metierDe(o, parId.get(o.source)) }]));
  ({ maj, parcours = {} } = c);
} catch (e) {
  if (e.code !== 'ENOENT') {
    const copie = `./donnees/offres.json.corrompu-${Date.now()}`;
    await rename(ici('./donnees/offres.json'), ici(copie)).catch(() => {});
    console.warn(`Archive locale illisible (${e.message}), mise de côté dans ${copie.slice(2)} ; on repart de zéro.`);
  }
}

// Offres enregistrées et mots suivis sont dans le navigateur de chacun (public/perso.js). L'ancien fichier commun
// n'est relu que sur un poste personnel, pour y être repris : un serveur partagé ne le montre à personne.
const PARTAGE = !!(process.env.HOTE || process.env.HOTES_AUTORISES);
const ancienPerso = PARTAGE ? undefined : await readFile(ici('./donnees/perso.json'), 'utf8').then(JSON.parse).catch(e => {
  if (e.code !== 'ENOENT') console.warn(`donnees/perso.json est illisible (${e.message}) : vos anciennes offres enregistrées ne sont pas reprises.`);
});

let ecritures = Promise.resolve();   // une écriture à la fois : deux écritures du même fichier se mélangeraient
function enregistrer(nom, contenu) {
  const texte = JSON.stringify(contenu);   // instantané pris maintenant, écrit à son tour
  const fait = ecritures.then(async () => {
    await mkdir(ici('./donnees/'), { recursive: true });
    await writeFile(ici(`./donnees/${nom}.tmp`), texte);
    await rename(ici(`./donnees/${nom}.tmp`), ici(`./donnees/${nom}.json`));
  });
  ecritures = fait.catch(() => {});
  return fait;
}
const archiver = () => enregistrer('offres', { maj, parcours, offres: [...offres.values()] })
  .catch(e => console.warn('Archive locale non enregistrée :', e.message));

// ---------------------------------------------------------------- réseau

const tours = new Map();   // sources qui demandent un délai entre deux lectures (robots.txt « Crawl-delay »)
function chacunSonTour(s) {
  if (!s?.attente) return null;
  const tour = (tours.get(s.id) ?? Promise.resolve());
  tours.set(s.id, tour.then(() => new Promise(r => setTimeout(r, s.attente * 1000))));
  return tour;
}

const privee = ip => net.isIPv4(ip)
  ? /^(10|127|0)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)
  : /^(::1?|f[cd]|fe[89ab])/i.test(ip) || /^::ffff:/i.test(ip) && privee(ip.slice(7));
/** Refuse les adresses du réseau local : une source ne doit pas pouvoir viser la machine ou la box. */
async function verifierHote(url) {
  const { hostname } = new URL(url), h = hostname.replace(/^\[|\]$/g, '');
  const adresses = net.isIP(h) ? [h] : (await dns.lookup(h, { all: true })).map(a => a.address);
  if (adresses.some(privee)) throw new Error('adresse du réseau local refusée');
}

async function demander(url, { methode = 'GET', source } = {}) {
  await verifierHote(url);
  await chacunSonTour(source);
  const r = await fetch(url, {
    method: methode, signal: AbortSignal.timeout(DELAI),
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) VeilleEmploi/1.0', Accept: 'text/html, application/rss+xml, application/xml, application/json;q=0.9, */*;q=0.5', 'Accept-Language': 'fr' },
  });
  if (!r.ok) { await r.body?.cancel(); throw new Error(`le site a répondu ${r.status}`); }
  if (Number(r.headers.get('content-length')) > TAILLE_MAX && methode === 'GET') { await r.body?.cancel(); throw new Error('page trop lourde'); }
  return r;
}

/** Corps de la réponse, interrompu au-delà de TAILLE_MAX même sans Content-Length. */
async function lireCorps(r) {
  const morceaux = [];
  let total = 0;
  for await (const m of r.body ?? []) {
    total += m.length;
    if (total > TAILLE_MAX) { await r.body.cancel().catch(() => {}); throw new Error('page trop lourde'); }
    morceaux.push(m);
  }
  return Buffer.concat(morceaux);
}

async function telecharger(url, { page = false, source } = {}) {
  const r = await demander(url, { source });
  const genre = r.headers.get('content-type') ?? '';
  if (page && /pdf|octet-stream|msword|officedocument|^(image|video|audio)\//.test(genre)) {
    await r.body?.cancel();
    throw Object.assign(new Error('cette offre est un document, pas une page'), { document: /pdf|octet-stream/.test(genre) });
  }
  const octets = await lireCorps(r);
  const tete = new TextDecoder('latin1').decode(octets.subarray(0, 3000));
  const jeu = /charset=["']?([\w-]+)/i.exec(genre)?.[1] ?? /(?:encoding|charset)=["']?([\w-]+)/i.exec(tete)?.[1] ?? 'utf-8';
  return { contenu: new TextDecoder(jeu).decode(octets), base: r.url };
}

/** Un second essai si la connexion a échoué (pas si le site a répondu non). */
const avecReprise = f => f().catch(e => {
  if (!e.cause?.code || /CERT|SIGNATURE|ENOTFOUND/.test(e.cause.code)) throw e;
  return f();
});

function expliquer(e) {
  if (/répondu 40[13]$/.test(e.message)) return 'le site refuse la lecture automatique';
  if (/répondu 404$/.test(e.message)) return 'la page n’existe plus sur le site';
  if (e.name === 'TimeoutError') return `pas de réponse en ${DELAI / 1000} s`;
  const code = e.cause?.code;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'site introuvable (connexion Internet ?)';
  if (/CERT|SIGNATURE/.test(code ?? '')) return `certificat de sécurité invalide (${code})`;
  if (/TIMEOUT|ETIMEDOUT/.test(code ?? '')) return 'le site ne répond pas';
  if (/ECONNRESET|SOCKET|ECONNREFUSED/.test(code ?? '')) return 'connexion interrompue par le site';
  if (e instanceof SyntaxError || e instanceof TypeError) return 'réponse illisible (le format du site a peut-être changé)';
  return code ?? e.message;
}

// ---------------------------------------------------------------- lecture des sources

const cleDe = o => cleLien(o.lien) + (o.id ? `#${o.id}` : '');

/** Offre brute -> offre rangée. Un champ que la source ne donne pas reste vide. */
function ranger(o, s, i) {
  const ancien = offres.get(cleDe(o)), maintenant = Date.now();
  let lieu = situer(o.lieu);
  const lieuTitre = !lieu.archipels.length; // la fiche, si elle nomme un lieu, sera plus précise que le titre
  if (lieuTitre) lieu = situer(o.titre);
  let date;
  if (o.ilYA != null) date = ancien ? { ts: ancien.ts, jourSeul: true, dateType: ancien.dateType } : { ...lireDate(jourLocal(maintenant - o.ilYA * JOUR)), dateType: o.auMoins ? 'avant' : 'publication' };
  else {
    const lue = o.date && lireDate(o.date, { fuseau: FUSEAU });
    if (lue && lue.ts <= maintenant) date = { ...lue, dateType: 'publication' };
    // Site qui remet ses annonces au jour même : on retient la plus ancienne date vue, sans la dire « de publication ».
    if (date && s.republie) date = { ts: Math.min(ancien?.ts ?? date.ts, date.ts), jourSeul: true, dateType: 'reperage' };
    date ??= ancien ? { ts: ancien.ts, jourSeul: ancien.jourSeul, dateType: ancien.dateType } : { ts: maintenant, jourSeul: true, dateType: 'reperage' };
  }
  return {
    cle: cleDe(o), source: s.id, secteur: s.secteur, titre: o.titre, lien: o.lien, resume: abreger(o.resume || o.contenu || ''),
    employeur: o.employeur || s.employeur || null, ...lieu, lieuTitre, contrat: contrat(o.contrat) ?? s.contrats?.[i] ?? s.contrat ?? contrat(/\bCD[ID]\b|^(?:offre de )?(?:stage|stagiaire|alternan\w+|apprenti)\b/i.exec(o.titre)?.[0]),
    domaine: metierDe(o, s), metier: o.metier || null, reference: o.reference || null, poste: o.poste || null, categorie: o.categorie || null,
    limite: lireJour(o.limite), ...date, corps: o.corps, vu: ancien?.vu ?? maintenant, detail: ancien?.detail, detailLe: ancien?.detailLe, essais: ancien?.essais, essaiLe: ancien?.essaiLe, retiree: null,
    documentDate: o.dateDocument && !ancien?.dateLue ? true : undefined, dateLue: ancien?.dateLue,
  };
}

const filtresCache = new Map();
function filtres(s) {
  if (!filtresCache.has(s.id)) filtresCache.set(s.id, { exclure: s.exclure && new RegExp(s.exclure, 'i'), inclure: s.inclure && new RegExp(s.inclure, 'i') });
  return filtresCache.get(s.id);
}

function recevoir(s, bruts, i = 0) {
  const { exclure, inclure } = filtres(s);
  const plusVieux = jourLocal(Date.now() - OUBLI), cles = [];
  for (const o of bruts) {
    if (!o.titre || !o.lien || exclure?.test(o.titre) || inclure && !inclure.test(o.titre)) continue;
    const r = ranger(o, s, i);
    if (r.limite < plusVieux && r.limite || o.expiree && !r.limite) continue;
    if (!s.complet && s.jours && r.ts < Date.now() - s.jours * JOUR) continue;
    if (offres.has(r.cle) && offres.get(r.cle).source !== s.id) continue;
    offres.set(r.cle, r);
    cles.push(r.cle);
  }
  version++;
  return cles;
}

/** Les offres qu'une liste complète ne montre plus ont été retirées par l'employeur. */
function retirerAbsentes(s, vues) {
  const garde = new Set(vues);
  const connues = [...offres.values()].filter(o => o.source === s.id && !o.retiree).length;
  // Une liste qui perd plus de la moitié de ses offres d'un coup est plus probablement une page cassée qu'un vrai retrait.
  if (connues >= 10 && garde.size < connues / 2) throw new Error('liste anormalement courte (le format du site a peut-être changé)');
  for (const o of offres.values()) if (o.source === s.id && !garde.has(o.cle)) o.retiree ??= Date.now();
}

async function lireListe(s, url) {
  const { contenu, base } = await avecReprise(() => telecharger(url, { source: s }));
  return lire(s.type, contenu, base);
}

async function lireSource(s) {
  if (s.pages) return lirePages(s);
  const lus = []; // une page à la fois : inutile de presser un même site
  for (const u of [s.url].flat()) lus.push(...await Promise.allSettled([lireListe(s, u)]));
  const echec = lus.find(l => l.status === 'rejected');
  if (lus.every(l => l.status === 'rejected')) throw echec.reason;
  // Une liste vide est presque toujours une page qui a changé : on le signale au lieu de se taire.
  if (!lus.some(l => l.value?.length) && !s.peutEtreVide) throw new Error('aucune offre lisible (le format du site a peut-être changé)');
  const vues = [];
  lus.forEach((l, i) => vues.push(...recevoir(s, l.value ?? [], i)));
  if (s.complet && !echec) retirerAbsentes(s, vues);
  if (echec) throw new Error(`liste lue en partie : ${expliquer(echec.reason)}`);
}

/** Liste sur plusieurs pages : parcours complet une fois par jour, sinon jusqu'aux offres déjà connues. */
async function lirePages(s) {
  const complet = Date.now() - (parcours[s.id] ?? 0) > JOUR, plancher = Date.now() - s.jours * JOUR;
  const commence = Date.now(), vues = new Set(), lots = complet ? PREPARATIONS : 1;
  for (let page = 1, fini = false; !fini && page < 400; page += lots) {
    const lues = await Promise.all(Array.from({ length: lots }, (_, i) => lireListe(s, s.url.replace('{page}', page + i))));
    for (const l of lues) {
      if (!l.length) throw new Error('aucune offre lisible (le format du site a peut-être changé)');
      const connues = l.every(o => offres.has(cleDe(o))), repetee = l.every(o => vues.has(cleDe(o)));
      const dates = l.map(o => o.date && lireDate(o.date)).filter(Boolean), anciennes = dates.length > 0 && dates.every(d => d.ts < plancher);
      recevoir(s, l);
      for (const o of l) vues.add(cleDe(o));
      if (repetee || anciennes || !complet && connues) { fini = true; break; }
    }
  }
  if (complet) { retirerAbsentes(s, vues); parcours[s.id] = commence; }
}

function actualiser() {
  if (enCours || Date.now() - debut < REPOS) return enCours;
  debut = Date.now();
  return enCours = (async () => {
    const file = [...sources];
    await Promise.all(Array.from({ length: SIMULTANES }, async () => {
      for (let s; (s = file.shift());) {
        const etat = etats.get(s.id);
        try { await lireSource(s); Object.assign(etat, { ok: true, erreur: null }); }
        catch (e) {
          Object.assign(etat, { ok: false, erreur: expliquer(e) });
          console.warn(`  ! ${s.nom} : ${etat.erreur}`);
        }
        version++;
      }
    }));
    menage();
    maj = Date.now();
    const ok = [...etats.values()].filter(e => e.ok).length;
    console.log(`${new Date(maj).toLocaleTimeString('fr-FR', { timeZone: FUSEAU })}  ${offres.size} offres, ${ok}/${sources.length} sources à jour`);
    await archiver();
    // En arrière-plan, sans retenir l'affichage. Les notifications attendent les compléments : lieu et date limite en viennent parfois.
    completer().catch(e => console.warn('Compléments non lus :', e.message)).then(notifier).catch(e => console.warn('Notifications non envoyées :', e.message));
  })().finally(() => { enCours = null; version++; });
}

function menage() {
  const ancienJour = jourLocal(Date.now() - OUBLI);
  for (const [k, o] of offres) {
    const s = parId.get(o.source);
    if (o.retiree && o.retiree < Date.now() - OUBLI || o.limite && o.limite < ancienJour || !s.complet && s.jours && o.ts < Date.now() - s.jours * JOUR) offres.delete(k);
  }
}

let complements = false;
/** Date des fiches PDF, et champs que seule la page de l'offre donne (lieu, contrat, date limite…). */
async function completer() {
  if (complements) return;
  complements = true;
  try {
    const file = [...offres.values()].filter(o => !o.retiree && ((o.essais ?? 0) < 3 || Date.now() - (o.essaiLe ?? 0) > REESSAI) && (o.documentDate || Date.now() - (o.detailLe ?? 0) > FICHE_VALABLE && !parId.get(o.source).pages && !parId.get(o.source).attente && aDesDetails(parId.get(o.source).type)))
      .sort((a, b) => b.ts - a.ts).slice(0, FICHES_PAR_TOUR);
    if (!file.length) return;
    await Promise.all(Array.from({ length: PREPARATIONS }, async () => {
      for (let o; (o = file.shift());) {
        const source = parId.get(o.source);
        try {
          if (o.documentDate) {
            const r = await demander(o.lien, { methode: 'HEAD', source });
            const ts = Date.parse(r.headers.get('last-modified') ?? '');
            noter(o.cle, { documentDate: undefined, dateLue: true, ...ts <= Date.now() && { ts, jourSeul: true, dateType: 'document' } });
          } else {
            const { contenu } = await telecharger(o.lien, { page: true, source });
            completerAvec(o, contenu);
          }
        } catch { noter(o.cle, { essais: (o.essais ?? 0) + 1, essaiLe: Date.now() }); /* l'offre reste lisible sans ces champs */ }
      }
    }));
    maj = Date.now();
    await archiver();
  } finally { complements = false; }
}
function noter(cle, champs) { const o = offres.get(cle); if (o) { Object.assign(o, champs); version++; } }
const completerAvec = (o, html) => { const s = parId.get(o.source); if (s && aDesDetails(s.type)) noter(o.cle, { detail: details(s.type, html), detailLe: Date.now(), essais: 0 }); };

// ---------------------------------------------------------------- notifications

const lireDonnees = nom => readFile(ici(`./donnees/${nom}.json`), 'utf8').then(JSON.parse).catch(async e => {
  if (e.code === 'ENOENT') return;
  const copie = `./donnees/${nom}.json.corrompu-${Date.now()}`;
  await rename(ici(`./donnees/${nom}.json`), ici(copie)).catch(() => {});
  console.warn(`donnees/${nom}.json est illisible (${e.message}), mis de côté dans ${copie.slice(2)} : les appareils se réabonneront à leur prochaine visite.`);
});
// Un abonné n'a ni nom ni e-mail : l'adresse donnée par son navigateur, ses critères, et ce qui lui a déjà été annoncé.
const abonnes = new Map((await lireDonnees('abonnes') ?? []).map(a => [a.endpoint, a]));
let clesPush = await lireDonnees('cles-push');
if (!clesPush) await enregistrer('cles-push', clesPush = creerCles()).catch(e => console.warn('Clés de notification non enregistrées :', e.message));
const garderAbonnes = () => enregistrer('abonnes', [...abonnes.values()]);
const CONTACT = `https://${process.env.HOTES_AUTORISES?.split(',')[0].trim() || 'localhost'}`;   // demandé par la norme, pour joindre l'exploitant
const heureLocale = new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, hour: 'numeric', hourCycle: 'h23' });

let tournee = false;
async function notifier() {
  const heure = parseInt(heureLocale.format(Date.now()), 10);
  if (tournee || !abonnes.size || heure >= NUIT[0] || heure < NUIT[1]) return;
  tournee = true;
  try {
    const contexte = { jour: jourLocal(Date.now()), contrats: new Map(CONTRATS), sources: new Map(sources.map(s => [s.id, s.nom])) };
    const liste = [...offres.values()].map(montrer), file = [...abonnes.keys()];
    let envoyees = 0;
    await Promise.all(Array.from({ length: SIMULTANES }, async () => {
      for (let cle; (cle = file.shift());) {
        try {
          for (const { message, suite } of aAnnoncer(abonnes.get(cle), liste, contexte)) {
            if (!await pousser(abonnes.get(cle), message, clesPush, CONTACT)) { abonnes.delete(cle); break; }
            envoyees++;
            if (!abonnes.has(cle)) break;                 // désabonné pendant l'envoi
            noterAnnonce(abonnes.get(cle), suite);        // relu ici : ses critères ont pu changer pendant l'envoi
          }
        } catch (e) { console.warn('Notification non envoyée, nouvel essai au prochain tour :', expliquer(e)); }
      }
    }));
    await garderAbonnes();
    if (envoyees) console.log(`${envoyees} notification${envoyees > 1 ? 's' : ''} envoyée${envoyees > 1 ? 's' : ''}`);
  } finally { tournee = false; }
}

/** Réponse à la page : [code, contenu]. */
async function abonner(d) {
  const ancien = abonnes.get(d?.endpoint), a = lireAbonne(d, ancien);
  if (!a) return [400, { erreur: 'ce navigateur utilise un service de notification inconnu' }];
  if (!ancien && abonnes.size >= ABONNES_MAX) return [503, { erreur: 'trop d’abonnés sur ce serveur' }];
  abonnes.set(a.endpoint, a);
  await garderAbonnes();
  return [200, {}];
}
async function essayer(d) {
  const a = abonnes.get(d?.endpoint);
  if (!a) return [404, { erreur: 'abonnement inconnu' }];
  if (Date.now() - a.essai < 10_000) return [429, { erreur: 'un essai vient de partir' }];
  a.essai = Date.now();
  try {
    if (await pousser(a, { titre: 'ʻOhipa peut vous prévenir', texte: 'Les notifications fonctionnent sur cet appareil.', sujet: 'essai' }, clesPush, CONTACT)) return [200, {}];
    abonnes.delete(a.endpoint);
    await garderAbonnes();
    return [410, { erreur: 'abonnement expiré' }];
  } catch (e) { return [502, { erreur: expliquer(e) }]; }
}

// ---------------------------------------------------------------- lecture d'une offre

const pages = new Map();     // pages lues, en mémoire seulement
const lectures = new Map();  // lectures en cours : un clic rejoint celle qui a commencé d'avance
const refus = new Set();     // sources qui refusent la lecture : inutile de les solliciter d'avance
let poids = 0;
const trouver = cle => offres.get(cle);
const estDocument = o => /\.pdf$/i.test(new URL(o.lien).pathname);

function oublierPage(cle) {
  poids -= pages.get(cle)?.page.html.length ?? 0;
  pages.delete(cle);
}

function lirePage(o) {
  const garde = pages.get(o.cle);
  if (garde && Date.now() - garde.le < PAGE_VALABLE) return Promise.resolve(garde.page);
  if (!lectures.has(o.cle)) lectures.set(o.cle, telechargerPage(o).then(page => {
    refus.delete(o.source);
    completerAvec(o, page.html);
    oublierPage(o.cle);
    pages.set(o.cle, { page, le: Date.now() });
    poids += page.html.length;
    while (poids > MEMOIRE_PAGES && pages.size > 1) oublierPage(pages.keys().next().value);
    return page;
  }).catch(e => {
    if (/répondu 40[13]$/.test(e.message)) refus.add(o.source);
    throw e;
  }).finally(() => lectures.delete(o.cle)));
  return lectures.get(o.cle);
}

async function telechargerPage(o) {
  const source = parId.get(o.source);
  if (estDocument(o)) throw Object.assign(new Error('cette offre est un document, pas une page'), { document: true });
  // La page carrières de Recruitee est fabriquée en JavaScript : on lit le texte dans son interface publique.
  if (source?.type === 'recruitee') {
    const { contenu } = await avecReprise(() => telecharger(`${source.url}${new URL(o.lien).pathname.split('/').pop()}`));
    const { description = '', requirements = '' } = JSON.parse(contenu).offer;
    return { html: `<main>${description}<h2>Profil recherché</h2>${requirements}</main>`, base: o.lien };
  }
  const { contenu, base } = await avecReprise(() => telecharger(o.lien, { page: true, source }));
  const fin = source?.fin ? contenu.indexOf(source.fin) : -1;
  return { html: fin > 0 ? contenu.slice(0, fin) : contenu, base };
}

let aPreparer = [], preparateurs = 0;
/** Lit d'avance les offres que l'utilisateur a sous les yeux. Une nouvelle liste remplace l'ancienne. */
function preparer(cles, urgent) {
  const liste = cles.map(trouver).filter(o => o && !refus.has(o.source) && (urgent || !estDocument(o)) && !parId.get(o.source)?.attente && !parId.get(o.source)?.sansTexte);
  if (urgent) { for (const o of liste.slice(0, 3)) (estDocument(o) ? lireDocument(o) : lirePage(o)).catch(() => {}); return; } // l'erreur sera montrée au clic
  aPreparer = liste;
  while (preparateurs < PREPARATIONS && aPreparer.length) {
    preparateurs++;
    (async () => {
      for (let o; (o = aPreparer.shift());) if (!refus.has(o.source)) await lirePage(o).catch(() => {});
    })().finally(() => { preparateurs--; });
  }
}

const fiches = new Map();   // dernières fiches PDF, en mémoire seulement
/** Fiche PDF relayée telle quelle, pour l'afficher dans l'application. */
function lireDocument(o) {
  if (!fiches.has(o.cle)) {
    const lue = telechargerDocument(o);
    fiches.set(o.cle, lue);
    lue.catch(() => fiches.delete(o.cle));
    if (fiches.size > 12) fiches.delete(fiches.keys().next().value);
  }
  return fiches.get(o.cle);
}
async function telechargerDocument(o) {
  const r = await avecReprise(() => demander(o.lien, { source: parId.get(o.source) }));
  const octets = await lireCorps(r);
  if (!octets.subarray(0, 1024).includes('%PDF')) throw new Error('ce document n’est pas un PDF');
  return octets;
}

async function corpsJson(req, max = 20_000) {
  const morceaux = [];
  let total = 0;
  for await (const m of req) { if ((total += m.length) > max) throw new Error('requête trop longue'); morceaux.push(m); }
  return JSON.parse(Buffer.concat(morceaux).toString('utf8'));
}

// ---------------------------------------------------------------- serveur

const FICHIERS = { '/': ['index.html', 'text/html'], '/logo.svg': ['logo.svg', 'image/svg+xml'], '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'], '/lecture.js': ['lecture.js', 'text/javascript'], '/theme.js': ['theme.js', 'text/javascript'], '/perso.js': ['perso.js', 'text/javascript'],
  '/affinite.js': ['affinite.js', 'text/javascript'], '/postuler.js': ['postuler.js', 'text/javascript'], '/alertes.js': ['alertes.js', 'text/javascript'],
  '/hors-ligne.js': ['hors-ligne.js', 'text/javascript'], '/manifeste.webmanifest': ['manifeste.webmanifest', 'application/manifest+json'],
  ...Object.fromEntries(['192', '512', 'apple', 'masquable'].map(n => [`/icone-${n}.png`, [`icone-${n}.png`, 'image/png']])) };
// En conteneur derrière un proxy : HOTES_AUTORISES=ohipa.exemple.fr (séparés par des virgules).
const HOTES = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, ...(process.env.HOTES_AUTORISES ?? '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean)]);
const origineAutorisee = o => { try { return HOTES.has(new URL(o).host.toLowerCase()); } catch { return false; } };
const COMMUNS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' https:; frame-src blob:; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

const serveur = createServer(async (req, res) => {
  const envoyer = (code, type, corps) => {
    res.writeHead(code, { ...COMMUNS, 'Content-Type': `${type}; charset=utf-8`, 'Content-Security-Policy': CSP });
    res.end(corps);
  };
  const json = (code, o) => envoyer(code, 'application/json', JSON.stringify(o));
  try {
    // Un autre site ne doit pas pouvoir se faire passer pour cette page.
    if (!HOTES.has(req.headers.host?.toLowerCase())) return envoyer(403, 'text/plain', 'Hôte refusé');
    const { pathname: chemin, searchParams } = new URL(req.url, ADRESSE);
    // Une page d'un autre site ne doit pas pouvoir écrire ici : seules les requêtes de cette page passent.
    if (req.method !== 'GET' && (req.headers['sec-fetch-site'] ?? 'same-origin') !== 'same-origin' || req.method !== 'GET' && req.headers.origin && !origineAutorisee(req.headers.origin)) return envoyer(403, 'text/plain', 'Origine refusée');
    if (req.method === 'POST' && chemin === '/api/actualiser') { actualiser(); return json(202, {}); }
    if (req.method === 'PUT' && chemin === '/api/preparer') {
      const { cles, urgent } = await corpsJson(req);
      if (!Array.isArray(cles)) return json(400, {});
      preparer(cles.slice(0, 30), urgent === true);
      return json(202, {});
    }
    if (req.method === 'PUT' && chemin === '/api/abonnement') return json(...await abonner(await corpsJson(req, 150_000)));
    if (req.method === 'DELETE' && chemin === '/api/abonnement') { if (abonnes.delete((await corpsJson(req)).endpoint)) await garderAbonnes(); return json(200, {}); }
    if (req.method === 'POST' && chemin === '/api/essai') return json(...await essayer(await corpsJson(req)));
    if (req.method !== 'GET') return envoyer(405, 'text/plain', 'Méthode refusée');
    if (chemin === '/api/cle-push') return json(200, { cle: clePublique(clesPush) });
    if (chemin === '/api/lecture' || chemin === '/api/document') {
      const o = trouver(searchParams.get('cle'));
      if (!o) return json(404, { erreur: 'elle n’existe plus dans ʻOhipa' });
      try {
        if (chemin === '/api/lecture') {
          if (parId.get(o.source)?.sansTexte) return json(200, { sansTexte: true });
          const page = await lirePage(o);
          return json(200, { ...page, corps: o.corps ?? parId.get(o.source)?.corps ?? null, offre: montrer(trouver(o.cle)) });
        }
        const octets = await lireDocument(o);
        res.writeHead(200, { ...COMMUNS, 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline', 'Content-Security-Policy': "frame-ancestors 'self'" });
        return res.end(octets);
      } catch (e) { return json(502, { erreur: expliquer(e), document: !!e.document }); }
    }
    if (chemin === '/api/offres') {
      const jour = jourLocal(Date.now()), etat = `${version}-${jour}`;
      if (searchParams.get('version') === etat) return json(200, { application: 'ohipa', version: etat, inchange: true, enCours: !!enCours });
      return json(200, {
        application: 'ohipa', version: etat, jour, ancienPerso, maj, enCours: !!enCours, fuseau: FUSEAU, secteurs: SECTEURS, domaines: DOMAINES, contrats: CONTRATS, archipels: ARCHIPELS, aConsulter,
        sources: sources.map(({ id, nom, secteur, officiel, site, url }) => ({ id, nom, secteur, officiel, site: site ?? [url].flat()[0], ...etats.get(id) })),
        offres: [...offres.values()].map(montrer).sort((a, b) => b.ts - a.ts || b.vu - a.vu),
      });
    }
    const f = FICHIERS[chemin];
    if (!f) return envoyer(404, 'text/plain', 'Introuvable');
    envoyer(200, f[1], await readFile(ici(`./public/${f[0]}`)));
  } catch (e) { console.error(e); if (!res.headersSent) envoyer(500, 'text/plain', 'Erreur interne'); else res.end(); }
});

const ouvrir = () => {
  if (!process.argv.includes('--ouvrir')) return;
  const [cmd, ...args] = process.platform === 'win32' ? ['cmd', '/c', 'start', '""', ADRESSE] : [process.platform === 'darwin' ? 'open' : 'xdg-open', ADRESSE];
  execFile(cmd, args, () => {});
};

serveur.on('error', async e => {
  if (e.code !== 'EADDRINUSE') throw e;
  const deja = await fetch(`${ADRESSE}/api/offres`).then(r => r.json()).then(j => j.application === 'ohipa', () => false);
  if (deja) { console.log('ʻOhipa tourne déjà.'); ouvrir(); process.exit(0); }
  console.error(`Le port ${PORT} est occupé par un autre programme. Choisissez-en un autre avec la variable PORT.`);
  process.exit(1);
});
serveur.listen(PORT, process.env.HOTE || '127.0.0.1', () => {
  console.log(`ʻOhipa est ouvert sur ${ADRESSE}\nLaissez cette fenêtre ouverte. Fermez-la pour arrêter.\n`);
  actualiser();
  setInterval(actualiser, INTERVALLE);
  ouvrir();
});
