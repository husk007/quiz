// Sprawdza, które publiczne brokery z js/net.js przyjmują połączenia. Wystarczy jeden, zalecane dwa.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const mqtt = createRequire(import.meta.url)('mqtt');
const src = await readFile(new URL('../js/net.js', import.meta.url), 'utf8');
const urls = src.match(/wss:\/\/[^']+/g);
const results = await Promise.all(urls.map((url) => new Promise((ok) => {
  const c = mqtt.connect(url, { reconnectPeriod: 0, connectTimeout: 12000 });
  const topic = 'husk-quiz/test/' + Math.random().toString(36).slice(2);
  const done = (r) => { clearTimeout(t); c.end(true); console.log(r === true ? '✓' : '✗', url, r === true ? '' : r); ok(r === true); };
  const t = setTimeout(() => done('brak odpowiedzi'), 15000);
  c.on('connect', () => c.subscribe(topic, () => c.publish(topic, 'test')));
  c.on('message', () => done(true));
  c.on('error', (e) => done(e.message));
})));
process.exit(results.some(Boolean) ? 0 : 1);
