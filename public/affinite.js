// Mots suivis et profil : une seule règle, pour la liste (navigateur) et pour les notifications (serveur).

export const simplifier = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’ʻ‘']/g, "'").toLowerCase();

/** Tout ce qui se cherche dans une offre. contrats et sources : Map identifiant -> nom affiché. */
export const texteCherche = (o, contrats, sources) => simplifier([o.titre, o.employeur, o.metier, o.reference, o.poste, ...o.communes, ...o.iles, ...o.archipels, contrats.get(o.contrat), sources.get(o.source), o.resume].filter(Boolean).join(' '));

/** Un mot suivi se trouve en début de mot : « compta » trouve « comptable ». */
export const motifsDe = mots => mots.map(mot => ({ mot, re: new RegExp(`(^|[^a-z0-9])${simplifier(mot).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }));

const textes = (v, max) => Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && x && x.length <= 60))].slice(0, max) : [];
/** lieux : « Marquises » pour un archipel entier, « Îles du Vent/Tahiti » pour une île. */
export const nettoyerProfil = p => ({ domaines: textes(p?.domaines, 20), lieux: textes(p?.lieux, 60), contrats: textes(p?.contrats, 10) });
export const profilVide = p => !p.domaines.length && !p.lieux.length && !p.contrats.length;

/** 2 : correspond au profil ; 1 : en partie ; 0 : non. Un lieu ou un contrat que l'offre ne précise pas ne l'écarte pas. */
export function affinite(o, profil) {
  const { domaines, lieux, contrats } = profil;
  const avis = [];   // vrai, faux, ou null quand l'offre ne le dit pas
  if (domaines.length) avis.push(domaines.includes(o.domaine));
  if (lieux.length) {
    const choix = lieux.map(l => l.split('/'));
    if (choix.some(([archipel, ile]) => ile ? o.iles.includes(ile) : o.archipels.includes(archipel))) avis.push(true);
    // L'offre ne nomme que l'archipel de l'île voulue, ou aucun lieu : on ne sait pas.
    else avis.push(!o.archipels.length || !o.iles.length && choix.some(([archipel]) => o.archipels.includes(archipel)) ? null : false);
  }
  if (contrats.length) avis.push(contrats.includes(o.contrat) || (o.contrat ? false : null));
  if (!avis.includes(true)) return 0;
  return avis.includes(false) ? 1 : 2;
}
