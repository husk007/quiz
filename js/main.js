import { app, credit, lights, snow, store, $ } from './ui.js';
import { cleanCode } from './logic.js';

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

if (params.has('host')) (await import('./host.js')).startHost();
else if (cleanCode(params.get('g')).length === 6) (await import('./player.js')).startPlayer(cleanCode(params.get('g')));
else {
  const running = store('husk-game');
  app.innerHTML = `${lights()}<main class="card home">
    <h1>Świąteczny quiz</h1>
    <p>Załóż grę, a reszta dołączy kodem QR. Każdy odpowiada na swoim telefonie.</p>
    <form id="join">
      <label for="code">Kod gry</label>
      <div class="row"><input id="code" name="code" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="np. K7XM2P" required>
      <button class="btn">Dołącz</button></div>
      <p class="hint" id="err" role="alert"></p>
    </form>
    <hr>
    <button class="btn gold big" id="host">${running ? 'Wróć do swojej gry' : 'Załóż grę'}</button>
    ${credit}</main>`;
  $('#host').onclick = () => go({ host: 1 });
  $('#join').onsubmit = (e) => {
    e.preventDefault();
    const code = cleanCode($('#code').value);
    if (code.length === 6) go({ g: code });
    else $('#err').textContent = 'Kod ma 6 znaków. Przepisz go z ekranu mistrza gry.';
  };
}
