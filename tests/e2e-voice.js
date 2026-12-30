// Czytanie gry na głos z udawanym głosem, komunikaty dla czytnika ekranu i „Gra z czytaniem”.
//   npm run e2e:glos   (te same zmienne co w tests/e2e.js: LIVE, FLAKY, SHOTS, PORT)
import assert from 'node:assert/strict';
import { BY_TEXT, base, device, extra, noFold, noOverflow, play, shot } from './stage.js';

/** Głośnik, który zapisuje, co „mówi”, i kończy każdą wypowiedź po chwili. */
const glosnik = (jezyk) => {
  const m = { log: [], teraz: [], blokada: false, getVoices: () => [{ lang: jezyk, localService: true }],
    speak(u) {
      if (m.blokada) { setTimeout(() => u.onerror?.({ error: 'not-allowed' }), 0); return; }
      m.log.push(u.text); m.teraz.push(u);
    },
    cancel() { const t = m.teraz; m.teraz = []; t.forEach((u) => setTimeout(() => u.onerror?.({ error: 'canceled' }), 0)); } };
  document.addEventListener('pointerdown', () => { m.blokada = false; });
  m.blokada = performance.getEntriesByType('navigation')[0]?.type === 'reload'; // jak w prawdziwej przeglądarce po odświeżeniu
  Object.defineProperty(window, 'speechSynthesis', { value: m });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
};
const slychac = (p) => p.evaluate(() => speechSynthesis.log.join(' '));
const teraz = (p) => p.evaluate(() => speechSynthesis.teraz.map((u) => u.text).join(' '));
const czekaj = (p, t) => p.waitForFunction((x) => speechSynthesis.log.join(' ').includes(x), t);
const text = (p, sel) => p.locator(sel).first().textContent();

await play(async () => {
  const [mama, ola, ewa, obcy] = await Promise.all([device('Mama', { width: 390, height: 844 }), device('Ola', { width: 320, height: 568 }), device('Ewa', { width: 390, height: 844 }), device('Obcy', { width: 390, height: 844 })]);
  const tv = await device('TV', { width: 1280, height: 720 }, false);
  await Promise.all([mama, ola, ewa, tv].map((p) => p.addInitScript(glosnik, 'pl_PL')));
  await obcy.addInitScript(glosnik, 'en-US');
  await mama.goto(`${base}?host=1${extra}`);
  await mama.locator('.seg span', { hasText: 'Gram z wami' }).click();
  await mama.fill('#hostName', 'Mama');
  await mama.fill('#count', '2');
  await mama.fill('#time', '30');
  await mama.check('#slow');
  await noOverflow(mama, 'ustawienia');
  await shot(mama, 'glos-ustawienia');
  await mama.click('#toLobby');
  const code = await text(mama, '.invite .code');
  await Promise.all(Object.entries({ Ola: ola, Ewa: ewa, Obcy: obcy }).map(async ([name, p]) => {
    await p.goto(`${base}?g=${code}${extra}`);
    await p.fill('#name', name);
    await p.click('button.btn');
    await p.getByText('To gra z czytaniem').waitFor();
  }));
  await tv.goto(`${base}?tv=${code}${extra}`);
  await tv.locator('.chips li', { hasText: 'Ewa' }).waitFor();
  await Promise.all([ola, tv, obcy].map((p) => p.click('#glos-wlacz')));
  await czekaj(ola, 'Czytanie na głos jest włączone.');
  await obcy.getByText('nie ma polskiego głosu').waitFor();
  await obcy.click('#glos-wylacz');
  await Promise.all([shot(ola, 'glos-lobby'), shot(tv, 'glos-tv-lobby')]);
  await noFold(tv, 'TV: zaproszenie');
  await mama.waitForFunction(() => document.querySelector('#num').textContent === '4');

  const start = Date.now();
  await mama.click('#start');
  await ola.locator('.pick').waitFor();
  const q = BY_TEXT.get(await text(ola, 'h1.q'));
  assert.ok(Date.now() - start > 1500 + q.q.length * 80, 'odpowiedzi pokazały się, zanim dało się przeczytać pytanie');
  const opcje = await ola.locator('.pick span').allTextContents();
  const czytane = opcje.length === 2 ? 'Prawda czy fałsz?' : `D: ${opcje[3]}`;
  await Promise.all([ola, tv].map((p) => czekaj(p, czytane)));
  for (const p of [ola, tv]) {
    const t = await slychac(p);
    assert.equal(t.split(q.q).length, 2, `pytanie ma być przeczytane dokładnie raz: ${t}`);
    assert.ok(t.indexOf('Pytanie 1 z 2') < t.indexOf(q.q) && t.indexOf(q.q) < t.indexOf(czytane));
    assert.ok(!t.includes(q.note), 'ciekawostka zdradzona przed czasem');
  }
  await ola.getByText('czas jeszcze stoi').waitFor();
  assert.equal(await text(tv, '#clock'), '30'); // zegar czeka na koniec czytania
  await Promise.all([noOverflow(ola, 'pytanie'), noFold(tv, 'TV: pytanie')]);
  await Promise.all([shot(ola, 'glos-pytanie'), shot(tv, 'glos-tv-pytanie')]);
  console.log('✓ pytanie i odpowiedzi przeczytane raz, zegar czeka');

  // bez włączonego głosu to samo dostaje czytnik ekranu, a telefon milczy
  assert.ok((await text(ewa, '.sr')).includes(czytane));
  assert.equal(await slychac(ewa), '');
  assert.equal(await text(ola, '.sr'), '');

  await ola.click('#glos-powtorz');
  assert.ok((await teraz(ola)).includes(q.q) && (await teraz(ola)).includes(czytane));
  await ola.reload(); // przeglądarka blokuje głos do pierwszego dotknięcia
  await ola.locator('.pick').waitFor();
  await ola.waitForTimeout(300);
  assert.equal(await slychac(ola), '');
  await ola.locator('h1.q').tap();
  await czekaj(ola, q.q);
  console.log('✓ „Powtórz” i powrót głosu po odświeżeniu strony');

  const dobra = q.options[q.correct];
  await ewa.locator('.pick button').nth(opcje.indexOf(dobra)).focus();
  await ewa.keyboard.press('Enter');
  await ewa.locator('.pick [aria-pressed="true"]').waitFor();
  assert.equal(await text(ewa, '.sr'), `Wybrano: ${dobra}.`);
  for (const p of [ola, mama, obcy]) await p.locator('.pick button').nth(opcje.indexOf(dobra)).click();
  await Promise.all([ola, tv].map((p) => czekaj(p, q.note.split(/(?<=[.!?…])\s/)[0])));
  assert.ok((await slychac(ola)).includes('Dobrze! Plus 500 punktów.'), 'w grze z czytaniem każda dobra odpowiedź to 500 punktów');
  assert.ok(!(await slychac(tv)).includes('Dobrze!'));
  await ewa.locator('.result').waitFor(); // każde urządzenie dostaje wynik w swoim czasie
  assert.match(await text(ewa, '.sr'), /^Dobrze! Plus 500 punktów\. Poprawna odpowiedź: /);
  await shot(ola, 'glos-wynik');
  await mama.click('#showQr');
  await ola.getByText('⏸️ Pauza').waitFor();
  assert.equal(await teraz(ola), ''); // pauza ucisza
  await mama.locator('dialog button').click();
  await mama.click('#next');
  await ola.locator('.pick').waitFor();
  await ola.click('#glos-wylacz');
  assert.equal(await teraz(ola), '');
  const ile = (await slychac(ola)).length;
  for (const p of [ola, ewa, mama, obcy]) await p.locator('.pick button').first().click();
  await ola.locator('.result').waitFor();
  await mama.click('#next');
  await ewa.locator('.end').waitFor();
  assert.match(await text(ewa, '.sr'), /^Koniec gry\. Twoje miejsce: \d z 4\. Punkty: \d+\.$/);
  assert.equal((await slychac(ola)).length, ile);
  console.log('✓ wynik, pauza, wyłączenie i komunikaty dla czytnika ekranu');

  // prowadzący, który nie gra, może czytać z komputera
  await mama.click('#settings');
  await mama.locator('.seg span', { hasText: 'Tylko prowadzę' }).click();
  await mama.uncheck('#slow');
  await mama.click('#toLobby');
  await mama.click('#glos-wlacz');
  await mama.click('#start');
  await ola.locator('.pick').waitFor();
  const q2 = BY_TEXT.get(await text(ola, 'h1.q'));
  await czekaj(mama, q2.q);
  await noOverflow(mama, 'prowadzący');
  await shot(mama, 'glos-prowadzacy');
  assert.equal(await ola.getByText('czas jeszcze stoi').count(), 0);
  console.log('✓ czytanie u prowadzącego');
});
