// Czytelnia w przeglądarce: spis, artykuł, a potem odnośniki po prawdziwej grze. Strona stoi pod /quiz/, jak na GitHub Pages.
//   npm run e2e:czytelnia   (te same zmienne co w tests/e2e.js: LIVE, FLAKY, SHOTS, PORT)
import assert from 'node:assert/strict';
import { ARTYKULY, rozwin } from '../czytelnia/dane.js';
import { GOTOWE, jestTresc } from './make-czytelnia.js';
import { serve } from './server.js';
import { BY_TEXT, device, errors, extra, noFold, noOverflow, play, shot } from './stage.js';

const gotowe = ARTYKULY.filter((a) => jestTresc(a));
const port = (+process.env.PORT || 8090) + 2;
const serwer = await serve(port, '/quiz/');
const base = `http://localhost:${port}/quiz/`;
const PHONE = { width: 360, height: 640 }, SMALL = { width: 320, height: 568 };

await play(async () => {
  // Strona główna → spis → artykuł
  const p = await device('Czytelnik', SMALL);
  const brak = [];
  p.on('response', (r) => { if (r.status() >= 400) brak.push(r.url()); });
  await p.goto(base);
  await noOverflow(p, 'strona główna');
  await shot(p, 'czyt-start');
  await p.click('#czytelnia');
  await p.waitForURL('**/quiz/czytelnia/');
  const karty = p.locator('.karty li:visible');
  assert.equal(await karty.count(), gotowe.length);
  await noOverflow(p, 'spis treści');
  await shot(p, 'czyt-spis');
  await p.fill('#szukaj', 'balwan, '); // bez polskich znaków, za to z przecinkiem
  assert.equal(await p.locator('.karty li:visible', { hasText: 'Bałwan pod lupą' }).count(), 1);
  await p.fill('#szukaj', 'qwerty');
  await p.locator('#pusto').waitFor();
  await p.click('#wyczysc');
  assert.equal(await karty.count(), gotowe.length);
  await p.click('.kat button[data-kat="Europa"]');
  assert.equal(await karty.count(), gotowe.filter((a) => a.kategoria === 'Europa').length);
  await p.click('.karty li:visible a[href="islandia.html"]');
  await p.locator('.artykul h1').waitFor();
  await p.goBack();
  await p.locator('.kat button[data-kat="Europa"][aria-pressed="true"]').waitFor(); // temat przetrwał powrót
  await p.click('.karty a[href="islandia.html"]');
  console.log('✓ spis treści: szukanie, tematy i powrót');

  // Artykuł: spis śródtytułów, sąsiedzi, powrót do quizu
  await p.click('.toc summary');
  await p.locator('.toc a').last().click();
  assert.match(p.url(), /#/);
  assert.equal(await p.getByText('spoiler').count(), 0); // pytań i odpowiedzi w artykule nie ma
  for (const a of gotowe) {
    await p.goto(`${base}czytelnia/${a.slug}.html`);
    await noOverflow(p, a.slug);
  }
  await p.goto(`${base}czytelnia/${gotowe[0].slug}.html`);
  for (const a of gotowe.slice(1)) {
    await p.click('.obok .next');
    await p.locator('.artykul h1', { hasText: a.tytul }).waitFor();
  }
  assert.equal(await p.locator('.obok .next').count(), 0);
  await p.click('#powrot');
  await p.waitForURL(base);
  await p.locator('.tile').first().waitFor();
  assert.deepEqual(brak, []);
  console.log('✓ artykuły: śródtytuły, sąsiedzi i powrót do quizu');

  // „Posłuchaj” z udawanym głosem: czyta po kolei, pamięta miejsce po pauzie, mówi, gdy polskiego głosu brakuje
  const glosnik = (jezyk) => {
    const m = { mowi: null, log: [], getVoices: () => [{ lang: jezyk, name: 'Test', localService: true }],
      speak(u) { m.mowi = u; m.log.push({ t: u.text, tempo: u.rate }); setTimeout(() => u.onstart?.({}), 0); },
      cancel() { const u = m.mowi; m.mowi = null; if (u) setTimeout(() => u.onerror?.({ error: 'interrupted' }), 0); },
      dalej() { const u = m.mowi; m.mowi = null; u.onend({}); } };
    Object.defineProperty(window, 'speechSynthesis', { value: m });
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  };
  const s = await device('Słuchacz', SMALL), obcy = await device('Bez głosu', SMALL);
  await s.addInitScript(glosnik, 'pl_PL');
  await obcy.addInitScript(glosnik, 'en-US');
  await Promise.all([s, obcy].map((x) => x.goto(`${base}czytelnia/islandia.html`)));
  const log = () => s.evaluate(() => speechSynthesis.log), dalej = () => s.evaluate(() => speechSynthesis.dalej());
  const graj = s.locator('#graj');
  await graj.click();
  assert.equal((await log())[0].t, 'Islandia: trzynastu łobuzów i kot');
  for (let i = 0; i < 6; i++) await dalej();
  const miejsce = (await log()).at(-1).t;
  assert.ok((await s.locator('.czytane').textContent()).includes(miejsce));
  await graj.click();
  await s.waitForTimeout(50); // spóźnione zdarzenie przerwania nic nie psuje
  assert.match(await graj.textContent(), /Wznów/);
  await graj.click();
  assert.equal((await log()).at(-1).t, miejsce);
  await s.selectOption('#tempo', '1.25');
  assert.deepEqual((await log()).at(-1), { t: miejsce, tempo: 1.25 });
  await s.waitForTimeout(50);
  assert.match(await graj.textContent(), /Pauza/);
  await noOverflow(s, 'czytanie na głos');
  await shot(s, 'czyt-glos');
  const calosc = await s.evaluate(() => {
    while (speechSynthesis.mowi) speechSynthesis.dalej();
    const norm = (t) => t.replace(/\s+/g, '');
    const czytane = [...new Set(speechSynthesis.log.map((x) => x.t))];
    return { ok: norm(czytane.join('')) === norm(['.artykul h1', '.lead', 'article'].map((x) => document.querySelector(x).textContent).join('')), max: Math.max(...czytane.map((t) => t.length)) };
  });
  assert.ok(calosc.ok, 'przeczytany tekst różni się od artykułu');
  assert.ok(calosc.max < 320, `za długi kawałek: ${calosc.max}`);
  assert.match(await graj.textContent(), /Posłuchaj/);
  assert.equal(await s.locator('.czytane').count(), 0);
  await obcy.click('#graj');
  await obcy.locator('#glos', { hasText: 'nie ma polskiego głosu' }).waitFor();
  assert.equal(await obcy.evaluate(() => speechSynthesis.log.length), 0);
  await s.reload();
  await s.keyboard.press('Tab');
  assert.equal(await s.locator('.skok:focus').count(), 1); // klawiaturą najpierw „Przejdź do treści”
  console.log('✓ „Posłuchaj”: kolejność, pauza, tempo i brak polskiego głosu');

  // Pozostałe języki: ze strony głównej do spisu, szukanie, wszystkie artykuły na małym ekranie, głos i zmiana języka
  const KODY = { en: 'en-GB', es: 'es-MX', de: 'de-DE', uk: 'uk-UA', fr: 'fr-FR' };
  assert.deepEqual([...GOTOWE].sort(), ['pl', ...Object.keys(KODY)].sort());
  await Promise.all(Object.entries(KODY).map(async ([k, kod]) => {
    const { ART, KAT, NAPISY } = await import(`../czytelnia/lang/${k}.js`);
    const x = await device(`Czytelnik ${k}`, SMALL, true, kod), nieMa = [];
    x.on('response', (r) => { if (r.status() >= 400) nieMa.push(r.url()); });
    await x.addInitScript(glosnik, kod);
    await x.goto(base);
    await x.click('#czytelnia');
    await x.waitForURL(`**/quiz/czytelnia/${k}/`);
    assert.equal(await x.locator('html').getAttribute('lang'), k);
    await noOverflow(x, `${k}: spis treści`);
    await shot(x, `czyt-${k}-spis`);
    const widoczne = x.locator('.karty li:visible');
    assert.equal(await widoczne.count(), gotowe.length);
    await x.click(`.kat button[data-kat="${KAT.Europa}"]`);
    assert.equal(await widoczne.count(), gotowe.filter((a) => a.kategoria === 'Europa').length);
    await x.click('.kat button[data-kat=""]');
    await x.fill('#szukaj', ART.islandia[0]);
    assert.equal(await widoczne.locator('a[href="islandia.html"]').count(), 1);
    for (const a of gotowe) {
      await x.goto(`${base}czytelnia/${k}/${a.slug}.html`);
      assert.equal(await x.locator('.artykul h1').textContent(), ART[a.slug][0]);
      await noOverflow(x, `${k}: ${a.slug}`);
    }
    await x.goto(`${base}czytelnia/${k}/islandia.html`);
    await shot(x, `czyt-${k}-artykul`);
    await x.click('#graj');
    assert.ok(ART.islandia[0].startsWith(await x.evaluate(() => speechSynthesis.log[0].t)));
    assert.equal(await x.evaluate(() => speechSynthesis.mowi.lang), kod);
    const dlugosci = await x.evaluate(() => {
      while (speechSynthesis.mowi) speechSynthesis.dalej();
      return speechSynthesis.log.map((w) => w.t.length);
    });
    assert.ok(Math.max(...dlugosci) < 400, `${k}: za długi kawałek: ${Math.max(...dlugosci)}`);
    assert.ok((await x.locator('#graj').textContent()).includes(NAPISY.posluchaj));
    // przełącznik prowadzi do tego samego artykułu, a wybór obowiązuje też w grze
    await x.click('.jezyki [data-jezyk="pl"]');
    await x.locator('.artykul h1', { hasText: 'Islandia: trzynastu łobuzów i kot' }).waitFor();
    await x.click('#powrot');
    await x.locator('h1', { hasText: 'Świąteczny quiz' }).waitFor();
    assert.deepEqual(nieMa, []);
    await x.context().close();
  }));
  console.log('✓ Czytelnia w pięciu pozostałych językach');

  // Gra z ręcznie wybranymi pytaniami: rozdział przy ciekawostce i artykuły na koniec
  const [dobry, zly] = ['snieg', 'islandia'].map((s) => ARTYKULY.find((a) => a.slug === s));
  const wybrane = [...rozwin(dobry.pytania).slice(0, 2), ...rozwin(zly.pytania).slice(0, 1)];
  const host = await device('Mistrz', PHONE), ola = await device('Ola', SMALL), tv = await device('TV', { width: 1280, height: 720 }, false);
  await host.goto(`${base}?host=1${extra}`);
  await host.locator('.seg span', { hasText: 'Wybieram sam' }).click();
  await host.evaluate((ids) => {
    const g = JSON.parse(localStorage.getItem('husk-game'));
    Object.assign(g.cfg, { play: false, mode: 'manual', picked: ids, auto: false });
    localStorage.setItem('husk-game', JSON.stringify(g));
  }, wybrane);
  await host.reload();
  await host.click('#toLobby');
  const code = await host.evaluate(() => JSON.parse(localStorage.getItem('husk-game')).code);
  await ola.goto(`${base}?g=${code}${extra}`);
  await ola.fill('#name', 'Ola');
  await ola.click('button.btn');
  await ola.getByText('Jesteś w grze!').waitFor();
  await tv.goto(`${base}?tv=${code}${extra}`);
  await tv.locator('.chips li', { hasText: 'Ola' }).waitFor();
  await host.click('#start');
  for (let i = 0; i < wybrane.length; i++) {
    await ola.locator('.pick').waitFor();
    const q = BY_TEXT.get((await ola.locator('h1.q').textContent()).trim());
    const temat = rozwin(dobry.pytania).includes(q.id) ? dobry : zly;
    const napisy = await ola.locator('.pick span').allTextContents(), ok = napisy.indexOf(q.options[q.correct]);
    await ola.locator('.pick button').nth(temat === dobry ? ok : (ok + 1) % napisy.length).click();
    await ola.locator('.chapter', { hasText: `Rozdział: ${temat.tytul}` }).waitFor();
    assert.equal(await ola.locator('a:visible').count(), 0); // w trakcie gry nic nie wyprowadza ze strony
    await noOverflow(ola, 'ciekawostka z rozdziałem');
    if (!i) await shot(ola, 'czyt-rozdzial');
    await host.click('#next');
    if (i + 1 < wybrane.length) await ola.locator('.result').waitFor({ state: 'detached' });
  }
  const linki = (s) => s.locator('.reads a').allTextContents();
  await Promise.all([ola, host].map((s) => s.locator('.reads').waitFor()));
  assert.deepEqual(await linki(ola), [zly.tytul, dobry.tytul]);  // najpierw temat pomyłki
  assert.deepEqual(await linki(host), [dobry.tytul, zly.tytul]); // prowadzący: czego było najwięcej
  await tv.getByText('Świąteczna Czytelnia na stronie quizu').waitFor();
  assert.equal(await tv.locator('a').count(), 0);
  await noFold(tv, 'telewizor po grze');
  await noOverflow(host, 'mistrz po grze');
  await Promise.all([shot(ola, 'czyt-koniec'), shot(host, 'czyt-koniec-mistrz'), shot(tv, 'czyt-koniec-tv')]);
  await ola.reload();
  await ola.locator('.reads').waitFor(); // odświeżenie strony nie gubi podpowiedzi
  console.log('✓ rozdział przy ciekawostce i artykuły na koniec gry');

  // Artykuł otwiera się w nowej karcie, a pokój zostaje: można grać dalej
  const [karta] = await Promise.all([host.context().waitForEvent('page'), host.locator('.reads a').first().click()]);
  karta.on('pageerror', (e) => errors.push(`karta: ${e.message}`));
  await karta.locator('.artykul h1', { hasText: dobry.tytul }).waitFor();
  await karta.locator('.obok a').first().click();
  await karta.locator('.artykul').waitFor();
  // karta potrafi zamknąć się, zanim Playwright dokończy kliknięcie; każdy inny błąd kliknięcia zostaje błędem
  const zamknieta = karta.waitForEvent('close').then(() => true, () => false);
  await karta.click('#powrot').catch(async (e) => { if (!/has been closed/.test(e.message) || !await zamknieta) throw e; });
  await Promise.race([zamknieta, karta.locator('#czeka').waitFor().catch((e) => { if (!karta.isClosed()) throw e; })]);
  if (!karta.isClosed()) assert.match(karta.url(), /czytelnia/); // nie otworzyła tej samej gry po raz drugi
  await host.bringToFront();
  await host.click('#again');
  await ola.locator('.pick').waitFor();
  console.log('✓ po czytaniu „Zagraj jeszcze raz” działa');
  serwer.close();
});
