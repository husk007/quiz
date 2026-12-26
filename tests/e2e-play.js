// Gra bez osobnego mistrza: osoba, która założyła grę, też odpowiada na pytania.
//   npm run e2e:gram   (te same zmienne co w tests/e2e.js: LIVE, FLAKY, SHOTS, PORT)
import assert from 'node:assert/strict';
import { BY_TEXT, base, device, extra, noOverflow, play, shot } from './stage.js';

const text = (page, sel) => page.locator(sel).first().textContent();
const table = (page, sel) => page.$$eval(`${sel} li`, (l) => l.map((x) => [x.querySelector('span').firstChild.textContent, parseInt(x.querySelector('strong').textContent)]));

/** Na telewizorze nikt nie przewija: wszystko musi się zmieścić. */
const noFold = async (page, name) => {
  await noOverflow(page, name);
  const over = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  assert.ok(over <= 1, `${name}: ekran wyższy o ${over}px`);
};

await play(async () => {
  const mama = await device('Mama', { width: 390, height: 844 });
  await mama.goto(`${base}?host=1${extra}`);
  await mama.locator('.seg span', { hasText: 'Gram z wami' }).click();
  assert.equal(await mama.locator('[name=mode]').count(), 0, 'grający mistrz nie może wybierać pytań');
  await mama.fill('#count', '3');
  await mama.fill('#time', '40');
  await mama.click('#toLobby');
  await mama.getByText('Wpisz swoje imię').waitFor(); // bez imienia nie przechodzi dalej
  await mama.fill('#hostName', 'Mama');
  await noOverflow(mama, 'ustawienia');
  await shot(mama, 'gram-ustawienia');
  await mama.click('#toLobby');
  const code = await text(mama, '.invite .code');

  const all = { Mama: mama };
  const join = async (name, viewport) => {
    const p = all[name] = await device(name, viewport);
    await p.goto(`${base}?g=${code}${extra}`);
    await p.fill('#name', name);
    await p.click('button.btn');
  };
  await Promise.all([join('Ola', { width: 360, height: 640 }), join('Kuba', { width: 320, height: 568 })]);
  await mama.waitForFunction(() => document.querySelector('#num').textContent === '3');
  assert.equal(await mama.locator('[data-kick]').count(), 2, 'mistrz nie może wyrzucić sam siebie');
  await shot(mama, 'gram-lobby');
  console.log('✓ mistrz jest na liście graczy');

  // Telewizor dołącza kodem wpisanym na stronie głównej i nie jest graczem
  const tv = await device('TV', { width: 1280, height: 720 }, false);
  await tv.goto(base + extra.replace('&', '?'));
  await tv.fill('#code', code);
  await tv.click('button[name=tv]');
  await tv.locator('.chips li', { hasText: 'Kuba' }).waitFor();
  assert.equal(await tv.locator('.chips li').count(), 3);
  assert.equal(await tv.locator('#qr svg').count(), 1);
  await noFold(tv, 'TV: zaproszenie');
  await shot(tv, 'tv-lobby');

  // Mama zawsze dobrze, Ola zawsze źle, reszta na zmianę
  const plan = { Mama: () => true, Ola: () => false, Kuba: (i) => i % 2 === 0, Tata: (i) => i % 2 === 1 };
  const asked = [];
  const question = async (i, count) => {
    const names = Object.keys(all);
    await Promise.all(names.map((n) => all[n].locator('.pick').waitFor()));
    const q = BY_TEXT.get(await text(mama, 'h1.q'));
    assert.ok(q && !asked.includes(q.id), 'powtórzone pytanie');
    asked.push(q.id);
    const right = q.options[q.correct];
    for (const n of names) {
      assert.equal(await text(all[n], 'h1.q'), q.q);
      assert.equal(await text(all[n], '.nr'), `Pytanie ${i + 1} z ${count}`);
      assert.ok(!(await all[n].content()).includes(q.note), 'ciekawostka zdradzona przed czasem');
    }
    assert.equal(await mama.locator('#next, #pause').count(), 0);
    const answer = async (n) => {
      const labels = await all[n].locator('.pick span').allTextContents(), good = labels.indexOf(right);
      await all[n].locator('.pick button').nth(plan[n](i) ? good : (good + 1) % labels.length).click();
    };
    await answer('Mama');
    await mama.locator('.pick .mine').waitFor();
    if (i === 1 && count === 3) { // odświeżenie w trakcie: odpowiedź mistrza zostaje
      await mama.reload();
      await mama.locator('.pick .mine').waitFor();
      console.log('✓ odświeżenie strony nie gubi odpowiedzi mistrza');
    }
    if (i === 0) await shot(mama, 'gram-pytanie');
    // telewizor: to samo pytanie, kto już odpowiedział, ale nie co i czy dobrze
    await tv.locator('.game.question .board i').first().waitFor();
    assert.equal(await text(tv, '.ask h1'), q.q);
    assert.deepEqual(await tv.locator('.opts span').allTextContents(), await mama.locator('.pick span').allTextContents());
    assert.equal(await tv.locator('.opts .ok, .opts .no, .opts em, .note').count(), 0, 'TV zdradza odpowiedź');
    assert.ok(+(await text(tv, '#clock')) > 0);
    await noFold(tv, 'TV: pytanie');
    if (i === 0) await shot(tv, 'tv-pytanie');
    await Promise.all(names.slice(1).map(answer));
    await Promise.all(names.map(async (n) => {
      await all[n].locator('.result').waitFor();
      assert.ok((await text(all[n], '.right')).endsWith(right));
      assert.ok((await text(all[n], '.fact')).endsWith(q.note));
      assert.ok((await text(all[n], '.result h2')).includes(plan[n](i) ? 'Dobrze!' : 'Tym razem nie'), n);
      await noOverflow(all[n], n);
    }));
    await tv.locator('.game.reveal').waitFor();
    assert.equal(await text(tv, '.opts .ok span'), right);
    assert.equal(await text(tv, '.note'), q.note);
    const tally = (await tv.locator('.opts em').allTextContents()).map(Number);
    assert.equal(tally.reduce((a, b) => a + b), names.length);
    assert.equal(+(await text(tv, '.opts .ok em')), names.filter((n) => plan[n](i)).length);
    await noFold(tv, 'TV: wynik');
    if (i === 0) await shot(tv, 'tv-wynik');
  };

  await mama.click('#start');
  await question(0, 3);
  await all.Ola.getByText(/Następne pytanie za \d+ s/).waitFor();
  await shot(mama, 'gram-wynik'); await shot(all.Kuba, 'gram-wynik-maly');
  await mama.click('#pause');
  await Promise.all([...Object.values(all), tv].map((p) => p.getByText('⏸️ Pauza').waitFor()));
  await mama.waitForTimeout(11000); // dłużej niż całe odliczanie
  assert.ok(await mama.locator('.result').isVisible(), 'pauza nie zatrzymała gry');
  await mama.click('#pause');
  await all.Kuba.getByText(/Następne pytanie za \d+ s/).waitFor();
  await mama.click('#next');
  console.log('✓ pauza, wznowienie i „Dalej”');

  await question(1, 3); // dalej samo
  await question(2, 3);
  await Promise.all(Object.values(all).map((p) => p.locator('.end').waitFor()));
  console.log('✓ pytania i wyniki przełączają się same');
  const first = await table(mama, '.final');
  assert.deepEqual(first.map((r) => r[0]), ['Mama', 'Kuba', 'Ola']);
  assert.equal(first[2][1], 0);
  for (const p of Object.values(all)) assert.deepEqual(await table(p, '.final'), first, 'inna tabela');
  await tv.locator('.end').waitFor();
  assert.deepEqual(await table(tv, '.final'), first, 'inna tabela na TV');
  assert.equal(await mama.locator('.evening').count(), 0);
  await tv.reload(); // odświeżony telewizor sam wraca do gry
  await tv.getByText('Wygrywa Mama!').waitFor();
  console.log('✓ ekran na TV zgodny z telefonami');

  // spóźnialski dołącza kodem QR na ekranie wyników
  await mama.click('#showQr');
  await mama.locator('dialog .qr svg').waitFor();
  await mama.click('dialog button');
  await join('Tata', { width: 844, height: 390 });
  await mama.locator('.final li', { hasText: 'Tata' }).waitFor();

  await mama.click('#again'); // bez ustawień i ponownego skanowania
  for (let i = 0; i < 3; i++) { await question(i, 3); await mama.click('#next'); }
  const everyone = Object.values(all);
  await Promise.all(everyone.map((p) => p.locator('.evening').waitFor()));
  const second = Object.fromEntries(await table(mama, '.final:not(.evening)'));
  const evening = await table(mama, '.evening');
  const before = Object.fromEntries(first);
  for (const [name, total] of evening) assert.equal(total, (before[name] || 0) + second[name], `${name}: suma wieczoru`);
  assert.equal(evening[0][0], 'Mama');
  assert.match(await text(mama, '.evening small'), /^2 wygrane$/);
  for (const p of everyone) { assert.deepEqual(await table(p, '.evening'), evening); await noOverflow(p, 'koniec'); }
  await tv.locator('.evening').waitFor();
  assert.deepEqual(await table(tv, '.evening'), evening);
  await noFold(tv, 'TV: koniec');
  await shot(tv, 'tv-koniec');
  await mama.screenshot({ path: process.env.SHOTS ? `${process.env.SHOTS}/gram-koniec.png` : undefined, fullPage: true });
  await mama.click('#finish');
  await Promise.all([...everyone, tv].map((p) => p.getByText('Wieczór wygrywa Mama!').waitFor()));
  await shot(mama, 'gram-wieczor'); await shot(all.Ola, 'gram-wieczor-gracz');
  await noFold(tv, 'TV: wieczór');
  await shot(tv, 'tv-wieczor');
  // telefon z grą zniknął: telewizor czeka, a po powrocie gra dalej
  await mama.goto('about:blank');
  await tv.getByText('Czekamy na telefon').waitFor();
  await mama.goto(`${base}?host=1${extra}`);
  await tv.locator('.lost').waitFor({ state: 'detached' });
  console.log('✓ druga gra, spóźniony gracz i klasyfikacja wieczoru', JSON.stringify(evening));

  // Samotna gra: ocena, rekord i brak wpływu na klasyfikację wieczoru
  const solo = await device('Solo', { width: 320, height: 568 });
  await solo.goto(`${base}?host=1${extra}`);
  await solo.locator('.seg span', { hasText: 'Gram z wami' }).click();
  await solo.fill('#hostName', 'Solo');
  await solo.fill('#count', '2');
  await solo.click('#toLobby');
  const alone = async (button, good) => {
    await solo.click(button);
    for (let i = 0; i < 2; i++) {
      await solo.locator('.pick').waitFor();
      const q = BY_TEXT.get(await text(solo, 'h1.q'));
      const labels = await solo.locator('.pick span').allTextContents(), right = labels.indexOf(q.options[q.correct]);
      await solo.locator('.pick button').nth(i < good ? right : (right + 1) % labels.length).click();
      await solo.locator('.result').waitFor();
      await solo.click('#next');
    }
    await solo.locator('.solo').waitFor();
    assert.equal(await text(solo, '.solo .big'), `${good} z 2`);
    await noOverflow(solo, 'samotna gra');
    return text(solo, '.record');
  };
  assert.match(await alone('#start', 0), /wciąż czeka/);
  assert.match(await alone('#again', 1), /pierwszy rekord/);
  assert.match(await alone('#again', 2), /Nowy rekord! Poprzedni: \d+ pkt/);
  await shot(solo, 'solo-rekord');
  await solo.reload();
  await solo.getByText('Nowy rekord!').waitFor(); // odświeżenie nie zmienia wyniku
  assert.match(await alone('#again', 1), /Zabrakło \d+ pkt/);
  await shot(solo, 'solo-bez-rekordu');
  assert.equal(await solo.locator('.evening').count(), 0);
  await solo.click('#finish');
  await solo.getByText('Dziękujemy za grę!').waitFor();
  console.log('✓ samotna gra: ocena i rekord');
});
