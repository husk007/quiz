// Łączność telefonów przez publiczne brokery MQTT (WebSocket). Każda wiadomość idzie równolegle
// przez wszystkie dostępne brokery, więc awaria jednego nie przerywa gry.
// Treść jest szyfrowana (AES-GCM) kluczem wyprowadzonym z kodu gry.
export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
  'wss://mqtt.eclipseprojects.io:443/mqtt',
];
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
// Podmiana brokera tylko lokalnie, na potrzeby testów
const override = local && new URLSearchParams(location.search).get('broker');
const urls = override ? override.split(',') : BROKERS;

const enc = new TextEncoder(), dec = new TextDecoder();
const toB64 = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('husk-quiz-v1'), iterations: 100000 }, base, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const room = Array.from(bits.slice(32), (b) => b.toString(16).padStart(2, '0')).join('');
  return { key, room };
}

export async function openRoom(code, role, onMessage, onStatus) {
  const { key, room } = await derive(code);
  const topics = { host: `husk-quiz/1/${room}/h`, player: `husk-quiz/1/${room}/p` };
  const outTopic = topics[role];
  const inTopic = topics[role === 'host' ? 'player' : 'host'];
  let clients = [];
  let closed = false;
  const connected = () => clients.filter((c) => c.connected).length;

  function connect() {
    clients = urls.map((url) => {
      const c = window.mqtt.connect(url, {
        clientId: 'hq' + toB64(crypto.getRandomValues(new Uint8Array(12))).replace(/\W/g, 'x'),
        clean: true, keepalive: 20, reconnectPeriod: 2500, connectTimeout: 10000, queueQoSZero: false,
      });
      c.on('connect', () => c.subscribe(inTopic, { qos: 0 }, () => onStatus(connected())));
      c.on('close', () => onStatus(connected()));
      c.on('error', () => {});
      c.on('message', async (_t, payload) => {
        try {
          const raw = fromB64(payload.toString());
          const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
          if (!closed) onMessage(JSON.parse(dec.decode(plain)));
        } catch { /* cudza lub uszkodzona wiadomość */ }
      });
      return c;
    });
  }
  const drop = () => clients.forEach((c) => { c.removeAllListeners('close'); c.end(true); });
  const restart = () => { if (!closed) { drop(); connect(); onStatus(0); } };
  connect();

  // Po odblokowaniu telefonu stare połączenia bywają martwe – zestawiamy je od nowa.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 3000) restart();
  });

  return {
    restart,
    close() { closed = true; drop(); },
    async send(obj) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
      const packet = new Uint8Array(12 + body.length);
      packet.set(iv); packet.set(body, 12);
      const text = toB64(packet);
      for (const c of clients) if (c.connected) c.publish(outTopic, text, { qos: 0 });
    },
  };
}
