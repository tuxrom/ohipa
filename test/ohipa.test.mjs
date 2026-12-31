// Lancer avec « node --test ». Les extraits de pages sont réduits, mais gardent le balisage réel des sites.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { cleLien, jourLocal, lireDate, lireFlux, lireJour, texte } from '../analyse.mjs';
import { aDesDetails, details, lire, montrer } from '../extracteurs.mjs';
import { afficher, modifier, rafraichir, reprendre } from '../public/perso.js';
import { ARCHIPELS, contrat, CONTRATS, champsDuTexte, domaine, DOMAINES, limite, situer } from '../referentiel.mjs';

test('dates : formats rencontrés, à l’heure de Tahiti', () => {
  for (const s of ['05/01/2027', '5 janvier 2027', 'le 5 janvier 2027', '05-01-2027', '2027-01-05']) assert.equal(lireJour(s), '2027-01-05', s);
  assert.equal(lireJour('1er février 2027'), '2027-02-01');
  assert.equal(lireJour('dès que possible'), null);
  assert.equal(lireJour(''), null);
  // 9 h UTC le 30 est encore le 29 à Tahiti
  assert.equal(jourLocal(lireDate('2026-12-30T09:00:00Z').ts), '2026-12-29');
});

test('texte et liens', () => {
  assert.equal(texte('<p>Infirmier&nbsp;g&#233;n&eacute;raliste</p><script>x()</script>'), 'Infirmier généraliste');
  assert.equal(cleLien('https://www.pro-interim.pf/offre/?utm_source=rss&utm_medium=rss'), 'pro-interim.pf/offre');
  const [o] = lireFlux('<rss><item><title>Recrutement – Agent</title><link>https://a.pf/1</link><pubDate>Fri, 11 Dec 2026 21:22:26 +0000</pubDate><description>court</description><content:encoded><![CDATA[<p>Texte <b>complet</b></p>]]></content:encoded></item></rss>', 'https://a.pf');
  assert.deepEqual([o.resume, o.contenu, o.lien], ['court', 'Texte complet', 'https://a.pf/1']);
});

test('lieux : îles, communes, archipels', () => {
  assert.deepEqual(situer('Raiatea (987) UTUROA'), { iles: ['Raiatea'], communes: ['Uturoa'], archipels: ['Îles Sous-le-Vent'] });
  assert.deepEqual(situer('PIRAE').iles, ['Tahiti']);
  assert.deepEqual(situer("Faa'a").communes, ['Faa’a']);
  assert.deepEqual(situer('enquêteurs à Rurutu et Tubuai').iles.sort(), ['Rurutu', 'Tubuai']);
  // « Tuamotu-Gambier » est un archipel : l'île de Mangareva ne doit pas en être déduite
  assert.deepEqual(situer('FAKARAVA, Tuamotu-gambier').iles, ['Fakarava']);
  assert.deepEqual(situer('Tuamotu-gambier'), { iles: [], communes: [], archipels: ['Tuamotu-Gambier'] });
  assert.deepEqual(situer('Rikitea').iles, ['Mangareva']);
  assert.deepEqual(situer('Polynésie française'), { iles: [], communes: [], archipels: [] });
  assert.equal(ARCHIPELS.length, 5);
});

test('métiers', () => {
  const cas = { 'Infirmier généraliste': 'sante', 'Conducteurs d’engins (H/F)': 'btp', 'Vendeur(se) lunetterie : débutants acceptés, formation assurée': 'commerce', 'Agent de paie': 'finance',
    'Chef de projet systèmes d’information': 'informatique', 'Sous-Chef de cuisine (H/F)': 'hotellerie', 'Policiers adjoints': 'securite', 'Femme de ménage': 'technique', 'Magasinier': 'transport' };
  for (const [titre, d] of Object.entries(cas)) assert.equal(domaine(titre), d, titre);
  assert.equal(domaine('Agent', 'Agent des services hospitaliers'), 'sante');
  assert.equal(domaine('Zythologue', 'Fiche métier non établie'), 'autre');
  assert.equal(domaine('Zythologue', null), 'autre');
  assert.ok(DOMAINES.some(([d]) => d === 'autre'));
});

test('contrats : le premier cité, jamais supposé', () => {
  assert.equal(contrat('CDD 24 mois, évolution possible en CDI'), 'cdd');
  assert.equal(contrat('Stage 6 mois à partir de janvier 2027'), 'stage');
  assert.equal(contrat('Temps plein'), null);
  assert.equal(contrat(null), null);
});

test('date limite : écrite noir sur blanc, pas la durée du contrat', () => {
  assert.equal(limite('Vous pouvez envoyer votre candidature jusqu’au 15 janvier 2027 à x@y.pf.'), '2027-01-15');
  assert.equal(limite('Clôture des inscriptions : jeudi 11 février 2027'), '2027-02-11');
  assert.equal(limite('Inscriptions : du 09 novembre au 11 décembre 2026 inclus'), '2026-12-11');
  assert.equal(limite('Adressez votre lettre de candidature à recrutement@exemple.pf Au plus tard le 31 octobre 2026'), '2026-10-31');
  assert.equal(limite('Contrat du 1er mars 2027 jusqu’au 31 août 2027'), null);
  assert.equal(limite('Envoyez votre candidature. Le contrat court jusqu’au 31 août 2027'), null);
  assert.deepEqual(champsDuTexte('Localisation : Papeete Contrat : CDI'), { lieu: 'Papeete Contrat : CDI', contrat: 'cdi', limite: null });
});

test('Aravihi', () => {
  const [o] = lire('aravihi', `<div class="ts-offer-card Layer" title=""><h3><a class="ts-offer-card__title-link " href="/offre-de-emploi/emploi-x-pt0003105_4669.aspx"
    title="Agent des services - PT0003105 -  - Aide soignant Agent des services - PT0003105"> Agent des services - PT0003105 </a></h3><span data-reference="2026-4669"></span>
    <ul class="ts-offer-card-content__list"><li></li><li>30/12/2026</li><li class="noBorder">Direction de la Sant&#233;</li><li class="noBorder"><li>Raiatea (987)</li>UTUROA </li></ul></div>`, 'https://www.aravihi.gov.pf/');
  assert.equal(o.titre, 'Agent des services');
  assert.equal(o.poste, 'PT0003105');
  assert.equal(o.metier, 'Aide soignant');
  assert.equal(o.employeur, 'Direction de la Santé');
  assert.equal(o.date, '30/12/2026');
  assert.deepEqual(situer(o.lieu).communes, ['Uturoa']);
  // la date de vacance du poste n'est pas une date limite de candidature
  assert.deepEqual(details('aravihi', '<p id="fldoffercustomblock1_date1">31/03/2027</p>'), { vacance: '2027-03-31' });
});

test('CGF : communes', () => {
  const [o, p] = lire('cgf', `<article class="single-offres-emploi-grid single-offres-emploi-grid-d" data-commune="papeete" data-type="temporaire"><a class="single-offres-emploi-list-title" href="https://www.cgf.pf/a.pdf"> 01 Agent polyvalent (H/F) </a>
    <li><strong>Référence : </strong>2026-636 </li><li><strong>Archipel : </strong>Îles-du-vent </li><li><strong>Commune : </strong>PAPEETE </li><li><strong>Catégorie : </strong>D </li><li><strong>Date limite candidatures : </strong>05/01/2027 </li></article>
    <article class="single-offres-emploi-grid" data-type="permanent"><a class="single-offres-emploi-list-title" href="https://www.cgf.pf/b.pdf">Directeur</a><li><strong>Établissement : </strong>SPCPF </li></article>`, 'https://www.cgf.pf/');
  assert.deepEqual([o.titre, o.employeur, o.reference, o.categorie, lireJour(o.limite), contrat(o.contrat)], ['Agent polyvalent (H/F)', 'Commune de Papeete', '2026-636', 'D', '2027-01-05', 'temporaire']);
  assert.deepEqual([p.employeur, p.limite], ['SPCPF', '']); // rien n'est inventé
});

test('Choisir le service public : seulement la Polynésie', () => {
  const offre = (t, l) => `<div class="fr-card fr-card--horizontal fr-card--offer"><h3 class="fr-card__title"> <a href="https://c.fr/${t}/">${t}</a></h3><p class="fr-tag " > Finances </p><span class="sr-only">Localisation : </span> <strong>(${l})</strong> <li><span class="sr-only">Employeur : </span> DFIP </li><li> En ligne depuis le 21 décembre 2026 </li></div>`;
  const r = lire('csp', offre('Comptable', 987) + offre('Juriste', 75), 'https://c.fr/');
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].titre, r[0].employeur, lireJour(r[0].date)], ['Comptable', 'DFIP', '2026-12-21']);
});

test('France Travail : délai de publication et département', () => {
  const offre = (id, dep, quand) => `<li data-id-offre="${id}" class="result"><a href="/offres/recherche/detail/${id}"><span class="media-heading-title">Acheteur H/F</span><p class="subtext"> ENGIE - <span>${dep} - Papeete</span></p><p class="description">Texte</p><p class="date"> Publié ${quand} </p><p class="contrat">CDI<span></span></p></a></li>`;
  const r = lire('france-travail', offre('1', 987, 'il y a 6 jours') + offre('2', 987, 'il y a plus de 30 jours') + offre('3', 987, 'aujourd’hui') + offre('4', 75, 'hier'), 'https://candidat.francetravail.fr/');
  assert.deepEqual(r.map(o => [o.ilYA, o.auMoins]), [[6, false], [31, true], [0, false]]);
  assert.deepEqual([r[0].employeur, r[0].lieu, r[0].contrat], ['ENGIE', 'Papeete', 'CDI']);
});

test('UPF, ISPF, SOCREDO, vice-rectorat, petites annonces', () => {
  const [u] = lire('upf', '<table><tr><th>Intitulés</th><th>Date limite de candidatures</th><th>Fiche</th></tr><tr><td>Enseignant contractuel</td><td>le 4 janvier 2027</td><td><a href="/f.pdf">cliquez ici</a></td></tr><tr><td>&nbsp;</td><td></td><td></td></tr></table>', 'https://www.upf.pf/');
  assert.deepEqual([u.titre, lireJour(u.limite), u.contrat, u.lien], ['Enseignant contractuel', '2027-01-04', 'cdd', 'https://www.upf.pf/f.pdf']);
  const [i] = lire('ispf', '<a href="/ispf/recrutement/x" class="list-group-item"><h2>Enquêteurs à Moorea</h2> <p>Envoyez votre candidature jusqu&#39;au 15 janvier 2027 à a@ispf.pf.</p></a>', 'https://www.ispf.pf/');
  assert.deepEqual([i.titre, i.limite], ['Enquêteurs à Moorea', '2027-01-15']);
  const [s] = lire('socredo', '<table><tr><th>Référence</th></tr><tr><td>2026.12</td><td>Papeete - siège</td><td>CDI</td><td><a class="nav-link" href="/nous-rejoindre/offres-emploi/auditeur">Auditeur <i></i></a></td></tr></table>', 'https://www.socredo.pf/');
  assert.deepEqual([s.titre, s.contrat, s.lieu], ['Auditeur', 'CDI', 'Papeete - siège']);
  assert.deepEqual(details('socredo', '<p>Publiée le</p><p>28-09-2026</p><h2>Comment postuler</h2><p>CV à r@socredo.pf</p><p>Au plus tard le 31 octobre 2026</p>'), { date: '28-09-2026', limite: '2026-10-31' });
  const v = lire('vice-rectorat', '<h3 class="faqfield-question on" id="link-1_2"><button>Gestionnaire (offre expirée)</button></h3><div class="faqfield-answer x" id="1_2"><p>Texte</p></div>', 'https://www.ac-polynesie.pf/p');
  assert.deepEqual([v.length, v[0].expiree, v[0].id], [1, true, '1_2']);
  const [a] = lire('petites-annonces', '<a class="lda" href="petiteannonce.php?tahiti=12" title="x"><div class="da"><span>&gt; 29/12/2026</span></div><div class=pa> <p>aide &agrave; domicile</p></div></a>', 'https://www.petites-annonces.pf/');
  assert.deepEqual([a.titre, a.date], ['aide à domicile', '29/12/2026']);
  assert.equal(details('petites-annonces', '<h3>LIEU : Punaauia / Tahiti</h3><h3>DESCRIPTIF</h3><p>Cherche aide</p>').lieu, 'Punaauia / Tahiti');
});

test('Recruitee et Taleez : hors Polynésie et candidatures spontanées écartées', () => {
  const base = { careers_url: 'https://o.com/o/a', published_at: '2026-12-18 00:09:38 UTC', city: 'Faa’a', country_code: 'PF', employment_type_code: 'fulltime_permanent', department: 'LOGIS', description: '<p>x</p>' };
  const r = lire('recruitee', JSON.stringify({ offers: [{ ...base, title: 'Acheteur' }, { ...base, title: 'Candidature spontanée' }, { ...base, title: 'Vendeur', country_code: 'FR' }] }), 'https://o.com');
  assert.deepEqual(r.map(o => [o.titre, o.employeur, o.contrat]), [['Acheteur', 'LOGIS', 'cdi']]);
  const t = lire('taleez', JSON.stringify({ jobs: [{ label: 'SOPOM_Mécanicien (H/F)', slug: 's', publishDate: 1790000000000, location: { city: 'Papeete', department: 'Polynésie française' }, contract: 'CDI' }] }), 'https://r.pf/api');
  assert.deepEqual([t[0].titre, t[0].employeur, t[0].lien], ['Mécanicien (H/F)', 'SOPOM', 'https://r.pf/apply/s']);
});

test('sources.json : chaque source a son lecteur, chaque lien est valide', async () => {
  const { sources, aConsulter } = JSON.parse(await readFile(new URL('../sources.json', import.meta.url), 'utf8'));
  assert.equal(new Set(sources.map(s => s.id)).size, sources.length);
  for (const s of sources) {
    assert.ok(['pays', 'communes', 'etat', 'prive'].includes(s.secteur), s.id);
    assert.equal(typeof s.officiel, 'boolean', s.id);
    for (const u of [s.url].flat()) assert.match(new URL(u.replace('{page}', 1)).protocol, /^https:$/);
    try { lire(s.type, '', 'https://a.pf'); } catch (e) { assert.ok(e instanceof SyntaxError, `${s.id} : lecteur « ${s.type} » absent`); } // JSON vide
    if (s.contrat) assert.ok(CONTRATS.some(([c]) => c === s.contrat));
    assert.equal(typeof aDesDetails(s.type), 'boolean');
  }
  for (const s of aConsulter) assert.ok(s.nom && s.raison && new URL(s.url));
});

test('la fiche complète la liste sans la contredire', () => {
  const o = { cle: 'a', iles: ['Tahiti'], communes: [], archipels: ['Îles du Vent'], contrat: 'cdi', limite: null, resume: '', ts: 1, dateType: 'reperage', essais: 1 };
  assert.deepEqual(montrer(o), (({ essais, ...x }) => x)(o)); // pas de fiche lue
  const m = montrer({ ...o, lieuTitre: true, detail: { lieu: 'Papeete / Tahiti', contrat: 'cdd', limite: '2027-01-08', date: '28-09-2026' } });
  assert.deepEqual([m.communes, m.contrat, m.limite, m.dateType, m.detail], [['Papeete'], 'cdi', '2027-01-08', 'publication', undefined]);
  // fiche sans lieu, ou lieu déjà donné par la liste : on garde celui de la liste
  assert.deepEqual(montrer({ ...o, lieuTitre: false, detail: { lieu: 'Raiatea' } }).iles, ['Tahiti']);
  assert.deepEqual(montrer({ ...o, lieuTitre: true, detail: {} }).iles, ['Tahiti']);
});

test('extracteurs : balisage figé de deux sites', () => {
  const base = 'https://www.exemple.pf/';
  const annonces = lire('petites-annonces', '<a class="lda" href="/annonce/1"><div class=pa>\n<p>** Cherche plombier **</p></div><span>05/01/2027</span></a>', base);
  assert.equal(annonces.length, 1);
  assert.deepEqual([annonces[0].titre, annonces[0].lien, annonces[0].date], ['Cherche plombier', 'https://www.exemple.pf/annonce/1', '05/01/2027']);
  const interim = lire('polynesie-interim', '<ul><li class="job-list x"><h2 class="title">Maçon</h2><a href="/emploi/9"></a><time datetime="2027-01-04T10:00:00">x</time><i></i>Papeete</span></li></ul>', base);
  assert.equal(interim[0]?.titre, 'Maçon');
  assert.equal(interim[0]?.lien, 'https://www.exemple.pf/emploi/9');
  assert.throws(() => lire('recruitee', 'pas du JSON', base));
});

test('perso : favoris et mots propres à chaque navigateur', () => {
  const a = { cle: 'a', lien: 'https://x.pf/a', titre: 'A', ts: 5 }, b = { cle: 'b', lien: 'https://x.pf/b', titre: 'B', ts: 6 };
  let p = modifier({}, { ajouter: a });
  p = modifier(modifier(p, { ajouter: a }), { ajouter: b });
  assert.deepEqual(p.favoris.map(f => f.cle), ['a', 'b']);
  p = modifier(p, { mots: [' comptable ', 'comptable', ''] });
  assert.deepEqual(p.mots, ['comptable']);
  // Une offre changée est mise à jour ; une offre oubliée est gardée, donnée pour retirée à l'affichage seulement.
  const enLigne = [{ ...a, titre: 'A2' }];
  assert.deepEqual(rafraichir(p, enLigne).favoris, [enLigne[0], b]);
  assert.deepEqual(afficher(p, enLigne).favoris.map(f => f.retiree), [undefined, 6]);
  assert.deepEqual(modifier(p, { retirer: 'a' }).favoris, [b]);
  assert.deepEqual(reprendre(modifier({}, { ajouter: b }), { favoris: [a, b], mots: ['stage'] }), { favoris: [b, a], mots: ['stage'] });
  assert.deepEqual(reprendre({}, 'abîmé'), { favoris: [], mots: [] });
});

test('application installable : fichiers servis et icônes aux bonnes dimensions', () => {
  const lireFichier = f => readFileSync(new URL('../' + f, import.meta.url));
  const serveur = lireFichier('serveur.mjs').toString(), page = lireFichier('public/index.html').toString(), app = lireFichier('public/app.js').toString();
  const coquille = eval(/COQUILLE = (\[.*?\])/.exec(lireFichier('public/hors-ligne.js'))[1]);
  // Tout ce que la page charge doit être gardé, et servi ; sinon l'installation du mode hors ligne échoue.
  const charges = [...page.matchAll(/(?:src|href)="(\/[\w.-]+\.(?:js|css|svg|webmanifest))"/g), ...app.matchAll(/from '\.(\/[\w-]+\.js)'/g)].map(m => m[1]);
  assert.ok(charges.length >= 6);
  for (const f of charges) assert.ok(coquille.includes(f), f + ' absent de la copie hors ligne');
  for (const f of coquille.filter(f => !f.startsWith('/icone-'))) assert.ok(serveur.includes("'" + f + "':"), f + ' non servi');
  const taille = f => { const o = lireFichier('public' + f); return o.readUInt32BE(16) + 'x' + o.readUInt32BE(20); };
  for (const i of JSON.parse(lireFichier('public/manifeste.webmanifest')).icons) assert.equal(taille(i.src), i.sizes);
  assert.equal(taille('/icone-apple.png'), '180x180');
});
