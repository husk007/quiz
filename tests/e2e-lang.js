// Jedna gra, sześć języków: każdy widzi i słyszy grę po swojemu, a na małych ekranach nic się nie rozjeżdża.
//   npm run e2e:jezyki   (te same zmienne co w tests/e2e.js: LIVE, FLAKY, SHOTS, PORT)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { QUESTIONS } from '../js/questions.js';
import { czytajPytania } from '../js/i18n.js';
import { MAPA } from '../js/czytelnia-mapa.js';
import { podpis } from '../js/podpis.js';
import { base, device, extra, noFold, noOverflow, play, shot } from './stage.js';

const JEZYK = {};
for (const k of ['en', 'es', 'de', 'uk', 'fr']) JEZYK[k] = { napisy: (await import(`../js/lang/${k}.js`)).NAPISY, tytuly: (await import(`../js/lang/${k}-tytuly.js`)).TYTULY, pytania: czytajPytania(readFileSync(new URL(`../js/lang/${k}.txt`, import.meta.url), 'utf8')) };
const T = (k, s) => (k === 'pl' ? s : JEZYK[k].napisy[s]);
/** Pytanie z bazy, jakie widać na ekranie w danym języku. */
const zEkranu = (k, tresc) => QUESTIONS.find((q) => (k === 'pl' ? q.q : JEZYK[k].pytania.get(q.id).q) === tresc);
const wJezyku = (k, q) => {
  if (k === 'pl') return q;
  const p = JEZYK[k].pytania.get(q.id);
  return { ...q, q: p.q, note: p.note, options: q.type === 'tf' ? q.options.map((o) => T(k, o)) : p.options.length ? p.options : q.options };
};
/** Tytuł artykułu, do którego należy pytanie, w danym języku. */
const tytul = (k, q) => {
  const [slug, pl] = MAPA.find(([, , podpisy]) => podpisy.split(' ').includes(podpis(q.q)));
  return k === 'pl' ? pl : JEZYK[k].tytuly[slug];
};
const text = (p, sel) => p.locator(sel).first().textContent();
const glosnik = (kod) => {
  Object.defineProperty(window, 'speechSynthesis', { value: { log: [], getVoices: () => [{ lang: 'pl-PL', localService: true }, { lang: kod, localService: true }], speak(u) { this.log.push([u.lang, u.text]); }, cancel() {} } });
  window.SpeechSynthesisUtterance = class { constructor(x) { this.text = x; } };
};

await play(async () => {
  const maly = { width: 320, height: 568 };
  const G = { de: await device('de', maly, true, 'de-DE'), uk: await device('uk', maly, true, 'uk-UA'), fr: await device('fr', maly, true, 'fr-FR'), es: await device('es', maly, true, 'es-MX'), pl: await device('pl', maly), en: await device('en', maly) };
  const tv = await device('TV', { width: 1280, height: 720 }, false, 'de-DE');
  await G.uk.addInitScript(glosnik, 'uk-UA');

  // ręczny wybór wygrywa z językiem przeglądarki i zostaje po odświeżeniu
  await G.en.goto(base);
  assert.equal(await text(G.en, 'h1'), 'Świąteczny quiz');
  await G.en.selectOption('[data-jezyk]', 'en');
  await G.en.locator('h1', { hasText: T('en', 'Świąteczny quiz') }).waitFor();
  await G.en.reload();
  await G.en.locator('h1', { hasText: T('en', 'Świąteczny quiz') }).waitFor();
  assert.equal(await G.en.locator('html').getAttribute('lang'), 'en');
  for (const k of ['de', 'uk', 'fr', 'es']) {
    await G[k].goto(base);
    assert.equal(await text(G[k], 'h1'), T(k, 'Świąteczny quiz'));
    assert.equal(await G[k].title(), T(k, 'Świąteczny quiz'));
    await noOverflow(G[k], `${k}: strona główna`);
    await shot(G[k], `jezyk-${k}-start`);
  }
  console.log('✓ język przeglądarki i ręczny wybór');

  const mama = G.de;
  await mama.goto(`${base}?host=1${extra}`);
  await mama.locator('.seg span', { hasText: T('de', 'Gram z wami') }).click();
  await mama.fill('#hostName', 'Oma');
  await mama.fill('#count', '3');
  await mama.fill('#time', '60');
  await noOverflow(mama, 'de: ustawienia');
  await shot(mama, 'jezyk-de-ustawienia');
  await mama.click('#toLobby');
  const code = await text(mama, '.invite .code');
  await tv.goto(`${base}?tv=${code}${extra}`);
  await Promise.all(Object.entries(G).filter(([k]) => k !== 'de').map(async ([k, p]) => {
    await p.goto(`${base}?g=${code}${extra}`);
    await p.fill('#name', k);
    await p.click('button.btn');
    await p.locator('.me').waitFor({ timeout: 120000 }); // przy tylu urządzeniach zawodny broker z testów potrafi zgubić komuś kilka subskrypcji z rzędu
    await noOverflow(p, `${k}: poczekalnia`);
  }));
  await mama.waitForFunction(() => document.querySelector('#num').textContent === '6');
  await noFold(tv, 'TV: zaproszenie');
  await shot(tv, 'jezyk-tv-lobby');
  await shot(mama, 'jezyk-de-lobby');
  await G.uk.click('#glos-wlacz');
  await mama.click('#start');

  for (let nr = 1; nr <= 3; nr++) {
    const numer = T('de', 'Pytanie {0} z {1}').replace('{0}', nr).replace('{1}', 3);
    await tv.getByText(numer).first().waitFor();
    for (const p of Object.values(G)) await p.locator('.pick').waitFor();
    const q = zEkranu('pl', await text(G.pl, 'h1.q'));
    assert.ok(q, 'polskie pytanie spoza bazy');
    for (const [k, p] of Object.entries(G)) {
      const w = wJezyku(k, q);
      assert.equal(await text(p, 'h1.q'), w.q);
      const opcje = await p.locator('.pick span').allTextContents();
      assert.deepEqual([...opcje].sort(), [...w.options].sort(), `${k}: ${q.id}`);
      await noOverflow(p, `${k}: pytanie ${q.id}`);
      await shot(p, `jezyk-${k}-pytanie${nr}`);
    }
    assert.equal(await text(tv, 'h1'), wJezyku('de', q).q);
    await noFold(tv, `TV: ${q.id}`);
    await shot(tv, `jezyk-tv-pytanie${nr}`);
    for (const [k, p] of Object.entries(G)) {
      const w = wJezyku(k, q);
      const opcje = await p.locator('.pick span').allTextContents();
      await p.locator('.pick button').nth(opcje.indexOf(w.options[w.correct])).click();
    }
    for (const [k, p] of Object.entries(G)) {
      await p.locator('.result h2').waitFor();
      await p.getByText(wJezyku(k, q).note).first().waitFor();
      assert.ok((await text(p, '.result h2')).includes(T(k, 'Dobrze! +{0} pkt').split('{0}')[0].trim()), `${k}: dobra odpowiedź nieuznana`);
      await p.locator('.chapter', { hasText: tytul(k, q) }).waitFor();
      await noOverflow(p, `${k}: wynik ${q.id}`);
      await shot(p, `jezyk-${k}-wynik${nr}`);
    }
    await noFold(tv, `TV: wynik ${q.id}`);
    const mowa = await G.uk.evaluate(() => speechSynthesis.log);
    assert.ok(mowa.every(([l]) => l === 'uk-UA'), 'głos w złym języku');
    const slowa = mowa.map(([, x]) => x).join(' ');
    assert.ok(slowa.includes(wJezyku('uk', q).q) && !slowa.includes(q.q));
    if (nr < 3) await mama.click('#next');
  }
  console.log('✓ to samo pytanie w sześciu językach, odpowiedzi i głos się zgadzają');

  await mama.click('#next');
  for (const [k, p] of Object.entries(G)) {
    await p.locator('.end').waitFor();
    await noOverflow(p, `${k}: koniec`);
    await shot(p, `jezyk-${k}-koniec`);
  }
  for (const [k, p] of Object.entries(G)) {
    const polecany = p.locator('.reads a').first();
    await polecany.waitFor();
    const href = await polecany.getAttribute('href'), slug = href.match(/([\w-]+)\.html/)[1];
    assert.ok(href.startsWith(k === 'pl' ? 'czytelnia/' : `czytelnia/${k}/`), `${k}: ${href}`);
    if (k !== 'pl') assert.equal(await polecany.textContent(), JEZYK[k].tytuly[slug]);
  }
  await noFold(tv, 'TV: koniec');
  // zmiana języka w trakcie zabawy nie gubi gracza
  await G.fr.evaluate(() => localStorage.setItem('husk-jezyk', 'es'));
  await G.fr.reload();
  await G.fr.locator('.end').waitFor();
  assert.equal(await G.fr.locator('html').getAttribute('lang'), 'es');
  console.log('✓ koniec gry i zmiana języka w trakcie');
});
