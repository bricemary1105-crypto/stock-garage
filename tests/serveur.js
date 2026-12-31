// Petit serveur local pour essayer et tester : http://localhost:8123
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('../docs/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
// Pour tester une mise à jour de l’appli.
let swRemplace = null;
export const remplacerVersion = (v) => { swRemplace = v; };
export const serveur = createServer(async (q, r) => {
  try {
    let chemin = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (/[\\/]$/.test(chemin)) chemin += 'index.html';
    if (chemin.includes('..')) throw new Error('refusé');
    let contenu = await readFile(join(racine, chemin));
    if (swRemplace && chemin.endsWith('sw.js')) contenu = contenu.toString().replace(/VERSION = '.*'/, `VERSION = '${swRemplace}'`);
    r.writeHead(200, { 'content-type': `${types[extname(chemin)] ?? 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-cache' }).end(contenu);
  } catch { r.writeHead(404).end('Introuvable'); }
});
if (process.argv[1] === fileURLToPath(import.meta.url)) serveur.listen(8123, '127.0.0.1');
