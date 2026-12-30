import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { QUESTIONS } from '../js/questions.js';
import { grade, newRecord, cleanCode, makeCode, pickQuestions, points, prepare, rank, rankEvening, timeLeft, uniqueName, miejsceWRankingu, RANKING, scalRanking } from '../js/logic.js';

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

test('baza ma dokładnie 800 poprawnie zbudowanych pytań', () => {
  assert.equal(QUESTIONS.length, 800);
  for (const q of QUESTIONS) {
    assert.ok(q.q && q.cat && q.note && [1, 2, 3].includes(q.level), q.id);
    assert.equal(q.options.length, q.type === 'tf' ? 2 : 4, q.q);
    assert.ok(q.options.every((o) => typeof o === 'string' && o), q.q);
    assert.equal(new Set(q.options.map(norm)).size, q.options.length, q.q);
    assert.ok(q.options[q.correct], q.q);
  }
});

test('pytania i identyfikatory się nie powtarzają', () => {
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, 800);
  assert.equal(new Set(QUESTIONS.map((q) => norm(q.q))).size, 800);
  // brak prawie identycznych treści
  const words = QUESTIONS.map((q) => new Set(norm(q.q).split(' ').filter((w) => w.length > 3)));
  for (let i = 0; i < 800; i++) for (let j = 0; j < i; j++) {
    const same = [...words[i]].filter((w) => words[j].has(w)).length;
    const all = new Set([...words[i], ...words[j]]).size;
    assert.ok(same / all < 0.6, `${QUESTIONS[i].q} / ${QUESTIONS[j].q}`);
  }
});

test('kolejne gry: bez powtórek, aż skończy się pula; potem wracają najdawniejsze', () => {
  let used = [];
  for (let g = 0; g < 20; g++) { // 20 gier × 40 = cała pula
    const ids = pickQuestions(QUESTIONS, { mode: 'random', count: 40, picked: [] }, used).map((q) => q.id);
    assert.equal(ids.length, 40);
    assert.ok(ids.every((id) => !used.includes(id)), `powtórka w grze ${g + 1}`);
    used.push(...ids);
  }
  assert.equal(new Set(used).size, 800);
  const next = pickQuestions(QUESTIONS, { mode: 'random', count: 40, picked: [] }, used).map((q) => q.id);
  assert.deepEqual(next, used.slice(0, 40));
  // mała reszta: najpierw wszystkie nowe, potem najdawniejsze
  const mixed = pickQuestions(QUESTIONS, { mode: 'random', count: 5, picked: [] }, used.slice(0, 797)).map((q) => q.id);
  assert.deepEqual(mixed.slice(0, 3).sort(), used.slice(797).sort());
  assert.deepEqual(mixed.slice(3), used.slice(0, 2));
});

test('losowanie: bez powtórek w obrębie jednej gry', () => {
  for (const count of [1, 15, 800]) for (let g = 0; g < 5; g++) {
    const game = pickQuestions(QUESTIONS, { mode: 'random', count, picked: [] });
    assert.equal(game.length, count);
    assert.equal(new Set(game.map((q) => q.id)).size, count);
  }
});

test('tryb ręczny gra dokładnie zaznaczone pytania', () => {
  const ids = QUESTIONS.slice(0, 5).map((q) => q.id);
  const game = pickQuestions(QUESTIONS, { mode: 'manual', count: 99, picked: ids });
  assert.deepEqual(game.map((q) => q.id).sort(), ids);
});

test('mieszanie odpowiedzi zachowuje poprawną i używa każdej pozycji', () => {
  const seen = new Set();
  for (const q of QUESTIONS) for (let i = 0; i < 5; i++) {
    const p = prepare(q);
    assert.equal(p.options[p.correct], q.options[q.correct]);
    assert.deepEqual([...p.options].sort(), [...q.options].sort());
    if (q.type === 'tf') assert.deepEqual(p.options, ['Prawda', 'Fałsz']); else seen.add(p.correct);
  }
  assert.equal(seen.size, 4);
});

test('punkty zależą od szybkości', () => {
  assert.equal(points(0, 20000), 1000);
  assert.equal(points(10000, 20000), 760);
  assert.equal(points(500, 20000), 1000); // wspólna gra: pół sekundy na pełną premię
  assert.equal(points(1000, 20000), 990);
  assert.deepEqual([0, 2000, 2500, 10000, 20000].map((ms) => points(ms, 20000, false, RANKING.pelne)), [1000, 1000, 990, 780, 500]); // „Sprawdź się”: dwie sekundy
  assert.equal(points(20000, 20000), 500);
  assert.equal(points(99999, 20000), 500);
  assert.equal(points(-5, 20000), 1000);
  assert.equal(points(0, 20000, true), 500); // gra z czytaniem: bez premii za szybkość
});

test('ranking z remisem', () => {
  const r = rank([{ name: 'A', score: 5 }, { name: 'B', score: 9 }, { name: 'C', score: 9 }]);
  assert.deepEqual(r.map((p) => [p.name, p.place]), [['B', 1], ['C', 1], ['A', 3]]);
});

test('klasyfikacja wieczoru: wygrane przed punktami, pełny remis = to samo miejsce', () => {
  const r = rankEvening([
    { name: 'Ala', wins: 1, total: 900 }, { name: 'Ola', wins: 2, total: 100 },
    { name: 'Jan', wins: 1, total: 900 }, { name: 'Ewa', wins: 0, total: 5000 },
  ]);
  assert.deepEqual(r.map((p) => [p.name, p.place]), [['Ola', 1], ['Ala', 2], ['Jan', 2], ['Ewa', 4]]);
});

test('imiona i kody', () => {
  assert.equal(uniqueName(' Ola ', ['ola']), 'Ola 2');
  assert.equal(uniqueName('', []), 'Gracz');
  assert.match(makeCode(), /^[A-Z2-9]{6}$/);
  assert.equal(cleanCode('ab-c 234'), 'ABC234');
});

test('wszystkie pliki js i css mają w index.html ten sam numer wersji', () => {
  const root = new URL('../', import.meta.url);
  const html = readFileSync(new URL('index.html', root), 'utf8');
  for (const f of readdirSync(new URL('js/', root)).filter((x) => x.endsWith('.js'))) assert.match(html, new RegExp(`js/${f.replace('.', '\\.')}\\?v=\\d+`), f);
  assert.equal(new Set(html.match(/\?v=\d+/g)).size, 1);
});

test('samotna gra: ocena i rekord', () => {
  assert.deepEqual([5, 4, 3, 2, 1, 0].map((r) => grade(r, 5).title),
    ['Mistrz świąt', 'Świąteczny ekspert', 'Prawa ręka Mikołaja', 'Renifer na rozgrzewce', 'Początkujący elf', 'Początkujący elf']);
  assert.equal(newRecord(undefined, { gid: 'a', score: 0, right: 0 }), null);
  const a = newRecord(undefined, { gid: 'a', score: 900, right: 1 });
  assert.equal(a.before, 0);
  assert.equal(newRecord(a, { gid: 'a', score: 900, right: 1 }), a); // odświeżenie strony
  assert.equal(newRecord(a, { gid: 'b', score: 900, right: 1 }), a); // wyrównanie to nie nowy rekord
  assert.equal(newRecord(a, { gid: 'c', score: 1000, right: 1 }).before, 900);
});

test('gra żyje dobę od założenia', () => {
  const day = 24 * 3600e3;
  assert.equal(timeLeft({ createdAt: 1000 }, 1000), day);
  assert.equal(timeLeft({ createdAt: 1000 }, 1000 + day - 1), 1);
  assert.equal(timeLeft({ createdAt: 1000 }, 1000 + 2 * day), 0);
  assert.equal(timeLeft({}, 5000), day); // zapis ze starszej wersji
});

test('ranking: scalanie, kolejność i odrzucanie niemożliwych wyników', () => {
  const w = (n, score, right, at = n) => ({ id: n.toString(16).padStart(24, '0'), name: 'G' + n, score, right, at });
  const a = [w(1, 9000, 10), w(2, 14000, 15)], b = [w(3, 9000, 10, 0.5), w(1, 9000, 10)];
  assert.deepEqual(scalRanking(a, b).map((x) => x.name), ['G2', 'G3', 'G1']); // remis: wyżej wcześniejszy
  assert.deepEqual(scalRanking(a, b), scalRanking(b, a));
  const wiele = Array.from({ length: 14 }, (_, i) => w(i + 1, 5000 + i * 10, 10));
  assert.equal(scalRanking(wiele).length, 10);
  assert.equal(scalRanking(wiele)[0].score, 5130);
  assert.deepEqual(scalRanking([w(1, 99990, 15), w(2, 15000, 14), w(3, 505, 1), w(4, 0, 0), w(5, 600, 16), null, 'x', { ...w(6, 600, 1), id: '<b>' }, { ...w(7, 600, 1), name: 7 }], 'x', null), []);
  assert.equal(scalRanking([{ ...w(1, 600, 1), name: '\u202e' + 'x'.repeat(50) }])[0].name, 'x'.repeat(16));
  assert.equal(miejsceWRankingu(scalRanking(a, b), w(9, 9000, 10)), 4);
  assert.equal(miejsceWRankingu([], w(9, 500, 1)), 1);
});
