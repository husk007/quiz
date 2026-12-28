// Dziecko przypadkiem wychodzi z gry: kod QR zatrzymuje grę, a po powrocie punkty i pytanie zostają.
//   npm run e2e:powrot   (te same zmienne co w tests/e2e.js: LIVE, FLAKY, SHOTS, PORT)
import assert from 'node:assert/strict';
import { base, BY_TEXT, device, extra, noFold, noOverflow, play, shot } from './stage.js';

const text = (page, sel) => page.locator(sel).first().textContent();
await play(async () => {
  const phone = { width: 390, height: 844 };
  const [mama, ala, ola, tv] = await Promise.all([device('Mama', { width: 320, height: 568 }), device('Ala', phone), device('Ola', phone), device('TV', { width: 1280, height: 720 }, false)]);
  await mama.goto(`${base}?host=1${extra}`);
  await mama.locator('.seg span', { hasText: 'Gram z wami' }).click();
  await mama.fill('#hostName', 'Mama');
  await mama.fill('#count', '2');
  await mama.fill('#time', '20');
  await mama.click('#toLobby');
  const code = await text(mama, '.invite .code');
  const join = async (p, name) => {
    await p.goto(`${base}?g=${code}${extra}`);
    await p.fill('#name', name);
    await p.click('button.btn');
    await p.locator('.me').waitFor();
  };
  await tv.goto(`${base}?tv=${code}${extra}`);
  await Promise.all([join(ala, 'Ala'), join(ola, 'Ola')]);
  await mama.waitForFunction(() => document.querySelector('#num').textContent === '3');
  await mama.click('#start');

  const answer = async (p, good) => {
    await p.locator('.pick').waitFor();
    const q = BY_TEXT.get(await text(p, 'h1.q')), labels = await p.locator('.pick span').allTextContents(), right = labels.indexOf(q.options[q.correct]);
    await p.locator('.pick button').nth(good ? right : (right + 1) % labels.length).click();
  };
  await Promise.all([answer(mama, false), answer(ala, true), answer(ola, false)]);
  await ala.locator('.result h2', { hasText: 'Dobrze!' }).waitFor();
  const points = parseInt(await text(ala, '.me span'));
  assert.ok(points >= 500);

  // gest „wstecz” w trakcie gry: „Anuluj” zostawia w grze
  const answers = [];
  ola.removeAllListeners('dialog');
  ola.on('dialog', (d) => { answers.push(d.message()); d.dismiss(); });
  await ola.evaluate(() => history.back());
  await ola.waitForTimeout(500);
  assert.deepEqual(answers, ['Wyjść z gry?']);
  assert.ok(await ola.locator('.me').isVisible());
  console.log('✓ przypadkowe „wstecz” nie wyrzuca z gry');

  // Ala wychodzi w trakcie drugiego pytania; mistrz klika kod QR
  await mama.click('#next');
  await Promise.all([mama, ola].map((p) => p.locator('.pick').waitFor()));
  const asked = await text(ola, 'h1.q');
  await ala.context().close();
  await noOverflow(mama, 'pytanie z kodem');
  await mama.click('#showQr');
  await Promise.all([ola.getByText('Pytanie nie przepadnie').waitFor(), tv.getByText('Ktoś wypadł z gry?').waitFor(), mama.locator('#dlg .qr svg').waitFor()]);
  assert.equal(await ola.locator('.pick').count(), 0, 'pytanie widoczne w czasie pauzy');
  await noFold(tv, 'TV: pauza');
  await mama.getByText('Jeszcze nie ma: Ala').waitFor();
  await shot(mama, 'powrot-kod'); await shot(tv, 'powrot-tv'); await shot(ola, 'powrot-pauza');
  await mama.reload(); // odświeżenie nie kończy pauzy
  await mama.locator('#dlg').waitFor();

  // inna przeglądarka, to samo imię: ten sam gracz z punktami
  const back = await device('Ala-powrot', phone);
  await join(back, 'ala');
  assert.equal(parseInt(await text(back, '.me span')), points, 'punkty przepadły');
  await mama.getByText('Wszyscy są w grze').waitFor();
  // jeszcze w czasie pauzy, żeby wolne łącze nie zjadło czasu na odpowiedź: druga Ala, gdy pierwsza jest w grze, to inna osoba
  const other = await device('Ala-inna', phone);
  await join(other, 'Ala');
  assert.equal(await text(other, '.me b'), 'Ala 2');
  await mama.waitForTimeout(20000 - 6000); // pauza dłuższa niż cały czas na odpowiedź
  await mama.locator('#dlg button').click();
  await Promise.all([mama, ola, back, other].map((p) => p.locator('.pick').waitFor()));
  assert.equal(await text(back, 'h1.q'), asked);
  assert.equal(await back.locator('.pick button:enabled').count(), await back.locator('.pick button').count());
  await Promise.all([answer(back, true), answer(mama, false), answer(ola, false), answer(other, false)]);
  await back.locator('.result h2', { hasText: 'Dobrze!' }).waitFor();
  await mama.click('#next');
  await back.getByText('Wygrana!').waitFor();
  assert.deepEqual(await mama.locator('.final li').evaluateAll((l) => l.map((x) => x.querySelector('span').firstChild.textContent).sort()), ['Ala', 'Ala 2', 'Mama', 'Ola']);
  console.log('✓ kod QR zatrzymuje grę, a powracający gracz odzyskuje punkty i pytanie');

  // powrót ze strony głównej, bez kodu i imienia
  await back.goto(base + extra.replace('&', '?'));
  await shot(back, 'powrot-start');
  await back.click('#comeback');
  await back.getByText('Wygrana!').waitFor();
  console.log('✓ „Wróć do gry” na stronie głównej');
});
