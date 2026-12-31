// Offres enregistrées et mots suivis : gardés dans le navigateur de chacun. Le serveur n'en reçoit les critères que si l'on active les notifications (alertes.js).

const propre = p => ({ favoris: Array.isArray(p?.favoris) ? p.favoris.filter(f => f?.cle && f.lien) : [], mots: Array.isArray(p?.mots) ? p.mots.filter(m => typeof m === 'string') : [] });
const nettoyerMots = mots => [...new Set(mots.map(m => m.trim().slice(0, 60)).filter(Boolean))].slice(0, 50);

/** perso + { ajouter: offre } | { retirer: clé } | { mots: [...] } -> nouveau perso */
export function modifier(perso, m) {
  const { favoris, mots } = propre(perso);
  if (m.ajouter) return { mots, favoris: favoris.some(f => f.cle === m.ajouter.cle) ? favoris : [...favoris, m.ajouter] };
  if (m.retirer) return { mots, favoris: favoris.filter(f => f.cle !== m.retirer) };
  return { favoris, mots: nettoyerMots(m.mots) };
}

/** Met à jour les copies gardées d'après la liste en cours ; une offre absente de la liste garde sa dernière copie. */
export function rafraichir(perso, offres) {
  const { favoris, mots } = propre(perso), parCle = new Map(offres.map(o => [o.cle, o]));
  return { mots, favoris: favoris.map(f => parCle.get(f.cle) ?? f) };
}

/** Ce qui s'affiche : une offre oubliée par ʻOhipa est donnée pour retirée. */
export function afficher(perso, offres) {
  const connues = new Set(offres.map(o => o.cle)), { favoris, mots } = rafraichir(perso, offres);
  return { mots, favoris: favoris.map(f => connues.has(f.cle) ? f : { ...f, retiree: f.retiree ?? f.ts }) };
}

/** Ajoute l'ancien contenu de donnees/perso.json à ce que le navigateur garde déjà. */
export function reprendre(perso, ancien) {
  const a = propre(ancien);
  const avec = a.favoris.reduce((p, ajouter) => modifier(p, { ajouter }), propre(perso));
  return modifier(avec, { mots: [...avec.mots, ...a.mots] });
}
