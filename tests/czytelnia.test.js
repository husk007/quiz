import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { QUESTIONS } from '../js/questions.js';
import { ARTYKULY, KATEGORIE, rozwin } from '../czytelnia/dane.js';
import { podpis } from '../js/podpis.js';
import { jestTresc, zMarkdown, zloz } from './make-czytelnia.js';

const ROOT = new URL('../', import.meta.url);
const ids = new Set(QUESTIONS.map((q) => q.id));

test('każde z 800 pytań ma dokładnie jeden artykuł główny, a żaden numer nie jest zmyślony', () => {
  const gdzie = new Map();
  for (const a of ARTYKULY) {
    const glowne = rozwin(a.pytania), takze = rozwin(a.takze);
    for (const id of [...glowne, ...takze]) assert.ok(ids.has(id), `${a.slug}: nie ma pytania ${id}`);
    assert.equal(new Set([...glowne, ...takze]).size, glowne.length + takze.length, `${a.slug}: powtórzone pytanie`);
    for (const id of glowne) {
      assert.ok(!gdzie.has(id), `${id}: ${gdzie.get(id)} i ${a.slug}`);
      gdzie.set(id, a.slug);
    }
  }
  assert.deepEqual([...ids].filter((id) => !gdzie.has(id)), []);
  assert.equal(gdzie.size, 800);
});

test('dane artykułów są kompletne i niepowtarzalne', () => {
  for (const pole of ['slug', 'tytul', 'zajawka']) assert.equal(new Set(ARTYKULY.map((a) => a[pole])).size, ARTYKULY.length, pole);
  for (const a of ARTYKULY) {
    assert.match(a.slug, /^[a-z]+(-[a-z]+)*$/);
    assert.ok(KATEGORIE.includes(a.kategoria), a.slug);
    assert.ok(a.tytul && a.zajawka && a.slowa, a.slug);
  }
  const slugi = new Set(ARTYKULY.map((a) => a.slug + '.md'));
  for (const f of readdirSync(new URL('czytelnia/tresc/', ROOT))) assert.ok(slugi.has(f), `${f} nie ma wpisu w dane.js`);
});

test('spis według zegara Wigilii: każdy artykuł ma swoją porę, a tematy się mieszają', () => {
  const minuty = ARTYKULY.map((a) => { const [g, m] = a.godzina.split(':').map(Number); return (g < 6 ? g + 24 : g) * 60 + m; });
  minuty.forEach((m, i) => assert.ok(!i || m > minuty[i - 1], ARTYKULY[i].slug));
  assert.equal(new Set(ARTYKULY.map((a) => a.chwila)).size, 41);
  ARTYKULY.forEach((a, i) => assert.notEqual(a.kategoria, ARTYKULY[i + 1]?.kategoria, `${a.slug}: obok siebie dwa artykuły z tego samego tematu`));
});

test('podpisy pytań są różne', () => {
  assert.equal(new Set(QUESTIONS.map((q) => podpis(q.q))).size, 800);
});

test('strony są aktualne (po zmianach: npm run czytelnia)', () => {
  const pliki = zloz();
  for (const [f, tresc] of pliki) assert.ok(existsSync(new URL(f, ROOT)) && readFileSync(new URL(f, ROOT), 'utf8') === tresc, `${f}: uruchom npm run czytelnia`);
  for (const f of readdirSync(new URL('czytelnia/', ROOT))) if (f.endsWith('.html')) assert.ok(pliki.has(`czytelnia/${f}`), `zbędny plik ${f}`);
});

test('odnośniki i pliki na stronach istnieją i są względne', () => {
  const pliki = zloz();
  for (const [f, html] of pliki) {
    if (!f.endsWith('.html')) continue;
    for (const [, cel] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (cel.startsWith('data:')) continue;
      assert.ok(!/^(\/|[a-z]+:)/i.test(cel), `${f}: ${cel} nie jest ścieżką względną`);
      const u = new URL(cel, new URL(f, ROOT));
      const plik = new URL(u.pathname.endsWith('/') ? 'index.html' : '', u);
      plik.search = plik.hash = '';
      assert.ok(existsSync(plik), `${f}: martwy odnośnik ${cel}`);
      if (cel.startsWith('#')) assert.ok(html.includes(`id="${cel.slice(1)}"`), `${f}: brak ${cel}`);
      if (cel.startsWith('./#')) assert.ok(KATEGORIE.includes(decodeURIComponent(cel.slice(3))), cel);
    }
    const kotwice = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(kotwice).size, kotwice.length, `${f}: powtórzony identyfikator`);
    assert.match(html, /alt="huSk"/);
    assert.match(html, /@husk/);
  }
});

test('teksty: pełna długość, śródtytuły, ramka, bez resztek znaczników', () => {
  for (const a of ARTYKULY.filter(jestTresc)) {
    const { html, naglowki, dlugosc } = zMarkdown(readFileSync(new URL(`czytelnia/tresc/${a.slug}.md`, ROOT), 'utf8'));
    assert.ok(dlugosc >= 400, `${a.slug}: tylko ${dlugosc} słów`);
    assert.ok(naglowki.length >= 3, a.slug);
    assert.match(html, /class="ramka"/, a.slug);
    assert.doesNotMatch(html, /\*|<p>#|—/, a.slug);
    assert.doesNotMatch(html, /warto (zauważyć|dodać|wspomnieć)|podsumowując|nie sposób/i, a.slug);
  }
});
