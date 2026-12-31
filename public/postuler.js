// Où envoyer sa candidature. ʻOhipa n'envoie rien : il ouvre le site de l'offre, ou un e-mail à relire dans la messagerie.

const ADRESSE = /[a-z0-9](?:[\w.+-]*[a-z0-9])?@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const INVITATION = /candidat|postul|\bcv\b|curriculum|motivation/gi;
const PORTEE = 260;   // caractères entre « candidature, CV… » et l'adresse ; au-delà, elle sert sans doute à autre chose

/** L'adresse que l'annonce donne pour les candidatures, sinon null : une adresse citée pour autre chose n'est pas proposée. */
export function adresseCandidature(texte) {
  const appels = [...texte.matchAll(INVITATION)].map(m => m.index);
  let mieux = null, min = PORTEE;
  for (const m of texte.matchAll(ADRESSE)) {
    for (const a of appels) {
      // L'adresse suit d'ordinaire l'invitation ; l'inverse (« x@y.pf pour candidater ») reste possible, de plus près.
      const ecart = a < m.index ? m.index - a : (a - m.index) * 3;
      if (ecart < min) { min = ecart; mieux = m[0]; }
    }
  }
  return mieux;
}

/** Lien mailto: avec l'objet et un texte de départ, à compléter et à envoyer soi-même. */
export function courriel(adresse, { titre, reference, poste, lien }) {
  const numero = reference || poste, objet = `Candidature : ${titre}${numero ? ` (réf. ${numero})` : ''}`;
  const texte = ['Bonjour,', '', `Je vous adresse ma candidature pour l’offre « ${titre} »${numero ? `, référence ${numero}` : ''}.`, `Annonce : ${lien}`, '',
    'Vous trouverez ci-joints mon CV et ma lettre de motivation.', '', 'Cordialement,', ''].join('\r\n');
  return `mailto:${encodeURIComponent(adresse).replace('%40', '@')}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(texte)}`;
}
