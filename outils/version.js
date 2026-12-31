// Calcule la version du service worker d'après le contenu de docs/. Sans cela, les téléphones gardent l'ancienne appli.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const docs = new URL('../docs/', import.meta.url);
const sw = readFileSync(new URL('sw.js', docs), 'utf8').replace(/\r/g, '');
const neutre = sw.replace(/const VERSION = '.*';/, "const VERSION = '';");
const h = createHash('sha256').update(neutre);
for (const [, f] of neutre.match(/FICHIERS = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)) {
  if (f === './') continue;
  const contenu = readFileSync(new URL(f, docs));
  h.update(f.endsWith('.png') ? contenu : contenu.toString('utf8').replace(/\r/g, ''));
}
const nouveau = sw.replace(/const VERSION = '.*';/, `const VERSION = '${h.digest('hex').slice(0, 12)}';`);
if (process.argv.includes('--verifier')) {
  if (nouveau !== sw) { console.error('Version périmée : lancez « npm run version ».'); process.exit(1); }
} else if (nouveau !== sw) { writeFileSync(new URL('sw.js', docs), nouveau); console.log('Version mise à jour.'); }
