import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('degree roadmap targets three-semester graduation and leaves the visiting term blank', async () => {
  const html = await read('../public/index.html');
  assert.match(html, /id="degree-plan-title">Graduation Roadmap<\/h2>/);
  for (const course of ['자료구조', '운영체제', '컴퓨터아키텍처']) {
    assert.ok(html.includes(`<li>(보충과목) ${course}</li>`));
  }
  assert.ok(html.includes('<h1 id="plan-title">Plan</h1>'));
  assert.doesNotMatch(html, /Yonsei University|PERSONAL RESEARCH PLAN|SEMESTER 0/);
  assert.match(html, /2027\.03 → 2028\.08/);
  assert.match(html, /미국 방문연구원 · Research Lab/);
  assert.match(html, /class="semester-placeholder"/);
  assert.doesNotMatch(html, /degree-summary-grid|MAJOR CREDITS|논문·졸업 마무리|id="submission-plan"|id="deadline-flow"/);
  assert.equal((html.match(/class="semester-targets"/g) || []).length, 3);
});

test('saved conferences have redundant refresh-safe persistence and requirements are interactive', async () => {
  const [html, app, css] = await Promise.all([
    read('../public/index.html'),
    read('../public/app.js'),
    read('../public/theme-dark.css'),
  ]);
  assert.match(app, /SAVED_COOKIE = 'paper_schedule_saved_v1'/);
  assert.match(app, /Max-Age=31536000/);
  assert.match(app, /persistSavedIds\(state\.saved\)/);
  assert.equal((html.match(/data-requirement-row=/g) || []).length, 6);
  assert.match(app, /REQUIREMENTS_KEY = 'papertrail-degree-requirements'/);
  assert.match(css, /text-decoration-line:line-through/);
});
