// Pytania zagrane na tym telefonie. Pamiętane także po zamknięciu pokoju, zapominane po 12 godzinach przerwy.
import { store } from './ui.js';

const USED_MS = 12 * 3600 * 1000;
export function used() {
  const u = store('husk-used');
  return u && Date.now() - u.at < USED_MS ? u.ids : [];
}
export const markUsed = (id) => store('husk-used', { at: Date.now(), ids: [...used().filter((x) => x !== id), id] });
