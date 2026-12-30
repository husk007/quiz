// Sprawdza, które publiczne brokery z js/net.js przyjmują połączenia. Wystarczy jeden, zalecane dwa.
// Ranking „Sprawdź się” potrzebuje jeszcze zapamiętywania wiadomości (retain): czyta ją dopiero drugie połączenie.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const mqtt = createRequire(import.meta.url)('mqtt');
const src = await readFile(new URL('../js/net.js', import.meta.url), 'utf8');
const urls = src.match(/wss:\/\/[^']+/g);
const results = await Promise.all(urls.map((url) => new Promise((ok) => {
  const c = mqtt.connect(url, { reconnectPeriod: 0, connectTimeout: 12000 });
  const topic = 'husk-quiz/test/' + Math.random().toString(36).slice(2);
  const done = (r, pamieta) => { clearTimeout(t); c.end(true); console.log(r === true ? '✓' : '✗', url, r === true ? (pamieta ? '+ ranking' : '– nie zapamiętuje rankingu') : r); ok({ dziala: r === true, pamieta }); };
  let odebrane = false;
  function sprawdzPamiec() {
    if (odebrane) return;
    odebrane = true;
    clearTimeout(t);
    const temat = topic + '/ranking';
    c.publish(temat, 'lista', { qos: 1, retain: true }, () => {
      const d = mqtt.connect(url, { reconnectPeriod: 0, connectTimeout: 12000 });
      const koniec = (wynik) => { clearTimeout(limit); d.end(true); c.publish(temat, '', { qos: 1, retain: true }, () => done(true, wynik)); setTimeout(() => done(true, wynik), 4000); };
      const limit = setTimeout(() => koniec(false), 12000);
      d.on('connect', () => d.subscribe(temat));
      d.on('message', () => koniec(true));
      d.on('error', () => {});
    });
  }
  const t = setTimeout(() => done('brak odpowiedzi'), 15000);
  c.on('connect', () => c.subscribe(topic, () => c.publish(topic, 'test')));
  c.on('message', sprawdzPamiec);
  c.on('error', (e) => done(e.message));
})));
process.exit(results.some((r) => r.dziala) && results.some((r) => r.pamieta) ? 0 : 1);
