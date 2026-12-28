/** Krótki podpis treści pytania. Gracz zna tylko treść, a nie identyfikator. */
export function podpis(tekst) {
  let h = 5381;
  for (let i = 0; i < tekst.length; i++) h = (h * 33 + tekst.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
