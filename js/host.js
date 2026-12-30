import { ile, przeloz, przelozPytanie, t, tr, wyborJezyka } from './i18n.js';
import { QUESTIONS } from './questions.js';
import { czasCzytania, makeCode, pickQuestions, points, prepare, rank, rankEvening, timeLeft, uniqueName } from './logic.js';
import { doPoczytania, wczytajMape, wynikiPytan } from './czytelnia.js';
import { czytajGre, przyciski, tekstOdpowiedzi, tekstPytania, tekstWyniku, uwagaGlosu, wlaczCzytanie } from './czytaj.js';
import { openRoom } from './net.js';
import { localPlayer } from './player.js';
import { markUsed, used } from './zagrane.js';
import { $, app, closedText, credit, esc, eveningTable, eveningTitle, finalTable, goHome, guardExit, joinUrl, keepAwake, lights, optionList, qrSvg, setLights, store, toggleFull } from './ui.js';

const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));
const READ_MS = 4000;      // sam tekst pytania, zanim odsłonią się odpowiedzi
const GRACE_MS = 1200;     // zapas na odpowiedzi wysłane w ostatniej chwili
const AUTO_MS = 10000;    // czas na przeczytanie odpowiedzi i ciekawostki
const OFFLINE_MS = 20000; // tyle ciszy, zanim przestaniemy czekać na odpowiedź gracza
const MAX_PLAYERS = 60;

const fresh = () => ({
  createdAt: Date.now(), code: makeCode(), hostPid: '', games: 0, screen: 'setup', players: {}, kicked: [], seq: 0,
  cfg: { play: false, hostName: '', count: 15, time: 20, mode: 'random', picked: [], auto: false, slow: false },
  order: [], qi: -1, answers: {}, readUntil: 0, deadline: 0, nextAt: 0, pausedAt: null, pausedByQr: false, gid: '',
});

let S, room, net = 0, startedAt, lastTick = 0;
let view = null; // ekran gracza, gdy mistrz też gra
const seen = {}; // pid -> czas ostatniego sygnału
const filter = { text: '', cat: '', answers: false };

let closed = false;
const save = () => closed || store('husk-game', S);
const clock = () => S.pausedAt ?? Date.now(); // w czasie pauzy zegar gry stoi
const AWAY_MS = 10000; // tyle ciszy, zanim pokażemy, że ktoś wyszedł
const current = () => S.order[S.qi];
const totalMs = () => S.cfg.time * 1000;
const online = (pid) => (S.cfg.play && pid === S.hostPid) || Date.now() - (seen[pid] || 0) < OFFLINE_MS;
const ranking = () => rank(Object.entries(S.players).map(([pid, p]) => ({ pid, ...p })));
const inGame = () => ['read', 'question', 'reveal'].includes(S.screen);
const evening = () => rankEvening(Object.entries(S.players).map(([pid, p]) => ({ pid, name: p.name, wins: p.wins || 0, total: p.total || 0 })));
const isAuto = () => S.cfg.play || S.cfg.auto; // grający mistrz nie musi niczego przełączać
const asPlayer = () => S.cfg.play && (inGame() || ['end', 'final'].includes(S.screen));

// ---------- sieć ----------
let sendTimer = 0;
function broadcast() {
  clearTimeout(sendTimer);
  sendTimer = setTimeout(sendState, 60);
}
function sendState() {
  if (closed) return;
  const state = payload();
  if (asPlayer()) view?.show(state);
  room?.send(state);
}
function payload() {
  S.seq = Math.max(Date.now(), S.seq + 1);
  const q = current();
  const playing = inGame();
  return {
    seq: S.seq, gid: S.gid, phase: S.screen === 'setup' ? 'lobby' : S.screen, kicked: S.kicked,
    qi: S.qi, qn: S.order.length, total: totalMs(), slow: !!S.cfg.slow,
    left: S.screen === 'question' ? Math.max(0, S.deadline - clock()) : 0,
    cat: playing ? BY_ID.get(q.id).cat : null,
    question: playing ? BY_ID.get(q.id).q : null,
    // treść odpowiedzi dopiero w fazie pytania, a poprawna – dopiero po jej zakończeniu
    options: playing && S.screen !== 'read' ? q.options : null,
    correct: S.screen === 'reveal' ? q.correct : null,
    note: S.screen === 'reveal' ? BY_ID.get(q.id).note : null,
    next: S.screen === 'reveal' && isAuto() ? Math.max(0, S.nextAt - clock()) : null,
    paused: inGame() && S.pausedAt !== null, qr: S.pausedByQr,
    games: S.games || 0, ttl: timeLeft(S), kto: pytany && Date.now() - pytany.at < 2000 ? pytany.pid : null,
    players: Object.entries(S.players).map(([pid, p]) => [pid, p.name, p.score, p.delta, S.answers[pid] ? S.answers[pid].c : null, p.right, p.wins || 0, p.total || 0]),
  };
}

/**
 * Gracz wrócił z innej przeglądarki (np. otwartej przez aparat) i podał to samo imię: oddajemy mu jego punkty.
 * Najpierw chwilę słuchamy, czy poprzedni telefon na pewno zamilkł, bo to może być druga osoba o tym imieniu.
 */
const asking = {}; // pid -> od kiedy prosi o dołączenie
let pytany = null; // gracz, którego prosimy w stanie gry, żeby się odezwał
function findTwin(m) {
  const name = uniqueName(m.name, []).toLowerCase();
  const twin = Object.keys(S.players).find((pid) => S.players[pid].name.toLowerCase() === name);
  if (!twin || twin === S.hostPid) return null;
  const since = asking[m.pid] ??= Date.now();
  if ((seen[twin] || 0) > since) return null;
  if (Date.now() - since >= 7000) return twin;
  pytany = { pid: twin, at: Date.now() }; // sam nasłuch to za mało: przy słabym łączu dwa kolejne sygnały potrafią zginąć
  broadcast();
  return 'wait';
}
function takeOver(from, to) {
  S.players[to] = S.players[from];
  delete S.players[from];
  if (S.answers[from]) { S.answers[to] = S.answers[from]; delete S.answers[from]; }
}

/** Zamyka grę wszystkim i zapomina ją na tym telefonie. */
function closeGame(why = 'host') {
  if (closed) return;
  const bye = { ...payload(), phase: 'closed', why };
  closed = true;
  localStorage.removeItem('husk-game');
  $('#dlg')?.close();
  let left = 8; // kilka razy, bo pojedyncza wiadomość może zginąć
  const say = () => {
    if (net) { room.send({ ...bye, seq: Math.max(Date.now(), bye.seq + 9 - left) }); left--; }
    if (left) setTimeout(say, 400); else room.close();
  };
  if (room) say();
  document.body.dataset.screen = 'closed';
  app.innerHTML = `${lights()}<main class="card home"><h1>${t`Gra zamknięta`}</h1><p>${why === '24h' ? closedText(why) : t`Gracze i telewizor zobaczą tę informację u siebie.`}</p>
    <button class="btn gold big" id="new">${t`Załóż nową grę`}</button><button class="btn ghost big" id="home">${t`Strona główna`}</button>${credit}</main>`;
  $('#new').onclick = () => location.reload();
  $('#home').onclick = goHome;
}

function onMessage(m) {
  if (closed) return;
  if (!/^[0-9a-f]{24}$/.test(m?.pid) || S.kicked.includes(m.pid)) return;
  const wasOnline = online(m.pid);
  let changed = false;
  if (!Object.hasOwn(S.players, m.pid)) {
    const twin = findTwin(m);
    if (twin === 'wait') return;
    if (twin) takeOver(twin, m.pid);
    else if (Object.keys(S.players).length >= MAX_PLAYERS) return;
    else S.players[m.pid] = { name: uniqueName(m.name, Object.values(S.players).map((p) => p.name)), score: 0, delta: 0, right: 0 };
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
  const order = pickQuestions(QUESTIONS, { ...S.cfg, mode: S.cfg.play ? 'random' : S.cfg.mode }, used()).map((q) => prepare(q));
  if (!order.length || !Object.keys(S.players).length) return;
  Object.assign(S, { order, qi: -1, gid: makeCode(8) });
  for (const p of Object.values(S.players)) Object.assign(p, { score: 0, delta: 0, right: 0 });
  nextQuestion();
}

/** Bieżące pytanie w kształcie, w jakim jest czytane na głos. */
const spoken = () => ({ ...current(), qi: S.qi, qn: S.order.length, question: BY_ID.get(current().id).q, note: BY_ID.get(current().id).note });
/** W grze z czytaniem: tyle czasu dajemy na odczytanie tekstu. */
const slowMs = (text) => (S.cfg.slow ? czasCzytania(text()) : 0);

function nextQuestion() {
  if (S.qi + 1 >= S.order.length) { finishGame(); return; }
  S.qi++;
  markUsed(current().id);
  S.answers = {};
  for (const p of Object.values(S.players)) p.delta = 0;
  S.readUntil = Date.now() + Math.max(READ_MS, slowMs(() => tekstPytania(spoken())));
  S.pausedAt = null;
  setScreen('read');
}

function finishGame() {
  S.answers = {};
  const together = ranking().length > 1; // samotna gra nie liczy się do klasyfikacji wieczoru
  if (together) S.games = (S.games || 0) + 1;
  if (together) for (const r of ranking()) {
    const p = S.players[r.pid];
    p.total = (p.total || 0) + p.score;
    p.wins = (p.wins || 0) + (r.place === 1 && p.score > 0 ? 1 : 0);
  }
  setScreen('end');
}

function togglePause() {
  if (S.pausedAt === null) pause(); else resume();
}
/** Zatrzymuje grę na dowolnym etapie; byQr = na czas pokazywania kodu, żeby ktoś mógł wrócić. */
function pause(byQr = false) {
  if (!inGame() || S.pausedAt !== null) return;
  S.pausedAt = Date.now();
  S.pausedByQr = byQr;
  setScreen(S.screen);
}
function resume() {
  if (!inGame() || S.pausedAt === null) return;
  const now = Date.now(), stood = now - S.pausedAt;
  S.readUntil += stood;
  // kto wrócił w trakcie pytania, dostaje czas, żeby je przeczytać
  S.deadline = Math.max(S.deadline + stood, S.pausedByQr ? now + Math.min(10000, totalMs()) : 0);
  S.nextAt = Math.max(S.nextAt + stood, now + 1000);
  S.pausedAt = null;
  S.pausedByQr = false;
  setScreen(S.screen);
}

function reveal() {
  const q = current();
  for (const [pid, a] of Object.entries(S.answers)) {
    const p = S.players[pid];
    if (!p || a.c !== q.correct) continue;
    p.delta = points(a.ms, totalMs(), S.cfg.slow);
    p.score += p.delta;
    p.right++;
  }
  S.nextAt = Date.now() + Math.max(AUTO_MS, slowMs(() => tekstWyniku(spoken()) + ' '.repeat(60)));
  S.pausedAt = null;
  setScreen('reveal');
}

function wakeUp() {
  if (S.pausedAt !== null) return;
  if (S.screen === 'question') S.deadline = Math.max(S.deadline, Date.now() + 5000);
  if (S.screen === 'reveal') S.nextAt = Math.max(S.nextAt || 0, Date.now() + 5000);
}

function tick() {
  if (closed) return;
  const now = Date.now();
  if (!timeLeft(S, now)) { closeGame('24h'); return; }
  // telefon mistrza był uśpiony: dajemy chwilę na odebranie odpowiedzi, które w tym czasie czekały
  if (lastTick && now - lastTick > 3000) wakeUp();
  lastTick = now;
  if (inGame() && S.pausedAt !== null) {
    // stoimy; czekamy na wznowienie
  } else if (S.screen === 'read' && now >= S.readUntil) {
    S.deadline = now + slowMs(() => tekstOdpowiedzi(current().options)) + totalMs();
    setScreen('question');
  } else if (S.screen === 'question') {
    const left = Math.max(0, S.deadline - now);
    setLights(left / totalMs());
    const el = $('#clock');
    if (el) el.textContent = Math.min(Math.ceil(left / 1000), S.cfg.time);
    const active = Object.keys(S.players).filter(online);
    const everyone = active.length > 0 && active.every((pid) => S.answers[pid]);
    if (everyone || now > S.deadline + GRACE_MS) reveal();
  } else if (S.screen === 'reveal' && isAuto()) {
    const el = $('#autoLeft');
    if (el) el.textContent = t`Dalej za ${Math.max(0, Math.ceil((S.nextAt - now) / 1000))} s`;
    if (now > S.nextAt) nextQuestion();
  }
  $('#net')?.classList.toggle('show', !net && now - startedAt > 9000);
}

// ---------- widoki ----------
function render() {
  if (asPlayer()) { // mistrz gra: ten sam ekran co u graczy
    document.body.dataset.screen = 'play';
    view?.show(payload());
    return;
  }
  view?.reset();
  document.body.dataset.screen = S.screen;
  app.innerHTML = { setup, lobby, read: game, question: game, reveal: game, end, final }[S.screen]();
  bind();
  if (S.screen !== 'setup') czytajGre(przeloz(payload()));
  updatePlayers();
  setLights(S.screen === 'question' ? Math.max(0, S.deadline - clock()) / totalMs() : 1);
}

const netWarning = `<p id="net" class="warn" role="alert">${t`Brak połączenia z siecią gry. Sprawdź internet – jeśli Wi-Fi blokuje połączenie, przełącz się na dane komórkowe.`}</p>`;

const nextLabel = (n) => t`Dalej: zaproś graczy (${ile(n, 'pytania')})`;

function poolHint() {
  const played = used().filter((id) => BY_ID.has(id)).length, left = QUESTIONS.length - played;
  if (!played) return `<p class="hint">${t`W puli jest ${QUESTIONS.length} pytań. Przy losowaniu nie powtórzą się także w kolejnych grach.`}</p>`;
  return `<p class="hint">${t`Zostało ${left} z ${QUESTIONS.length} pytań, których jeszcze nie było. Losowane są najpierw one.`} <button class="link" id="resetUsed">${t`Przywróć całą pulę`}</button></p>`;
}

const radio = (name, value, label, on) => `<label><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
const planned = () => (S.cfg.play || S.cfg.mode === 'random' ? S.cfg.count : S.cfg.picked.length);

const killLink = `<button class="link kill" data-kill>${t`Zamknij grę`}</button>`;

function setup() {
  const c = S.cfg, n = planned(), random = c.play || c.mode === 'random';
  return `${lights()}<main class="card setup">
    ${wyborJezyka()}<h1>${t`Przygotuj quiz`}</h1>${netWarning}
    <fieldset><legend>${t`Czy grasz razem z innymi?`}</legend><div class="seg">
      ${radio('play', '1', t`Gram z wami`, c.play)}${radio('play', '', t`Tylko prowadzę`, !c.play)}
    </div></fieldset>
    ${c.play ? `<label class="field">${t`Twoje imię`} <input id="hostName" class="wide" maxlength="16" autocomplete="off" value="${esc(c.hostName)}"></label>
    <p class="hint" id="nameErr" role="alert"></p>
    <p class="hint">${t`Pytania są losowane i przełączają się same. Nie udostępniaj na telewizorze ekranu telefonu, bo wszyscy zobaczą Twoje odpowiedzi. Telewizor podłączysz w następnym kroku.`}</p>`
    : `<fieldset><legend>${t`Skąd wziąć pytania?`}</legend><div class="seg">
      ${radio('mode', 'random', t`Losowo`, random)}${radio('mode', 'manual', t`Wybieram sam(a)`, !random)}
    </div></fieldset>`}
    ${random ? `<label class="field">${t`Liczba pytań`} <input id="count" type="number" inputmode="numeric" min="1" max="${QUESTIONS.length}" value="${n}"></label>` : ''}
    <label class="field">${t`Czas na odpowiedź (sekundy)`} <input id="time" type="number" inputmode="numeric" min="5" max="120" value="${c.time}"></label>
    ${c.play ? '' : `<label class="check"><input id="auto" type="checkbox" ${c.auto ? 'checked' : ''}> ${t`Przechodź do następnego pytania automatycznie`}</label>`}
    <label class="check"><input id="slow" type="checkbox" ${c.slow ? 'checked' : ''}> <span>${t`Gra z czytaniem na głos`}<small>${t`Czas rusza dopiero po odczytaniu pytania, a za szybkość nie ma dodatkowych punktów.`}</small></span></label>
    ${poolHint()}
    ${random ? '' : picker()}
    <div class="sticky"><button class="btn gold big" id="toLobby" ${n ? '' : 'disabled'}>${n ? nextLabel(n) : t`Zaznacz co najmniej jedno pytanie`}</button></div>
    ${S.gid || Object.keys(S.players).length ? `<p class="killrow">${killLink}</p>` : ''}
    ${credit}</main>`;
}

/** Wpisuje mistrza na listę graczy albo go z niej zdejmuje. */
function seatHost() {
  const c = S.cfg;
  if (!c.play) { delete S.players[S.hostPid]; return true; }
  c.hostName = c.hostName.trim();
  if (!c.hostName) {
    $('#nameErr').textContent = t`Wpisz swoje imię, żeby dołączyć do gry.`;
    $('#hostName').focus();
    return false;
  }
  const others = Object.entries(S.players).filter(([pid]) => pid !== S.hostPid).map(([, p]) => p.name);
  const name = uniqueName(c.hostName, others);
  S.players[S.hostPid] = { score: 0, delta: 0, right: 0, ...S.players[S.hostPid], name };
  store('husk-name', c.hostName);
  return true;
}

function picker() {
  const cats = [...new Set(QUESTIONS.map((q) => q.cat))];
  return `<section class="picker"><div class="row">
      <input id="search" type="search" placeholder="${t`Szukaj w pytaniach`}" aria-label="${t`Szukaj w pytaniach`}" value="${esc(filter.text)}">
      <select id="cat" aria-label="Kategoria"><option value="">${t`Wszystkie kategorie`}</option>${cats.map((c) => `<option value="${esc(c)}" ${c === filter.cat ? 'selected' : ''}>${esc(tr(c))}</option>`).join('')}</select>
    </div>
    <label class="check"><input id="showAns" type="checkbox" ${filter.answers ? 'checked' : ''}> ${t`Pokaż poprawne odpowiedzi`}</label>
    <div id="list" class="list">${pickerList()}</div></section>`;
}
function pickerList() {
  const picked = new Set(S.cfg.picked), szukane = filter.text.toLowerCase();
  return QUESTIONS.filter((q) => !filter.cat || q.cat === filter.cat).map(przelozPytanie).filter((q) => q.q.toLowerCase().includes(szukane)).map((q) => `<label><input type="checkbox" value="${q.id}" ${picked.has(q.id) ? 'checked' : ''}>
      <span>${esc(q.q)}${filter.answers ? `<em>${esc(q.options[q.correct])}</em>` : ''}<small>${esc(q.cat)} · ${q.type === 'tf' ? t`prawda/fałsz` : 'ABCD'} · ${[t`łatwe`, t`średnie`, t`trudne`][q.level - 1]}</small></span></label>`).join('') || `<p class="hint">${t`Nic nie pasuje do wyszukiwania.`}</p>`;
}

function lobby() {
  return `${lights()}<main class="lobby">
    <section class="invite"><h1>${t`Dołącz do gry!`}</h1>
      <div class="qr" id="qr">${qrSvg(joinUrl(S.code))}</div>
      <p>${t`Zeskanuj aparatem telefonu.`}<br>${t`Kod gry:`} <b class="code">${S.code}</b></p></section>
    <section class="crowd">${netWarning}<h2>${t`Gracze:`} <span id="num">0</span></h2><ul id="players" class="chips"></ul>
      <div class="actions"><button class="btn gold big" id="start">${t`Start!`}</button>
      <button class="btn ghost" id="back">${t`Ustawienia`}</button><button class="btn ghost" id="full">${t`Pełny ekran`}</button></div>${S.cfg.play ? '' : `<p class="hint">${przyciski(false)}</p>${uwagaGlosu()}`}${killLink}
      <p class="hint tvhint">📺 ${t`Pytania i wyniki na telewizorze: otwórz tam <b>${esc(location.host + location.pathname.replace(/\/$/, ''))}</b>, kliknij „Quiz z rodziną i przyjaciółmi”, wpisz kod gry i wybierz „Ekran na TV”.`}</p>${credit}</section></main>`;
}

function game() {
  const g = current(), q = przelozPytanie(BY_ID.get(g.id)), shown = S.screen === 'reveal';
  const last = S.qi + 1 === S.order.length;
  return `${lights()}<main class="game ${S.screen}">
    <header><span>${t`Pytanie ${S.qi + 1} z ${S.order.length}`}</span><span class="cat">${esc(q.cat)}</span>
      <span class="tools"><button class="link" id="showQr">⏸️ ${t`Kod QR`}</button>${przyciski()}<button class="link" id="full">${t`Pełny ekran`}</button>${killLink}</span></header>
    <section class="stage">
      <div class="ask"><h1 class="${q.q.length > 85 ? 'long' : ''}">${esc(q.q)}</h1>${S.screen === 'question' ? `<div class="clock" id="clock" role="timer">${S.cfg.time}</div>` : ''}</div>
      ${S.screen === 'read' ? `<p class="soon">${t`Przygotujcie telefony…`}</p>` : optionList(przeloz({ question: BY_ID.get(g.id).q, options: g.options }).options, shown ? g.correct : null, Object.values(S.answers).map((a) => a.c))}
      ${shown ? `<p class="note">${esc(q.note)}</p>` : ''}
      ${uwagaGlosu()}<div class="actions">${netWarning}${shown ? `<button class="btn gold big" id="next">${last ? t`Pokaż wyniki` : t`Następne pytanie`}</button>${S.cfg.auto ? pauseControls() : ''}` : S.screen === 'question' ? `<span class="hint" id="count"></span><button class="btn ghost" id="stop">${t`Zakończ czas`}</button>` : ''}</div>
    </section>
    <aside><h2>${t`Wyniki`}</h2><ol id="players" class="board"></ol></aside>
  </main>`;
}

const pauseControls = () => `<button class="btn ghost" id="pause">${S.pausedAt === null ? t`Pauza` : t`Wznów`}</button>${S.pausedAt === null ? '<span class="hint" id="autoLeft"></span>' : `<span class="hint">⏸️ ${t`Pauza`}</span>`}`;

const endButtons = () => `<div class="actions"><button class="btn gold big" id="again">${t`Zagraj jeszcze raz`}</button><button class="btn ghost" id="settings">${t`Ustawienia`}</button><button class="btn ghost" id="showQr">${t`Kod QR`}</button><button class="btn ghost" id="finish">${t`Zakończ wieczór`}</button>${killLink}</div>`;
const finalButtons = () => `<div class="actions"><button class="btn gold big" id="resume">${t`Jednak gramy dalej`}</button><button class="btn ghost" id="quit">${t`Zamknij pokój`}</button></div>`;

/** Pasek sterowania pod ekranem gracza, gdy mistrz też gra. */
function hostBar() {
  const last = S.qi + 1 === S.order.length;
  const away = awayNames();
  const buttons = {
    reveal: () => `<div class="actions"><button class="btn gold" id="next">${last ? t`Pokaż wyniki` : t`Dalej`}</button><button class="btn ghost" id="pause">${S.pausedAt === null ? t`Pauza` : t`Wznów`}</button><button class="btn ghost" id="showQr">${t`Kod QR`}</button>${killLink}</div>`,
    end: endButtons, final: finalButtons,
  }[S.screen];
  return `<div class="bar">${netWarning}${inGame() && away.length ? `<p class="gone">${t`📵 Nie ma: ${away.map(esc).join(', ')}. Kliknij „Kod QR”, żeby poczekać.`}</p>` : ''}${buttons ? buttons() : ''}${inGame() && !buttons ? `<div class="actions"><button class="btn ghost" id="showQr">${t`Kod QR`}</button>${killLink}</div>` : ''}</div>`;
}

const awayNames = () => Object.entries(S.players).filter(([pid]) => pid !== S.hostPid && Date.now() - (seen[pid] || 0) > AWAY_MS).map(([, p]) => p.name);
const whoIsHere = () => {
  const away = awayNames();
  return away.length ? t`Jeszcze nie ma: ${away.join(', ')}` : t`Wszyscy są w grze`;
};

/** Kod QR dostępny zawsze. W trakcie gry zatrzymuje ją, dopóki okno jest otwarte. */
function openQr() {
  if ($('#dlg')) return;
  pause(true);
  const d = document.createElement('dialog');
  d.id = 'dlg';
  d.innerHTML = `<div class="qr">${qrSvg(joinUrl(S.code))}</div><p>${t`Kod gry:`} <b class="code">${S.code}</b></p>${inGame() ? `<p class="who" id="who">${esc(whoIsHere())}</p><p class="hint">${t`Gra stoi. Po powrocie trzeba wpisać to samo imię.`}</p>` : ''}
    <button class="btn">${inGame() && S.pausedByQr ? t`Gramy dalej` : t`Zamknij`}</button>`;
  d.onclose = () => { d.remove(); if (S.pausedByQr) resume(); };
  $('button', d).onclick = () => d.close();
  document.body.append(d);
  d.showModal();
}

/** Artykuły do pytań z całej gry, gdy mistrz tylko prowadzi. */
const reads = () => doPoczytania(wynikiPytan(S.order.map((q) => BY_ID.get(q.id).q)));

function end() {
  const r = ranking();
  return `${lights()}<main class="card end"><h1>${r.filter((p) => p.place === 1).length > 1 ? t`Mamy remis!` : r[0] ? t`Wygrywa ${esc(r[0].name)}!` : t`Koniec gry`}</h1>
    ${finalTable(r, S.order.length)}
    ${S.games > 1 ? `<h2>${t`Klasyfikacja wieczoru`}</h2><p class="hint">${t`Po ${S.games} grach: najpierw wygrane, potem suma punktów.`}</p>${eveningTable(evening())}` : ''}
    ${endButtons()}${reads()}${credit}</main>`;
}

function final() {
  if (!S.games) return `${lights()}<main class="card end"><h1>🎄 ${t`Dziękujemy za grę!`}</h1><p>${t`Wesołych Świąt!`}</p>${finalButtons()}${credit}</main>`;
  return `${lights()}<main class="card end"><h1>🎄 ${eveningTitle(evening())}</h1><p class="hint">${t`Rozegrane gry: ${S.games}. Dziękujemy za wspólną zabawę!`}</p>
    ${eveningTable(evening())}${finalButtons()}${reads()}${credit}</main>`;
}

function updatePlayers() {
  if (closed) return;
  const who = $('#who');
  if (who) who.textContent = whoIsHere();
  const el = $('#players'), r = ranking();
  if (S.screen === 'lobby') {
    $('#num').textContent = r.length;
    $('#start').disabled = !r.length;
    el.innerHTML = Object.entries(S.players).map(([pid, p]) => `<li class="${online(pid) ? '' : 'away'}">${esc(p.name)}${pid === S.hostPid ? `<i class="you">${t`(Ty)`}</i>` : `<button data-kick="${esc(pid)}" aria-label="${t`Usuń gracza ${esc(p.name)}`}">×</button>`}</li>`).join('')
      || `<li class="empty">${t`Czekamy na pierwszego gracza…`}</li>`;
  } else if (inGame() && el) {
    el.innerHTML = r.map((p) => `<li class="${online(p.pid) ? '' : 'away'}"><b>${p.place}.</b><span>${esc(p.name)}</span>${S.screen === 'reveal' ? `<i>${p.delta ? '+' + p.delta : '–'}</i>` : S.answers[p.pid] ? `<i title="${t`Odpowiedź oddana`}">✓</i>` : ''}<strong>${p.score}</strong></li>`).join('');
    const c = $('#count');
    if (c) c.textContent = t`Odpowiedzi: ${Object.keys(S.answers).length} z ${r.length}`;
  }
}

function bind() {
  const on = (sel, ev, fn) => { const e = $(sel); if (e) e[ev] = fn; };
  const cfg = (change) => { Object.assign(S.cfg, change); save(); render(); };
  const int = (e, lo, hi) => Math.min(hi, Math.max(lo, Math.round(+e.target.value) || lo));
  document.querySelectorAll('[name=play]').forEach((r) => { r.onchange = () => cfg({ play: !!r.value, hostName: S.cfg.hostName || store('husk-name') || '' }); });
  on('#hostName', 'oninput', (e) => { S.cfg.hostName = e.target.value; save(); $('#nameErr').textContent = ''; });
  document.querySelectorAll('[name=mode]').forEach((r) => { r.onchange = () => cfg({ mode: r.value }); });
  // bez przerysowania strony, żeby pierwsze kliknięcie „Dalej” po wpisaniu liczby nie przepadło
  const number = (sel, key, lo, hi) => {
    on(sel, 'oninput', (e) => { S.cfg[key] = int(e, lo, hi); save(); if (key === 'count') $('#toLobby').textContent = nextLabel(S.cfg.count); });
    on(sel, 'onchange', (e) => { e.target.value = S.cfg[key]; });
  };
  number('#count[type=number]', 'count', 1, QUESTIONS.length);
  number('#time', 'time', 5, 120);
  on('#slow', 'onchange', (e) => { S.cfg.slow = e.target.checked; save(); });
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
    $('#toLobby').textContent = n ? nextLabel(n) : t`Zaznacz co najmniej jedno pytanie`;
  });
  on('#resetUsed', 'onclick', () => { localStorage.removeItem('husk-used'); render(); });
  on('#toLobby', 'onclick', () => { if (seatHost()) setScreen('lobby'); });
  on('#back', 'onclick', () => setScreen('setup'));
  on('#start', 'onclick', startGame);
  on('#stop', 'onclick', () => { if (S.screen === 'question') reveal(); });
  on('#next', 'onclick', nextQuestion);
  on('#pause', 'onclick', togglePause);
  on('#showQr', 'onclick', openQr);
  on('#again', 'onclick', startGame);
  on('#finish', 'onclick', () => setScreen('final'));
  on('#resume', 'onclick', () => setScreen('end'));
  on('#settings', 'onclick', () => { S.order = []; S.qi = -1; for (const p of Object.values(S.players)) Object.assign(p, { score: 0, delta: 0, right: 0 }); setScreen('setup'); });
  on('#quit', 'onclick', () => closeGame());
  on('[data-kill]', 'onclick', () => {
    if (confirm(t`Zamknąć grę dla wszystkich? Nie będzie można do niej wrócić, a wyniki przepadną.`)) closeGame();
  });
  on('#full', 'onclick', toggleFull);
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
  S = store('husk-game'); // po odświeżeniu strony gra toczy się dalej
  if (!S || !timeLeft(S)) S = fresh();
  S.createdAt ||= Date.now(); // gra zapisana przez starszą wersję
  for (const pid of Object.keys(S.players)) seen[pid] = Date.now();
  S.pausedAt ??= null; // gra zapisana przez starszą wersję
  S.hostPid ||= Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  wakeUp();
  view = localPlayer(S.hostPid, S.cfg.hostName, onMessage, { html: hostBar, bind });
  wlaczCzytanie(() => { if (asPlayer()) view.redraw(); else if (!closed) render(); }, true);
  render();
  wczytajMape(() => { if (!asPlayer() && !closed && ['end', 'final'].includes(S.screen)) render(); });
  if (inGame() && S.pausedByQr) openQr(); // strona odświeżona przy otwartym kodzie
  keepAwake();
  guardExit(() => !closed && S.screen !== 'setup');
  room = await openRoom(S.code, 'host', onMessage, (n) => { net = n; if (n) broadcast(); });
  setInterval(tick, 150);
  setInterval(() => { sendState(); updatePlayers(); }, 2000);
}
