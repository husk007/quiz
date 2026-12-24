import { QUESTIONS } from './questions.js';
import { LETTERS, makeCode, pickQuestions, points, prepare, rank, uniqueName } from './logic.js';
import { openRoom } from './net.js';
import { $, app, credit, esc, keepAwake, lights, setLights, store } from './ui.js';

const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));
const READ_MS = 4000;      // sam tekst pytania, zanim odsłonią się odpowiedzi
const GRACE_MS = 1200;     // zapas na odpowiedzi wysłane w ostatniej chwili
const AUTO_MS = 8000;
const OFFLINE_MS = 20000; // tyle ciszy, zanim przestaniemy czekać na odpowiedź gracza
const MAX_PLAYERS = 60;

const fresh = () => ({
  code: makeCode(), screen: 'setup', players: {}, kicked: [], seq: 0,
  cfg: { count: 15, time: 20, mode: 'random', picked: [], auto: false },
  order: [], qi: -1, answers: {}, readUntil: 0, deadline: 0, revealAt: 0, gid: '',
});

let S, room, net = 0, startedAt;
const seen = {}; // pid -> czas ostatniego sygnału
const filter = { text: '', cat: '', answers: false };

const save = () => store('husk-game', S);
// Pytania zagrane na tym telefonie. Pamiętane także po zamknięciu pokoju, zapominane po 12 godzinach przerwy.
const USED_MS = 12 * 3600 * 1000;
function used() {
  const u = store('husk-used');
  return u && Date.now() - u.at < USED_MS ? u.ids : [];
}
const markUsed = (id) => store('husk-used', { at: Date.now(), ids: [...used().filter((x) => x !== id), id] });
const current = () => S.order[S.qi];
const totalMs = () => S.cfg.time * 1000;
const online = (pid) => Date.now() - (seen[pid] || 0) < OFFLINE_MS;
const ranking = () => rank(Object.entries(S.players).map(([pid, p]) => ({ pid, ...p })));
const inGame = () => ['read', 'question', 'reveal'].includes(S.screen);
const plural = (n, one, few, many) =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;

// ---------- sieć ----------
let sendTimer = 0;
function broadcast() {
  clearTimeout(sendTimer);
  sendTimer = setTimeout(sendState, 60);
}
function sendState() {
  if (!room) return;
  S.seq = Math.max(Date.now(), S.seq + 1);
  const q = current();
  const playing = inGame();
  room.send({
    seq: S.seq, gid: S.gid, phase: S.screen === 'setup' ? 'lobby' : S.screen, kicked: S.kicked,
    qi: S.qi, qn: S.order.length, total: totalMs(),
    left: S.screen === 'question' ? Math.max(0, S.deadline - Date.now()) : 0,
    question: playing ? BY_ID.get(q.id).q : null,
    // treść odpowiedzi dopiero w fazie pytania, a poprawna – dopiero po jej zakończeniu
    options: playing && S.screen !== 'read' ? q.options : null,
    correct: S.screen === 'reveal' ? q.correct : null,
    note: S.screen === 'reveal' ? BY_ID.get(q.id).note : null,
    players: Object.entries(S.players).map(([pid, p]) => [pid, p.name, p.score, p.delta, S.answers[pid] ? S.answers[pid].c : null]),
  });
}

function onMessage(m) {
  if (!/^[0-9a-f]{24}$/.test(m?.pid) || S.kicked.includes(m.pid)) return;
  const wasOnline = online(m.pid);
  let changed = false;
  if (!Object.hasOwn(S.players, m.pid)) {
    if (Object.keys(S.players).length >= MAX_PLAYERS) return;
    S.players[m.pid] = { name: uniqueName(m.name, Object.values(S.players).map((p) => p.name)), score: 0, delta: 0, right: 0 };
    changed = true;
  }
  seen[m.pid] = Date.now();
  const a = m.a;
  if (a && S.screen === 'question' && a.gid === S.gid && a.qi === S.qi && !S.answers[m.pid]
      && Number.isInteger(a.c) && a.c >= 0 && a.c < current().options.length && Number.isFinite(a.ms)) {
    S.answers[m.pid] = { c: a.c, ms: Math.min(Math.max(a.ms, 0), totalMs()) };
    changed = true;
  }
  if (changed) { save(); broadcast(); }
  if (changed || !wasOnline) updatePlayers();
}

// ---------- przebieg gry ----------
function setScreen(screen) {
  S.screen = screen;
  save(); render(); broadcast();
}

function startGame() {
  const order = pickQuestions(QUESTIONS, S.cfg, used()).map((q) => prepare(q));
  if (!order.length || !Object.keys(S.players).length) return;
  Object.assign(S, { order, qi: -1, gid: makeCode(8) });
  for (const p of Object.values(S.players)) Object.assign(p, { score: 0, delta: 0, right: 0 });
  nextQuestion();
}

function nextQuestion() {
  if (S.qi + 1 >= S.order.length) { S.answers = {}; setScreen('end'); return; }
  S.qi++;
  markUsed(current().id);
  S.answers = {};
  for (const p of Object.values(S.players)) p.delta = 0;
  S.readUntil = Date.now() + READ_MS;
  setScreen('read');
}

function reveal() {
  const q = current();
  for (const [pid, a] of Object.entries(S.answers)) {
    const p = S.players[pid];
    if (!p || a.c !== q.correct) continue;
    p.delta = points(a.ms, totalMs());
    p.score += p.delta;
    p.right++;
  }
  S.revealAt = Date.now();
  setScreen('reveal');
}

function tick() {
  const now = Date.now();
  if (S.screen === 'read' && now >= S.readUntil) {
    S.deadline = now + totalMs();
    setScreen('question');
  } else if (S.screen === 'question') {
    const left = Math.max(0, S.deadline - now);
    setLights(left / totalMs());
    const el = $('#clock');
    if (el) el.textContent = Math.ceil(left / 1000);
    const active = Object.keys(S.players).filter(online);
    const everyone = active.length > 0 && active.every((pid) => S.answers[pid]);
    if (everyone || now > S.deadline + GRACE_MS) reveal();
  } else if (S.screen === 'reveal' && S.cfg.auto && now > S.revealAt + AUTO_MS) nextQuestion();
  $('#net')?.classList.toggle('show', !net && now - startedAt > 9000);
}

// ---------- widoki ----------
function render() {
  document.body.dataset.screen = S.screen;
  app.innerHTML = { setup, lobby, read: game, question: game, reveal: game, end }[S.screen]();
  bind();
  updatePlayers();
  setLights(S.screen === 'question' ? Math.max(0, S.deadline - Date.now()) / totalMs() : 1);
}

const netWarning = `<p id="net" class="warn" role="alert">Brak połączenia z siecią gry. Sprawdź internet – jeśli Wi-Fi blokuje połączenie, przełącz się na dane komórkowe.</p>`;

function joinUrl() {
  const u = new URL(location.href);
  u.hash = '';
  u.searchParams.delete('host');
  u.searchParams.set('g', S.code);
  return u.href;
}
function qrSvg() {
  const qr = window.qrcode(0, 'M');
  qr.addData(joinUrl());
  qr.make();
  return qr.createSvgTag({ cellSize: 8, margin: 24, scalable: true });
}

const nextLabel = (n) => `Dalej: zaproś graczy (${n} ${plural(n, 'pytanie', 'pytania', 'pytań')})`;

function poolHint() {
  const played = used().filter((id) => BY_ID.has(id)).length, left = QUESTIONS.length - played;
  if (!played) return `<p class="hint">W puli jest ${QUESTIONS.length} pytań. Przy losowaniu nie powtórzą się także w kolejnych grach.</p>`;
  return `<p class="hint">Zostało ${left} z ${QUESTIONS.length} pytań, których jeszcze nie było. Losowane są najpierw one. <button class="link" id="resetUsed">Przywróć całą pulę</button></p>`;
}

function setup() {
  const c = S.cfg;
  const n = c.mode === 'random' ? c.count : c.picked.length;
  return `${lights()}<main class="card setup">
    <h1>Przygotuj quiz</h1>${netWarning}
    <fieldset><legend>Skąd wziąć pytania?</legend><div class="seg">
      <label><input type="radio" name="mode" value="random" ${c.mode === 'random' ? 'checked' : ''}><span>Losowo</span></label>
      <label><input type="radio" name="mode" value="manual" ${c.mode === 'manual' ? 'checked' : ''}><span>Wybieram sam(a)</span></label>
    </div></fieldset>
    ${c.mode === 'random' ? `<label class="field">Liczba pytań <input id="count" type="number" inputmode="numeric" min="1" max="${QUESTIONS.length}" value="${n}"></label>` : ''}
    <label class="field">Czas na odpowiedź (sekundy) <input id="time" type="number" inputmode="numeric" min="5" max="120" value="${c.time}"></label>
    <label class="check"><input id="auto" type="checkbox" ${c.auto ? 'checked' : ''}> Przechodź do następnego pytania automatycznie</label>
    ${poolHint()}
    ${c.mode === 'manual' ? picker() : ''}
    <div class="sticky"><button class="btn gold big" id="toLobby" ${n ? '' : 'disabled'}>${n ? nextLabel(n) : 'Zaznacz co najmniej jedno pytanie'}</button></div>
    ${credit}</main>`;
}

function picker() {
  const cats = [...new Set(QUESTIONS.map((q) => q.cat))];
  return `<section class="picker"><div class="row">
      <input id="search" type="search" placeholder="Szukaj w pytaniach" aria-label="Szukaj w pytaniach" value="${esc(filter.text)}">
      <select id="cat" aria-label="Kategoria"><option value="">Wszystkie kategorie</option>${cats.map((c) => `<option ${c === filter.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    </div>
    <label class="check"><input id="showAns" type="checkbox" ${filter.answers ? 'checked' : ''}> Pokaż poprawne odpowiedzi</label>
    <div id="list" class="list">${pickerList()}</div></section>`;
}
function pickerList() {
  const picked = new Set(S.cfg.picked), t = filter.text.toLowerCase();
  return QUESTIONS.filter((q) => (!filter.cat || q.cat === filter.cat) && q.q.toLowerCase().includes(t)).map((q) => `<label><input type="checkbox" value="${q.id}" ${picked.has(q.id) ? 'checked' : ''}>
      <span>${esc(q.q)}${filter.answers ? `<em>${esc(q.options[q.correct])}</em>` : ''}<small>${esc(q.cat)} · ${q.type === 'tf' ? 'prawda/fałsz' : 'ABCD'} · ${['łatwe', 'średnie', 'trudne'][q.level - 1]}</small></span></label>`).join('') || '<p class="hint">Nic nie pasuje do wyszukiwania.</p>';
}

function lobby() {
  return `${lights()}<main class="lobby">
    <section class="invite"><h1>Dołącz do gry!</h1>
      <div class="qr" id="qr">${qrSvg()}</div>
      <p>Zeskanuj aparatem telefonu.<br>Kod gry: <b class="code">${S.code}</b></p></section>
    <section class="crowd">${netWarning}<h2>Gracze: <span id="num">0</span></h2><ul id="players" class="chips"></ul>
      <div class="actions"><button class="btn gold big" id="start">Start!</button>
      <button class="btn ghost" id="back">Ustawienia</button><button class="btn ghost" id="full">Pełny ekran</button></div>${credit}</section></main>`;
}

function game() {
  const g = current(), q = BY_ID.get(g.id), shown = S.screen === 'reveal';
  const tally = g.options.map((_, i) => Object.values(S.answers).filter((a) => a.c === i).length);
  const last = S.qi + 1 === S.order.length;
  return `${lights()}<main class="game ${S.screen}">
    <header><span>Pytanie ${S.qi + 1} z ${S.order.length}</span><span class="cat">${esc(q.cat)}</span>
      <span class="tools"><button class="link" id="showQr">Kod ${S.code}</button><button class="link" id="full">Pełny ekran</button></span></header>
    <section class="stage">
      <div class="ask"><h1 class="${q.q.length > 85 ? 'long' : ''}">${esc(q.q)}</h1>${S.screen === 'question' ? `<div class="clock" id="clock" role="timer">${S.cfg.time}</div>` : ''}</div>
      ${S.screen === 'read' ? '<p class="soon">Przygotujcie telefony…</p>' : `<ol class="opts ${q.type}">${g.options.map((o, i) => `<li class="o${i} ${shown ? (i === g.correct ? 'ok' : 'no') : ''}"><b>${q.type === 'tf' ? (i ? '✗' : '✓') : LETTERS[i]}</b><span>${esc(o)}</span>${shown ? `<em>${tally[i]}</em>` : ''}</li>`).join('')}</ol>`}
      ${shown ? `<p class="note">${esc(q.note)}</p>` : ''}
      <div class="actions">${netWarning}${shown ? `<button class="btn gold big" id="next">${last ? 'Pokaż wyniki' : 'Następne pytanie'}</button>` : S.screen === 'question' ? '<span class="hint" id="count"></span><button class="btn ghost" id="stop">Zakończ czas</button>' : ''}</div>
    </section>
    <aside><h2>Wyniki</h2><ol id="players" class="board"></ol></aside>
    <dialog id="dlg"><div class="qr">${qrSvg()}</div><p>Kod gry: <b class="code">${S.code}</b></p><button class="btn" id="close">Zamknij</button></dialog></main>`;
}

const MEDALS = ['🥇', '🥈', '🥉'];
function end() {
  const r = ranking();
  return `${lights()}<main class="card end"><h1>${r.filter((p) => p.place === 1).length > 1 ? 'Mamy remis!' : r[0] ? `Wygrywa ${esc(r[0].name)}!` : 'Koniec gry'}</h1>
    <ol class="final">${r.map((p) => `<li class="p${p.place}"><b>${MEDALS[p.place - 1] || p.place + '.'}</b><span>${esc(p.name)}<small>${p.right} z ${S.order.length} dobrych odpowiedzi</small></span><strong>${p.score} pkt</strong></li>`).join('')}</ol>
    <div class="actions"><button class="btn gold big" id="again">Zagraj jeszcze raz</button><button class="btn ghost" id="quit">Zakończ i zamknij pokój</button></div>${credit}</main>`;
}

function updatePlayers() {
  const el = $('#players'), r = ranking();
  if (S.screen === 'lobby') {
    $('#num').textContent = r.length;
    $('#start').disabled = !r.length;
    el.innerHTML = Object.entries(S.players).map(([pid, p]) => `<li class="${online(pid) ? '' : 'away'}">${esc(p.name)}<button data-kick="${esc(pid)}" aria-label="Usuń gracza ${esc(p.name)}">×</button></li>`).join('')
      || '<li class="empty">Czekamy na pierwszego gracza…</li>';
  } else if (inGame()) {
    el.innerHTML = r.map((p) => `<li class="${online(p.pid) ? '' : 'away'}"><b>${p.place}.</b><span>${esc(p.name)}</span>${S.screen === 'reveal' ? `<i>${p.delta ? '+' + p.delta : '–'}</i>` : S.answers[p.pid] ? '<i title="Odpowiedź oddana">✓</i>' : ''}<strong>${p.score}</strong></li>`).join('');
    const c = $('#count');
    if (c) c.textContent = `Odpowiedzi: ${Object.keys(S.answers).length} z ${r.length}`;
  }
}

function bind() {
  const on = (sel, ev, fn) => { const e = $(sel); if (e) e[ev] = fn; };
  const cfg = (change) => { Object.assign(S.cfg, change); save(); render(); };
  const int = (e, lo, hi) => Math.min(hi, Math.max(lo, Math.round(+e.target.value) || lo));
  document.querySelectorAll('[name=mode]').forEach((r) => { r.onchange = () => cfg({ mode: r.value }); });
  // bez przerysowania strony, żeby pierwsze kliknięcie „Dalej” po wpisaniu liczby nie przepadło
  const number = (sel, key, lo, hi) => {
    on(sel, 'oninput', (e) => { S.cfg[key] = int(e, lo, hi); save(); if (key === 'count') $('#toLobby').textContent = nextLabel(S.cfg.count); });
    on(sel, 'onchange', (e) => { e.target.value = S.cfg[key]; });
  };
  number('#count[type=number]', 'count', 1, QUESTIONS.length);
  number('#time', 'time', 5, 120);
  on('#auto', 'onchange', (e) => { S.cfg.auto = e.target.checked; save(); });
  const list = () => { $('#list').innerHTML = pickerList(); };
  on('#search', 'oninput', (e) => { filter.text = e.target.value; list(); });
  on('#cat', 'onchange', (e) => { filter.cat = e.target.value; list(); });
  on('#showAns', 'onchange', (e) => { filter.answers = e.target.checked; list(); });
  on('#list', 'onchange', (e) => {
    const set = new Set(S.cfg.picked);
    set[e.target.checked ? 'add' : 'delete'](e.target.value);
    S.cfg.picked = [...set];
    save();
    const n = S.cfg.picked.length;
    $('#toLobby').disabled = !n;
    $('#toLobby').textContent = n ? nextLabel(n) : 'Zaznacz co najmniej jedno pytanie';
  });
  on('#resetUsed', 'onclick', () => { localStorage.removeItem('husk-used'); render(); });
  on('#toLobby', 'onclick', () => setScreen('lobby'));
  on('#back', 'onclick', () => setScreen('setup'));
  on('#start', 'onclick', startGame);
  on('#stop', 'onclick', () => { if (S.screen === 'question') reveal(); });
  on('#next', 'onclick', nextQuestion);
  on('#showQr', 'onclick', () => $('#dlg').showModal());
  on('#close', 'onclick', () => $('#dlg').close());
  on('#again', 'onclick', () => { S.order = []; S.qi = -1; for (const p of Object.values(S.players)) Object.assign(p, { score: 0, delta: 0, right: 0 }); setScreen('setup'); });
  on('#quit', 'onclick', () => { localStorage.removeItem('husk-game'); const u = new URL(location.href); u.searchParams.delete('host'); location.href = u.href; });
  on('#full', 'onclick', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()));
  if (S.screen === 'lobby') on('#players', 'onclick', (e) => {
    const pid = e.target.dataset.kick;
    if (!pid) return;
    delete S.players[pid];
    S.kicked.push(pid);
    save(); updatePlayers(); broadcast();
  });
  const full = $('#full');
  if (full && !document.fullscreenEnabled) full.remove();
}

export async function startHost() {
  startedAt = Date.now();
  S = store('husk-game') || fresh(); // po odświeżeniu strony gra toczy się dalej
  for (const pid of Object.keys(S.players)) seen[pid] = Date.now();
  if (S.screen === 'question') S.deadline = Math.max(S.deadline, Date.now() + 5000);
  render();
  keepAwake();
  room = await openRoom(S.code, 'host', onMessage, (n) => { net = n; if (n) broadcast(); });
  setInterval(tick, 150);
  setInterval(() => { sendState(); updatePlayers(); }, 2000);
}
