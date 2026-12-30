// „Sprawdź się”: strona główna, 15 pytań na czas, odświeżenie w trakcie i wspólny ranking na dwóch urządzeniach
import assert from 'node:assert/strict';
import { base, BY_TEXT, device, extra, extraUlotny, noOverflow, pisz, play, shot } from './stage.js';

const start = base + extra.replace('&', '?');
/** Odpowiada na wszystkie pytania; ile = tyle pierwszych dobrze. */
async function runda(p, ile, po = () => {}) {
  const byly = new Set();
  for (let i = 0; i < 15; i++) {
    await p.getByText(`Pytanie ${i + 1} z 15`, { exact: true }).waitFor();
    const tekst = await p.locator('.q').textContent(), q = BY_TEXT.get(tekst);
    assert.ok(q && !byly.has(tekst), 'pytanie z bazy i bez powtórek: ' + tekst);
    byly.add(tekst);
    await noOverflow(p, 'pytanie');
    const opcje = await p.locator('[data-c] span').allTextContents();
    const dobra = opcje.indexOf(q.options[q.correct]);
    await po(i, p);
    await p.locator(`[data-c="${i < ile ? dobra : (dobra + 1) % opcje.length}"]`).click();
    await p.locator('.result h2', { hasText: i < ile ? 'Dobrze! +' : 'Tym razem nie' }).waitFor();
    await p.waitForTimeout(420);
    await p.click('#dalej');
  }
  await p.getByText(`${ile} z 15`, { exact: true }).waitFor();
}

await play(async () => {
  const ala = await device('Ala', { width: 360, height: 640 });
  const olek = await device('Olek', { width: 1280, height: 720 }, false);
  await ala.goto(start);
  await ala.locator('.tile').first().waitFor();
  assert.equal(await ala.locator('.tile').count(), 3);
  await noOverflow(ala, 'strona główna');
  await shot(ala, 'glowna');
  await ala.click('#rodzina');
  await ala.locator('#join').waitFor();
  await shot(ala, 'rodzina');
  await ala.click('#home');
  await ala.click('#sprawdz');
  await ala.getByText('Pierwsze miejsce czeka!').waitFor();
  await shot(ala, 'sprawdz-start');
  console.log('✓ strona główna: trzy kafle, pusty ranking');

  await ala.click('#start');
  await runda(ala, 14, async (i, p) => {
    if (i === 2) { // odświeżenie nie zmienia pytania i nie cofa zegara
      await p.waitForTimeout(1500);
      const q = await p.locator('.q').textContent();
      await shot(p, 'sprawdz-pytanie');
      await p.reload();
      await p.locator('#zegar:not(:empty)').waitFor();
      assert.equal(await p.locator('.q').textContent(), q);
      assert.ok(+(await p.locator('#zegar').textContent()).match(/\d+/)[0] <= 19);
    }
  });
  await ala.getByText('Ten wynik daje 1. miejsce w rankingu!').waitFor();
  await pisz(ala, '#imie', 'Ala <b>'); // odświeżanie rankingu nie rusza wpisywanego imienia
  await shot(ala, 'sprawdz-koniec');
  await ala.click('#wpis button');
  await ala.getByText('Twój wynik jest w rankingu!').waitFor({ timeout: 40000 });
  await noOverflow(ala, 'koniec');
  await ala.reload();
  await ala.getByText('Twój wynik jest w rankingu!').waitFor();
  assert.equal(await ala.locator('#wpis').count(), 0); // drugi raz się nie zapisze
  assert.equal(await ala.locator('#ranking li.self').count(), 1);
  console.log('✓ 15 pytań, odświeżenie w trakcie i zapis wyniku');

  // drugie urządzenie widzi wynik; brak odpowiedzi przez 20 sekund liczy się jako zero
  await olek.goto(`${base}?sprawdz=1${extra}`);
  await olek.locator('#ranking li', { hasText: 'Ala <b>' }).waitFor({ timeout: 40000 });
  const rekord = (await olek.locator('#ranking li strong').first().textContent());
  await olek.locator('#cel', { hasText: `Do pobicia: ${rekord} (Ala <b>)` }).waitFor(); // wynik do pobicia widać przed startem…
  await shot(olek, 'sprawdz-cel');
  await olek.click('#start');
  await olek.locator('#zegar:not(:empty)').waitFor();
  await olek.locator('#prowadzi', { hasText: rekord }).waitFor(); // …i w trakcie gry
  const t0 = Date.now();
  await olek.locator('.result h2', { hasText: 'Czas minął!' }).waitFor({ timeout: 25000 });
  assert.ok(Date.now() - t0 > 18000, 'za krótki czas');
  await olek.evaluate(() => sessionStorage.clear());
  await olek.reload();
  await olek.click('#start');
  await runda(olek, 3);
  await olek.getByText('Ten wynik daje 2. miejsce w rankingu!').waitFor();
  await olek.fill('#imie', 'Olek');
  await olek.click('#wpis button');
  await olek.getByText('Twój wynik jest w rankingu!').waitFor({ timeout: 40000 });
  await ala.locator('#ranking li', { hasText: 'Olek' }).waitFor({ timeout: 40000 }); // na żywo, bez odświeżania
  assert.deepEqual(await ala.locator('#ranking li span').evaluateAll((l) => l.map((x) => x.firstChild.textContent)), ['Ala <b>', 'Olek']);
  await shot(olek, 'sprawdz-ranking');
  await olek.click('#home');
  await olek.locator('.tile').first().waitFor();
  console.log('✓ limit 20 sekund i wspólny ranking na dwóch urządzeniach');

  // broker, który nic nie zapamiętuje, nie potwierdza zapisu, a wynik trafia do rankingu przy następnej wizycie
  const ewa = await device('Ewa', { width: 360, height: 640 });
  await ewa.goto(`${base}?sprawdz=1${extraUlotny}`);
  await ewa.click('#start');
  await runda(ewa, 5);
  await ewa.fill('#imie', 'Ewa');
  await ewa.click('#wpis button');
  await ewa.getByText('Zapisujemy wynik.').first().waitFor();
  await ewa.waitForTimeout(6000);
  assert.equal(await ewa.getByText('Twój wynik jest w rankingu!').count(), 0);
  await ewa.goto(`${base}?sprawdz=1${extra}`);
  await ewa.getByText('Twój wynik jest w rankingu!').waitFor({ timeout: 40000 });
  await ewa.click('#start');
  await ewa.locator('#prowadzi:not(:empty)').waitFor();
  await noOverflow(ewa, 'pytanie z wynikiem do pobicia');
  await shot(ewa, 'sprawdz-prowadzi');
  await ala.locator('#ranking li', { hasText: 'Ewa' }).waitFor({ timeout: 40000 });
  console.log('✓ zapis potwierdza tylko broker, który naprawdę pamięta');

  // w żadnym polu klawiatura nie chowa się w trakcie pisania
  const iga = await device('Iga', { width: 360, height: 640 });
  await iga.goto(`${base}?sprawdz=1${extraUlotny}`);
  await iga.click('#start');
  await runda(iga, 5);
  await iga.getByText('Ten wynik daje 1. miejsce w rankingu!').waitFor();
  await pisz(iga, '#imie', 'Iga', async () => { // ktoś lepszy zapisuje się w tej samej chwili
    await iga.evaluate(() => import('./js/ranking.js').then((m) => m.dodajWynik({ id: 'ab'.repeat(12), name: 'Jan', score: 15000, right: 15, at: Date.now() })));
    await iga.getByText('Ten wynik daje 2. miejsce w rankingu!').waitFor();
  });
  const pola = async (nazwa, adres, lista, przed = () => {}) => {
    const p = await device(nazwa, { width: 360, height: 640 });
    await p.goto(base + adres);
    await przed(p);
    for (const [sel, tekst] of lista) await pisz(p, sel, tekst);
  };
  await Promise.all([
    pola('gracz', `?g=ABC234${extra}`, [['#name', 'Zosia']]),
    pola('kod', `?gra=1${extra}`, [['#code', 'ABC234']]),
    pola('mistrz', `?host=1${extra}`, [['#hostName', 'Zosia'], ['#count', '12'], ['#time', '30']], (p) => p.locator('label', { hasText: 'Gram z wami' }).click()),
    pola('wybór pytań', `?host=1${extra}`, [['#search', 'kto']], (p) => p.locator('label', { hasText: 'Wybieram sam(a)' }).click()),
    pola('czytelnia', 'czytelnia/', [['#szukaj', 'kto']]),
  ]);
  console.log('✓ klawiatura zostaje na miejscu we wszystkich polach');
});
