/* Calcul des scores (public/score.js, script classique du navigateur) : fonctions pures. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const S: any = createRequire(import.meta.url)('../public/score.js');
type Rank = { i: number; t: number; c: number; r?: number };

const blank = () => S.toVals({});
const step = (k: string): any => S.STEPS.find((s: any) => s.k === k);

test('N : conversion tolérante en entier', () => {
  assert.equal(S.N('5'), 5); assert.equal(S.N('-3'), -3); assert.equal(S.N('4.9'), 4);
  assert.equal(S.N(''), 0); assert.equal(S.N('abc'), 0); assert.equal(S.N(undefined), 0); assert.equal(S.N(Infinity), 0);
});

test('sg : signe explicite', () => {
  assert.equal(S.sg(3), '+3'); assert.equal(S.sg(-2), '-2'); assert.equal(S.sg(0), '0');
});

test('SQ : carrés officiels plafonnés à 6 symboles', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 12].map(S.SQ), [0, 1, 4, 9, 16, 25, 36, 36, 36]);
});

test('sp : carrés + 7 par trio', () => {
  assert.deepEqual(S.sp(1, 1, 1), { pts: 10, cc: 1, tt: 1, gg: 1, sets: 1 });
  assert.equal(S.sp(3, 2, 1).pts, 9 + 4 + 1 + 7);
  assert.equal(S.sp(2, 2, 2).pts, 4 * 3 + 14);
  assert.equal(S.sp(4, 0, 0).pts, 16);
});

test('science sans joker', () => {
  assert.equal(S.science(0, 0, 0, 0, 0).pts, 0);
  assert.equal(S.science(3, 2, 1, 0, 0).pts, 21);
  assert.equal(S.science(7, 0, 0, 0, 0).pts, 36);
});

test('science : le joker est placé au mieux', () => {
  const r = S.science(2, 2, 1, 1, 0);                 // trio complété : 2/2/2 = 26 plutôt que 3/2/1 = 21
  assert.equal(r.pts, 26);
  assert.deepEqual([r.cc, r.tt, r.gg], [2, 2, 2]);
  assert.equal(S.science(4, 0, 0, 1, 0).pts, 25);       // ici mieux vaut le carré : 5² = 25 > 4² + 1 = 17
  assert.equal(S.science(0, 0, 0, 3, 0).pts, 10);       // 3 jokers : 1/1/1 = 10 > 3² = 9
});

test('science : bonus Armada sur le symbole le plus fréquent, plafonné à 12', () => {
  assert.equal(S.science(3, 1, 1, 0, 1).pts, 16 + 1 + 1 + 7);
  assert.equal(S.science(2, 2, 0, 0, 1).pts, 9 + 4);      // égalité : un des deux plus fréquents
  assert.equal(S.science(1, 1, 1, 0, 50).pts, S.science(1, 1, 1, 0, 12).pts);
  assert.equal(S.science(1, 1, 1, 0, undefined).pts, 10);
  assert.equal(S.bonusBest(1, 2, 3, 0).pts, S.sp(1, 2, 3).pts);
});

test('sciOpts : tous les placements, triés du meilleur au moins bon', () => {
  const o = S.sciOpts(0, 0, 0, 2, 0);
  assert.equal(o.length, 6);                            // (2+1)(2+2)/2
  for (let i = 1; i < o.length; i++) assert.ok(o[i - 1].r.pts >= o[i].r.pts);
  assert.equal(o[0].a + o[0].d + o[0].e, 2);
  assert.equal(S.sciOpts(1, 1, 1, 0).length, 1);
});

test('sciHtml : détail lisible, avec ou sans joker', () => {
  const v = { ...blank(), compass: 1, tablet: 1, gear: 1 };
  const plain = S.sciHtml(v);
  assert.match(plain, /Voir le calcul/);
  assert.match(plain, /1 \/ 1 \/ 1 → 1 \+ 1 \+ 1 \+ 1 × 7 = <b>10<\/b>/);
  assert.ok(!plain.includes('Placements testés'));
  const one = S.sciHtml({ ...v, wild: 1 });
  assert.match(one, /Placements testés/);
  assert.match(one, /✔ meilleur/);
  assert.match(one, /jokers : /);
  const many = S.sciHtml({ ...v, wild: 5 });            // 21 placements : 12 affichés + « 9 autres »
  assert.match(many, /… 9 autres placements moins bons/);
  const two = S.sciHtml({ ...v, wild: 0, sciplus: 2 });
  assert.match(two, /bonus 2/);
  assert.ok(!two.includes('jokers :'));
  const neg = S.sciHtml({ ...blank(), compass: -3 });     // valeurs négatives ramenées à 0
  assert.match(neg, /compas 0/);
});

test('toVals : chaînes saisies converties, champs manquants à 0', () => {
  const v = S.toVals({ mil: '5', coins: '', adj: '-3', wonder: 'x' });
  assert.equal(v.mil, 5); assert.equal(v.coins, 0); assert.equal(v.adj, -3); assert.equal(v.wonder, 0);
  assert.deepEqual(Object.keys(v), S.FIELDS.map((f: string[]) => f[0]));
  assert.deepEqual(S.toVals(null), blank());
});

test('étapes actives selon les extensions', () => {
  const base = S.stepsFor({}).map((s: any) => s.k);
  assert.deepEqual(base, ['wonder', 'coins', 'mil', 'civil', 'commerce', 'sci', 'guild', 'adj']);
  assert.equal(S.stepsFor(undefined).length, 8);
  assert.equal(S.stepsFor({ leaders: true, cities: true, armada: true, edifice: true }).length, S.STEPS.length);
  assert.deepEqual(S.stepsFor({ cities: true }).map((s: any) => s.k).filter((k: string) => !base.includes(k)), ['cities', 'debt']);
  for (const s of S.STEPS) assert.ok(S.GROUPS[s.g], s.k);
});

test('chaque étape renvoie des points et un détail', () => {
  const v = { ...blank(), wonder: 5, coins: 10, mil: -2, civil: 10, commerce: 4, compass: 2, tablet: 2, gear: 2, wild: 1, sciplus: 1,
    guild: 7, cities: 4, debt: 3, leaders: 6, fleet: 5, naval: -1, island: 3, edifice: 2, adj: -2 };
  const want: Record<string, number> = { wonder: 5, coins: 3, mil: -2, civil: 10, commerce: 4, guild: 7, cities: 4, debt: -3, leaders: 6, fleet: 5, naval: -1, island: 3, edifice: 2, adj: -2 };
  for (const s of S.STEPS) {
    const r = s.f(v);
    assert.equal(typeof r.d, 'string', s.k);
    if (s.k in want) assert.equal(r.p, want[s.k], s.k);
  }
  assert.match(step('coins').f(v).d, /10 pièces ÷ 3 = 3 \(reste 1\)/);
  assert.equal(step('coins').f({ ...v, coins: -5 }).p, 0);
  assert.equal(step('debt').f({ ...v, debt: -3 }).p, -3);                 // signe saisi indifférent
  const sci = step('sci').f(v);
  assert.match(sci.d, /jokers placés au mieux/);
  assert.match(sci.d, /\+1 sur le symbole le plus fréquent/);
  assert.match(sci.d, /trios/);
  assert.ok(sci.x.includes('Voir le calcul'));
  assert.match(step('sci').f({ ...blank(), compass: 1, tablet: 1, gear: 1 }).d, /1 trio ×/);
});

test('total : jeu de base, extensions, étapes partielles', () => {
  const v = S.toVals({ wonder: '5', coins: '10', mil: '6', civil: '10', commerce: '4', compass: '1', tablet: '1', gear: '1', guild: '7', adj: '-2', cities: '4', debt: '3', leaders: '9' });
  assert.equal(S.totalOf(v, {}), 5 + 3 + 6 + 10 + 4 + 10 + 7 - 2);
  assert.equal(S.totalOf(v, { cities: true }), 43 + 4 - 3);
  assert.equal(S.totalOf(v, { leaders: true, cities: true }), 43 + 1 + 9);
  assert.equal(S.totalOf(v, {}, 2), 5 + 3);
  assert.equal(S.totalOf(v, {}, 0), 0);
  assert.equal(S.totalOf(blank(), {}), 0);
});

test('classement : points puis pièces, égalité parfaite = même rang', () => {
  const r = S.rank([{ i: 0, t: 50, c: 3 }, { i: 1, t: 62, c: 0 }, { i: 2, t: 50, c: 7 }, { i: 3, t: 50, c: 3 }, { i: 4, t: 12, c: 0 }]);
  assert.deepEqual(r.map((x: Rank) => [x.i, x.r]), [[1, 1], [2, 2], [0, 3], [3, 3], [4, 5]]);
  assert.deepEqual(S.rank([]), []);
  const input: Rank[] = [{ i: 0, t: 1, c: 0 }, { i: 1, t: 2, c: 0 }];
  S.rank(input);
  assert.equal(input[0]!.i, 0, 'la liste d\'origine n\'est pas réordonnée');
});
