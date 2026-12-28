// Czytelnia w przeglądarce: spis, artykuł, a potem odnośniki po prawdziwej grze. Strona stoi pod /quiz/, jak na GitHub Pages.
//   npm run e2e:czytelnia   (te same zmienne co w tests/e2e.js: LIVE, FLAKY, SHOTS, PORT)
import assert from 'node:assert/strict';
import { ARTYKULY, rozwin } from '../czytelnia/dane.js';
import { jestTresc } from './make-czytelnia.js';
import { serve } from './server.js';
import { BY_TEXT, device, errors, extra, noFold, noOverflow, play, shot } from './stage.js';

const gotowe = ARTYKULY.filter(jestTresc);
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
  await p.click('.shelf');
  await p.waitForURL('**/quiz/czytelnia/');
  const karty = p.locator('.karty li:visible');
  assert.equal(await karty.count(), gotowe.length);
  await noOverflow(p, 'spis treści');
  await shot(p, 'czyt-spis');
  await p.fill('#szukaj', 'balwan'); // bez polskich znaków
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

  // Artykuł: spis śródtytułów, spoilery, sąsiedzi, powrót do quizu
  await p.click('.toc summary');
  await p.locator('.toc a').last().click();
  assert.match(p.url(), /#/);
  assert.equal(await p.locator('.spoilery li:visible').count(), 0); // spoilery zwinięte
  await p.click('.spoilery summary');
  const islandia = ARTYKULY.find((a) => a.slug === 'islandia');
  await p.locator('.spoilery li').first().waitFor();
  assert.equal(await p.locator('.spoilery li').count(), rozwin(islandia.pytania).length + rozwin(islandia.takze).length);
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
  await p.locator('#host').waitFor();
  assert.deepEqual(brak, []);
  console.log('✓ artykuły: śródtytuły, spoilery, sąsiedzi i powrót do quizu');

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
  await karta.click('#powrot');
  await Promise.race([karta.waitForEvent('close'), karta.locator('#czeka').waitFor()]).catch(() => assert.ok(karta.isClosed()));
  if (!karta.isClosed()) assert.match(karta.url(), /czytelnia/); // nie otworzyła tej samej gry po raz drugi
  await host.bringToFront();
  await host.click('#again');
  await ola.locator('.pick').waitFor();
  console.log('✓ po czytaniu „Zagraj jeszcze raz” działa');
  serwer.close();
});
