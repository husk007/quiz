// Łączność telefonów przez publiczne brokery MQTT (WebSocket). Każda wiadomość idzie równolegle
// przez wszystkie dostępne brokery, więc awaria jednego nie przerywa gry.
// Treść jest szyfrowana (AES-GCM) kluczem wyprowadzonym z kodu gry.
export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
  'wss://mqtt.eclipseprojects.io:443/mqtt',
];
export const lokalnie = ['localhost', '127.0.0.1'].includes(location.hostname);
// Podmiana brokera tylko lokalnie, na potrzeby testów
const override = lokalnie && new URLSearchParams(location.search).get('broker');
export const urls = override ? override.split(',') : BROKERS;

const enc = new TextEncoder(), dec = new TextDecoder();
const toB64 = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function derive(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('husk-quiz-v1'), iterations: 100000 }, base, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const room = Array.from(bits.slice(32), (b) => b.toString(16).padStart(2, '0')).join('');
  return { key, room };
}

export async function szyfruj(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
  const packet = new Uint8Array(12 + body.length);
  packet.set(iv); packet.set(body, 12);
  return toB64(packet);
}
export async function odszyfruj(key, text) {
  const raw = fromB64(text);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12))));
}

export async function openRoom(code, role, onMessage, onStatus) {
  const { key, room } = await derive(code);
  const topics = { host: `husk-quiz/1/${room}/h`, player: `husk-quiz/1/${room}/p` };
  const outTopic = topics[role];
  const inTopic = topics[role === 'host' ? 'player' : 'host'];
  let links = [];
  let closed = false;

  const isHost = role === 'host';
  const status = () => onStatus(links.filter((l) => l.c.connected && (l.heardAt || !isHost)).length);

  // Samo „połączono” nie wystarcza: broker może przyjmować nasze wiadomości, a zgubić subskrypcję.
  // Dlatego pilnujemy, czy na kanale odbiorczym każdego łącza naprawdę coś słychać: gracz słyszy
  // stan gry co 2 s, a mistrz wysyła na swój kanał sygnał do siebie. Głuche łącze zestawiamy od nowa.
  function open(url) {
    const id = 'hq' + toB64(crypto.getRandomValues(new Uint8Array(12))).replace(/\W/g, 'x');
    const c = window.mqtt.connect(url, {
      clientId: id, clean: true, keepalive: 20, reconnectPeriod: 2500, connectTimeout: 10000, queueQoSZero: false, resubscribe: false,
    });
    const link = { url, c, since: 0, heardAt: 0, ping: () => isHost && c.publish(inTopic, 'echo', { qos: 0 }) };
    c.on('connect', () => {
      link.since = Date.now();
      link.heardAt = 0;
      c.subscribe(inTopic, { qos: 0 }, (err) => { if (!err && c.connected) link.ping(); });
      status();
    });
    c.on('close', status);
    c.on('error', () => {});
    c.on('message', async (_topic, payload) => {
      const first = !link.heardAt;
      link.heardAt = Date.now();
      if (first) status();
      const text = payload.toString();
      if (text === 'echo') return;
      try {
        const obj = await odszyfruj(key, text);
        if (!closed) onMessage(obj);
      } catch { /* cudza lub uszkodzona wiadomość */ }
    });
    return link;
  }
  const shut = (l) => { l.c.removeAllListeners('close'); l.c.end(true); };
  const connect = () => { links = urls.map(open); };
  const drop = () => links.forEach(shut);
  const restart = () => { if (!closed) { drop(); connect(); onStatus(0); } };
  setInterval(() => {
    if (closed || document.hidden) return;
    const now = Date.now();
    // gdy milczą wszystkie łącza gracza, pewnie to mistrz jest nieobecny – wtedy próbujemy rzadziej
    const limit = isHost || links.some((l) => now - l.heardAt < 5000) ? 9000 : 16000;
    links.forEach((l, i) => {
      if (!l.c.connected) return; // biblioteka sama ponawia połączenie
      if (now - Math.max(l.since, l.heardAt) > limit) { shut(l); links[i] = open(l.url); } else l.ping();
    });
  }, 1500);
  connect();

  // Po odblokowaniu telefonu stare połączenia bywają martwe – zestawiamy je od nowa.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 3000) restart();
  });

  return {
    close() { closed = true; drop(); },
    async send(obj) {
      const text = await szyfruj(key, obj);
      for (const { c } of links) if (c.connected) c.publish(outTopic, text, { qos: 0 });
    },
  };
}
