// Usage: node scripts/browser-smoke.mjs [http://127.0.0.1:3000]
// Requires Node 22+ and Chrome/Chromium. Set CHROME_PATH to override its location.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = process.argv[2] || 'http://127.0.0.1:3000';
const dataPath = process.env.PAPER_STATIC === '1' ? 'data.json' : 'api/conferences';
const artifacts = join(root, 'artifacts');
const profile = join(artifacts, `browser-profile-${process.pid}`);
const chromePath = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const checks = [], errors = [];
let socket, browser, intentionallyFailing = false;
await mkdir(artifacts, { recursive: true });

async function until(check, message, timeout = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeout) { const result = await check(); if (result) return result; await sleep(100); }
  throw new Error(`Timed out: ${message}`);
}

try {
  const initial = await until(async () => {
    try { const response = await fetch((origin.endsWith("/") ? origin : origin + "/") + dataPath, { signal: AbortSignal.timeout(2000) }); return response.ok ? response.json() : null; }
    catch { return null; }
  }, 'local server startup');
  assert.equal(initial.conferences.length, 19, 'Expected the 19 requested venues');
  browser = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  browser.stderr.on('data', chunk => { stderr += chunk; });
  browser.on('error', error => errors.push({ type: 'browser', message: error.message }));
  const devtoolsPort = await until(async () => {
    try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; } catch { if (browser.exitCode !== null) throw new Error(stderr); return null; }
  }, 'Chrome DevTools startup');
  const targets = await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`).then(r => r.json());
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let nextId = 1;
  const pending = new Map(), handlers = new Map();
  socket.addEventListener('message', async event => {
    const data = JSON.parse(event.data);
    if (data.id) { const call = pending.get(data.id); if (!call) return; pending.delete(data.id); clearTimeout(call.timer); if (data.error) call.reject(new Error(JSON.stringify(data.error))); else call.resolve(data.result); }
    else for (const handler of handlers.get(data.method) || []) await handler(data.params);
  });
  const on = (method, handler) => { handlers.set(method, [...(handlers.get(method) || []), handler]); };
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 10000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const click = async selector => {
    const point = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('Missing element'); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
  };
  const select = (selector, value) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const search = value => evaluate(`(() => { const el = document.querySelector('#search'); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const count = () => evaluate("document.querySelectorAll('#conference-rows tr').length");
  const key = async (key, code = key) => {
    const virtualKeyCode = { Tab: 9, Escape: 27, Enter: 13 }[key] || 0;
    await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: virtualKeyCode, nativeVirtualKeyCode: virtualKeyCode });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: virtualKeyCode, nativeVirtualKeyCode: virtualKeyCode });
  };
  const screenshot = async name => { await evaluate('window.scrollTo(0, 0)'); await sleep(120); const result = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); await writeFile(join(artifacts, name), Buffer.from(result.data, 'base64')); };
  const check = (name, actual, expected = true) => { assert.deepEqual(actual, expected, name); checks.push(name); console.log(`PASS ${name}`); };
  const loaded = () => until(async () => await count() === 19 && await evaluate("document.querySelector('#load-error').hidden"), 'all conference rows');

  on('Runtime.exceptionThrown', detail => errors.push({ type: 'exception', detail }));
  on('Runtime.consoleAPICalled', entry => { if (entry.type === 'error') errors.push({ type: 'console', entry }); });
  on('Log.entryAdded', ({ entry }) => { if (entry.level === 'error' && !intentionallyFailing) errors.push({ type: 'log', message: entry.text, url: entry.url }); });
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Log.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: origin }); await loaded();
  check('All 19 venues render', await count(), 19);
  check('Field column removed and Memo follows acceptance rate', await evaluate("(() => { const labels = [...document.querySelectorAll('.schedule-panel thead th')].map(th => th.textContent.trim()); return !labels.includes('분야') && labels[3] === '과거 Acceptance Rate' && labels[4] === 'Memo'; })()"));
  check('Every conference row has six columns', await evaluate("[...document.querySelectorAll('#conference-rows tr')].every(row => row.cells.length === 6)"));
  check('Published rates have source links and historical year', await evaluate("[...document.querySelectorAll('.acceptance-cell .acceptance-rate')].every(link => link.href.startsWith('https://') && /20\\d{2}/.test(link.parentElement.textContent)) && document.querySelectorAll('.acceptance-cell .acceptance-rate').length > 0"));
  const pendingIds = initial.conferences.filter(c => c.type !== 'journal' && !c.deadline).map(c => c.id);
  check('Every pending conference shows a sourced prior deadline', await evaluate(`(${JSON.stringify(pendingIds)}).every(id => { const row = document.querySelector('[data-venue-id="' + id + '"]').closest('tr'); const prior = [...row.querySelectorAll('.milestone-row.previous')].find(item => item.textContent.includes('previous submission')); return prior?.href.startsWith('https://'); })`));
  check('Every venue shows submission and notification milestones', await evaluate("[...document.querySelectorAll('#conference-rows tr')].every(row => { const labels = [...row.querySelectorAll('.milestone-label')].map(el => el.textContent); return labels.includes('submission deadline') && labels.some(label => label.includes('notification')); })"));
  check('Milestone text uses enlarged type', await evaluate("parseFloat(getComputedStyle(document.querySelector('.milestone-row')).fontSize) >= 12 && parseFloat(getComputedStyle(document.querySelector('.milestone-label')).fontSize) >= 11"));
  check('Schedule table uses enlarged type', await evaluate("parseFloat(getComputedStyle(document.querySelector('.schedule-panel th')).fontSize) >= 12 && parseFloat(getComputedStyle(document.querySelector('.venue-link')).fontSize) >= 16 && parseFloat(getComputedStyle(document.querySelector('.venue-name')).fontSize) >= 12 && parseFloat(getComputedStyle(document.querySelector('.deadline-date')).fontSize) >= 13 && parseFloat(getComputedStyle(document.querySelector('.acceptance-rate')).fontSize) >= 17"));
  check('Known milestone dates link to official sources', await evaluate("[...document.querySelectorAll('#conference-rows .milestone-row[href]')].every(row => row.href.startsWith('https://'))"));
  check('Historical milestones are explicitly labeled as prior editions', await evaluate("[...document.querySelectorAll('#conference-rows .milestone-row.previous')].every(row => /previous (submission|notification) \\(20\\d{2}\\)/.test(row.textContent))"));
  check('Full conference names wrap without ellipsis', await evaluate("[...document.querySelectorAll('.venue-name')].every(name => getComputedStyle(name).whiteSpace === 'normal' && getComputedStyle(name).textOverflow === 'clip')"));
  check('Robotics and AI heading', await evaluate("document.querySelector('h1').textContent === 'Robotics & AI Conferences & Journals'"));
  check('Paper Schedule defaults to light theme', await evaluate("document.title === 'Paper Schedule' && document.documentElement.dataset.theme === 'light' && getComputedStyle(document.body).colorScheme === 'light' && document.querySelector('meta[name=theme-color]').content === '#f6f8fb'"));
  await click('#theme-toggle');
  check('Moon button switches to true-black theme', await evaluate("document.documentElement.dataset.theme === 'dark' && getComputedStyle(document.body).colorScheme === 'dark' && getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)' && document.querySelector('#theme-toggle').textContent.trim() === '' && document.querySelector('#theme-toggle').getAttribute('aria-label') === '밝은 테마로 변경'"));
  await cdp('Page.reload'); await loaded();
  check('Theme preference persists after reload', await evaluate("document.documentElement.dataset.theme === 'dark' && localStorage.getItem('papertrail-theme') === 'dark'"));
  await click('#theme-toggle');
  check('Sun button switches back to light theme', await evaluate("document.documentElement.dataset.theme === 'light' && getComputedStyle(document.body).colorScheme === 'light' && document.querySelector('#theme-toggle').textContent.trim() === '' && document.querySelector('#theme-toggle').getAttribute('aria-label') === '어두운 테마로 변경'"));
  const planTargets = [initial.conferences.find(c => c.type !== 'journal' && c.deadline), initial.conferences.find(c => c.type !== 'journal' && !c.deadline)].filter(Boolean);
  await evaluate(`localStorage.setItem('papertrail-saved', ${JSON.stringify(JSON.stringify(planTargets.map(c => c.id)))})`);
  await cdp('Page.reload'); await loaded(); await click('[data-nav="plan"]');
  check('Research Plan is a dedicated sidebar view', await evaluate("!document.querySelector('#plan-view').hidden && document.querySelector('#schedule-view').hidden && document.querySelectorAll('.semester-card').length === 4"));
  check('The degree roadmap is the only plan section and has three sets of targets', await evaluate("!document.querySelector('#submission-plan, #deadline-flow') && document.querySelectorAll('.semester-targets').length === 3 && document.querySelector('#degree-plan-title').textContent === 'Graduation Roadmap'"));
  check('Target dates use the correct submission and notification years', await evaluate(`[
    ['icml-2027','2027.01.23','2027.05.03'], ['icra-2028','2027.08.16','≈2028.01.31'],
    ['neurips-2028','≈2028.05.06','≈2028.09.24'], ['aaai-2028','≈2027.07.28','≈2027.11.30']
  ].every(([id,d,n]) => { const cells = document.querySelector('[data-term-target="'+id+'"]').cells; return cells[1].textContent === d && cells[2].textContent === n; })`));
  check('CoRL is in robotics', initial.conferences.find(c => c.id === 'corl-2027').category, 'robotics');
  check('Semester target boxes and notes align across different venue counts', await evaluate(`
    ['.semester-targets', '[data-term-memo]'].every(selector => {
      const boxes = [...document.querySelectorAll(selector)].map(el => el.getBoundingClientRect());
      return boxes.length === 3 && boxes.every(b => b.top === boxes[0].top && b.bottom === boxes[0].bottom);
    }) && !document.querySelector('.semester-targets').textContent.includes('Memo')
  `));
  check('Monthly axis separates deadlines from decisions', await evaluate(`
    document.querySelector('[data-month="2027.03"] .due').textContent.includes('IROS') &&
    document.querySelector('[data-month="2028.01"] .decision').textContent.includes('ICRA') &&
    document.querySelectorAll('#conference-axis span').length === 20
  `));
  await screenshot('plan.png');
  await click('#theme-toggle');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  check('Mobile target dates fit their cells', await evaluate("[...document.querySelectorAll('.semester-targets td, .semester-targets th, .semester-roadmap')].every(el => el.scrollWidth <= el.clientWidth + 1)"));
  await screenshot('plan-mobile-dark.png');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false });
  await click('#theme-toggle');
  await evaluate("(() => {const note = document.querySelector('[data-term-memo]'); note.value = '학기 계획'; note.dispatchEvent(new Event('input'));})()");
  await cdp('Page.reload'); await loaded();
  check('Term notes persist independently', await evaluate("Array.from(document.querySelectorAll('[data-term-memo]'), el => el.value).join('|')"), '학기 계획||');
  await evaluate("localStorage.setItem('papertrail-saved', '[]')");
  await cdp('Page.reload'); await loaded();
  check('Intro subtitle and top breadcrumb removed', await evaluate("document.querySelector('.intro p') === null && document.querySelector('.breadcrumb') === null"));
  check('Refresh button uses English label', await evaluate("document.querySelector('#refresh').textContent.trim() === 'Refresh'"));
  check('Desktop has no page overflow', await evaluate('document.documentElement.scrollWidth <= innerWidth'));
  check('Selected-conference countdown banner removed', await evaluate("document.querySelector('#next-deadline') === null && document.querySelector('.countdown') === null"));
  check('Every conference name opens an official HTTPS homepage', await evaluate("document.querySelectorAll('[data-venue-id]').length === 19 && document.querySelectorAll('.venue-name[href]').length === 19 && [...document.querySelectorAll('[data-venue-id], .venue-name[href]')].every(link => link.href.startsWith('https://') && link.target === '_blank')"));
  check('Unannounced editions link to the previous official edition', await evaluate("document.querySelector('[data-venue-id=\"cvpr-2028\"]').href.includes('/Conferences/2027') && document.querySelector('[data-venue-id=\"aaai-2028\"]').href.includes('/aaai-27/')"));
  check('ICML milestone lines show exact KST times without inventing notification time', await evaluate("(() => { const text = document.querySelector('[data-venue-id=\"icml-2027\"]').closest('tr').cells[1].innerText; return text.includes('abstract') && text.includes('2027.01.15') && text.includes('(20:59 KST)') && text.includes('submission deadline') && text.includes('2027.01.23') && text.includes('notification') && text.includes('2027.05.03') && text.includes('(시각 미발표)'); })()"));
  check('Summary cards removed', await evaluate("document.querySelector('.stats-grid') === null"));
  const memoId = initial.conferences[0].id;
  check('Memo saves automatically', await evaluate(`(() => { const input = document.querySelector('[data-memo="${memoId}"]'); input.value = '개인 연구 메모'; input.dispatchEvent(new Event('input', { bubbles: true })); return JSON.parse(localStorage.getItem('papertrail-memos'))['${memoId}'] === '개인 연구 메모'; })()`));
  await cdp('Page.reload'); await loaded();
  check('Memo persists after reload', await evaluate(`document.querySelector('[data-memo="${memoId}"]').value`), '개인 연구 메모');
  await evaluate("localStorage.removeItem('papertrail-memos')");
  await cdp('Page.reload'); await loaded();
  await evaluate("localStorage.setItem('papertrail-saved', JSON.stringify(['iclr-2027']))");
  await cdp('Page.reload'); await loaded();
  check('Bookmark migrates to new edition', await evaluate("JSON.parse(localStorage.getItem('papertrail-saved')).includes('iclr-2028') && !JSON.parse(localStorage.getItem('papertrail-saved')).includes('iclr-2027')"));
  await click('[data-save="iclr-2028"]');
  await cdp('Page.reload'); await loaded();
  await screenshot('desktop.png');

  for (const category of ['ai', 'robotics', 'driving']) {
    await click(`[data-category="${category}"]`);
    check(`Category ${category} count`, await count(), initial.conferences.filter(c => c.category === category).length);
  }
  await click('[data-category="all"]');
  await search('iclr'); check('Case-insensitive conference search', await count(), 1);
  await search('this-conference-does-not-exist'); check('Empty search state', await evaluate("!document.querySelector('#empty-state').hidden && document.querySelector('#list-view').hidden"));
  await click('#reset-filters'); check('Filters reset', await count(), 19);
  await select('#status-filter', 'rolling'); check('Journal filter', await count(), initial.conferences.filter(c => c.type === 'journal').length);
  await select('#status-filter', 'all');
  const years = [...new Set(initial.conferences.map(c => c.year).filter(Boolean))];
  const lastYear = Math.max(...years);
  await select('#year-filter', String(lastYear)); check('Year filter', await count(), initial.conferences.filter(c => c.year === lastYear).length);
  await select('#year-filter', 'all');

  const first = initial.conferences.find(c => c.acronym === 'ICLR');
  await click(`[data-save="${first.id}"]`);
  check('Saved state persisted', await evaluate(`JSON.parse(localStorage.getItem('papertrail-saved')).includes(${JSON.stringify(first.id)})`));
  await click('[data-nav="saved"]'); check('Saved view', await count(), 1);
  await cdp('Page.reload'); await loaded();
  check('Bookmark remains after reload', await evaluate(`document.querySelector('[data-save="${first.id}"]').getAttribute('aria-pressed')`), 'true');

  const timed = initial.conferences.find(c => c.deadline?.includes('T'));
  const dateOnly = initial.conferences.find(c => /^\d{4}-\d{2}-\d{2}$/.test(c.deadline || ''));
  const deadlineText = c => evaluate(`document.querySelector('[data-venue-id="${c.id}"]').closest('tr').cells[1].innerText`);
  const dateBefore = dateOnly ? (await deadlineText(dateOnly)).split('\n')[0] : null;
  const timedBefore = timed ? await deadlineText(timed) : null;
  await select('#timezone', 'UTC');
  if (dateOnly) check('Date-only deadlines do not shift with timezone', (await deadlineText(dateOnly)).split('\n')[0], dateBefore);
  if (timed) check('Timed deadline converts to UTC', (await deadlineText(timed)).includes('UTC') && await deadlineText(timed) !== timedBefore);
  await select('#timezone', 'Asia/Seoul');

  await click(`.venue-details[data-detail="${first.id}"]`);
  check('Modal opens with accessible name', await evaluate("document.querySelector('#detail-dialog').open && !!document.getElementById(document.querySelector('#detail-dialog').getAttribute('aria-labelledby')).textContent"));
  check('Modal receives focus', await evaluate("document.querySelector('#detail-dialog').contains(document.activeElement)"));
  for (let n = 0; n < 6; n++) await key('Tab');
  check('Tab focus remains in modal', await evaluate("document.querySelector('#detail-dialog').contains(document.activeElement)"));
  await key('Escape');
  await until(() => evaluate(`!document.querySelector('#detail-dialog').open && document.activeElement.dataset.detail === '${first.id}'`), 'dialog close and focus restoration');
  check('Escape closes modal and restores focus', await evaluate(`!document.querySelector('#detail-dialog').open && document.activeElement.dataset.detail === '${first.id}'`));

  check('Calendar UI and export removed', await evaluate("document.querySelector('[data-nav=\"calendar\"], [data-view=\"calendar\"], #calendar-view, a[download]') === null"));


  check('Main page no longer shows the research roadmap', await evaluate("document.querySelector('#research-roadmap') === null"));

  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate('window.scrollTo(0, 0)');
  check('Mobile has no page overflow', await evaluate('document.documentElement.scrollWidth <= innerWidth'));
  check('Mobile schedule cards use one full-width column', await evaluate("(() => { const row = document.querySelector('#conference-rows tr').getBoundingClientRect(); const deadline = document.querySelector('#conference-rows tr td:nth-child(2)').getBoundingClientRect(); const event = document.querySelector('#conference-rows tr td:nth-child(3)').getBoundingClientRect(); const acceptance = document.querySelector('.acceptance-cell').getBoundingClientRect(); return deadline.width > row.width * .85 && event.bottom <= acceptance.top; })()"));
  check('Mobile deadlines are visible without horizontal scrolling', await evaluate("(() => { const r = document.querySelector('#conference-rows tr td:nth-child(2)').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })()"));
  check('Mobile acceptance rate fits card', await evaluate("(() => { const r = document.querySelector('.acceptance-cell').getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; })()"));
  check('Mobile memo fits card', await evaluate("(() => { const r = document.querySelector('.memo-input').getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; })()"));
  await screenshot('mobile.png');
  await click('[data-nav="saved"]'); check('Mobile saved navigation works', await count(), 1);
  await click('[data-nav="all"]');
  await click(`.venue-details[data-detail="${first.id}"]`);
  check('Mobile modal fits screen', await evaluate("(() => { const r = document.querySelector('dialog').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })()"));
  await screenshot('mobile-detail.png'); await key('Escape');

  // The research roadmap lives below the US robotics map on the study-abroad page.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: (origin.endsWith('/') ? origin : origin + '/') + 'study-abroad/' });
  await until(() => evaluate("document.querySelectorAll('#roadmap-years .rm-month').length === 29 && document.querySelectorAll('#roadmap-years-standard .rm-month').length === 36"), 'both study-abroad roadmaps');
  check('Roadmap sits below the study-abroad map', await evaluate("Boolean(document.querySelector('.workspace').compareDocumentPosition(document.querySelector('#research-roadmap')) & Node.DOCUMENT_POSITION_FOLLOWING)"));
  check('Roadmap year row is not restyled by page header rules', await evaluate("document.querySelector('.research-roadmap header') === null && getComputedStyle(document.querySelector('#roadmap-title')).marginBottom === '0px'"));
  check('Both roadmap plans have one continuous table', await evaluate("document.querySelectorAll('.rm-year').length === 2 && document.querySelectorAll('.rm-scroll').length === 2 && [...document.querySelectorAll('#roadmap-years .rm-year-cell strong')].map(e => e.textContent).join() === '2026,2027,2028,2029'"));
  check('Combined roadmap scrolls sideways inside its panel', await evaluate("(() => { const e = document.querySelector('.rm-scroll'); return e.scrollWidth > e.clientWidth * 2; })()"));
  check('Early graduation roadmap has 29 months through Feb 2029', await evaluate("document.querySelectorAll('#roadmap-years .rm-month').length"), 29);
  check('December graduation roadmap runs through September 2029', await evaluate("document.querySelectorAll('#roadmap-years-standard .rm-month').length"), 36);
  check('Standard graduation plan marks Fall 2029 application and arrival months', await evaluate("(() => { const a=[...document.querySelectorAll('#roadmap-years-standard .rm-month.rm-apply')].map(e=>e.querySelector('strong').textContent).join(); const start=document.querySelector('#roadmap-years-standard .rm-month.rm-admit'); return a==='9월,10월,11월,12월' && start?.querySelector('strong').textContent==='9월' && start.textContent.includes('PhD 입학 목표'); })()"));
  check('Both roadmaps have one deadline lane', await evaluate("[...document.querySelectorAll('.rm-year')].every(e=>e.querySelectorAll('.rm-row:not(.rm-months):not(.rm-years-row)').length===1)"));
  check('Cards are coloured by field like the main page chips', await evaluate("(() => { const c = id => getComputedStyle(document.querySelector(`.rm-event[data-id=\"${id}\"] .rm-when`)).color; return c('CVPR-2027-deadline') === 'rgb(37, 99, 235)' && c('IROS-2027-deadline') === 'rgb(15, 136, 123)' && c('IV-2027-deadline') === 'rgb(128, 82, 189)'; })()"));
  check('Cards show only venue and date, with the label kept in the tooltip', await evaluate("document.querySelectorAll('.rm-detail').length === 0 && document.querySelector('.rm-event[data-id=\"RSS-2027-final\"]').title.includes('초청자만')"));
  check('Roadmap Korean heading renders', await evaluate("document.querySelector('#roadmap-title').textContent"), '논문 투고 계획');
  check('Roadmap heading omits decorative metadata', await evaluate("document.querySelector('.rm-eyebrow, #roadmap-count, .rm-scroll-hint, .rm-heading p') === null"));
  check('No separate decision or conference-presentation lanes', await evaluate("document.querySelector('.rm-talk, .rm-decision, .rm-event.rm-talk, .rm-event.rm-decision') === null"));
  check('Acceptance result appears in small text on the deadline card', await evaluate("document.querySelector('.rm-event[data-id=\"ICML-2027-deadline\"] .rm-notification').textContent.includes('2027.05.03')"));
  await click('#roadmap-confirmed');
  check('Confirmed-only hides all estimates', await evaluate("document.querySelectorAll('.rm-estimate').length"), 0);
  await click('#roadmap-confirmed');
  await click('[data-rm-category="driving"]');
  check('Roadmap field filter works', await evaluate("[...document.querySelectorAll('.rm-event-head strong')].every(e=>/^(IV|ITSC) /.test(e.textContent))"));
  await click('[data-rm-category="all"]');
  await evaluate("document.querySelector('#roadmap-year').value='2028';document.querySelector('#roadmap-year').dispatchEvent(new Event('change'))");
  check('Roadmap year filter works in both plans', await evaluate("document.querySelectorAll('#roadmap-years .rm-month').length === 12 && document.querySelectorAll('#roadmap-years-standard .rm-month').length === 12 && document.querySelectorAll('#roadmap-years .rm-year-cell').length === 1"));
  check('Fall 2028 PhD target included', await evaluate("document.querySelector('.rm-application').textContent.includes('Fall 2028')"));
  check('September 2028 PhD start is highlighted', await evaluate("(() => { const e=document.querySelector('.rm-month.rm-admit'); return e?.querySelector('strong').textContent === '9월' && e.textContent.includes('PhD 입학 목표') && document.querySelectorAll('.rm-cell.rm-admit').length === 1; })()"));
  check('Three semesters end with August 2028 early graduation', await evaluate("(() => { const m=[...document.querySelectorAll('#roadmap-years .rm-month')].map(e=>e.textContent); return m[7].includes('조기졸업') && m[8].includes('PhD 입학 목표') && !m.some(t=>t.includes('석사 4학기')); })()"));
  check('Four-semester plan graduates in December 2028', await evaluate("(() => { const m=[...document.querySelectorAll('#roadmap-years-standard .rm-month')].map(e=>e.textContent); return m[11].includes('졸업 예정') && m[8].includes('석사 4학기') && document.querySelector('#roadmap-years-standard .rm-application').textContent.includes('Fall 2029'); })()"));
  check('School admissions table has 12 sourced CS PhD programs', await evaluate("document.querySelectorAll('#cs-admissions tbody tr').length === 12 && [...document.querySelectorAll('#cs-admissions tbody a')].every(a=>a.href.startsWith('https://'))"));
  check('Admissions show a start-to-end period for every school', await evaluate("document.querySelectorAll('#cs-admissions tbody .ca-period').length === 12 && [...document.querySelectorAll('#cs-admissions tbody .ca-period')].every(e=>e.textContent.includes('~'))"));
  check('Unknown openings stay explicitly unconfirmed', await evaluate("document.querySelectorAll('#cs-admissions tbody .ca-period').length === 12 && [...document.querySelectorAll('#cs-admissions tbody .ca-period')].filter(e=>e.textContent.includes('시작일 미공개')).length === 3"));
  check('Both PhD entry plans show application and optional outreach windows', await evaluate("document.querySelectorAll('#cs-admissions .ca-plans>div').length === 2 && [...document.querySelectorAll('#cs-admissions .ca-plans>div')].every(e=>e.textContent.includes('교수 컨택(선택)') && e.textContent.includes('원서 접수 예상'))"));
  check('Contact guidance distinguishes policies with official links', await evaluate("document.querySelectorAll('#cs-admissions .ca-contact-rules a').length === 3 && document.querySelector('#contact-title').textContent.includes('컨택')"));
  await evaluate("document.querySelector('#roadmap-year').value='2027';document.querySelector('#roadmap-year').dispatchEvent(new Event('change'))");
  check('Fall 2028 applications are planned for September–December 2027', await evaluate("(() => { const months=[...document.querySelectorAll('.rm-month.rm-apply')].map(e=>e.querySelector('strong').textContent).join(); return months==='9월,10월,11월,12월' && document.querySelectorAll('.rm-cell.rm-apply').length===4 && document.querySelector('.rm-application').textContent.includes('2027.09–12'); })()"));
  await evaluate("document.querySelector('#roadmap-year').value='all';document.querySelector('#roadmap-year').dispatchEvent(new Event('change'));document.querySelector('#research-roadmap').scrollIntoView()");
  const wheelOverTable = async deltaY => {
    const point = await evaluate("(() => { const r = document.querySelector('.rm-scroll').getBoundingClientRect(); return { x: r.x + r.width / 2, y: Math.max(r.top, 0) + 120 }; })()");
    await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', deltaX: 0, deltaY, ...point });
    await sleep(200);
  };
  await evaluate("document.querySelector('.rm-scroll').scrollIntoView({ block: 'start' }); document.querySelector('.rm-scroll').scrollLeft = 0; window.addEventListener('wheel', e => { window.__wheelPrevented = e.defaultPrevented; }, { passive: true })");
  const pageY = await evaluate('scrollY');
  await wheelOverTable(300);
  check('Wheel down over the roadmap scrolls it right, not the page', await evaluate(`document.querySelector('.rm-scroll').scrollLeft > 200 && scrollY === ${pageY}`));
  const rightPosition = await evaluate("document.querySelector('.rm-scroll').scrollLeft");
  await wheelOverTable(-200);
  check('Wheel up over the roadmap scrolls it left', await evaluate(`document.querySelector('.rm-scroll').scrollLeft < ${rightPosition} && scrollY === ${pageY}`));
  await evaluate("(s => { s.scrollLeft = s.scrollWidth; })(document.querySelector('.rm-scroll'))");
  await wheelOverTable(100);
  check('Wheel at the right end of the roadmap is left to the page', await evaluate('window.__wheelPrevented'), false);
  await evaluate("document.querySelector('.rm-scroll').scrollLeft = 0");
  const shiftClick = async selector => {
    const point = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, modifiers: 8, ...point });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, modifiers: 8, ...point });
  };
  const openPages = async () => (await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`).then(r => r.json())).filter(t => t.type === 'page').length;
  const markTarget = '.rm-event[data-id="CVPR-2027-deadline"]';
  const isMarked = () => evaluate(`document.querySelector(${JSON.stringify(markTarget)}).classList.contains('rm-marked')`);
  const pagesBefore = await openPages();
  await shiftClick(markTarget);
  check('Shift+click marks a conference card with a red border', await evaluate(`(el => el.classList.contains('rm-marked') && getComputedStyle(el).borderTopColor === 'rgb(220, 38, 38)' && getComputedStyle(el).borderTopStyle === 'solid')(document.querySelector(${JSON.stringify(markTarget)}))`));
  await sleep(400);
  check('Shift+click does not open the source in a new window', await openPages(), pagesBefore);
  await click('[data-rm-category="ai"]');
  check('Red mark survives a filter redraw', await isMarked());
  await click('[data-rm-category="all"]');
  await cdp('Page.reload');
  await until(() => evaluate("document.querySelectorAll('#roadmap-years .rm-month').length === 29 && document.querySelectorAll('#roadmap-years-standard .rm-month').length === 36"), 'roadmaps after reload');
  check('Red mark persists after reload', await isMarked());
  await shiftClick(markTarget);
  check('Second Shift+click removes the red mark', await isMarked(), false);
  await shiftClick(markTarget);
  await evaluate("document.querySelector('#research-roadmap').scrollIntoView()");
  await screenshot('roadmap-desktop.png');
  check('Study-abroad desktop has no page overflow', await evaluate('document.documentElement.scrollWidth <= innerWidth'));
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate("document.querySelector('#research-roadmap').scrollIntoView()");
  check('Roadmap scrolls within mobile page', await evaluate("(() => {const e=document.querySelector('.rm-scroll');e.scrollLeft=400;return e.scrollLeft>0 && document.documentElement.scrollWidth<=innerWidth;})()"));
  await screenshot('roadmap-mobile.png');
  await cdp('Page.navigate', { url: origin }); await loaded();

  const baselineErrors = [...errors];
  on('Fetch.requestPaused', async ({ requestId }) => {
    await cdp('Fetch.fulfillRequest', { requestId, responseCode: 503, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{"error":"test unavailable"}').toString('base64') });
  });
  intentionallyFailing = true;
  await cdp('Fetch.enable', { patterns: [{ urlPattern: '*'+dataPath, requestStage: 'Request' }] });
  await evaluate("document.dispatchEvent(new Event('visibilitychange'))");
  await until(() => evaluate("!document.querySelector('#load-error').hidden"), 'retained-data error message');
  check('Network error keeps last loaded rows', await count(), 19);
  check('Network error explains retained data', await evaluate("document.querySelector('#load-error').textContent.includes('마지막으로 불러온')"));
  await cdp('Page.reload');
  await until(() => evaluate("document.querySelector('#load-error') && !document.querySelector('#load-error').hidden"), 'initial-load error message');
  check('Initial load failure is visible', await evaluate("document.querySelector('#load-error').textContent.includes('불러오지 못')"));
  await cdp('Fetch.disable'); intentionallyFailing = false;
  await cdp('Page.reload'); await loaded(); check('Recovered API hides error banner', await evaluate("document.querySelector('#load-error').hidden"));
  check('No browser console, runtime, or resource errors during normal use', baselineErrors, []);

  await writeFile(join(artifacts, 'browser-report.json'), JSON.stringify({ origin, testedAt: new Date().toISOString(), checks, errors, screenshots: ['desktop.png', 'mobile.png', 'mobile-detail.png', 'roadmap-desktop.png', 'roadmap-mobile.png'], venueCount: initial.conferences.length }, null, 2));
  console.log(`\n${checks.length} browser checks passed. Artifacts: ${artifacts}`);
} catch (error) {
  await writeFile(join(artifacts, 'browser-report.json'), JSON.stringify({ origin, testedAt: new Date().toISOString(), checks, errors, failure: error.stack }, null, 2));
  console.error(error); process.exitCode = 1;
} finally {
  socket?.close();
  if (browser && browser.exitCode === null) { browser.kill(); await Promise.race([new Promise(resolve => browser.once('exit', resolve)), sleep(3000)]); }
  if (profile.startsWith(`${artifacts}\\`) || profile.startsWith(`${artifacts}/`)) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
}
