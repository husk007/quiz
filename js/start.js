// Strona główna i wybór: wspólna gra (prowadzący, gracz albo telewizor), „Sprawdź się” albo Czytelnia
import { t, wyborJezyka } from './i18n.js';
import { app, credit, esc, goHome, lights, snow, store, $ } from './ui.js';
import { adresCzytelni, ileArtykulow, jestCzytelnia } from './czytelnia.js';
import { cleanCode, timeLeft } from './logic.js';

snow();
const params = new URLSearchParams(location.search);
const adres = (changes) => {
  const p = new URLSearchParams(location.search);
  p.delete('gra');
  for (const [k, v] of Object.entries(changes)) p.set(k, v);
  return '?' + p;
};
const go = (changes) => { location.search = adres(changes); };

const code = (key) => { const c = cleanCode(params.get(key)); return c.length === 6 && c; };
if (params.has('host')) import('./host.js').then((m) => m.startHost());
else if (code('tv')) import('./tv.js').then((m) => m.startTv(code('tv')));
else if (code('g')) import('./player.js').then((m) => m.startPlayer(code('g')));
else if (params.has('sprawdz')) import('./sprawdz.js').then((m) => m.startSprawdz());
else {
  const saved = store('husk-game'), running = saved && timeLeft(saved);
  const last = store('husk-last'), back = last && Date.now() - last.at < 24 * 3600e3 ? cleanCode(last.code) : '';
  if (params.has('gra')) rodzina(back, running); else glowna(back, running);
}

function glowna(back, running) {
  const kafel = (id, href, ikona, tytul, opis) => `<a class="tile" id="${id}" href="${href}"><span aria-hidden="true">${ikona}</span><b>${tytul}<small>${opis}</small></b></a>`;
  app.innerHTML = `${lights()}<main class="card home">
    ${wyborJezyka()}<h1>${t`Świąteczny quiz`}</h1>
    ${back ? `<button class="btn gold big" id="comeback">${t`Wróć do gry ${back}`}</button>` : ''}
    ${running ? `<button class="btn gold big" id="host">${t`Wróć do swojej gry`}</button>` : ''}
    <nav class="tiles">
    ${kafel('rodzina', esc(adres({ gra: 1 })), '👨‍👩‍👧‍👦', t`Quiz z rodziną i przyjaciółmi`, t`Każdy odpowiada na swoim telefonie`)}
    ${kafel('sprawdz', esc(adres({ sprawdz: 1 })), '🏆', t`Sprawdź się`, t`15 pytań, 20 sekund na każde i ranking najlepszych`)}
    ${jestCzytelnia() ? kafel('czytelnia', adresCzytelni(), '📖', t`Świąteczna Czytelnia`, `${t`Poczytaj o tradycjach z całego świata`} · ${ileArtykulow}`) : ''}
    </nav>${credit}</main>`;
  if (back) $('#comeback').onclick = () => go({ g: back });
  if (running) $('#host').onclick = () => go({ host: 1 });
}

function rodzina(back, running) {
  app.innerHTML = `${lights()}<main class="card home">
    ${wyborJezyka()}<h1>${t`Quiz z rodziną i przyjaciółmi`}</h1>
    <p>${t`Załóż grę, a reszta dołączy kodem QR. Każdy odpowiada na swoim telefonie.`}</p>
    ${back ? `<button class="btn gold big" id="comeback">${t`Wróć do gry ${back}`}</button>` : ''}
    <form id="join">
      <label for="code">${t`Kod gry`}</label>
      <div class="row"><input id="code" name="code" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="${t`np. K7XM2P`}" required>
      <button class="btn">${t`Dołącz`}</button></div>
      <p class="hint" id="err" role="alert"></p>
      <button class="link" name="tv" value="1">📺 ${t`Ekran na TV`}</button>
    </form>
    <hr>
    <button class="btn gold big" id="host">${running ? t`Wróć do swojej gry` : t`Załóż grę`}</button>
    <button class="btn ghost big" id="home">${t`Strona główna`}</button>
    ${credit}</main>`;
  if (back) $('#comeback').onclick = () => go({ g: back });
  $('#host').onclick = () => go({ host: 1 });
  $('#home').onclick = goHome;
  $('#join').onsubmit = (e) => {
    e.preventDefault();
    const code = cleanCode($('#code').value);
    if (code.length === 6) go({ [e.submitter?.name === 'tv' ? 'tv' : 'g']: code });
    else $('#err').textContent = t`Kod ma 6 znaków. Przepisz go z ekranu mistrza gry.`;
  };
}
