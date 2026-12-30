// Une fonction par site sans flux exploitable. Chacune rend des offres brutes ; un champ absent de la page reste absent.
import { abreger, lienAbsolu, lireDate, lireFlux, lireJour, texte } from './analyse.mjs';
import { champsDuTexte, situer } from './referentiel.mjs';

const cherche = (re, s) => texte(re.exec(s)?.[1] ?? '');
const blocs = (html, sep) => html.split(sep).slice(1);
const lien = (b, base, re = /href="([^"]+)"/) => lienAbsolu(re.exec(b)?.[1] ?? '', base);
const cellules = r => [...r.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m => m[1]);
const joli = s => s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'’-])\p{L}/gu, l => l.toUpperCase()) : s;

const PAGES = {
  // Portail d'offres du Pays (administration, hôpital, établissements publics).
  aravihi: (html, base) => blocs(html, /<div class="ts-offer-card Layer"/).map(b => {
    const brut = cherche(/ts-offer-card__title-link[^>]*>([\s\S]*?)<\/a>/, b);
    const liste = /ts-offer-card-content__list[^>]*>([\s\S]*?)<\/ul>/.exec(b)?.[1] ?? '';
    const poste = /\s*[-–]?\s*\b(P[A-Z]{1,2}\s?\d{3,})\s*$/.exec(brut) ?? /\s*[-–]\s*(\d{3,5})\s*$/.exec(brut);
    const infobulle = cherche(/ts-offer-card__title-link[\s\S]*?title="([^"]*)"/, b);
    return {
      titre: poste ? brut.slice(0, poste.index) : brut, poste: poste?.[1], reference: /data-reference="([^"]+)"/.exec(b)?.[1],
      lien: lien(b, base, /href="(\/offre-de-emploi\/emploi-[^"]+)"/), date: /\d{2}\/\d{2}\/\d{4}/.exec(liste)?.[0] ?? '',
      employeur: cherche(/<li class="noBorder">([^<]+)<\/li>/, liste), lieu: texte(liste.split('<li class="noBorder"><li>')[1] ?? ''),
      // infobulle : « titre -  - métier titre »
      metier: infobulle.startsWith(brut) && infobulle.endsWith(brut) ? infobulle.slice(brut.length, -brut.length).replace(/^[\s-]+|[\s-]+$/g, '') : '',
    };
  }),

  // Communes : annonces publiées par le Centre de gestion et de formation, en PDF.
  cgf: (html, base) => blocs(html, /<article class="single-offres-emploi-grid\b/).map(b => {
    const champ = nom => cherche(new RegExp(`<strong>${nom}\\s*:\\s*</strong>([^<]*)`), b);
    const commune = champ('Commune'), etablissement = champ('Établissement');
    return { titre: cherche(/single-offres-emploi-list-title[^>]*>([\s\S]*?)<\/a>/, b).replace(/^0*1\s+/, '').replace(/^0+(\d)/, '$1'), lien: lien(b, base), dateDocument: true,
      reference: champ('Référence'), employeur: etablissement || (commune && `Commune ${/^[aeiouyéèêîïh]/i.test(commune) ? "d’" : "de "}${joli(commune)}`), lieu: [commune, champ('Archipel')].filter(Boolean).join(', '),
      categorie: champ('Catégorie'), metier: champ('Spécialité'), limite: champ('Date limite candidatures'), contrat: /data-type="(permanent|temporaire|stage)"/.exec(b)?.[1] };
  }),

  // Choisir le service public, déjà filtré sur la Polynésie française ; on revérifie le lieu.
  csp: (html, base) => blocs(html, /<div class="fr-card fr-card--horizontal[^"]*fr-card--offer"/).filter(b => /\(987\)/.test(b)).map(b => ({
    titre: cherche(/fr-card__title">\s*<a[^>]*>([\s\S]*?)<\/a>/, b), lien: lien(b, base), metier: cherche(/fr-tag\s*"\s*>([\s\S]*?)<\/p>/, b),
    employeur: cherche(/Employeur : <\/span>([\s\S]*?)<\/li>/, b), date: cherche(/En ligne depuis le ([^<]+)/, b), lieu: '',
  })),

  'haut-commissariat': (html, base) => blocs(html, /<h[2-4] class="fr-card__title">/).map(b => ({
    titre: cherche(/<a\b[^>]*>([\s\S]*?)<\/a>/, b), lien: lien(b, base), date: cherche(/Publié le ([\d/]+)/, b), contrat: 'concours' })),

  // Vice-rectorat : une page à volets. Les offres closes y restent, marquées « offre expirée ».
  'vice-rectorat': (html, base) => [...html.matchAll(/<h3 class="faqfield-question[^>]*>([\s\S]*?)<\/h3>\s*<div class="faqfield-answer[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)(?=<h3 class="faqfield-question|$)/g)].map(([, t, id, corps]) => {
    const titre = texte(t), dit = texte(corps);
    return { titre, lien: `${base}#${id}`, id, corps: `[id="${id}"]`, expiree: /expirée?\)/i.test(titre), limite: champsDuTexte(dit).limite, lieu: cherche(/Affectation\s*<\/h2>([\s\S]*?)<h2/, corps), resume: dit };
  }),

  // Université : tableaux « poste, date limite, fiche PDF ».
  upf: (html, base) => [...html.matchAll(/<table\b[\s\S]*?<\/table>/gi)].flatMap(([t]) => {
    const lignes = [...t.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m => m[1]);
    const entete = cellules(lignes[0] ?? '').map(c => texte(c).toLowerCase());
    const iLimite = entete.findIndex(c => c.startsWith('date limite'));
    return lignes.slice(1).filter(l => /href="[^"]+\.pdf"/i.test(l)).map(l => {
      const c = cellules(l);
      return { titre: texte(c[0] ?? ''), lien: lien(l, base, /href="([^"]+\.pdf)"/i), dateDocument: true, limite: iLimite > 0 ? texte(c[iLimite] ?? '') : '', contrat: /contractuel|LRU/i.test(texte(c[0] ?? '')) ? 'cdd' : '' };
    });
  }),

  ispf: (html, base) => blocs(html, /<a (?=href="\/ispf\/recrutement\/)/).map(b => {
    const resume = cherche(/<p[^>]*>([\s\S]*?)<\/p>/, b), titre = cherche(/<h2[^>]*>([\s\S]*?)<\/h2>/, b);
    return { titre, lien: lien(b, base), resume, limite: champsDuTexte(resume).limite, lieu: `${titre} ${resume}` };
  }),

  opt: (html, base) => [...html.matchAll(/<a href="([^"]+\.pdf)" class="pdfemb-viewer"[^>]*>([^<]+)/g)].map(m => ({
    titre: texte(m[2]).replace(/^Annonce\s+/i, '').replace(/\bdexploitation\b/, 'd’exploitation').replace(/^./, l => l.toUpperCase()), lien: lienAbsolu(m[1], base), dateDocument: true })),

  socredo: (html, base) => blocs(html, /<tr\b[^>]*>/).filter(l => /\/offres-emploi\//.test(l)).map(l => {
    const c = cellules(l).map(texte);
    return { reference: c[0], lieu: c[1], contrat: c[2], titre: c[3].replace(/^OFFRE DE STAGE\s*-\s*/, 'Stage : '), lien: lien(l, base) };
  }),

  // Groupe Wane (Carrefour, Champion, LOGIS…) : liste publique de la page carrières Recruitee.
  recruitee: contenu => JSON.parse(contenu).offers.filter(o => o.country_code === 'PF' && !/candidature spontan/i.test(o.title)).map(o => ({
    titre: o.title, lien: o.careers_url, date: o.published_at.replace(' UTC', 'Z').replace(' ', 'T'), employeur: o.department || o.company_name, lieu: o.city, limite: o.close_at?.slice(0, 10),
    contrat: { permanent: 'cdi', fixed_term: 'cdd', internship: 'stage' }[/permanent|fixed_term|internship/.exec(o.employment_type_code)?.[0]] ?? '', resume: texte(o.description ?? '') })),

  // Groupe Sin Tung Hing (Areiti) : liste publique de la page carrières Taleez.
  taleez(contenu, base) {
    return JSON.parse(contenu).jobs.filter(o => /Polyn/i.test(o.location?.department ?? o.location?.country ?? '')).map(o => {
      const m = /^([^_/]{2,30}?)(?:_|\s\/\s|\s-\s)(.+)$/.exec(o.label); // « SOPOM_Mécanicien diéséliste »
      return { titre: m?.[2] ?? o.label, employeur: m?.[1], lien: lienAbsolu(`/apply/${o.slug}`, base), date: new Date(o.publishDate).toISOString(), lieu: o.location?.city, contrat: o.contract };
    });
  },

  'polynesie-interim': (html, base) => blocs(html, /<li class="job-list /).map(b => ({
    titre: cherche(/<h2 class="title">([\s\S]*?)<\/h2>/, b), lien: lien(b, base), date: /<time datetime="([^"]+)"/.exec(b)?.[1] ?? '', lieu: cherche(/<\/i>([\s\S]*?)<\/span>/, b) })),

  // France Travail : la page donne un délai (« il y a 6 jours »), jamais une date.
  'france-travail': (html, base) => blocs(html, /<li data-id-offre=/).filter(b => /<span>987\b/.test(b)).map(b => {
    const delai = /Publié (?:il y a )?(plus de )?(\d+|aujourd|hier)?/.exec(b);
    const jours = /^\d/.test(delai?.[2] ?? '') ? Number(delai[2]) + (delai[1] ? 1 : 0) : delai?.[2] === 'hier' ? 1 : 0;
    return { titre: cherche(/media-heading-title">([\s\S]*?)<\/span>/, b), lien: lien(b, base, /href="(\/offres\/recherche\/detail\/[^"]+)"/), ilYA: jours, auMoins: !!delai?.[1],
      employeur: cherche(/class="subtext">\s*([^<]*?)\s*-?\s*<span>/, b), lieu: cherche(/<span>987\s*-?\s*([^<]*)/, b), contrat: cherche(/class="contrat">([^<]*)/, b), resume: cherche(/class="description">([\s\S]*?)<\/p>/, b) };
  }),

  'petites-annonces': (html, base) => blocs(html, /<a class="lda" /).map(b => ({
    titre: cherche(/<div class=pa>\s*<p>([\s\S]*?)<\/p>/, b).replace(/^\*+\s*|\s*\*+$/g, ''), lien: lien(b, base), date: /(\d{2}\/\d{2}\/\d{4})<\/span>/.exec(b)?.[1] ?? '' })),

  // Flux dont le texte complet contient les champs utiles.
  'flux-texte': (xml, base) => lireFlux(xml, base).map(o => ({ ...o, titre: o.titre.replace(/^Recrutement\s*[–-]\s*/i, '').replace(/^./, l => l.toUpperCase()), ...champsDuTexte(o.contenu) })),
};

export const lire = (type, contenu, base) => PAGES[type](contenu, base);

// ---------------------------------------------------------------- compléments lus dans la page d'une offre

const etiquette = (html, re) => cherche(re, html);
const DETAILS = {
  aravihi: html => ({ vacance: lireJour(etiquette(html, /id="fldoffercustomblock1_date1">([^<]+)/)) }),
  csp: html => {
    const t = texte(html.slice(Math.max(0, html.search(/<main/)))), lieu = /Localisation : (.{2,60}?) Domaine :/.exec(t)?.[1] ?? '';
    return { vacance: lireJour(/Vacant à partir du (\d{2}\/\d{2}\/\d{4})/.exec(t)?.[1]), limite: lireJour(/Date limite de candidature\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i.exec(t)?.[1]), lieu };
  },
  socredo: html => { const t = texte(html); return { date: /Publiée le\s+(\d{2}-\d{2}-\d{4})/.exec(t)?.[1], limite: champsDuTexte(/Comment postuler.{0,900}/.exec(t)?.[0] ?? '').limite }; },
  ispf: html => ({ limite: champsDuTexte(texte(html.slice(Math.max(0, html.search(/<h1/))))).limite }),
  'polynesie-interim': html => ({ contrat: /\b(?:en|type de contrat :?|contrat :)\s+(CDI|CDD)\b/i.exec(texte(html))?.[1]?.toLowerCase() }),
  'haut-commissariat': html => {
    const t = texte(html.slice(Math.max(0, html.search(/<h1/))));
    return { limite: champsDuTexte(t).limite, termine: /déclarés? admis/i.test(t) }; // résultats publiés sous l'annonce d'origine
  },
  taleez: html => ({ limite: champsDuTexte(cherche(/class="description"[^>]*>([\s\S]*?)<footer|$/, html)).limite }),
  'petites-annonces': html => {
    const t = texte(html), m = /LIEU : (.{2,60}?) DESCRIPTIF (.+?)(?:Flux RSS|Conditions g|$)/.exec(t);
    return m ? { lieu: m[1], resume: abreger(m[2]), contrat: champsDuTexte(m[2]).contrat, limite: champsDuTexte(m[2]).limite } : {};
  },
};
/** Champs supplémentaires d'une offre, d'après sa page. Les valeurs vides sont retirées. */
export const details = (type, html) => Object.fromEntries(Object.entries(DETAILS[type]?.(html) ?? {}).filter(e => e[1]));
export const aDesDetails = type => type in DETAILS;

/** Ce que voit la page : les champs de la liste, complétés par ceux de la fiche quand la liste ne les donnait pas. */
export function montrer({ detail: d, detailLe, essais, essaiLe, lieuTitre, documentDate, dateLue, corps, ...o }) {
  if (!d) return o;
  const r = { ...o, termine: !!d.termine, contrat: o.contrat ?? d.contrat ?? null, limite: o.limite ?? d.limite ?? null, vacance: d.vacance ?? null, resume: o.resume || d.resume || '' };
  const lieu = lieuTitre && d.lieu ? situer(d.lieu) : null;
  if (lieu?.archipels.length) Object.assign(r, lieu);
  const date = o.dateType === 'reperage' && d.date && lireDate(d.date.replaceAll('-', '/'));
  return date ? { ...r, ...date, dateType: 'publication' } : r;
}
