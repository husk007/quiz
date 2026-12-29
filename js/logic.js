// Czysta logika gry – bez DOM i sieci, testowana w tests/logic.test.js
export const LETTERS = ['A', 'B', 'C', 'D'];
const ALPHABET = 'ABCDEFGHJKLMNPRSTUWXYZ23456789'; // bez znaków łatwych do pomylenia

export const makeCode = (n = 6) =>
  Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => ALPHABET[x % ALPHABET.length]).join('');

export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

export function shuffle(list, rnd = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Losuje pytania do gry. Losowo: najpierw te, których jeszcze nie było (`used` = zagrane, od najdawniejszego);
 * dopiero gdy ich zabraknie, dokłada najdawniej zagrane. Ręcznie: dokładnie zaznaczone.
 */
export function pickQuestions(all, { mode, count, picked }, used = [], rnd = Math.random) {
  if (mode !== 'random') {
    const wanted = new Set(picked);
    return shuffle(all.filter((q) => wanted.has(q.id)), rnd);
  }
  const age = new Map(used.map((id, i) => [id, i]));
  const fresh = shuffle(all.filter((q) => !age.has(q.id)), rnd);
  const old = all.filter((q) => age.has(q.id)).sort((a, b) => age.get(a.id) - age.get(b.id));
  return [...fresh, ...old].slice(0, count);
}

/** Przygotowuje pytanie do gry: miesza odpowiedzi ABCD, prawda/fałsz zostawia w stałej kolejności. */
export function prepare(q, rnd = Math.random) {
  if (q.type === 'tf') return { id: q.id, options: q.options, correct: q.correct };
  const order = shuffle(q.options.map((_, i) => i), rnd);
  return { id: q.id, options: order.map((i) => q.options[i]), correct: order.indexOf(q.correct) };
}

/** 500 pkt za poprawną odpowiedź + do 500 za szybkość (w grze z czytaniem bez premii). */
export const points = (ms, total, slow = false) =>
  500 + (slow ? 0 : Math.round((500 * (1 - Math.min(Math.max(ms, 0), total) / total)) / 10) * 10);

/** Ile trwa spokojne przeczytanie tekstu na głos (z zapasem na wolniejszy głos). */
export const czasCzytania = (tekst) => 1500 + tekst.length * 95;

/** Ranking malejąco; remis = to samo miejsce (1, 1, 3). */
export function rank(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'pl'));
  let place = 0;
  return sorted.map((p, i) => {
    if (i === 0 || p.score !== sorted[i - 1].score) place = i + 1;
    return { ...p, place };
  });
}

const GRADES = [[1, '👑', 'Mistrz świąt'], [0.8, '🌟', 'Świąteczny ekspert'], [0.6, '🎅', 'Prawa ręka Mikołaja'], [0.4, '🦌', 'Renifer na rozgrzewce'], [0, '🧝', 'Początkujący elf']];
/** Ocena samotnej gry według odsetka dobrych odpowiedzi. */
export function grade(right, count) {
  const [, icon, title] = GRADES.find(([min]) => right / count >= min) || GRADES.at(-1);
  return { icon, title };
}

/** Rekord samotnej gry. Ta sama gra (gid) nie poprawia rekordu dwa razy, np. po odświeżeniu strony. */
export function newRecord(old, { gid, score, right }) {
  if (old?.gid === gid || score <= (old?.score || 0)) return old || null;
  return { gid, score, right, before: old?.score || 0 };
}

/** Klasyfikacja wieczoru: najpierw liczba wygranych gier, potem suma punktów. Pełny remis = to samo miejsce. */
export function rankEvening(players) {
  const sorted = [...players].sort((a, b) => b.wins - a.wins || b.total - a.total || a.name.localeCompare(b.name, 'pl'));
  let place = 0;
  return sorted.map((p, i) => {
    if (i === 0 || p.wins !== sorted[i - 1].wins || p.total !== sorted[i - 1].total) place = i + 1;
    return { ...p, place };
  });
}

export const ROOM_MS = 24 * 3600 * 1000; // po tym czasie od założenia gra sama się zamyka
export const timeLeft = (game, now = Date.now()) => Math.max(0, (game.createdAt || now) + ROOM_MS - now);

export function uniqueName(name, taken) {
  const base = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Gracz';
  const low = new Set(taken.map((t) => t.toLowerCase()));
  let out = base;
  for (let i = 2; low.has(out.toLowerCase()); i++) out = `${base} ${i}`;
  return out;
}
