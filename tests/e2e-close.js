// Zamykanie gry: przez mistrza w dowolnej chwili i samoczynnie po 24 godzinach.
//   npm run e2e:koniec   (te same zmienne co w tests/e2e.js: LIVE, FLAKY, SHOTS, PORT)
import assert from 'node:assert/strict';
import { base, device, extra, noFold, play, shot } from './stage.js';

await play(async () => {
  // Mistrz zamyka grę w trakcie pytania
  const late = await device('Widz', { width: 320, height: 568 });
  const solo = await device('Solo', { width: 320, height: 568 }), tv = await device('TV', { width: 1280, height: 720 }, false);
  await solo.goto(`${base}?host=1${extra}`);
  await solo.locator('.seg span', { hasText: 'Gram z wami' }).click();
  await solo.fill('#hostName', 'Solo');
  await solo.fill('#count', '2');
  await solo.click('#toLobby');
  const code2 = await solo.evaluate(() => JSON.parse(localStorage.getItem('husk-game')).code);
  await late.goto(`${base}?g=${code2}${extra}`);
  await late.fill('#name', 'Widz');
  await late.click('button.btn');
  await late.getByText('Jesteś w grze!').waitFor();
  await tv.goto(`${base}?tv=${code2}${extra}`);
  await tv.locator('.chips li', { hasText: 'Widz' }).waitFor();
  await solo.click('#start');
  await late.locator('.pick').waitFor();
  await solo.locator('.pick').waitFor();
  await noFold(solo, 'pytanie z „Zamknij grę”');
  await shot(solo, 'zamknij');
  await solo.click('[data-kill]');
  await Promise.all([solo, late, tv].map((p) => p.getByText('Gra zamknięta').waitFor()));
  await shot(late, 'zamknieta');
  assert.equal(await solo.evaluate(() => localStorage.getItem('husk-game')), null);
  console.log('✓ zamknięcie gry w trakcie pytania');

  // Doba od założenia: gra sama się zamyka, także u graczy, a stary zapis nie wraca
  await solo.click('#new');
  await solo.click('#toLobby');
  const code3 = await solo.evaluate(() => JSON.parse(localStorage.getItem('husk-game')).code);
  assert.notEqual(code3, code2);
  const age = (ms) => solo.evaluate((t) => { const g = JSON.parse(localStorage.getItem('husk-game')); g.createdAt = Date.now() - 24 * 3600e3 + t; localStorage.setItem('husk-game', JSON.stringify(g)); }, ms);
  await tv.goto(`${base}?tv=${code3}${extra}`);
  await tv.locator('#qr').waitFor();
  const wait = process.env.LIVE || process.env.FLAKY ? 20000 : 6000;
  await age(wait);
  await solo.reload();
  await Promise.all([solo, tv].map((p) => p.getByText('Gry zamykają się same po 24 godzinach.').waitFor()));
  await solo.evaluate((g) => localStorage.setItem('husk-game', JSON.stringify(g)), { code: 'ABCDEF', createdAt: Date.now() - 25 * 3600e3 });
  await solo.goto(base + extra.replace('&', '?'));
  await solo.click('#rodzina');
  await solo.getByText('Załóż grę', { exact: true }).waitFor();
  await solo.click('#host');
  await solo.click('#toLobby');
  await solo.locator('#qr').waitFor();
  assert.notEqual((await solo.evaluate(() => JSON.parse(localStorage.getItem('husk-game')))).code, 'ABCDEF');
  console.log('✓ gra zamyka się sama po 24 godzinach');
});
