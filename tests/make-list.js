// Generuje PYTANIA.md z bazy pytań
import { writeFile } from 'node:fs/promises';
import { QUESTIONS } from '../js/questions.js';

const cats = [...new Set(QUESTIONS.map((q) => q.cat))];
let n = 0;
let out = `# ${QUESTIONS.length} świątecznych pytań z odpowiedziami\n\n> Uwaga, spoiler! Poprawna odpowiedź jest pogrubiona. Plik powstaje automatycznie: \`npm run lista\`.\n`;
for (const c of cats) {
  out += `\n## ${c}\n\n`;
  for (const q of QUESTIONS.filter((x) => x.cat === c)) {
    out += `${++n}. ${q.type === 'tf' ? 'Prawda czy fałsz? ' : ''}${q.q}  \n   ${q.options.map((o, i) => (i === q.correct ? `**${o}**` : o)).join(' · ')}  \n   _${q.note}_\n`;
  }
}
await writeFile(new URL('../PYTANIA.md', import.meta.url), out);
