// Wspólny ranking „Sprawdź się” bez serwera i kont. Lista 10 najlepszych leży jako zapamiętana wiadomość (retain)
// na tych samych publicznych brokerach co gra. Każde urządzenie scala listy ze wszystkich brokerów ze swoją kopią
// i odsyła brokerowi to, czego mu brakuje. Dzięki temu dwa wyniki zapisane naraz ani restart brokera nie gubią rankingu.
import { scalRanking } from './logic.js';
import { derive, lokalnie, odszyfruj, szyfruj, urls } from './net.js';
import { store } from './ui.js';

const SEZON = 1; // podbicie numeru zaczyna ranking od zera
const KLUCZ = 'husk-ranking-' + SEZON;
const PROBY = 8;       // tyle razy najwyżej wysyłamy listę jednym łączem, żeby nikt nie wciągnął nas w pętlę
const CISZA_MS = 1500; // po tylu ms od subskrypcji uznajemy, że broker nie ma jeszcze żadnej listy

let lista = scalRanking(store(KLUCZ));
let lacza = [], zmiana = () => {}, start = 0, klucze = null;

export const ranking = () => lista;
/** 'ok' = mamy wyniki z sieci, 'czekaj' = jeszcze łączymy, 'brak' = nie ma połączenia. */
export function stanRankingu() {
  if (lacza.some((l) => l.ma)) return 'ok';
  const ms = Date.now() - start;
  if (ms > 5000 && !lista.length && lacza.some(gotowe)) return 'ok'; // połączeni, a listy nigdzie nie ma: ranking jest pusty
  return ms > 12000 ? 'brak' : 'czekaj';
}
/** Czy któryś broker potwierdził, że zapamiętał ten wynik. */
export const wRankingu = (id) => lacza.some((l) => l.ma?.has(id));

// l.ma = wyniki zapamiętane przez brokera; null, dopóki broker nie oddał zapamiętanej listy (niektóre tylko przekazują wiadomości dalej)
const gotowe = (l) => l.ma || (l.c.connected && l.sub && Date.now() - l.sub > CISZA_MS);

function scal(wpisy) {
  const nowa = scalRanking(lista, wpisy);
  if (JSON.stringify(nowa) === JSON.stringify(lista)) return;
  lista = nowa;
  store(KLUCZ, lista);
}
export function dodajWynik(wpis) {
  scal([wpis]);
  for (const l of lacza) l.proby = 0;
  odeslij();
  zmiana();
}

async function odeslij() {
  const now = Date.now();
  const doWyslania = lacza.filter((l) => l.c.connected && gotowe(l) && l.proby < PROBY && now - l.kiedy > 3000
    && lista.some((w) => !l.ma?.has(w.id)));
  if (!doWyslania.length || !klucze) return;
  for (const l of doWyslania) { l.proby++; l.kiedy = now; }
  const tekst = await szyfruj(klucze.key, lista);
  for (const l of doWyslania) if (l.c.connected) l.c.publish(klucze.temat, tekst, { qos: 1, retain: true });
  // ponowna subskrypcja każe brokerowi oddać to, co naprawdę zapamiętał
  setTimeout(() => { for (const l of doWyslania) if (l.c.connected) l.c.subscribe(klucze.temat, { qos: 0 }); }, 800);
}

function polacz(url) {
  const c = window.mqtt.connect(url, {
    clientId: 'hr' + Math.random().toString(36).slice(2, 14), clean: true, keepalive: 20, reconnectPeriod: 4000, connectTimeout: 10000, resubscribe: false,
  });
  const l = { c, sub: 0, ma: null, proby: 0, kiedy: 0 };
  c.on('connect', () => {
    l.sub = 0;
    l.ma = null;
    c.subscribe(klucze.temat, { qos: 0 }, (err) => { if (!err) l.sub = Date.now(); });
  });
  c.on('error', () => {});
  c.on('message', async (_temat, dane, pakiet) => {
    if (dane.length > 8000) return;
    try {
      const wpisy = scalRanking(await odszyfruj(klucze.key, dane.toString()));
      if (pakiet.retain || l.ma) l.ma = new Set(wpisy.map((w) => w.id));
      scal(wpisy);
      zmiana();
    } catch { /* cudza lub uszkodzona wiadomość */ }
  });
  return l;
}

/** Łączy się raz na stronę; naZmiane jest wołane przy każdej zmianie listy albo stanu połączenia. */
export async function polaczRanking(naZmiane) {
  zmiana = naZmiane;
  start = Date.now();
  setInterval(() => { odeslij(); zmiana(); }, 1000);
  // lokalny podgląd i testy mają osobny ranking, żeby nie zaśmiecać prawdziwego
  const { key, room } = await derive(`ranking-${SEZON}${lokalnie ? '-lokalny' : ''}`);
  klucze = { key, temat: `husk-quiz/ranking/${room}` };
  if (window.mqtt) lacza = urls.map(polacz);
}
