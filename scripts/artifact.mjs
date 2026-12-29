// Gör en kopia i dist/ för publicering som Claude-artefakt: utan manifest, ikoner,
// service worker och egen CSP, eftersom den miljön har sina egna.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url), out = new URL('dist/', root);
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
for (const d of ['css', 'js', 'fonts', 'img']) cpSync(new URL(d, root), new URL(d, out), { recursive: true });
const html = readFileSync(new URL('index.html', root), 'utf8')
  .replace(/<!--pwa-->[\s\S]*?<!--\/pwa-->\n/, '')
  .replace('<html lang="sv">', '<html lang="sv" data-hosted>')
  .replace('<!--share-->', '<claude-share></claude-share>');
writeFileSync(new URL('index.html', out), html);
