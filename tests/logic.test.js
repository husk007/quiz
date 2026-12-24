import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS } from '../js/questions.js';
import { cleanCode, makeCode, pickQuestions, points, prepare, rank, uniqueName } from '../js/logic.js';

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

test('baza ma dokładnie 200 poprawnie zbudowanych pytań', () => {
  assert.equal(QUESTIONS.length, 200);
  for (const q of QUESTIONS) {
    assert.ok(q.q && q.cat && q.note && [1, 2, 3].includes(q.level), q.id);
    assert.equal(q.options.length, q.type === 'tf' ? 2 : 4, q.q);
    assert.ok(q.options.every((o) => typeof o === 'string' && o), q.q);
    assert.equal(new Set(q.options.map(norm)).size, q.options.length, q.q);
    assert.ok(q.options[q.correct], q.q);
  }
});

test('pytania i identyfikatory się nie powtarzają', () => {
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, 200);
  assert.equal(new Set(QUESTIONS.map((q) => norm(q.q))).size, 200);
  // brak prawie identycznych treści
  const words = QUESTIONS.map((q) => new Set(norm(q.q).split(' ').filter((w) => w.length > 3)));
  for (let i = 0; i < 200; i++) for (let j = 0; j < i; j++) {
    const same = [...words[i]].filter((w) => words[j].has(w)).length;
    const all = new Set([...words[i], ...words[j]]).size;
    assert.ok(same / all < 0.6, `${QUESTIONS[i].q} / ${QUESTIONS[j].q}`);
  }
});

test('losowanie: kolejne gry zużywają całą bazę bez powtórek', () => {
  const used = [];
  for (let g = 0; g < 14; g++) {
    const game = pickQuestions(QUESTIONS, { mode: 'random', count: 15, picked: [] }, used);
    used.push(...game.map((q) => q.id));
  }
  assert.equal(used.length, 200);
  assert.equal(new Set(used).size, 200);
});

test('tryb ręczny gra tylko zaznaczone i jeszcze nieużyte', () => {
  const ids = QUESTIONS.slice(0, 5).map((q) => q.id);
  const game = pickQuestions(QUESTIONS, { mode: 'manual', count: 99, picked: ids }, [ids[0]]);
  assert.deepEqual(game.map((q) => q.id).sort(), ids.slice(1).sort());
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
  assert.equal(points(10000, 20000), 750);
  assert.equal(points(20000, 20000), 500);
  assert.equal(points(99999, 20000), 500);
  assert.equal(points(-5, 20000), 1000);
});

test('ranking z remisem', () => {
  const r = rank([{ name: 'A', score: 5 }, { name: 'B', score: 9 }, { name: 'C', score: 9 }]);
  assert.deepEqual(r.map((p) => [p.name, p.place]), [['B', 1], ['C', 1], ['A', 3]]);
});

test('imiona i kody', () => {
  assert.equal(uniqueName(' Ola ', ['ola']), 'Ola 2');
  assert.equal(uniqueName('', []), 'Gracz');
  assert.match(makeCode(), /^[A-Z2-9]{6}$/);
  assert.equal(cleanCode('ab-c 234'), 'ABC234');
});
