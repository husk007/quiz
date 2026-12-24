// Test całej gry w prawdziwej przeglądarce: mistrz + 3 graczy na osobnych „telefonach”.
//   node tests/e2e.js                 – lokalny broker (szybki, bez internetu)
//   LIVE=1 node tests/e2e.js          – prawdziwe publiczne brokery
//   FLAKY=1 node tests/e2e.js         – zawodny broker: gubi subskrypcje i wiadomości
//   LIVE=1 BASE_URL=https://… node …  – opublikowana strona
//   SHOTS=katalog                     – zapis zrzutów ekranu
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { serve } from './server.js';
import { QUESTIONS } from '../js/questions.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const jsQR = require('jsqr');
const { PNG } = require('pngjs');
const LIVE = !!process.env.LIVE;
const PORT = +process.env.PORT || 8090;
const BY_TEXT = new Map(QUESTIONS.map((q) => [q.q, q]));

const cleanup = [];
let base = process.env.BASE_URL;
if (!base) { cleanup.push(await serve(PORT)); base = `http://localhost:${PORT}/`; }
let extra = '';
if (!LIVE) {
  const aedes = await require('aedes').Aedes.createBroker();
  const { WebSocketServer, createWebSocketStream } = require('ws');
  const http = createServer().listen(PORT + 1, '127.0.0.1');
  new WebSocketServer({ server: http }).on('connection', (ws) => aedes.handle(createWebSocketStream(ws)));
  extra = `&broker=ws://localhost:${PORT + 1}`;
  if (process.env.FLAKY) {
    const subs = {};
    // co druga subskrypcja danego kanału przepada bez śladu, a co piąta wiadomość ginie
    aedes.authorizeSubscribe = (_c, sub, cb) => {
      const kind = sub.topic.split('/')[3];
      subs[kind] = (subs[kind] || 0) + 1;
      if ('hp'.includes(kind) && subs[kind] % 2) return; // brak odpowiedzi
      cb(null, sub);
    };
    aedes.authorizePublish = (_c, packet, cb) => { if (Math.random() < 0.2) packet.topic = 'zgubione'; cb(null); };
  }
}

const pages = {};
const browser = await chromium.launch();
const errors = [];
async function device(name, viewport, mobile = true) {
  const ctx = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, locale: 'pl-PL' });
  const page = pages[name] = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  page.setDefaultTimeout(LIVE || process.env.FLAKY ? 45000 : 15000);
  return page;
}
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const noOverflow = async (page, name) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(over <= 1, `${name}: strona szersza od ekranu o ${over}px`);
};
const board = (host) => host.$$eval('#players li', (l) => Object.fromEntries(l.map((x) => [x.querySelector('span').textContent, +x.querySelector('strong').textContent])));

try {
  const host = await device('mistrz', { width: 844, height: 390 });
  await host.goto(`${base}?host=1${extra}`);
  const COUNT = 4;
  await host.fill('#count', String(COUNT));
  await host.fill('#time', '30');
  await shot(host, 'ustawienia');
  await host.click('#toLobby'); // jedno kliknięcie tuż po wpisaniu liczby musi zadziałać

  await host.waitForLoadState('networkidle');
  assert.ok(await host.$$eval('.credit img', (l) => l.every((i) => i.naturalWidth > 0)), 'brak logo huSk');

  // Kod QR odczytany z ekranu, tak jak zrobi to aparat telefonu
  const png = PNG.sync.read(await host.locator('#qr').screenshot());
  const qr = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.ok(qr, 'kod QR nieczytelny');
  const code = new URL(qr.data).searchParams.get('g');
  assert.equal(code, await host.locator('.invite .code').textContent());
  console.log('✓ kod QR prowadzi do gry');

  // Ala zawsze dobrze, Bartek zawsze źle, Celina na zmianę; Bartek odświeża stronę w trakcie
  const plan = { Ala: () => true, Bartek: () => false, Celina: (i) => i % 2 === 0 };
  const sizes = [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 1024, height: 768 }];
  const players = {};
  await Promise.all(Object.keys(plan).map(async (name, i) => {
    const p = players[name] = await device(name, sizes[i]);
    await p.goto(qr.data);
    await p.fill('#name', name);
    await p.click('button.btn');
    await p.getByText('Jesteś w grze!').waitFor();
  }));
  await host.waitForFunction(() => document.querySelector('#num').textContent === '3');
  await shot(host, 'lobby'); await shot(players.Ala, 'gracz-lobby');
  console.log('✓ trzech graczy dołączyło');

  async function playGame(count, tag) {
    const seenQuestions = []; // powtórki są zabronione w obrębie jednej gry
    await host.click('#start');
    const total = { Ala: 0, Bartek: 0, Celina: 0 };
    for (let i = 0; i < count; i++) {
      await host.locator('.game.read, .game.question').first().waitFor();
      const text = await host.locator('.ask h1').textContent();
      const q = BY_TEXT.get(text);
      assert.ok(q, 'pytanie spoza bazy');
      assert.ok(!seenQuestions.includes(q.id), `powtórzone pytanie: ${text}`);
      seenQuestions.push(q.id);
      await host.locator('.game.question').waitFor();
      const right = q.options[q.correct];
      if (tag === 1 && i === 1) { // utrata strony przez gracza i mistrza w środku pytania
        await players.Bartek.reload();
        await host.reload();
        await host.locator('.game.question').waitFor();
        console.log('✓ gra przetrwała odświeżenie strony gracza i mistrza');
      }
      const names = Object.keys(plan);
      await Promise.all(names.map(async (name) => {
        const p = players[name];
        await p.locator('.pick').waitFor();
        const labels = await p.locator('.pick span').allTextContents();
        assert.deepEqual(labels, (await host.locator('.opts li span').allTextContents()), 'inne odpowiedzi na telefonie');
        assert.equal(await p.locator('h1.q').textContent(), q.q, 'inne pytanie na telefonie');
        assert.equal(await p.locator('.nr').textContent(), `Pytanie ${i + 1} z ${count}`);
        assert.ok(!(await p.content()).includes(q.note), 'ciekawostka zdradzona przed czasem');
        const cut = await p.evaluate(() => Math.max(document.documentElement.scrollHeight - innerHeight, ...[...document.querySelectorAll('.pick button')].map((b) => b.scrollHeight - b.clientHeight)));
        assert.ok(cut <= 1, `${name}: treść nie mieści się na ekranie (${cut}px)`);
        await noOverflow(p, name);
        if (i === 0 && tag === 1) await shot(p, `gracz-${name}`);
      }));
      if (i === 0 && tag === 1) await shot(host, 'pytanie');
      // odpowiadają równolegle
      await Promise.all(names.map(async (name) => {
        const p = players[name];
        const labels = await p.locator('.pick span').allTextContents();
        const good = labels.indexOf(right);
        await p.locator('.pick button').nth(plan[name](i) ? good : (good + 1) % labels.length).click();
      }));
      await host.locator('.game.reveal').waitFor(); // wszyscy odpowiedzieli → od razu wynik
      assert.equal(await host.locator('.opts .ok span').textContent(), right);
      const now = await board(host);
      for (const name of names) {
        const gain = now[name] - total[name];
        if (plan[name](i)) assert.ok(gain >= 500 && gain <= 1000, `${name}: +${gain}`);
        else assert.equal(gain, 0, `${name} dostał(a) punkty za złą odpowiedź`);
        total[name] = now[name];
        const p = players[name];
        await p.getByText(plan[name](i) ? 'Dobrze!' : 'Tym razem nie').waitFor();
        assert.ok((await p.locator('.right').textContent()).endsWith(right), 'zła poprawna odpowiedź na telefonie');
        assert.ok((await p.locator('.fact').textContent()).endsWith(q.note), 'brak ciekawostki na telefonie');
        assert.equal(await p.locator('.nr').textContent(), `Pytanie ${i + 1} z ${count}`);
        await noOverflow(p, name);
        assert.ok((await p.locator('.me').textContent()).includes(`${now[name]} pkt`), 'inny wynik na telefonie');
      }
      await noOverflow(host, 'mistrz');
      if (i === 0 && tag === 1) { await shot(host, 'odpowiedz'); await shot(players.Ala, 'gracz-dobrze'); await shot(players.Bartek, 'gracz-zle'); }
      await host.click('#next');
    }
    await host.locator('.end').waitFor();
    const final = await host.$$eval('.final li', (l) => l.map((x) => [x.querySelector('span').firstChild.textContent, parseInt(x.querySelector('strong').textContent)]));
    assert.deepEqual(final, Object.entries(total).sort((a, b) => b[1] - a[1]), 'tabela końcowa');
    assert.equal(final[0][0], 'Ala'); assert.equal(final[2][1], 0);
    await players.Ala.getByText('🏆 Wygrana!').waitFor();
    await players.Bartek.getByRole('heading', { name: '3. miejsce' }).waitFor();
    console.log(`✓ gra ${tag}: ${count} pytań, punktacja i miejsca zgodne`, JSON.stringify(final));
  }

  await playGame(COUNT, 1);
  await shot(host, 'koniec'); await shot(players.Celina, 'gracz-koniec');

  // Druga gra: pytania wybrane ręcznie; lista zawsze pokazuje całą pulę
  await host.click('#again');
  await host.getByText(`Zostało ${QUESTIONS.length - COUNT} z ${QUESTIONS.length} pytań`).waitFor();
  await host.locator('.seg span', { hasText: 'Wybieram' }).click();
  assert.equal(await host.locator('#list input:not(:disabled)').count(), QUESTIONS.length);
  const ids = await host.$$eval('#list input:not(:disabled)', (l) => l.map((x) => x.value));
  for (const id of [ids[0], ids.at(-1)]) await host.locator(`#list input[value=${id}]`).check();
  assert.match(await host.locator('#toLobby').textContent(), /2 pytania/);
  await shot(host, 'wybor');
  await host.click('#toLobby');
  await playGame(2, 2);

  // Trzecia gra: brak odpowiedzi – czas musi się sam skończyć
  await host.click('#again');
  await host.locator('.seg span', { hasText: 'Losowo' }).click();
  // zostało tylko jedno niezagrane pytanie – losowanie musi trafić właśnie w nie
  const only = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
  await host.evaluate((ids) => localStorage.setItem('husk-used', JSON.stringify({ at: Date.now(), ids })), QUESTIONS.filter((q) => q !== only).map((q) => q.id));
  await host.fill('#count', '1'); await host.fill('#time', '5');
  await host.click('#toLobby');
  await host.click('#start');
  await host.locator('.game.question').waitFor();
  assert.equal(await host.locator('.ask h1').textContent(), only.q, 'powtórzone pytanie mimo niezagranego w puli');
  await host.locator('.game.reveal').waitFor();
  await players.Ala.getByText('Bez odpowiedzi').waitFor();
  assert.ok(await players.Ala.locator('.right').isVisible() && await players.Ala.locator('.fact').isVisible(), 'brak wyjaśnienia po upływie czasu');
  assert.deepEqual(await board(host), { Ala: 0, Bartek: 0, Celina: 0 });
  console.log('✓ koniec czasu bez odpowiedzi = 0 punktów');

  // pamięć pytań przetrwa zamknięcie pokoju, a przycisk ją czyści
  await host.click('#next');
  await host.click('#quit');
  await host.waitForURL((u) => !u.searchParams.has('host'));
  await host.goto(`${base}?host=1${extra}`);
  await host.getByText(`Zostało 0 z ${QUESTIONS.length} pytań`).waitFor();
  await shot(host, 'pula');
  await host.click('#resetUsed');
  await host.getByText(`W puli jest ${QUESTIONS.length} pytań`).waitFor();
  console.log('✓ kolejne gry i nowy pokój bez powtórek');

  assert.deepEqual(errors, []);
  console.log('✓ bez błędów JavaScript');
} catch (e) {
  // co widać na ekranach w chwili błędu
  for (const [name, p] of Object.entries(pages)) console.log(`--- ${name}:`, (await p.locator('#app').innerText().catch(() => '?')).replace(/\n+/g, ' | '));
  throw e;
} finally {
  await browser.close();
  cleanup.forEach((s) => s.close());
}
process.exit(0);
