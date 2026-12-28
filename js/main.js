import { app, credit, lights, snow, store, $ } from './ui.js';
import { ILE, ileArtykulow } from './czytelnia.js';
import { cleanCode, timeLeft } from './logic.js';

snow();
// Po aktualizacji gry telefon sam przechodzi na nową wersję (stan gry jest zapisany, więc nic nie ginie).
const VERSION = new URL(import.meta.url).searchParams.get('v');
async function checkVersion() {
  try {
    const html = await (await fetch(location.pathname, { cache: 'no-store' })).text();
    const latest = html.match(/main\.js\?v=(\d+)/)?.[1];
    if (latest && latest !== VERSION && sessionStorage.getItem('husk-updated') !== latest) {
      sessionStorage.setItem('husk-updated', latest); // najwyżej jedna próba, bez pętli odświeżania
      location.reload();
    }
  } catch { /* brak sieci – gramy na tym, co jest */ }
}
checkVersion();
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });

const params = new URLSearchParams(location.search);
const go = (changes) => {
  const p = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(changes)) p.set(k, v);
  location.search = p;
};

// bez „await” na najwyższym poziomie, bo starsze telewizory go nie znają
const code = (key) => { const c = cleanCode(params.get(key)); return c.length === 6 && c; };
if (params.has('host')) import('./host.js').then((m) => m.startHost());
else if (code('tv')) import('./tv.js').then((m) => m.startTv(code('tv')));
else if (code('g')) import('./player.js').then((m) => m.startPlayer(code('g')));
else {
  const saved = store('husk-game'), running = saved && timeLeft(saved);
  const last = store('husk-last'), back = last && Date.now() - last.at < 24 * 3600e3 ? cleanCode(last.code) : '';
  app.innerHTML = `${lights()}<main class="card home">
    <h1>Świąteczny quiz</h1>
    <p>Załóż grę, a reszta dołączy kodem QR. Każdy odpowiada na swoim telefonie.</p>
    ${back ? `<button class="btn gold big" id="comeback">Wróć do gry ${back}</button>` : ''}
    <form id="join">
      <label for="code">Kod gry</label>
      <div class="row"><input id="code" name="code" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="np. K7XM2P" required>
      <button class="btn">Dołącz</button></div>
      <p class="hint" id="err" role="alert"></p>
      <button class="link" name="tv" value="1">📺 Ekran na TV</button>
    </form>
    <hr>
    <button class="btn gold big" id="host">${running ? 'Wróć do swojej gry' : 'Załóż grę'}</button>
    ${ILE ? `<a class="shelf" href="czytelnia/"><b>📖 Świąteczna Czytelnia</b><small>Poczytaj o tradycjach z całego świata · ${ileArtykulow}</small></a>` : ''}
    ${credit}</main>`;
  if (back) $('#comeback').onclick = () => go({ g: back });
  $('#host').onclick = () => go({ host: 1 });
  $('#join').onsubmit = (e) => {
    e.preventDefault();
    const code = cleanCode($('#code').value);
    if (code.length === 6) go({ [e.submitter?.name === 'tv' ? 'tv' : 'g']: code });
    else $('#err').textContent = 'Kod ma 6 znaków. Przepisz go z ekranu mistrza gry.';
  };
}
