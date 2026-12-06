import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConferenceStore } from '../lib/sync.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const store = await new ConferenceStore({ seedPath: resolve(root, 'data/seed.json'), cachePath: resolve(root, 'data/cache.json') }).initialize();
const snapshot = process.argv.includes('--offline') ? store.snapshot() : await store.refresh();
snapshot.sync.nextSyncAt = null;
snapshot.sync.intervalMinutes = 30;
const destination = resolve(root, 'dist');
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await cp(resolve(root, 'public'), destination, { recursive: true });
const assetVersion = encodeURIComponent(Date.now());
const html = (await readFile(resolve(destination, 'index.html'), 'utf8'))
  .replace('<head>', '<head>\n  <meta name="paper-mode" content="static">')
  .replace('./theme-init.js', `./theme-init.js?v=${assetVersion}`)
  .replace('./styles.css', `./styles.css?v=${assetVersion}`)
  .replace('./notification.css', `./notification.css?v=${assetVersion}`)
  .replace('./theme-dark.css', `./theme-dark.css?v=${assetVersion}`)
  .replace('./theme-light.css', `./theme-light.css?v=${assetVersion}`)
  .replace('./degree-targets.css', `./degree-targets.css?v=${assetVersion}`)
  .replace('./app.js', `./app.js?v=${assetVersion}`);
await writeFile(resolve(destination, 'index.html'), html);
const studyHtml = (await readFile(resolve(destination, 'study-abroad/index.html'), 'utf8'))
  .replace('<head>', '<head><meta name="paper-mode" content="static">')
  .replace('../roadmap.css', `../roadmap.css?v=${assetVersion}`)
  .replace('./admissions.css', `./admissions.css?v=${assetVersion}`)
  .replace('./roadmap-page.js', `./roadmap-page.js?v=${assetVersion}`);
await writeFile(resolve(destination, 'study-abroad/index.html'), studyHtml);
const roadmapPage = (await readFile(resolve(destination, 'study-abroad/roadmap-page.js'), 'utf8')).replace('../roadmap.js', `../roadmap.js?v=${assetVersion}`);
await writeFile(resolve(destination, 'study-abroad/roadmap-page.js'), roadmapPage);
await writeFile(resolve(destination, 'data.json'), JSON.stringify(snapshot));
await writeFile(resolve(destination, '.nojekyll'), '');
console.log(snapshot.sync.message);
console.log('Static site built: dist/');
