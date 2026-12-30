import { przeloz, t, tr, wyborJezyka } from './i18n.js';
import { grade, LETTERS, newRecord, rank, rankEvening } from './logic.js';
import { doPoczytania, rozdzial, wczytajMape, zapamietaj, zapamietane } from './czytelnia.js';
import { czytajGre, komunikat, przyciski, uwagaGlosu, wlaczCzytanie } from './czytaj.js';
import { openRoom } from './net.js';
import { $, app, closedText, credit, esc, eveningTable, eveningTitle, finalTable, goHome, guardExit, keepAwake, lights, setLights, store } from './ui.js';

let me, room, roomCode, state = null, net = 0, view = '';
let deadline = 0, answer = null, opened = 0, nextAt = 0, heardAt = 0, endsAt = Infinity;
let extras = null; // sterowanie dokładane, gdy na tym telefonie gra też mistrz

/** Ekran gracza na telefonie mistrza: stan przychodzi wprost, bez sieci. */
export function localPlayer(pid, name, onSend, controls) {
  me = { pid, name };
  room = { send: onSend };
  extras = controls;
  wczytajMape(() => state && draw());
  setInterval(tick, 150);
  return { show: onState, reset() { view = ''; }, redraw: draw };
}

export function startPlayer(code) {
  me = store('husk-me-' + code);
  if (me) return enter(code);
  app.innerHTML = `${lights()}<main class="card home">${wyborJezyka()}<h1>${t`Świąteczny quiz`}</h1><p>${t`Gra`} <b class="code">${code}</b></p>
    <form id="f"><label for="name">${t`Jak masz na imię?`}</label><input id="name" maxlength="16" autocomplete="off" required value="${esc(store('husk-name') || '')}">
    <button class="btn gold big">${t`Dołącz do gry`}</button></form>${credit}</main>`;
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
  opened = Date.now();
  if (me.closed) state = { phase: 'closed', why: me.closed, seq: Infinity, kicked: [], players: [] };
  draw();
  if (me.closed) return;
  store('husk-last', { code, at: Date.now() }); // strona główna pokaże „Wróć do gry”
  guardExit(() => !isClosed());
  wczytajMape(draw);
  wlaczCzytanie(draw, true);
  room = await openRoom(code, 'player', onState, (n) => { net = n; if (n) send(); draw(); });
  let beat = 0;
  setInterval(() => {
    // co sekundę, dopóki mistrz gry nie potwierdzi; potem tylko sygnał obecności
    const row = mine();
    const pending = !row || (answer && state.phase === 'question' && row[4] === null);
    if (pending || ++beat % 3 === 0) send();
    draw();
  }, 1000);
  setInterval(tick, 150);
}

const mine = () => state?.players.find((p) => p[0] === me.pid);
const isClosed = () => state?.phase === 'closed';
const send = () => !isClosed() && room?.send({ pid: me.pid, name: me.name, a: answer });

function onState(s) {
  if (typeof s?.seq !== 'number' || (state && s.seq <= state.seq)) return; // duplikat z innego brokera
  if (isClosed()) return;
  if (s.phase === 'closed') { close(s.why, s); return; }
  heardAt = Date.now();
  if (Number.isFinite(s.ttl)) endsAt = heardAt + s.ttl;
  const isNew = !state || state.gid !== s.gid || state.qi !== s.qi || state.phase !== s.phase;
  if (Number.isFinite(s.next)) {
    const at = Date.now() + s.next;
    if (isNew || s.paused !== state.paused || Math.abs(at - nextAt) > 1500) nextAt = at;
  }
  if (s.phase === 'question' && (isNew || s.paused !== state.paused)) deadline = Date.now() + s.left;
  if (isNew && s.phase === 'question') {
    const row = s.players.find((p) => p[0] === me.pid);
    if (!answer || answer.gid !== s.gid || answer.qi !== s.qi) answer = row && row[4] !== null ? { gid: s.gid, qi: s.qi, c: row[4], ms: 0 } : null;
  }
  state = s = przeloz(s);
  if (s.phase === 'reveal' && s.question) {
    const row = mine();
    if (row) zapamietaj(s.gid, s.po, row[4] !== s.correct);
  }
  if (s.kto === me.pid || (!mine() && !s.kicked.includes(me.pid))) send(); // kto = mistrz pyta, czy jeszcze tu jesteśmy
  draw();
  if (mine()) czytajGre(s, spokenResult());
}

/** Wynik gracza jednym zdaniem, do przeczytania na głos. */
function spokenResult() {
  const [, , score, delta, chosen] = mine();
  if (state.phase === 'reveal') return chosen === state.correct ? t`Dobrze! Plus ${delta} punktów.` : chosen === null ? t`Bez odpowiedzi.` : t`Tym razem nie.`;
  if (state.phase !== 'end') return '';
  const rows = rank(state.players.map((p) => ({ pid: p[0], name: p[1], score: p[2] })));
  return `${t`Koniec gry`}. ${rows.length > 1 ? t`Twoje miejsce: ${rows.find((p) => p.pid === me.pid).place} z ${rows.length}.` + ' ' : ''}${t`Punkty: ${score}.`}`;
}

function close(why, s = state) {
  state = { ...s, phase: 'closed', why };
  me.closed = why; // po odświeżeniu strony nie pytamy o imię do gry, której już nie ma
  store('husk-me-' + roomCode, me);
  store('husk-last', null);
  room?.close();
  draw();
  czytajGre(state);
}

function choose(c) {
  if (answer || state.phase !== 'question' || state.paused || Date.now() >= deadline) return;
  answer = { gid: state.gid, qi: state.qi, c, ms: Math.round(state.total - (deadline - Date.now())) };
  navigator.vibrate?.(30);
  send();
  draw();
  komunikat(t`Wybrano: ${state.options[c]}.`);
}

function tick() {
  if (state?.phase === 'reveal') {
    const el = $('#left');
    const s = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000));
    if (el) el.textContent = state.qi + 1 < state.qn ? t`Następne pytanie za ${s} s` : t`Wyniki za ${s} s`;
  }
  if (state?.phase !== 'question' || state.paused) return;
  setLights(Math.max(0, deadline - Date.now()) / state.total);
  if (Date.now() >= deadline || listening() !== wasListening) draw();
}
// Gra z czytaniem: odpowiedzi już widać, ale zegar ruszy dopiero po ich odczytaniu
const listening = () => deadline - Date.now() > state.total;
let wasListening = false;

const message = (icon, title, text = '') => `<main class="wait"><div class="icon" aria-hidden="true">${icon}</div><h1>${title}</h1><p>${text}</p></main>`;

// Brak treści = mistrz gry ma na telefonie starą wersję strony
const question = () => state.question || t`Pytanie jest na dużym ekranie. (Mistrz gry: odśwież stronę u siebie)`;
const counter = () => `<div class="rzad"><p class="nr">${t`Pytanie ${state.qi + 1} z ${state.qn}`}</p>${przyciski()}</div>${uwagaGlosu()}`;

/** Zakończenie samotnej gry: ocena i rekord zapisany na tym telefonie, osobny dla każdej liczby pytań. */
function soloEnd(score, right) {
  const all = store('husk-record') || {}, old = all[state.qn];
  const rec = newRecord(old, { gid: state.gid, score, right });
  if (rec && rec !== old) store('husk-record', { ...all, [state.qn]: rec });
  const { icon, title } = grade(right, state.qn);
  const isNew = rec?.gid === state.gid;
  const record = !rec ? t`Pierwszy rekord wciąż czeka na zdobycie.`
    : !isNew ? `${t`Twój rekord:`} <b>${t`${rec.score} pkt`}</b>. ${rec.score > score ? t`Zabrakło ${rec.score - score} pkt.` : t`Wyrównany!`}`
      : rec.before ? t`🎉 Nowy rekord! Poprzedni: ${rec.before} pkt` : t`🎉 To Twój pierwszy rekord!`;
  return `<main class="card end solo"><div class="icon" aria-hidden="true">${icon}</div><h1>${tr(title)}</h1>
    <p class="big">${t`${right} z ${state.qn}`}</p><p>${t`dobrych odpowiedzi`}</p><p class="pts">${t`${score} pkt`}</p>
    <p class="record">${record}</p><p class="hint">${t`Rekord dla gry o tej samej liczbie pytań (${state.qn}), zapisany na tym telefonie.`}</p></main>`;
}

function body() {
  if (!state) return Date.now() - opened > 12000
    ? message('📡', net ? t`Nie słychać mistrza gry` : t`Brak połączenia`, net ? t`Sprawdź, czy kod jest dobry i czy ekran z pytaniami jest włączony.` : t`Sprawdź internet. Jeśli Wi-Fi blokuje połączenie, przełącz się na dane komórkowe.`)
    : message('🔔', t`Łączymy…`, t`To potrwa chwilkę.`);
  if (isClosed()) return message('👋', t`Gra zamknięta`, `${closedText(state.why)}</p><button class="btn gold big" id="home">${t`Strona główna`}</button><p>`);
  if (state.kicked.includes(me.pid)) return message('👋', t`Usunięto Cię z gry`, `${t`Możesz dołączyć jeszcze raz, na przykład z innym imieniem.`}</p><button class="btn gold big" id="rejoin">${t`Dołącz ponownie`}</button><p>`);
  const row = mine();
  if (!row) return message('🔔', t`Dołączamy Cię do gry…`);
  const [, name, score, delta, chosen] = row;
  const all = state.players.map((p) => ({ pid: p[0], name: p[1], score: p[2], right: p[5], wins: p[6] || 0, total: p[7] || 0 }));
  const rows = rank(all);
  const place = rows.find((p) => p.pid === me.pid).place;
  const top = `<header class="me"><b>${esc(name)}</b><span>${state.phase === 'lobby' ? '' : `${t`${score} pkt`}${rows.length > 1 ? ` · ${t`${place}. miejsce`}` : ''}`}</span></header>`;
  if (state.paused && state.phase !== 'reveal') return top + message('⏸️', t`Pauza`, t`Czekamy, aż ktoś wróci do gry. Pytanie nie przepadnie.`);
  switch (state.phase) {
    case 'lobby': return top + message('🎄', t`Jesteś w grze!`, `${t`Czekamy, aż mistrz gry kliknie Start.`}</p>${state.slow ? `<p class="hint">${t`To gra z czytaniem: czas rusza dopiero po odczytaniu pytania.`}</p>` : ''}${uwagaGlosu()}${przyciski(false)}${wyborJezyka()}<p>`);
    case 'read': return top + `<main class="wait">${counter()}<h1 class="q">${esc(question())}</h1><p>${t`Zaraz pojawią się odpowiedzi…`}</p></main>`;
    case 'question': {
      const late = Date.now() >= deadline;
      const tf = state.options.length === 2;
      wasListening = listening();
      return `${top}${counter()}<h1 class="q">${esc(question())}</h1><main class="pick ${tf ? 'tf' : 'abcd'}">${state.options.map((o, i) => `<button class="o${i} ${answer ? (answer.c === i ? 'mine' : 'dim') : ''}" data-c="${i}" aria-pressed="${answer?.c === i}" ${answer || late ? 'disabled' : ''}><b ${tf ? 'aria-hidden="true"' : ''}>${tf ? (i ? '✗' : '✓') : LETTERS[i]}</b><span>${esc(o)}</span></button>`).join('')}</main>
        <p class="status">${answer ? (chosen === null ? t`Wysyłamy odpowiedź…` : t`Odpowiedź przyjęta. Czekamy na resztę.`) : late ? t`Czas minął!` : wasListening ? t`Najpierw czytanie, czas jeszcze stoi. Już możesz odpowiadać.` : t`Wybierz odpowiedź`}</p>`;
    }
    case 'reveal': {
      const good = chosen === state.correct;
      const none = chosen === null;
      return `${top}${counter()}<h1 class="q">${esc(question())}</h1><main class="result">
        <h2><span aria-hidden="true">${good ? '🎁' : none ? '⏳' : '🧦'}</span> ${good ? t`Dobrze! +${delta} pkt` : none ? t`Bez odpowiedzi` : t`Tym razem nie`}</h2>
        <p class="right"><small>${t`Poprawna odpowiedź`}</small>${esc(state.options[state.correct])}</p>
        ${good || none ? '' : `<p class="yours">${t`Twoja odpowiedź: ${esc(state.options[chosen])}`}</p>`}
        ${state.note ? `<p class="fact"><small>${t`Ciekawostka`}</small>${esc(state.note)}</p>${rozdzial(state.po)}` : ''}</main>
        ${state.paused ? '<p class="status">⏸️ ' + t`Pauza` + '</p>' : Number.isFinite(state.next) ? '<p class="status" id="left"></p>' : ''}`;
    }
    case 'end': if (rows.length === 1) return top + soloEnd(score, row[5] ?? 0);
      return `${top}<main class="card end"><h1>${place === 1 ? t`🏆 Wygrana!` : t`${place}. miejsce`}</h1>${finalTable(rows, state.qn, me.pid)}
      ${state.games > 1 ? `<h2>${t`Klasyfikacja wieczoru`}</h2><p class="hint">${t`Po ${state.games} grach: najpierw wygrane, potem suma punktów.`}</p>${eveningTable(rankEvening(all), me.pid)}` : ''}</main>`;
    case 'final': if (!state.games) return `<main class="card end solo"><div class="icon" aria-hidden="true">🎄</div><h1>${t`Dziękujemy za grę!`}</h1><p>${t`Wesołych Świąt!`}</p></main>`;
      return `<main class="card end"><h1>🎄 ${eveningTitle(rankEvening(all))}</h1><p class="hint">${t`Rozegrane gry: ${state.games}. Dziękujemy za wspólną zabawę!`}</p>${eveningTable(rankEvening(all), me.pid)}</main>`;
    default: return message('🔔', t`Łączymy…`);
  }
}

function draw() {
  if (!extras && !isClosed() && Date.now() >= endsAt) { close('24h'); return; }
  const lost = !extras && state && !isClosed() && Date.now() - heardAt > 10000;
  const reads = mine() && ['end', 'final'].includes(state.phase) ? doPoczytania(zapamietane(state.gid)) : '';
  const html = body() + reads + (lost ? `<p class="lost" role="alert">${t`Czekamy na telefon, na którym założono grę…`}</p>` : '') + (extras && state ? extras.html() : '') + (['lobby', 'end', 'final'].includes(state?.phase) ? credit : '');
  if (html === view) return; // bez zbędnego przerysowania, żeby nie gubić dotknięć
  view = html;
  const had = document.activeElement, focus = had?.dataset.c ? `[data-c="${had.dataset.c}"]` : had?.id && app.contains(had) ? '#' + had.id : '';
  app.innerHTML = `${lights()}<div class="phone">${html}</div>`;
  if (focus) $(focus)?.focus({ preventScroll: true }); // czytnik ekranu i klawiatura zostają w tym samym miejscu
  const home = $('#home');
  if (home) home.onclick = goHome;
  const again = $('#rejoin');
  if (again) again.onclick = () => { store('husk-me-' + roomCode, null); store('husk-last', null); location.reload(); };
  document.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => choose(+b.dataset.c); });
  extras?.bind();
  tick();
}
