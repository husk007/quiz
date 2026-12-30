import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { QUESTIONS } from '../js/questions.js';
import { grade } from '../js/logic.js';
import { czytajPytania, JEZYKI, wybierzJezyk } from '../js/i18n.js';

const plik = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
const OBCE = Object.keys(JEZYKI).filter((k) => k !== 'pl');
const miejsca = (s) => [...new Set(s.match(/\{\d\}/g))].sort().join();

/** Wszystkie napisy t`…` z kodu gry, zapisane jak klucze: Pytanie {0} z {1}. */
function klucze() {
  const wynik = new Set();
  for (const f of ['host', 'player', 'tv', 'ui', 'start', 'czytaj', 'czytelnia', 'sprawdz']) {
    const s = plik(f + '.js');
    for (const m of s.matchAll(/(?<![\w$.])t`/g)) {
      let i = m.index + 2, klucz = '', n = 0;
      while (s[i] !== '`') {
        if (s.startsWith('${', i)) {
          let glebia = 1;
          i += 2;
          while (glebia) {
            if (s[i] === '`') i = s.indexOf('`', i + 1);
            if (s[i] === '{') glebia++;
            if (s[i] === '}') glebia--;
            i++;
          }
          klucz += `{${n++}}`;
        } else klucz += s[i++];
      }
      wynik.add(klucz);
    }
  }
  return wynik;
}

test('wybór języka: najpierw zapisany, potem polski, potem pierwszy znany', () => {
  assert.equal(wybierzJezyk('uk', ['pl-PL']), 'uk');
  assert.equal(wybierzJezyk('xx', ['de-AT', 'en']), 'de');
  assert.equal(wybierzJezyk(null, ['en-US', 'pl']), 'pl');
  assert.equal(wybierzJezyk(null, ['it', 'fr_CA']), 'fr');
  assert.equal(wybierzJezyk('constructor', ['it']), 'pl');
  assert.equal(wybierzJezyk(null, undefined), 'pl');
});

for (const kod of OBCE) {
  test(`${kod}: przetłumaczone wszystkie 800 pytań`, () => {
    const pytania = czytajPytania(plik(`lang/${kod}.txt`));
    assert.deepEqual([...pytania.keys()].sort(), QUESTIONS.map((q) => q.id).sort());
    assert.equal(plik(`lang/${kod}.txt`).split('\n').filter((w) => /^\w+\|/.test(w)).length, 800, 'powtórzony numer');
    assert.equal(new Set([...pytania.values()].map((p) => p.q.toLowerCase())).size, 800, 'dwa takie same pytania');
    for (const q of QUESTIONS) {
      const p = pytania.get(q.id);
      assert.ok(p.q && p.note, q.id);
      const odp = p.options.length ? p.options : q.options;
      if (q.type === 'tf') assert.equal(p.options.length, 0, q.id);
      else assert.ok(odp.length === 4 && odp.every(Boolean) && new Set(odp.map((o) => o.toLowerCase())).size === 4, `${q.id}: ${odp}`);
      const tekst = [p.q, p.note, ...p.options].join(' ');
      assert.doesNotMatch(tekst, kod === 'uk' ? /[ыэъё]|\p{Script=Cyrillic}\p{Script=Latin}|\p{Script=Latin}\p{Script=Cyrillic}/iu : /\p{Script=Cyrillic}/u, `${q.id}: obcy alfabet`);
    }
  });

  test(`${kod}: przetłumaczone wszystkie napisy gry`, async () => {
    const { NAPISY } = await import(`../js/lang/${kod}.js`);
    const potrzebne = [...klucze(), ...new Set(QUESTIONS.map((q) => q.cat)), 'Prawda', 'Fałsz', 'Świąteczny quiz', ...[0, 1, 2, 3, 4, 5].map((r) => grade(r, 5).title)];
    assert.ok(potrzebne.length > 150);
    assert.deepEqual(potrzebne.filter((k) => !NAPISY[k]), []);
    for (const [k, v] of Object.entries(NAPISY)) assert.equal(miejsca(v), miejsca(k), `${k}: ${v}`);
    for (const k of ['#pytania', '#wygrane', '#artykuly']) assert.equal(NAPISY[k].split('|').length, kod === 'uk' ? 3 : 2, k);
  });
}
