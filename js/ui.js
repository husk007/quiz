import { LETTERS } from './logic.js';

export const app = document.getElementById('app');
export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* tryb prywatny */ }
  return null;
}

export const credit = '<footer class="credit">Wykonanie: <img class="on-light" src="img/husk-lockup-dark.svg" alt="huSk"><img class="on-dark" src="img/husk-lockup-light.svg" alt="huSk"></footer>';

/** Adres dla graczy, ten sam w kodzie QR na telefonie i na telewizorze. */
export function joinUrl(code) {
  const u = new URL(location.href);
  u.hash = '';
  u.searchParams.delete('host');
  u.searchParams.delete('tv');
  u.searchParams.set('g', code);
  return u.href;
}
export function qrSvg(text) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 8, margin: 24, scalable: true }).replace('<svg', '<svg role="img" aria-label="Kod QR do gry"');
}
/** Odpowiedzi na dużym ekranie; correct = null, dopóki trwa pytanie. choices = wybory graczy. */
export function optionList(options, correct, choices) {
  const tf = options.length === 2, shown = correct !== null;
  return `<ol class="opts ${tf ? 'tf' : 'abcd'}">${options.map((o, i) => `<li class="o${i} ${shown ? (i === correct ? 'ok' : 'no') : ''}"><b>${tf ? (i ? '✗' : '✓') : LETTERS[i]}</b><span>${esc(o)}</span>${shown ? `<em>${choices.filter((c) => c === i).length}</em>` : ''}</li>`).join('')}</ol>`;
}
/** Koniec gry dla wszystkich: zamknął ją mistrz albo minęła doba. */
export const closedText = (why) => (why === '24h' ? 'Gry zamykają się same po 24 godzinach.' : 'Zamknęła ją osoba, która ją założyła.');
export function goHome() {
  const u = new URL(location.href);
  for (const key of ['host', 'g', 'tv']) u.searchParams.delete(key);
  location.href = u.href;
}
/** Przypadkowy gest „wstecz” najpierw pyta, zamiast od razu wyrzucać z gry. */
export function guardExit(stillOn) {
  const push = () => history.pushState({ depth: (history.state?.depth || 0) + 1 }, '');
  // przeglądarka uznaje tylko wpisy dodane po dotknięciu strony
  document.addEventListener('click', () => { if (stillOn() && !history.state?.depth) push(); });
  addEventListener('popstate', () => {
    if (!stillOn() || history.state?.depth) return;
    if (confirm('Wyjść z gry?')) history.back(); else push();
  });
}
export const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());

const MEDALS = ['🥇', '🥈', '🥉'];
const medal = (place) => MEDALS[place - 1] || place + '.';
export const plural = (n, one, few, many) =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
/** Tabela końcowa jednej gry – ta sama u mistrza i u graczy. */
export const finalTable = (rows, qn, self) => `<ol class="final">${rows.map((p) => `<li class="p${p.place} ${p.pid === self ? 'self' : ''}"><b>${medal(p.place)}</b><span>${esc(p.name)}<small>${p.right ?? 0} z ${qn} dobrych odpowiedzi</small></span><strong>${p.score} pkt</strong></li>`).join('')}</ol>`;
/** Klasyfikacja wieczoru: wygrane gry i suma punktów. */
export const eveningTable = (rows, self) => `<ol class="final evening">${rows.map((p) => `<li class="p${p.place} ${p.pid === self ? 'self' : ''}"><b>${medal(p.place)}</b><span>${esc(p.name)}<small>${p.wins} ${plural(p.wins, 'wygrana', 'wygrane', 'wygranych')}</small></span><strong>${p.total} pkt</strong></li>`).join('')}</ol>`;
export const eveningTitle = (rows) => (rows.filter((p) => p.place === 1).length > 1 ? 'Wieczór kończy się remisem!' : rows[0] ? `Wieczór wygrywa ${esc(rows[0].name)}!` : 'Koniec wieczoru');

const BULBS = 24;
export const lights = () => `<div class="lights" aria-hidden="true">${'<i></i>'.repeat(BULBS)}</div>`;
/** Girlanda jest zegarem: żaróweczki gasną wraz z upływem czasu (fraction 1 → 0). */
export function setLights(fraction) {
  const on = Math.ceil(fraction * BULBS);
  document.querySelectorAll('.lights i').forEach((b, i) => b.classList.toggle('off', i >= on));
}

export function snow() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'snow';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 26; i++) {
    const f = document.createElement('i');
    const size = 3 + Math.random() * 6;
    f.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-duration:${9 + Math.random() * 12}s;animation-delay:${-Math.random() * 20}s`;
    box.append(f);
  }
  document.body.prepend(box);
}

/** Nie pozwala wygasić ekranu w trakcie gry. */
export function keepAwake() {
  const ask = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };
  ask();
  document.addEventListener('visibilitychange', ask);
  document.addEventListener('click', ask, { once: true });
}
