// Ce qui est propre au recrutement en Polynésie française : îles, métiers, contrats, dates limites.
import { lireJour, sansAccent } from './analyse.mjs';

const simple = s => ` ${sansAccent(s ?? '').replace(/[’‘ʻ'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;

// ---------------------------------------------------------------- îles

// archipel -> île -> communes et lieux-dits rencontrés dans les offres (« lieu>commune » quand le nom diffère)
const LIEUX = {
  'Îles du Vent': {
    Tahiti: ['Arue', 'Faa’a', 'Hitia’a o te ra', 'Mahina', 'Paea', 'Papara', 'Papeete', 'Pirae', 'Punaauia', 'Taiarapu-Est', 'Taiarapu-Ouest', 'Teva i Uta',
      'Taravao>Taiarapu-Est', 'Afaahiti>Taiarapu-Est', 'Tautira>Taiarapu-Est', 'Pueu>Taiarapu-Est', 'Faaone>Taiarapu-Est', 'Vairao>Taiarapu-Ouest', 'Toahotu>Taiarapu-Ouest', 'Teahupoo>Taiarapu-Ouest',
      'Papenoo>Hitia’a o te ra', 'Tiarei>Hitia’a o te ra', 'Mahaena>Hitia’a o te ra', 'Papeari>Teva i Uta', 'Mataiea>Teva i Uta', 'Fare Ute>Papeete', 'Tipaerui>Papeete', 'Taaone>Pirae', 'Outumaoro>Punaauia'],
    Moorea: ['Moorea-Maiao>', 'Afareaitu>', 'Paopao>', 'Papetoai>', 'Haapiti>', 'Teavaro>', 'Temae>'],
    Tetiaroa: [],
  },
  'Îles Sous-le-Vent': {
    Raiatea: ['Uturoa', 'Taputapuatea', 'Tumaraa'], 'Bora Bora': ['Vaitape>', 'Nunue>', 'Anau>', 'Faanui>'], Huahine: [], Tahaa: ['Haamene>', 'Faaaha>', 'Patio>'], Maupiti: [],
  },
  Marquises: {
    'Nuku Hiva': ['Taiohae>', 'Taipivai>', 'Hatiheu>'], 'Hiva Oa': ['Atuona>', 'Puamau>'], 'Ua Pou': ['Hakahau>'], 'Ua Huka': [], Tahuata: ['Vaitahu>'], 'Fatu Hiva': ['Omoa>'],
  },
  Australes: { Rurutu: ['Moerai>'], Tubuai: ['Mataura>'], Rimatara: [], Raivavae: ['Rairua>', 'Anatonu>'], Rapa: [] },
  'Tuamotu-Gambier': Object.fromEntries([['Mangareva', ['Rikitea>', 'Gambier>']], ...['Rangiroa', 'Fakarava', 'Hao', 'Makemo', 'Manihi', 'Ahe', 'Arutua', 'Kaukura', 'Apataki', 'Mataiva', 'Tikehau',
    'Makatea', 'Takaroa', 'Takapoto', 'Napuka', 'Tepoto', 'Nukutavake', 'Vairaatea', 'Vahitahi', 'Pukarua', 'Reao', 'Tatakoto', 'Fakahina', 'Fangatau', 'Puka Puka', 'Tureia', 'Anaa', 'Faaite', 'Hikueru',
    'Marokau', 'Taenga', 'Katiu', 'Raroia', 'Takume', 'Kauehi', 'Niau', 'Aratika', 'Toau', 'Amanu'].map(i => [i, []])]),
};
export const ARCHIPELS = Object.entries(LIEUX).map(([nom, iles]) => [nom, Object.keys(iles)]);

const REPERES = [];   // [nom simplifié, archipel, île, commune]
for (const [archipel, iles] of Object.entries(LIEUX)) for (const [ile, communes] of Object.entries(iles)) {
  REPERES.push([simple(ile), archipel, ile, null]);
  for (const c of communes) { const [lieu, commune = lieu] = c.split('>'); REPERES.push([simple(lieu), archipel, ile, commune || null]); }
}
const NOMS_ARCHIPELS = [[/ (iles )?sous le vent | islv /, 'Îles Sous-le-Vent'], [/ (iles )?du vent | idv /, 'Îles du Vent'], [/ marquises /, 'Marquises'], [/ australes /, 'Australes'], [/ tuamotu /, 'Tuamotu-Gambier']];

/** Lieux cités dans un texte court (lieu de travail, titre). Rien n'est supposé : sans nom connu, tout est vide. */
export function situer(...textes) {
  const t = textes.map(simple).join('|').replace(/ tuamotu (et )?gambier /g, ' tuamotu '); // l’archipel, pas l’île de Mangareva
  const trouves = REPERES.filter(([nom]) => t.includes(nom));
  const iles = [...new Set(trouves.map(r => r[2]))];
  const communes = [...new Set(trouves.map(r => r[3]).filter(Boolean))];
  const archipels = [...new Set([...trouves.map(r => r[1]), ...(iles.length ? [] : NOMS_ARCHIPELS.filter(([re]) => re.test(t)).map(a => a[1]))])];
  return { iles, communes, archipels };
}

// ---------------------------------------------------------------- métiers

export const DOMAINES = [
  ['sante', 'Santé'], ['education', 'Enseignement & formation'], ['admin', 'Administration & RH'], ['finance', 'Finance & comptabilité'], ['informatique', 'Informatique'],
  ['commerce', 'Commerce & vente'], ['hotellerie', 'Hôtellerie, cuisine & tourisme'], ['btp', 'Bâtiment & travaux'], ['technique', 'Maintenance, entretien & industrie'],
  ['transport', 'Transport & logistique'], ['securite', 'Sécurité & secours'], ['nature', 'Environnement & agriculture'], ['social', 'Social, culture & sport'], ['autre', 'Autres métiers'],
];
// Testés dans l'ordre sur le titre, puis sur le métier donné par la source.
const REGLES = [
  ['informatique', / (informati\w+|developpeur\w*|systemes? d ?information|si|sic|erp|logiciels?|numerique|data|big data|cyber\w*|tech lead|webmaster|devops|geomati\w*|analystes? d exploitation|supervision|administrat\w+ (de |des )?(reseaux?|systemes?|bases?)|reseaux? (informatiques?|et telecom\w*)) /],
  ['sante', / (infirmier\w*|medecin\w*|medic\w*|paramedic\w*|aide soignant\w*|aides soignant\w*|praticien\w*|pharmac\w*|sages? femmes?|puericult\w*|kinesi\w*|psycholog\w*|psychiatr\w*|dentaire|dentistes?|hospitalier\w*|brancardier\w*|ambulanc\w*|soins?|sante|laborantin\w*|laboratoire|dietetic\w*|psychomotric\w*|orthophon\w*|biologist\w*|biologie|veterinaires?|radiolog\w*|anesthes\w*|chirurg\w*|addictolog\w*|opticien\w*|sanitaire|manipulat\w*|ergotherap\w*|orthopti\w*|sterilisation|bionettoyage) /],
  ['education', / (enseignant\w*|professeur\w*|instituteur\w*|education|educatif|formateurs?|formatrices?|formation(?! assuree)|pedagog\w*|scolaires?|scolarite|mcf|prag|prce|ater|ecole|college|lycee|doctora\w*|surveillants? d (externat|internat)|tutorat|apprentissage) /],
  ['securite', / (securite (civile|publique|incendie)|agents? de securite|police|policiers?|gendarm\w*|pompiers?|gardiens? de la paix|vigiles?|penitentiaire|sauveteur\w*|secours|surete|surveillance|militaires?) /],
  ['finance', / (compta\w*|financ\w*|audit\w*|controle\w* (de )?(la )?gestion|budget\w*|paie|tresor\w*|fiscal\w*|credits?|bancaires?|recouvrement|achats?|acheteu\w*|subventions?|facturation) /],
  ['hotellerie', / (cuisin\w*|serveu\w*|hotel\w*|restaurant\w*|restauration|chefs? de (partie|rang)|bar(man|maid|men)|receptionn\w*|boulang\w*|patissi\w*|bouchers?|tourisme|touristi\w*|gouvernante|plongeur|commis) /],
  ['transport', / (chauffeur\w*|approvision\w*|logisti\w*|magasinier\w*|caristes?|livreu\w*|transports?|entrepots?|depot|manutention\w*|stocks?|transit\w*|naval\w*|marins?|maritimes?|capitaine|navigant\w*|aeroport\w*|aerien\w*|aeronautique|portuaires?|matelot|conduct\w+ de (poids|transport)\w*) /],
  ['btp', / (btp|chantiers?|travaux|macon\w*|electricien\w*|electricite|courants? (faibles|forts)|plomb\w*|carrel\w*|menuisi\w*|peintres?|batiments?|genie civil|engins?|grutier\w*|cordistes?|architect\w*|geotechn\w*|geologue|vrd|infrastructures?|topograph\w*|dessinat\w*|projeteu\w*|soudeu\w*|cvc|poseurs?|voirie|operations?) /],
  ['technique', / (mecani\w*|maintenance|menag\w+|exploitation|bricolage|frigorist\w*|electromecan\w*|atelier|ateliers|technicien\w*|techniques?|production|usine|industri\w*|qualite|qhse|qse|hse|entretien|polyvalents?) /],
  ['commerce', / (vend\w*|comptoir|ventes?|commercia\w*|caiss\w*|rayons?|magasins?|commerces?|supermarche|marketing|clients?|clientele|libre service|boutique|stand|lunetterie|immobilier) /],
  ['nature', / (agricol\w*|biosecurite|agricultu\w*|espaces? verts?|jardin\w*|environnement\w*|elagu\w*|pepinier\w*|foresti\w*|elevage|peches?|aquacol\w*|meteo\w*|biodiversite|dechets|assainissement|phytosanitaire|proprete|eau) /],
  ['social', / (sociales?|sociaux|social|socio\w*|cultur\w*|sport\w*|jeunesse|mediat\w*|animat\w*|aides? (a )?domicile|nounou|enfance|bibliothe\w*|patrimoine|insertion|spectacle|educat\w*|audiovisuel\w*) /],
  ['admin', / (administrat\w*|secreta\w*|assistant\w*|juridiques?|juristes?|rh|ressources humaines|gestionnaires?|gestion|accueil|direct\w*|chefs? (du |de |d )?(service|bureau|cellule|division|departement|section|pole|projets?|cabinet)|charge\w*|communication|archiv\w*|coordinat\w*|responsables?|redact\w*|attache\w*|adjoints?|enqueteu\w*|statisti\w*|inspecteu\w*|instructeu\w*|conseill\w*|coordonnat\w*|rapporteu\w*|traduct\w*|interpretes?|bureau) /],
];
export function domaine(titre, metier = '') {
  for (const s of [titre, /non etablie/.test(simple(metier)) ? '' : metier]) { const t = simple((s ?? '').replace(/[’'`]/g, ' ')); for (const [d, re] of REGLES) if (re.test(t)) return d; }
  return 'autre';
}

// ---------------------------------------------------------------- contrats

export const CONTRATS = [['cdi', 'CDI'], ['cdd', 'CDD'], ['interim', 'Intérim'], ['stage', 'Stage & alternance'], ['concours', 'Concours'], ['permanent', 'Poste permanent'], ['temporaire', 'Poste temporaire'], ['independant', 'Indépendant']];
const INDICES = [['cdi', / (cdi|duree indeterminee) /], ['cdd', / (cdd|duree determinee) /], ['interim', / interim\w* /], ['stage', / (stages?|stagiaires?|alternance|apprentis?|apprentissage) /],
  ['concours', / concours /], ['independant', / (profession liberale|liberal|freelance|independant) /], ['permanent', / permanent /], ['temporaire', / temporaire /]];
/** Premier type de contrat cité (« CDD, évolution possible en CDI » -> cdd), sinon null. */
export function contrat(brut) {
  const t = simple(brut);
  return INDICES.map(([c, re]) => [c, t.search(re)]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1])[0]?.[0] ?? null;
}

// ---------------------------------------------------------------- champs lus dans le texte d'une offre

const DATE = '(\\d{1,2}(?:er)?(?:\\s*\\/\\s*\\d{1,2}\\s*\\/\\s*\\d{4}|\\s+[a-zéûA-ZÉÛ]{3,9}\\.?\\s+\\d{4}))';
const JOUR = '(?:(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\\s+)?';
const SUITE = '(?:[^.;]|\\.(?=\\S))'; // même phrase ; le point d’une adresse e-mail ne la termine pas
const ECHEANCES = [
  new RegExp(`(?:date limite|date de cl[oô]ture|cl[oô]ture)${SUITE}{0,90}?${JOUR}${DATE}`, 'i'),
  new RegExp(`inscriptions?\\b[^.;]{0,40}?\\bdu\\s+[^.;]{2,30}?\\bau\\s+${JOUR}${DATE}`, 'i'),
  // « jusqu'au » ne vaut que s'il est question de candidature : sinon c'est souvent la durée du contrat.
  new RegExp(`(?:candidatures?|dossiers?|postule[rz]?|inscriptions?|transmis|cv)\\b(?:(?!contrat|cdd|mission|remplacement)${SUITE}){0,140}?(?:jusqu.?au|au plus tard(?: le)?|avant le|d.ici(?: le)?)\\s+(?:le\\s+)?${JOUR}${DATE}`, 'i'),
  new RegExp(`(?:au plus tard le|avant le|jusqu.?au)\\s+${JOUR}${DATE}[^.;]{0,20}(?:pour (?:postuler|candidater)|d[ée]lai de rigueur)`, 'i'),
];
/** Date limite de candidature écrite noir sur blanc, sinon null. */
export function limite(texte) {
  for (const re of ECHEANCES) { const j = lireJour(re.exec(texte)?.[1]); if (j) return j; }
  return null;
}

/** Champs annoncés par une étiquette dans le texte : « Localisation : Papeete », « Contrat : CDD 24 mois ». */
export function champsDuTexte(texte) {
  const apres = re => re.exec(texte)?.[1] ?? '';
  const lieu = apres(/(?:localisation|lieu(?: de travail| d.affectation| du poste)?|affectation)\s*:\s*(.{2,50})/i) || apres(/\b(?:bas[ée]e?(?:\(e\))?|poste situ[ée]) [àa] (.{2,30})/i);
  return { lieu, contrat: contrat(apres(/(?:type de contrat|nature du contrat|contrat)\s*:\s*(.{2,45})/i) || apres(/\b((?:mission|contrat) d.int[ée]rim|contrat [àa] dur[ée]e (?:in)?d[ée]termin[ée]e)/i)), limite: limite(texte) };
}
