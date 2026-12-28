// Ekran na telewizor: tylko pokazuje grę, niczego nie wysyła i nie zdradza odpowiedzi przed czasem.
import { jezyk, przeloz, t } from './i18n.js';
import { rank, rankEvening } from './logic.js';
import { ILE } from './czytelnia.js';
import { czytajGre, przyciski, uwagaGlosu, wlaczCzytanie } from './czytaj.js';
import { openRoom } from './net.js';
import { $, app, closedText, credit, esc, eveningTable, eveningTitle, finalTable, goHome, joinUrl, keepAwake, lights, optionList, qrSvg, setLights, toggleFull } from './ui.js';

const ROWS = 12; // tyle wierszy widać na telewizorze bez przewijania
let code, state = null, net = 0, view = '';
let deadline = 0, nextAt = 0, heardAt = 0, opened = 0, endsAt = Infinity, room;

export async function startTv(c) {
  code = c;
  opened = Date.now();
  document.body.classList.add('tv');
  keepAwake();
  wlaczCzytanie(draw);
  draw();
  setInterval(tick, 200);
  room = await openRoom(code, 'player', onState, (n) => { net = n; draw(); });
}

function onState(s) {
  if (typeof s?.seq !== 'number' || (state && s.seq <= state.seq)) return; // duplikat z innego brokera
  if (state?.phase === 'closed') return;
  if (s.phase === 'closed') { close(s.why); return; }
  if (Number.isFinite(s.ttl)) endsAt = Date.now() + s.ttl;
  const isNew = !state || state.gid !== s.gid || state.qi !== s.qi || state.phase !== s.phase;
  if (s.phase === 'question' && (isNew || Math.abs(Date.now() + s.left - deadline) > 1500)) deadline = Date.now() + s.left;
  if (Number.isFinite(s.next) && (isNew || s.paused !== state.paused || Math.abs(Date.now() + s.next - nextAt) > 1500)) nextAt = Date.now() + s.next;
  heardAt = Date.now();
  state = s = przeloz(s);
  draw();
  czytajGre(s);
}

function close(why) {
  state = { seq: Infinity, phase: 'closed', why };
  room?.close();
  draw();
  czytajGre(state);
}

const seconds = (until) => Math.max(0, Math.ceil((until - Date.now()) / 1000));
const players = () => state.players.map(([pid, name, score, delta, choice, right, wins, total]) => ({ pid, name, score, delta, choice, right, wins: wins || 0, total: total || 0 }));
const more = (rows) => (rows.length > ROWS ? `<p class="hint">${t`…i jeszcze ${rows.length - ROWS}`}</p>` : '');
const codeLine = () => `${t`Kod gry:`} <b class="code">${code}</b>`;

function message() {
  const waiting = Date.now() - opened > 12000;
  return `<main class="wait"><div class="icon" aria-hidden="true">${waiting ? '📡' : '🔔'}</div><h1>${!waiting ? t`Łączymy…` : net ? t`Nie słychać gry` : t`Brak połączenia`}</h1>
    <p>${codeLine()}</p><p>${!waiting ? t`To potrwa chwilkę.` : net ? t`Sprawdź kod i czy gra jest otwarta na telefonie, na którym ją założono.` : t`Sprawdź internet w telewizorze.`}</p>
    ${waiting ? `<button class="btn gold big" id="other">${t`Wpisz inny kod`}</button>` : ''}</main>`;
}

function lobby() {
  const all = players();
  return `<main class="lobby"><section class="invite"><h1>${t`Dołącz do gry!`}</h1><div class="qr" id="qr">${qrSvg(joinUrl(code))}</div>
      <p>${t`Zeskanuj aparatem telefonu.`}<br>${codeLine()}</p></section>
    <section class="crowd"><h2>${t`Gracze:`} ${all.length}</h2><ul class="chips ${all.length > 8 ? 'many' : ''}">${all.slice(0, 24).map((p) => `<li>${esc(p.name)}</li>`).join('') || `<li class="empty">${t`Czekamy na pierwszego gracza…`}</li>`}${all.length > 24 ? `<li class="empty">${t`…i jeszcze ${all.length - 24}`}</li>` : ''}</ul>
      <button class="btn ghost" id="full">${t`Pełny ekran`}</button>${przyciski(false)}${uwagaGlosu()}${credit}</section></main>`;
}

/** Gra stoi, bo ktoś wraca: na telewizorze jest wtedy duży kod do zeskanowania. */
const paused = () => `<main class="lobby"><section class="invite"><h1>⏸️ ${t`Pauza`}</h1><div class="qr">${qrSvg(joinUrl(code))}</div></section>
  <section class="crowd"><h2>${t`Ktoś wypadł z gry?`}</h2><p class="back">${t`Zeskanuj kod i wpisz to samo imię. Punkty zostają.`}</p><p class="back">${codeLine()}</p></section></main>`;

function game() {
  if (state.paused && (state.qr || state.phase !== 'reveal')) return paused();
  const s = state, all = players(), rows = rank(all), shown = s.phase === 'reveal';
  const answered = all.filter((p) => p.choice !== null).length;
  const status = s.phase === 'question' ? t`Odpowiedzi: ${answered} z ${all.length}` : !shown ? '' : s.paused ? '⏸️ ' + t`Pauza` : '<span id="left"></span>';
  return `<main class="game ${s.phase}">
    <header><span class="nr">${t`Pytanie ${s.qi + 1} z ${s.qn}`}</span><span class="cat">${esc(s.cat || '')}</span><span class="tools">${przyciski()} ${codeLine()}</span></header>
    <section class="stage">
      <div class="ask"><h1 class="${s.question.length > 85 ? 'long' : ''}">${esc(s.question)}</h1>${s.phase === 'question' ? '<div class="clock" id="clock" role="timer"></div>' : ''}</div>
      ${s.phase === 'read' ? `<p class="soon">${t`Przygotujcie telefony…`}</p>` : optionList(s.options, shown ? s.correct : null, all.map((p) => p.choice))}
      ${shown ? `<p class="note">${esc(s.note)}</p>` : ''}
      <p class="hint" role="status">${status}</p>${uwagaGlosu()}
    </section>
    <aside><h2>${t`Wyniki`}</h2><ol class="board">${rows.slice(0, ROWS).map((p) => `<li><b>${p.place}.</b><span>${esc(p.name)}</span>${shown ? `<i>${p.delta ? '+' + p.delta : '–'}</i>` : p.choice !== null ? `<i title="${t`Odpowiedź oddana`}">✓</i>` : ''}<strong>${p.score}</strong></li>`).join('')}</ol>${more(rows)}</aside></main>`;
}

const column = (title, table, rows) => `<section style="--n:${Math.max(5, Math.min(ROWS, rows.length))}">${title ? `<h2>${title}</h2>` : ''}${table}${more(rows)}</section>`;

function end() {
  const rows = rank(players()), evening = rankEvening(players());
  const title = rows.length < 2 ? t`Koniec gry` : rows.filter((p) => p.place === 1).length > 1 ? t`Mamy remis!` : t`Wygrywa ${esc(rows[0].name)}!`;
  const both = state.games > 1;
  return `<main class="card end"><h1>${title}</h1><div class="cols">
    ${column(both ? t`Ta gra` : '', finalTable(rows.slice(0, ROWS), state.qn), rows)}
    ${both ? column(t`Klasyfikacja wieczoru (gry: ${state.games})`, eveningTable(evening.slice(0, ROWS)), evening) : ''}</div>
    <p class="hint">${t`Chcesz dołączyć do następnej gry?`} ${codeLine()}</p>${ILE && jezyk === 'pl' ? `<p class="hint">📖 ${t`Więcej o dzisiejszych pytaniach: Świąteczna Czytelnia na stronie quizu.`}</p>` : ''}</main>`;
}

function final() {
  const rows = rankEvening(players());
  if (!state.games) return `<main class="wait"><div class="icon" aria-hidden="true">🎄</div><h1>${t`Dziękujemy za grę!`}</h1><p>${t`Wesołych Świąt!`}</p>${credit}</main>`;
  return `<main class="card end evening-end"><h1>🎄 ${eveningTitle(rows)}</h1><p class="hint">${t`Rozegrane gry: ${state.games}. Dziękujemy za wspólną zabawę!`}</p>
    <div class="cols">${column('', eveningTable(rows.slice(0, ROWS)), rows)}</div>${credit}</main>`;
}

function body() {
  if (!state) return message();
  if (state.phase === 'closed') return `<main class="wait"><div class="icon" aria-hidden="true">👋</div><h1>${t`Gra zamknięta`}</h1><p>${closedText(state.why)}</p><button class="btn gold big" id="other">${t`Wpisz inny kod`}</button></main>`;
  const screen = { lobby, read: game, question: game, reveal: game, end, final }[state.phase];
  const lost = Date.now() - heardAt > 8000
    ? `<p class="lost" role="alert">${t`Czekamy na telefon, na którym założono grę…`} <button class="link" id="other">${t`Wpisz inny kod`}</button></p>` : '';
  return (screen ? screen() : message()) + lost;
}

function draw() {
  if (state && state.phase !== 'closed' && Date.now() >= endsAt) { close('24h'); return; }
  const html = body();
  if (html !== view) {
    view = html;
    document.body.dataset.screen = state?.phase || 'tv';
    app.innerHTML = lights() + html;
    const full = $('#full'), other = $('#other');
    if (full) { full.hidden = !document.documentElement.requestFullscreen; full.onclick = toggleFull; }
    if (other) other.onclick = goHome;
  }
  const clock = $('#clock'), left = $('#left');
  if (clock) clock.textContent = Math.min(seconds(deadline), state.total / 1000);
  if (left) left.textContent = Number.isFinite(state.next) ? (state.qi + 1 < state.qn ? t`Następne pytanie za ${seconds(nextAt)} s` : t`Wyniki za ${seconds(nextAt)} s`) : '';
  if (state?.phase === 'question' && !state.paused) setLights(Math.max(0, deadline - Date.now()) / state.total);
}
const tick = draw;
