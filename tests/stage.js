// Wspólna scena testów w przeglądarce: strona, broker i „telefony”.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { serve } from './server.js';
import { QUESTIONS } from '../js/questions.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
export const LIVE = !!process.env.LIVE;
const PORT = +process.env.PORT || 8090;
export const BY_TEXT = new Map(QUESTIONS.map((q) => [q.q, q]));

const cleanup = [];
export let base = process.env.BASE_URL;
if (!base) { cleanup.push(await serve(PORT)); base = `http://localhost:${PORT}/`; }
export let extra = '', extraUlotny = '';
if (!LIVE) {
  const aedes = await require('aedes').Aedes.createBroker();
  const { WebSocketServer, createWebSocketStream } = require('ws');
  const http = createServer().listen(PORT + 1, '127.0.0.1');
  new WebSocketServer({ server: http }).on('connection', (ws) => aedes.handle(createWebSocketStream(ws)));
  extra = `&broker=ws://localhost:${PORT + 1}`;
  extraUlotny = `&broker=ws://localhost:${PORT + 5}`;
  // Pod następnym portem broker, który przekazuje wiadomości, ale ich nie zapamiętuje (jak publiczny EMQX)
  const ulotny = await require('aedes').Aedes.createBroker();
  ulotny.authorizePublish = (_c, packet, cb) => { packet.retain = false; cb(null); };
  const http2 = createServer().listen(PORT + 5, '127.0.0.1');
  new WebSocketServer({ server: http2 }).on('connection', (ws) => ulotny.handle(createWebSocketStream(ws)));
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

export const pages = {};
const browser = await chromium.launch();
export const errors = [];
export async function device(name, viewport, mobile = true, locale = 'pl-PL') {
  const ctx = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, locale });
  const page = pages[name] = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  // zawodny broker gubi co drugą subskrypcję, a głuche łącze wraca po ok. 16 s: kilka prób pod rząd trwa ponad minutę
  page.setDefaultTimeout(process.env.FLAKY ? 75000 : LIVE ? 45000 : 15000);
  return page;
}
export const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
export const noOverflow = async (page, name) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(over <= 1, `${name}: strona szersza od ekranu o ${over}px`);
};
export const board = (host) => host.$$eval('#players li', (l) => Object.fromEntries(l.map((x) => [x.querySelector('span').textContent, +x.querySelector('strong').textContent])));


/** Pisze powoli jak na telefonie. Pole musi zostać tym samym elementem i cały czas aktywne, inaczej klawiatura się chowa. */
export async function pisz(p, sel, tekst, wTrakcie = () => {}) {
  await p.fill(sel, '');
  const pole = await p.locator(sel).elementHandle();
  await pole.evaluate((el) => { el.ucieczki = 0; el.addEventListener('blur', () => el.ucieczki++); });
  await pole.focus();
  const polowa = tekst.length >> 1;
  await p.keyboard.type(tekst.slice(0, polowa), { delay: 2400 / tekst.length });
  await wTrakcie();
  await p.keyboard.type(tekst.slice(polowa), { delay: 2400 / tekst.length });
  await p.waitForTimeout(1200);
  assert.deepEqual(await pole.evaluate((el) => [el.isConnected, el === document.activeElement, el.ucieczki, el.value]), [true, true, 0, tekst], `${sel}: klawiatura schowała się w trakcie pisania`);
}

/** Na telewizorze nikt nie przewija: wszystko musi się zmieścić. */
export const noFold = async (page, name) => {
  await noOverflow(page, name);
  const over = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  assert.ok(over <= 1, `${name}: ekran wyższy o ${over}px`);
};

/** Uruchamia scenariusz, a przy błędzie wypisuje, co widać na ekranach. */
export async function play(scenario) {
  try {
    await scenario();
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
}
