// „Sprawdź się”: jedna osoba, 15 losowych pytań po 20 sekund i wspólny ranking 10 najlepszych wyników
import { przelozPytanie, t, tr, wyborJezyka } from './i18n.js';
import { QUESTIONS } from './questions.js';
import { grade, LETTERS, miejsceWRankingu, pickQuestions, points, prepare, RANKING } from './logic.js';
import { doPoczytania, rozdzial, wczytajMape, zapamietaj, zapamietane } from './czytelnia.js';
import { czytajGre, komunikat, przyciski, uwagaGlosu, wlaczCzytanie } from './czytaj.js';
import { dodajWynik, polaczRanking, ranking, stanRankingu, wRankingu } from './ranking.js';
import { markUsed, used } from './zagrane.js';
import { $, app, credit, esc, finalTable, goHome, guardExit, keepAwake, lights, setLights, store } from './ui.js';

const CZAS_MS = RANKING.czas * 1000;
const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));
const KLUCZ = 'husk-sprawdz';

// Trwające podejście przetrwa odświeżenie strony (zegar idzie dalej). Pamięć karty, więc dwie karty sobie nie przeszkadzają.
let S = null;
const zapisz = () => { try { if (S) sessionStorage.setItem(KLUCZ, JSON.stringify(S)); else sessionStorage.removeItem(KLUCZ); } catch { /* tryb prywatny */ } };
function wczytaj() {
  try {
    const s = JSON.parse(sessionStorage.getItem(KLUCZ));
    return s && s.order.length === RANKING.pytan && s.order.every((q) => BY_ID.has(q.id)) ? s : null;
  } catch { return null; }
}

const suma = () => S.odp.reduce((a, o) => a + o.pkt, 0);
const dobre = () => S.odp.filter((o) => o.pkt > 0).length;
const wGrze = () => S?.faza === 'question' || S?.faza === 'reveal';

export function startSprawdz() {
  S = wczytaj();
  keepAwake();
  guardExit(wGrze);
  wczytajMape(rysuj);
  wlaczCzytanie(rysuj, true);
  polaczRanking(odswiezRanking);
  setInterval(tick, 150);
  rysuj();
}

function nowe() {
  S = {
    gid: Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''),
    order: pickQuestions(QUESTIONS, { mode: 'random', count: RANKING.pytan }, used()).map((q) => prepare(q)),
    qi: -1, faza: '', deadline: 0, od: 0, odp: [], wyslany: false,
  };
  dalej();
}
function dalej() {
  S.od = Date.now();
  if (S.qi + 1 >= S.order.length) S.faza = 'end';
  else {
    S.qi++;
    S.faza = 'question';
    S.deadline = S.od + CZAS_MS;
    markUsed(S.order[S.qi].id);
  }
  zapisz();
  rysuj();
  scrollTo(0, 0);
  $('.q')?.focus({ preventScroll: true });
}
/** c = numer odpowiedzi albo null, gdy minął czas. */
function odpowiedz(c) {
  if (S?.faza !== 'question') return;
  const now = Date.now(), q = S.order[S.qi];
  if (c !== null && now >= S.deadline) c = null;
  const dobrze = c === q.correct;
  S.odp.push({ c, pkt: dobrze ? points(CZAS_MS - (S.deadline - now), CZAS_MS, false, RANKING.pelne) : 0 });
  S.faza = 'reveal';
  S.od = now;
  if (c !== null) navigator.vibrate?.(30);
  zapamietaj(S.gid, BY_ID.get(q.id).q, !dobrze);
  zapisz();
  rysuj();
  scrollTo(0, 0);
  $('#dalej')?.focus({ preventScroll: true });
}

function tick() {
  if (S?.faza !== 'question') return;
  const left = S.deadline - Date.now();
  if (left <= 0) { odpowiedz(null); return; }
  setLights(left / CZAS_MS);
  const el = $('#zegar');
  if (el) el.textContent = t`Zostało ${Math.ceil(left / 1000)} s`;
}

/** Pytanie w języku urządzenia, z odpowiedziami w wylosowanej kolejności. */
const pytanie = () => {
  const q = S.order[S.qi], p = przelozPytanie({ ...BY_ID.get(q.id), options: q.options });
  return { q: p.q, options: p.options, note: p.note, correct: q.correct, po: BY_ID.get(q.id).q };
};

function ekran() {
  if (!S) return `<main class="card home">${wyborJezyka()}<h1>${t`Sprawdź się`}</h1>
    <p>${t`15 losowych pytań i 20 sekund na każde. Dobra odpowiedź w 2 sekundy to 1000 punktów, każda późniejsza daje ich trochę mniej.`}</p>
    <div id="cel"></div>
    <button class="btn gold big" id="start">${t`Start!`}</button>
    <section id="ranking"></section>
    <button class="btn ghost big" id="home">${t`Strona główna`}</button>${credit}</main>`;
  if (S.faza === 'end') {
    const { icon, title } = grade(dobre(), S.order.length);
    return `<main class="card end solo"><div class="icon" aria-hidden="true">${icon}</div><h1>${tr(title)}</h1>
      <p class="big">${t`${dobre()} z ${S.order.length}`}</p><p>${t`dobrych odpowiedzi`}</p><p class="pts">${t`${suma()} pkt`}</p>
      <section id="zapis" role="status"></section><section id="ranking"></section>
      <div class="actions"><button class="btn gold" id="start">${t`Zagraj jeszcze raz`}</button><button class="btn ghost" id="home">${t`Strona główna`}</button></div></main>
      ${doPoczytania(zapamietane(S.gid))}${credit}`;
  }
  const p = pytanie(), tf = p.options.length === 2, odp = S.odp[S.qi];
  const top = `<header class="me"><b>${t`Sprawdź się`}</b><span>${t`${suma()} pkt`}<span id="prowadzi"></span></span></header>
    <div class="rzad"><p class="nr">${t`Pytanie ${S.qi + 1} z ${S.order.length}`}</p>${przyciski()}</div>${uwagaGlosu()}<h1 class="q" tabindex="-1">${esc(p.q)}</h1>`;
  if (S.faza === 'question') return `${top}<main class="pick ${tf ? 'tf' : 'abcd'}">${p.options.map((o, i) => `<button class="o${i}" data-c="${i}"><b ${tf ? 'aria-hidden="true"' : ''}>${tf ? (i ? '✗' : '✓') : LETTERS[i]}</b><span>${esc(o)}</span></button>`).join('')}</main>
    <p class="status" id="zegar"></p>`;
  const dobrze = odp.pkt > 0, brak = odp.c === null;
  return `${top}<main class="result">
    <h2><span aria-hidden="true">${dobrze ? '🎁' : brak ? '⏳' : '🧦'}</span> ${dobrze ? t`Dobrze! +${odp.pkt} pkt` : brak ? t`Czas minął!` : t`Tym razem nie`}</h2>
    <p class="right"><small>${t`Poprawna odpowiedź`}</small>${esc(p.options[p.correct])}</p>
    ${dobrze || brak ? '' : `<p class="yours">${t`Twoja odpowiedź: ${esc(p.options[odp.c])}`}</p>`}
    <p class="fact"><small>${t`Ciekawostka`}</small>${esc(p.note)}</p>${rozdzial(p.po)}</main>
    <div class="bar"><div class="actions"><button class="btn gold big" id="dalej">${S.qi + 1 < S.order.length ? t`Następne pytanie` : t`Pokaż wyniki`}</button></div></div>`;
}

let widok = '';
function rysuj() {
  const html = ekran();
  if (html !== widok) {
    widok = html;
    app.innerHTML = `${lights()}${S ? `<div class="phone">${html}</div>` : html}`;
    document.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => odpowiedz(+b.dataset.c); });
    const on = (sel, f) => { const el = $(sel); if (el) el.onclick = f; };
    on('#start', nowe);
    on('#home', () => { S = null; zapisz(); goHome(); });
    // drugie dotknięcie przy szybkim podwójnym nie może przeskoczyć ciekawostki
    on('#dalej', () => { if (Date.now() - S.od > 400) dalej(); });
  }
  odswiezRanking();
  tick();
  if (S) czytaj();
}

function czytaj() {
  if (S.faza === 'end') { czytajGre({ gid: S.gid, qi: S.qi, phase: 'end' }, `${t`Koniec gry`}. ${t`Punkty: ${suma()}.`}`); return; }
  const p = pytanie(), odp = S.odp[S.qi];
  czytajGre({ gid: S.gid, qi: S.qi, qn: S.order.length, phase: S.faza, question: p.q, options: p.options, correct: p.correct, note: p.note },
    S.faza !== 'reveal' ? '' : odp.pkt ? t`Dobrze! Plus ${odp.pkt} punktów.` : odp.c === null ? t`Bez odpowiedzi.` : t`Tym razem nie.`);
}

// Ranking zmienia się w trakcie, więc odświeżamy tylko jego części: wpisywane imię zostaje nietknięte.
const wstaw = (el, html) => { if (el && el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; return true; } return false; };
function odswiezRanking() {
  const rows = ranking(), stan = stanRankingu();
  wstaw($('#cel'), rows.length ? `<p class="record">🏆 ${t`Do pobicia: ${rows[0].score} pkt (${esc(rows[0].name)})`}${rows.length < RANKING.miejsc ? '' : `<small>${t`Do pierwszej dziesiątki wystarczy ${rows.at(-1).score + 10} pkt.`}</small>`}</p>` : '');
  wstaw($('#prowadzi'), rows.length ? ` / 🏆 ${t`${rows[0].score} pkt`}` : '');
  wstaw($('#ranking'), `<h2>${t`10 najlepszych wyników`}</h2>
    ${rows.length ? finalTable(rows.map((w, i) => ({ ...w, pid: w.id, place: i + 1 })), RANKING.pytan, S?.gid) : stan === 'ok' ? `<p class="hint">${t`Nie ma jeszcze żadnego wyniku. Pierwsze miejsce czeka!`}</p>` : ''}
    ${stan === 'czekaj' ? `<p class="hint">${t`Łączymy z rankingiem…`}</p>` : stan === 'brak' ? `<p class="hint">${t`Nie ma połączenia z rankingiem. Widać tylko wyniki zapamiętane na tym urządzeniu.`}</p>` : ''}`);
  if (S?.faza !== 'end') return;
  const nowy = wstaw($('#zapis'), zapis(rows, stan));
  // miejsce może się zmienić w trakcie pisania; przebudowa całego formularza schowałaby klawiaturę
  wstaw($('#miejsce'), `🎉 ${t`Ten wynik daje ${miejsce(rows)}. miejsce w rankingu!`}`);
  const f = $('#wpis');
  if (!nowy || !f) return;
  f.onsubmit = (e) => {
    e.preventDefault();
    const name = $('#imie').value.trim();
    if (!name || S.wyslany) return;
    S.wyslany = true;
    zapisz();
    store('husk-name', name);
    dodajWynik({ id: S.gid, name, score: suma(), right: dobre(), at: Date.now() });
    komunikat(t`Zapisujemy wynik. Gdyby zabrakło internetu, wyślemy go przy następnej wizycie.`);
  };
}
const miejsce = (rows) => miejsceWRankingu(rows, { id: S.gid, score: suma(), right: dobre(), at: Date.now() });
/** Formularz musi wychodzić co sekundę taki sam, żeby wstaw() go nie ruszało. */
function zapis(rows, stan) {
  if (S.wyslany) {
    if (!rows.some((w) => w.id === S.gid)) return '';
    return `<p class="record">${wRankingu(S.gid) ? '🎉 ' + t`Twój wynik jest w rankingu!` : t`Zapisujemy wynik. Gdyby zabrakło internetu, wyślemy go przy następnej wizycie.`}</p>`;
  }
  if ((stan === 'czekaj' && !$('#wpis')) || !suma()) return '';
  if (miejsce(rows) > RANKING.miejsc) return `<p class="record">${t`Do pierwszej dziesiątki zabrakło ${rows.at(-1).score - suma() + 10} pkt.`}</p>`;
  return `<form id="wpis" class="record"><p id="miejsce"></p>
    <label for="imie">${t`Imię lub pseudonim`}</label><input id="imie" maxlength="16" autocomplete="off" required value="${esc(store('husk-name') ?? '')}">
    <p class="hint">${t`Zobaczą je wszyscy, którzy otworzą ranking.`}</p>
    <button class="btn">${t`Zapisz w rankingu`}</button></form>`;
}
