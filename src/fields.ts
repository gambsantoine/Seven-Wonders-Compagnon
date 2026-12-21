/* Champs du calcul de score et extensions : doivent rester identiques à public/score.js (vérifié par les tests). */
export const FIELDS = ['mil', 'coins', 'wonder', 'civil', 'commerce', 'guild', 'compass', 'tablet', 'gear', 'wild', 'sciplus',
  'leaders', 'cities', 'debt', 'fleet', 'naval', 'island', 'edifice', 'adj'] as const;
export const EXPANSIONS = ['leaders', 'cities', 'armada', 'edifice'] as const;

export type Field = typeof FIELDS[number];
export type Expansion = typeof EXPANSIONS[number];
/** Valeurs saisies, gardées en texte ('' = vide), exactement comme dans le formulaire. */
export type Values = Record<Field, string>;
export type Expansions = Record<Expansion, boolean>;
