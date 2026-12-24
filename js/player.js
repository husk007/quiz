import { LETTERS, rank } from './logic.js';
import { openRoom } from './net.js';
import { $, app, credit, esc, keepAwake, lights, setLights, store } from './ui.js';

let me, room, roomCode, state = null, net = 0, lastState = 0, view = '';
let deadline = 0, answer = null, opened = 0;

export function startPlayer(code) {
  me = store('husk-me-' + code);
  if (me) return enter(code);
  app.innerHTML = `${lights()}<main class="card home"><h1>Świąteczny quiz</h1><p>Gra <b class="code">${code}</b></p>
    <form id="f"><label for="name">Jak masz na imię?</label><input id="name" maxlength="16" autocomplete="off" required value="${esc(store('husk-name') || '')}">
    <button class="btn gold big">Dołącz do gry</button></form>${credit}</main>`;
  $('#f').onsubmit = (e) => {
    e.preventDefault();
    const name = $('#name').value.trim();
    if (!name) return;
    me = { pid: Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''), name };
    store('husk-me-' + code, me);
    store('husk-name', name);
    enter(code);
  };
}

async function enter(code) {
  roomCode = code;
  keepAwake();
  opened = lastState = Date.now();
  draw();
  room = await openRoom(code, 'player', onState, (n) => { net = n; if (n) send(); draw(); });
  let beat = 0;
  setInterval(() => {
    // co sekundę, dopóki mistrz gry nie potwierdzi; potem tylko sygnał obecności
    const row = mine();
    const pending = !row || (answer && state.phase === 'question' && row[4] === null);
    if (pending || ++beat % 3 === 0) send();
    if (!document.hidden && Date.now() - lastState > 14000) { lastState = Date.now(); room.restart(); }
    draw();
  }, 1000);
  setInterval(tick, 150);
}

const mine = () => state?.players.find((p) => p[0] === me.pid);
const send = () => room?.send({ pid: me.pid, name: me.name, a: answer });

function onState(s) {
  if (typeof s?.seq !== 'number' || (state && s.seq <= state.seq)) return; // duplikat z innego brokera
  const isNew = !state || state.gid !== s.gid || state.qi !== s.qi || state.phase !== s.phase;
  if (isNew && s.phase === 'question') {
    deadline = Date.now() + s.left;
    const row = s.players.find((p) => p[0] === me.pid);
    if (!answer || answer.gid !== s.gid || answer.qi !== s.qi) answer = row && row[4] !== null ? { gid: s.gid, qi: s.qi, c: row[4], ms: 0 } : null;
  }
  state = s;
  lastState = Date.now();
  if (!mine() && !s.kicked.includes(me.pid)) send();
  draw();
}

function choose(c) {
  if (answer || state.phase !== 'question' || Date.now() >= deadline) return;
  answer = { gid: state.gid, qi: state.qi, c, ms: Math.round(state.total - (deadline - Date.now())) };
  navigator.vibrate?.(30);
  send();
  draw();
}

function tick() {
  if (state?.phase !== 'question') return;
  setLights(Math.max(0, deadline - Date.now()) / state.total);
  if (Date.now() >= deadline) draw();
}

const message = (icon, title, text = '') => `<main class="wait"><div class="icon" aria-hidden="true">${icon}</div><h1>${title}</h1><p>${text}</p></main>`;

// Brak treści = mistrz gry ma na telefonie starą wersję strony
const question = () => state.question || 'Pytanie jest na dużym ekranie. (Mistrz gry: odśwież stronę u siebie)';
const counter = () => `<p class="nr">Pytanie ${state.qi + 1} z ${state.qn}</p>`;

function body() {
  if (!state) return Date.now() - opened > 12000
    ? message('📡', net ? 'Nie słychać mistrza gry' : 'Brak połączenia', net ? 'Sprawdź, czy kod jest dobry i czy ekran z pytaniami jest włączony.' : 'Sprawdź internet. Jeśli Wi-Fi blokuje połączenie, przełącz się na dane komórkowe.')
    : message('🔔', 'Łączymy…', 'To potrwa chwilkę.');
  if (state.kicked.includes(me.pid)) return message('👋', 'Usunięto Cię z gry', 'Możesz dołączyć jeszcze raz, na przykład z innym imieniem.</p><button class="btn gold big" id="rejoin">Dołącz ponownie</button><p>');
  const row = mine();
  if (!row) return message('🔔', 'Dołączamy Cię do gry…');
  const [, name, score, delta, chosen] = row;
  const rows = rank(state.players.map((p) => ({ pid: p[0], name: p[1], score: p[2] })));
  const place = rows.find((p) => p.pid === me.pid).place;
  const top = `<header class="me"><b>${esc(name)}</b><span>${state.phase === 'lobby' ? '' : `${score} pkt · ${place}. miejsce`}</span></header>`;
  switch (state.phase) {
    case 'lobby': return top + message('🎄', 'Jesteś w grze!', 'Czekamy, aż mistrz gry kliknie Start.') + credit;
    case 'read': return top + `<main class="wait">${counter()}<h1 class="q">${esc(question())}</h1><p>Zaraz pojawią się odpowiedzi…</p></main>`;
    case 'question': {
      const late = Date.now() >= deadline;
      const tf = state.options.length === 2;
      return `${top}${counter()}<h1 class="q">${esc(question())}</h1><main class="pick ${tf ? 'tf' : 'abcd'}">${state.options.map((o, i) => `<button class="o${i} ${answer ? (answer.c === i ? 'mine' : 'dim') : ''}" data-c="${i}" ${answer || late ? 'disabled' : ''}><b>${tf ? (i ? '✗' : '✓') : LETTERS[i]}</b><span>${esc(o)}</span></button>`).join('')}</main>
        <p class="status" role="status">${answer ? 'Odpowiedź wysłana. Czekamy na resztę.' : late ? 'Czas minął!' : 'Wybierz odpowiedź'}</p>`;
    }
    case 'reveal': {
      const good = chosen === state.correct;
      const none = chosen === null;
      return `${top}${counter()}<h1 class="q">${esc(question())}</h1><main class="result">
        <h2><span aria-hidden="true">${good ? '🎁' : none ? '⏳' : '🧦'}</span> ${good ? `Dobrze! +${delta} pkt` : none ? 'Bez odpowiedzi' : 'Tym razem nie'}</h2>
        <p class="right"><small>Poprawna odpowiedź</small>${esc(state.options[state.correct])}</p>
        ${good || none ? '' : `<p class="yours">Twoja odpowiedź: ${esc(state.options[chosen])}</p>`}
        ${state.note ? `<p class="fact"><small>Ciekawostka</small>${esc(state.note)}</p>` : ''}</main>`;
    }
    case 'end': return `${top}<main class="card end"><h1>${place === 1 ? '🏆 Wygrana!' : `${place}. miejsce`}</h1><ol class="final">${rows.map((p) => `<li class="${p.pid === me.pid ? 'self' : ''}"><b>${p.place}.</b><span>${esc(p.name)}</span><strong>${p.score} pkt</strong></li>`).join('')}</ol></main>${credit}`;
    default: return message('🔔', 'Łączymy…');
  }
}

function draw() {
  const html = body();
  if (html === view) return; // bez zbędnego przerysowania, żeby nie gubić dotknięć
  view = html;
  app.innerHTML = `${lights()}<div class="phone">${html}</div>`;
  const again = $('#rejoin');
  if (again) again.onclick = () => { store('husk-me-' + roomCode, null); location.reload(); };
  document.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => choose(+b.dataset.c); });
  if (state?.phase === 'question') setLights(Math.max(0, deadline - Date.now()) / state.total);
}
