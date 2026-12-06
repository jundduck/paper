const STATIC_MODE = document.querySelector('meta[name="paper-mode"]')?.content === "static";
const paths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  bookmark: '<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z"/>',
  route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18h3a3 3 0 0 0 3-3v-1a3 3 0 0 0-3-3h-1a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
  moon: '<path d="M20.5 14.4A8.5 8.5 0 0 1 9.6 3.5 8.5 8.5 0 1 0 20.5 14.4Z"/>',
  shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
  refresh: '<path d="M20 8a8 8 0 0 0-14-3L3 8m0-5v5h5M4 16a8 8 0 0 0 14 3l3-3m0 5v-5h-5"/>',
  stack: '<path d="m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5m-18 5 9 5 9-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7 3v4c0 2 5 5 5 5s5-3 5-5V3M7 21v-4c0-2 5-5 5-5s5 3 5 5v4"/>',
  book: '<path d="M12 5v15M3 4c3-1 6-1 9 1 3-2 6-2 9-1v15c-3-1-6-1-9 1-3-2-6-2-9-1Z"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  sort: '<path d="M8 4v16m-4-4 4 4 4-4M16 20V4m-4 4 4-4 4 4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
  'arrow-up-right': '<path d="M6 18 18 6M6 6h12v12"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  infinity: '<path d="M12 12c-4-8-10-5-10 0s6 8 10 0 10-5 10 0-6 8-10 0Z"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.info}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
const $ = selector => document.querySelector(selector);
const THEME_KEY = 'papertrail-theme';
function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  const toggle = document.querySelector('#theme-toggle');
  if (toggle) {
    const dark = next === 'dark';
    toggle.innerHTML = icon(dark ? 'sun' : 'moon');
    toggle.setAttribute('aria-label', dark ? '밝은 테마로 변경' : '어두운 테마로 변경');
    toggle.title = dark ? '밝은 테마로 변경' : '어두운 테마로 변경';
    toggle.setAttribute('aria-pressed', String(dark));
  }
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = next === 'dark' ? '#000000' : '#f6f8fb';
}
applyTheme(document.documentElement.dataset.theme);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' ? escapeHtml(url.href) : '#'; } catch { return '#'; } };
const categories = { ai: 'AI', robotics: 'Robotics', driving: 'Autonomous Driving' };
const zoneNames = { 'Asia/Seoul': 'KST', 'Etc/GMT+12': 'AoE', UTC: 'UTC' };
const DAY = 86400000;
const storage = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private mode keeps session state. */ } },
};
const SAVED_KEY = 'papertrail-saved';
const SAVED_COOKIE = 'paper_schedule_saved_v1';
const REQUIREMENTS_KEY = 'papertrail-degree-requirements';
const requirementIds = new Set(['major', 'gpa', 'english', 'exam', 'thesis', 'supplement']);
function readSavedCookie() {
  try {
    const raw = document.cookie.split('; ').find(value => value.startsWith(`${SAVED_COOKIE}=`))?.slice(SAVED_COOKIE.length + 1);
    const value = raw ? JSON.parse(decodeURIComponent(raw)) : [];
    return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}
function readSavedIds() {
  const local = storage.get(SAVED_KEY, []);
  return [...new Set([...(Array.isArray(local) ? local : []), ...readSavedCookie()].filter(id => typeof id === 'string'))];
}
function persistSavedIds(saved) {
  const value = [...saved];
  try {
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${SAVED_COOKIE}=${encodeURIComponent(JSON.stringify(value))}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
  } catch { /* localStorage remains the primary store. */ }
  storage.set(SAVED_KEY, value);
}
const initialSaved = readSavedIds();
const normalizeMemos = value => value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).filter(([, memo]) => typeof memo === 'string').map(([id, memo]) => [id, memo.slice(0, 200)]))
  : {};
const initialMemos = normalizeMemos(storage.get('papertrail-memos', {}));
const normalizePlanStatuses = value => value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).filter(([, status]) => ['planned', 'submitted', 'accepted', 'rejected'].includes(status)))
  : {};
const initialPlanStatuses = normalizePlanStatuses(storage.get('papertrail-plan-status', {}));
const initialRequirements = storage.get(REQUIREMENTS_KEY, []);
const state = {
  conferences: [], sync: {}, category: 'all', nav: 'all', search: '', year: 'all', status: 'all',
  timezone: storage.get('papertrail-timezone', 'Asia/Seoul'), saved: new Set(Array.isArray(initialSaved) ? initialSaved.filter(x => typeof x === 'string') : []),
  memos: initialMemos, planStatuses: initialPlanStatuses,
  requirementsDone: new Set(Array.isArray(initialRequirements) ? initialRequirements.filter(id => requirementIds.has(id)) : []),
  reverse: false, loaded: false,
};
if (!(state.timezone in zoneNames)) state.timezone = 'Asia/Seoul';
$('#timezone').value = state.timezone;
let loading = false;
let toastTimer;
let refreshTimer;
let dialogReturnFocus = null;

function openDialog() {
  if ($('#detail-dialog').open) return;
  const active = document.activeElement;
  dialogReturnFocus = active?.dataset?.detail
    ? `${active.classList.contains('venue-details') ? '.venue-details' : ''}[data-detail="${CSS.escape(active.dataset.detail)}"]`
    : active?.dataset?.planVenue ? `[data-plan-venue="${CSS.escape(active.dataset.planVenue)}"]`
    : active?.id ? `#${CSS.escape(active.id)}` : null;
  $('#detail-dialog').showModal();
}

function dateOnly(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value || ''); }
function parts(value, zone = state.timezone) {
  if (!value) return null;
  if (dateOnly(value)) { const [year, month, day] = value.split('-'); return { year, month, day }; }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
}
function dateKey(value, zone = state.timezone) { const p = parts(value, zone); return p ? `${p.year}-${p.month}-${p.day}` : ''; }
function dateText(value, withTime = false) { const p = parts(value); return p ? `${p.year}.${p.month}.${p.day}${withTime && p.hour ? ` ${p.hour}:${p.minute} ${zoneNames[state.timezone]}` : ''}` : '확인 대기'; }
function longDate(value) { const p = parts(value); return p ? `${p.year}년 ${Number(p.month)}월 ${Number(p.day)}일${p.hour ? ` ${p.hour}:${p.minute} (${zoneNames[state.timezone]})` : ' · 시각 미발표'}` : '공식 발표 확인 대기'; }
function daysUntil(value) { if (!value) return null; return dateOnly(value) ? Math.round((Date.parse(value) - Date.parse(dateKey(new Date().toISOString()))) / DAY) : Math.ceil((Date.parse(value) - Date.now()) / DAY); }
function isPast(value) { return dateOnly(value) ? value < dateKey(new Date().toISOString()) : Date.parse(value) <= Date.now(); }
function statusOf(c) { return c.type === 'journal' || c.status === 'rolling' ? 'rolling' : !c.deadline ? 'pending' : isPast(c.deadline) ? 'closed' : 'upcoming'; }
function periodText(c) { if (!c.startDate) return c.type === 'journal' ? '저널 · 개최 일정 없음' : '개최일 확인 대기'; const start = parts(c.startDate); const end = parts(c.endDate); if (!end || c.startDate === c.endDate) return dateText(c.startDate); return `${start.year}.${start.month}.${start.day} – ${start.year === end.year ? '' : `${end.year}.`}${end.month}.${end.day}`; }
function badge(c) { return `<span class="category-badge ${escapeHtml(c.category)}"><i class="dot ${escapeHtml(c.category)}"></i>${escapeHtml(categories[c.category] || c.category)}</span>`; }
function sourceWarning(c) { return c.syncStatus === 'error' ? '출처 연결 실패 · 마지막 확인값' : c.syncStatus === 'review' ? '원문 변경 감지 · 재확인 필요' : !c.verifiedAt ? '원문 확인 필요' : ''; }
function showToast(message) { clearTimeout(toastTimer); $('#toast').textContent = message; $('#toast').hidden = false; toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4500); }

// Day used only for ordering: the official deadline, or for an unannounced edition the
// previous edition's deadline shifted by the edition gap (annual +1y, biennial ICCV/ECCV +2y).
function sortDay(c) {
  if (c.deadline) return dateOnly(c.deadline) ? c.deadline : dateKey(c.deadline);
  const previous = c.previousDeadline;
  const year = Number(c.year);
  if (!previous || !Number.isInteger(previous.edition) || !Number.isInteger(year) || !dateOnly(previous.date)) return '';
  return `${Number(previous.date.slice(0, 4)) + year - previous.edition}${previous.date.slice(4)}`;
}
function filteredConferences() {
  return state.conferences.filter(c => (state.nav !== 'saved' || state.saved.has(c.id)) && (state.category === 'all' || state.category === c.category) && (state.year === 'all' || String(c.year) === state.year) && (state.status === 'all' || statusOf(c) === state.status) && `${c.acronym} ${c.name} ${c.year ?? ''} ${c.location ?? ''}`.toLowerCase().includes(state.search.toLowerCase())).sort((a, b) => {
    const rank = { upcoming: 0, pending: 0, closed: 1, rolling: 2 };
    const group = rank[statusOf(a)] - rank[statusOf(b)];
    if (group) return group;
    const direction = state.reverse ? -1 : 1;
    const dayA = sortDay(a);
    const dayB = sortDay(b);
    if (dayA !== dayB) return !dayA ? 1 : !dayB ? -1 : (dayA < dayB ? -1 : 1) * direction;
    if (Boolean(a.deadline) !== Boolean(b.deadline)) return a.deadline ? -1 : 1;
    const exact = a.deadline && b.deadline ? Date.parse(a.deadline) - Date.parse(b.deadline) : 0;
    if (exact) return exact * direction;
    return a.acronym.localeCompare(b.acronym) * direction;
  });
}
function renderStats() {
  $('#nav-total').textContent = state.conferences.length;
  $('#nav-saved').textContent = state.conferences.filter(c => state.saved.has(c.id)).length;

  const today = parts(new Date().toISOString(), 'Asia/Seoul');
  $('#today-date').textContent = `${today.year}. ${today.month}. ${today.day}`;
  $('#today-weekday').textContent = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', weekday: 'long' }).format(new Date());
}
function previousDeadlineMarkup(c) {
  const previous = c.previousDeadline;
  if (!previous || !Number.isInteger(previous.edition) || !/^\d{4}-\d{2}-\d{2}$/.test(previous.date || '')) return '';
  const time = /^\d{2}:\d{2}$/.test(previous.time || '') ? ` ${previous.time}` : '';
  const timezone = previous.timezone ? ` ${escapeHtml(previous.timezone)}` : '';
  return `<a class="previous-deadline" href="${safeUrl(previous.sourceUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(previous.sourceName || '직전 회차 공식 일정')}">이전 ${previous.edition} 회차 마감 · <strong>${escapeHtml(previous.date.replaceAll('-', '.'))}${time}${timezone}</strong>${icon('arrow-up-right')}</a>`;
}
function milestoneDate(value) {
  const p = parts(value);
  if (!p) return { date: '확인 대기', time: '' };
  return { date: `${p.year}.${p.month}.${p.day}`, time: p.hour ? `${p.hour}:${p.minute} ${zoneNames[state.timezone]}` : '시각 미발표' };
}
function milestoneLine({ label, value, time = '', url = '', title = '', primary = false, previous = false, status = '' }) {
  const tag = safeUrl(url) === '#' ? 'div' : 'a';
  const link = tag === 'a' ? ` href="${safeUrl(url)}" target="_blank" rel="noopener noreferrer"` : '';
  const tooltip = title ? ` title="${escapeHtml(title)}"` : '';
  return `<${tag} class="milestone-row${primary ? ' primary' : ''}${previous ? ' previous' : ''}"${link}${tooltip}><span class="milestone-label">${escapeHtml(label)}</span><span class="milestone-value">${primary ? '<strong>' : ''}${escapeHtml(value)}${primary ? '</strong>' : ''}${time ? ` <span class="milestone-time">(${escapeHtml(time)})</span>` : ''}</span>${status ? `<span class="deadline-status ${status === '마감됨' ? 'closed' : 'open'}">${escapeHtml(status)}</span>` : ''}${tag === 'a' ? icon('arrow-up-right') : ''}</${tag}>`;
}
function previousMilestone(c) {
  const previous = c.previousDeadline;
  if (!previous || !Number.isInteger(previous.edition) || !/^\d{4}-\d{2}-\d{2}$/.test(previous.date || '')) return '';
  const time = previous.time ? `${previous.time}${previous.timezone ? ` ${previous.timezone}` : ''}` : previous.timezone ? `${previous.timezone} · 시각 미발표` : '시각 미발표';
  return milestoneLine({ label: `previous submission (${previous.edition})`, value: previous.date.replaceAll('-', '.'), time, url: previous.sourceUrl, title: previous.sourceName, previous: true });
}
function notificationMilestone(c) {
  if (c.type === 'journal') {
    const policy = c.notificationPolicy;
    return milestoneLine({ label: 'notification', value: policy?.label || '심사 후 개별 안내', url: policy?.sourceUrl, title: policy?.sourceName });
  }
  if (c.notificationDate) {
    const shown = milestoneDate(c.notificationDate);
    return milestoneLine({ label: 'notification', value: shown.date, time: shown.time, url: c.notification?.sourceUrl || c.sourceUrl, title: c.notification?.sourceName || c.sourceName });
  }
  const value = c.notification;
  if (!value || !Number.isInteger(value.edition) || !/^\d{4}-\d{2}-\d{2}$/.test(value.date || '')) return milestoneLine({ label: 'notification', value: '확인 대기' });
  const previous = value.edition !== c.year;
  return milestoneLine({ label: previous ? `previous notification (${value.edition})` : 'notification', value: value.date.replaceAll('-', '.'), time: '시각 미발표', url: value.sourceUrl, title: value.sourceName, previous });
}
function deadlineMarkup(c) {
  const status = statusOf(c);
  if (status === 'rolling') return `<div class="milestone-list">${milestoneLine({ label: 'submission deadline', value: '상시 투고', primary: true })}${notificationMilestone(c)}</div>`;
  const rows = [];
  if (c.abstractDeadline) {
    const shown = milestoneDate(c.abstractDeadline);
    rows.push(milestoneLine({ label: c.acronym === 'CVPR' ? 'paper registration' : 'abstract', value: shown.date, time: shown.time, url: c.sourceUrl, title: c.sourceName }));
  }
  if (c.deadline) {
    const shown = milestoneDate(c.deadline);
    rows.push(milestoneLine({ label: 'submission deadline', value: shown.date, time: shown.time, url: c.sourceUrl, title: c.sourceName, primary: true, status: status === 'closed' ? '마감됨' : '' }));
  } else {
    rows.push(milestoneLine({ label: 'submission deadline', value: '확인 대기', primary: true }));
    rows.push(previousMilestone(c));
  }
  if (c.finalPaperDeadline) {
    const shown = milestoneDate(c.finalPaperDeadline);
    rows.push(milestoneLine({ label: 'final paper', value: shown.date, time: shown.time, url: c.sourceUrl, title: `${c.sourceName || '공식 일정'} · 초청 대상` }));
  }
  rows.push(notificationMilestone(c));
  return `<div class="milestone-list">${rows.join('')}</div>`;
}
function acceptanceMarkup(c, detailed = false) {
  const history = (c.acceptanceHistory || []).filter(a => Number.isFinite(a.rate) && a.rate >= 0 && a.rate <= 100 && Number.isInteger(a.year)).slice().sort((a, b) => b.year - a.year);
  if (!history.length) return `<span class="acceptance-unknown">미확인</span>${detailed ? `<small>${escapeHtml(c.acceptanceNotes || '공개 통계 미확인')}</small>` : '<div class="acceptance-meta">공개 통계 미확인</div>'}`;
  return (detailed ? history : history.slice(0, 1)).map(a => `<div class="acceptance-entry"><a class="acceptance-rate" href="${safeUrl(a.sourceUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(c.acronym)} ${escapeHtml(a.yearLabel || `${a.year}년`)} 채택률 ${a.approximate ? '약 ' : ''}${a.rate}% 출처" title="${escapeHtml(a.sourceName)}">${a.approximate ? '약 ' : ''}${a.rate}%${icon('arrow-up-right')}</a><div class="acceptance-meta">${escapeHtml(a.yearLabel || String(a.year))} · ${escapeHtml(a.track)}</div>${detailed ? `<small>${escapeHtml(a.sourceName)}${a.accepted != null && a.submitted != null ? ` · 채택 ${Number(a.accepted).toLocaleString()} / 제출 ${Number(a.submitted).toLocaleString()}편` : ''}<br>${escapeHtml(a.notes || '')}<br>자료 확인: ${escapeHtml(a.checkedAt)}</small>` : ''}</div>`).join('') + (detailed ? `<small>${escapeHtml(c.acceptanceNotes)}</small>` : '');
}
function savedPlanEntries() {
  const rank = { upcoming: 0, pending: 0, closed: 1, rolling: 2 };
  return state.conferences.filter(c => state.saved.has(c.id)).sort((a, b) => {
    const group = rank[statusOf(a)] - rank[statusOf(b)];
    if (group) return group;
    const dayA = sortDay(a);
    const dayB = sortDay(b);
    if (dayA !== dayB) return !dayA ? 1 : !dayB ? -1 : dayA < dayB ? -1 : 1;
    if (Boolean(a.deadline) !== Boolean(b.deadline)) return a.deadline ? -1 : 1;
    return a.acronym.localeCompare(b.acronym);
  });
}
function renderDeadlineFlow() {
  const conferences = savedPlanEntries().filter(c => statusOf(c) !== 'rolling');
  if (!conferences.length) {
    $('#deadline-flow').innerHTML = '<div class="flow-loading plan-flow-empty"><strong>저장한 학회가 아직 없습니다.</strong><span>전체 일정에서 북마크를 누르면 이곳에 투고 흐름이 만들어집니다.</span><button class="button secondary" data-plan-browse>학회 저장하러 가기</button></div>';
    return;
  }
  $('#deadline-flow').innerHTML = conferences.map(c => {
    const status = statusOf(c);
    const confirmed = Boolean(c.deadline);
    const shown = confirmed ? milestoneDate(c.deadline) : null;
    const previous = c.previousDeadline;
    const supporting = confirmed
      ? shown.time
      : previous?.date ? `직전 ${previous.edition} 회차 · ${previous.date.replaceAll('-', '.')}` : '공식 일정 발표 대기';
    const venuePeriod = c.startDate ? periodText(c) : '개최일 확인 대기';
    return `<div class="flow-step" role="listitem" data-flow-id="${escapeHtml(c.id)}" data-flow-status="${confirmed ? status : 'pending'}" data-flow-sort="${escapeHtml(sortDay(c))}">
      <a class="flow-card" href="${safeUrl(c.website || c.sourceUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(c.acronym)} ${c.year || ''} 공식 홈페이지 열기">
        <span class="flow-card-top"><span><i class="dot ${escapeHtml(c.category)}"></i>${escapeHtml(c.acronym)} <small>${c.year || ''}</small></span>${confirmed ? `<em>${status === 'closed' ? '마감됨' : '공식'}</em>` : ''}</span>
        <strong>${confirmed ? escapeHtml(shown.date) : '확인 대기'}</strong>
        <span class="flow-supporting">${escapeHtml(supporting)}</span>
        <span class="flow-period">${escapeHtml(venuePeriod)}</span>
      </a>
    </div>`;
  }).join('');
}
function notificationSortDay(c) {
  if (c.notificationDate) return dateKey(c.notificationDate);
  if (c.notification?.edition === c.year && dateOnly(c.notification.date)) return c.notification.date;
  return '';
}
function nextSubmissionTarget(c) {
  const decision = notificationSortDay(c);
  const earliest = [decision, sortDay(c)].sort().at(-1);
  const alternatives = state.conferences.filter(candidate => candidate.id !== c.id);
  const dated = decision ? alternatives.filter(candidate => candidate.deadline
    && statusOf(candidate) === 'upcoming' && sortDay(candidate) > earliest)
    .sort((a, b) => sortDay(a).localeCompare(sortDay(b))) : [];
  const rolling = alternatives.filter(candidate => candidate.type === 'journal' && candidate.category === c.category);
  return dated.find(candidate => state.saved.has(candidate.id) && candidate.category === c.category)
    || dated.find(candidate => candidate.category === c.category)
    || rolling.find(candidate => state.saved.has(candidate.id))
    || rolling[0]
    || dated.find(candidate => state.saved.has(candidate.id))
    || dated[0];
}
function planDeadlineText(c) {
  if (c.type === 'journal') return '상시 투고';
  if (!c.deadline) return '공식 마감 확인 대기';
  const shown = milestoneDate(c.deadline);
  return `${shown.date}${shown.time ? ` · ${shown.time}` : ''}`;
}
function planNotificationText(c) {
  if (c.type === 'journal') return c.notificationPolicy?.label || '심사 후 개별 안내';
  if (c.notificationDate) return milestoneDate(c.notificationDate).date;
  if (c.notification?.date) return `${c.notification.edition === c.year ? '' : `직전 ${c.notification.edition} · `}${c.notification.date.replaceAll('-', '.')}`;
  return '결과 일정 확인 대기';
}
const planStatusLabels = { planned: '계획', submitted: '투고 완료', accepted: 'Accept', rejected: 'Reject' };

function mapPlacement(index) {
  return [2, 3, 4].map(columns => {
    const row = Math.floor(index / columns);
    const offset = index % columns;
    const reverse = row % 2 === 1;
    const column = reverse ? columns - offset : offset + 1;
    const down = offset === columns - 1;
    const x = down ? 0 : reverse ? -1 : 1;
    const angle = down ? 90 : reverse ? 180 : 0;
    return `--row-${columns}:${row + 1};--col-${columns}:${column};--x-${columns}:${x};--y-${columns}:${Number(down)};--angle-${columns}:${angle}deg`;
  }).join(';');
}

let renderedPlanMarkup;
function renderSubmissionPlan() {
  const saved = savedPlanEntries();
  const markup = saved.length ? saved.map((c, index) => {
    const status = state.planStatuses[c.id] || 'planned';
    const deadline = c.type === 'journal' ? '상시 투고' : c.deadline ? dateText(c.deadline) : '마감 확인 대기';
    const connector = index + 1 < saved.length ? '<span class="map-arrow" aria-hidden="true"></span>' : '';
    return `<div class="submission-map-node" role="listitem" style="${mapPlacement(index)};--step:${index}">
      <button class="submission-map-card" type="button" data-plan-venue="${escapeHtml(c.id)}" data-status="${status}" data-deadline-status="${statusOf(c)}" aria-haspopup="dialog">
        <span class="map-venue"><strong>${escapeHtml(c.acronym)}</strong><small>${c.year || '저널'}</small></span>
        <span class="map-deadline">${escapeHtml(deadline)}</span>
        ${status !== 'planned' ? `<span class="map-status">${planStatusLabels[status]}</span>` : ''}
      </button>${connector}
    </div>`;
  }).join('') : `<div class="plan-empty" role="listitem"><span>${icon('bookmark')}</span><strong>투고 계획에 넣을 학회를 저장해 주세요.</strong><button class="button secondary" data-plan-browse>전체 일정 보기</button></div>`;
  if (markup !== renderedPlanMarkup) {
    $('#submission-plan').innerHTML = markup;
    renderedPlanMarkup = markup;
  }
}

function showPlanDetail(id) {
  const c = state.conferences.find(item => item.id === id);
  if (!c) return;
  const next = nextSubmissionTarget(c);
  const status = state.planStatuses[id] || 'planned';
  const options = Object.entries(planStatusLabels).map(([value, label]) =>
    `<option value="${value}"${value === status ? ' selected' : ''}>${label}</option>`).join('');
  const accept = c.type === 'journal' ? '최종 원고 교정 · 출판 절차' : 'Camera-ready · 발표 준비';
  const reject = next
    ? `<a href="${safeUrl(next.website || next.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(next.acronym)} ${next.year || ''}</a><small>${escapeHtml(planDeadlineText(next))}</small>`
    : '결과 확정 후 다음 투고처 검토';
  $('#dialog-content').innerHTML = `<h2 class="dialog-title" id="dialog-title">${escapeHtml(c.acronym)} ${c.year || ''}</h2>
    <p class="dialog-subtitle">${escapeHtml(c.name)}</p>
    <dl class="detail-grid plan-detail" data-status="${status}">
      <dt>제출</dt><dd>${escapeHtml(planDeadlineText(c))}</dd>
      <dt>결과</dt><dd>${escapeHtml(planNotificationText(c))}</dd>
      <dt class="plan-accept">Accept</dt><dd class="plan-accept">${escapeHtml(accept)}</dd>
      <dt class="plan-reject">Reject</dt><dd class="plan-reject">${reject}</dd>
      <dt><label for="plan-detail-status">진행 상태</label></dt><dd><select id="plan-detail-status" data-plan-status="${escapeHtml(id)}">${options}</select></dd>
    </dl>
    <div class="dialog-actions"><a class="button secondary" href="${safeUrl(c.website || c.sourceUrl)}" target="_blank" rel="noopener noreferrer">공식 홈페이지</a></div>`;
  openDialog();
}
function renderViews() {
  const planning = state.nav === 'plan';
  $('#plan-view').hidden = !planning;
  $('#schedule-view').hidden = planning;
  $('#schedule-intro').hidden = planning;
  document.body.classList.toggle('plan-mode', planning);
}
function renderRows() {
  const rows = filteredConferences();
  $('#result-count').textContent = rows.length;
  $('#showing-count').textContent = `${state.conferences.length}개 학회·저널 중 ${rows.length}개 표시`;
  $('#conference-rows').innerHTML = rows.map(c => `<tr data-area="${escapeHtml(c.category)}">
    <td><div class="venue-main"><a class="venue-link" href="${safeUrl(c.website || c.sourceUrl)}" target="_blank" rel="noopener noreferrer" data-venue-id="${escapeHtml(c.id)}" title="${escapeHtml(c.acronym)} 공식 홈페이지 열기">${escapeHtml(c.acronym)}<span class="venue-year">${c.year || ''}</span>${icon('arrow-up-right')}</a><button class="venue-details" data-detail="${escapeHtml(c.id)}" aria-label="${escapeHtml(c.acronym)} 상세 일정">${icon('info')}</button>${c.type === 'journal' ? '<span class="venue-abbreviation">J</span>' : ''}</div><a class="venue-name" href="${safeUrl(c.website || c.sourceUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(c.name)} 공식 홈페이지 열기">${escapeHtml(c.name)}</a></td>
    <td>${deadlineMarkup(c)}${sourceWarning(c) ? `<div class="deadline-sub warning">${sourceWarning(c)}</div>` : ''}</td>
    <td><div class="${c.startDate ? 'deadline-date' : 'pending-text'}">${periodText(c)}</div>${c.location ? `<div class="location">${icon('pin')}${escapeHtml(c.location)}</div>` : ''}</td>
    <td class="acceptance-cell">${acceptanceMarkup(c)}</td>
    <td class="memo-cell"><textarea class="memo-input" data-memo="${escapeHtml(c.id)}" rows="2" maxlength="200" placeholder="메모 입력" aria-label="${escapeHtml(c.acronym)} 메모">${escapeHtml(state.memos[c.id] || '')}</textarea></td>
    <td><button class="save-button ${state.saved.has(c.id) ? 'saved' : ''}" data-save="${escapeHtml(c.id)}" aria-label="${escapeHtml(c.acronym)} ${state.saved.has(c.id) ? '저장 해제' : '저장'}" aria-pressed="${state.saved.has(c.id)}">${icon('bookmark')}</button></td></tr>`).join('');
  $('#empty-state').hidden = rows.length > 0;
  $('#list-view').hidden = rows.length === 0;
  document.querySelectorAll('[data-category]').forEach(el => { const active = el.dataset.category === state.category; el.classList.toggle('active', active); el.setAttribute('aria-pressed', active); });
  document.querySelectorAll('[data-area]').forEach(el => el.classList.toggle('active', el.dataset.area === state.category));
  document.querySelectorAll('[data-nav]').forEach(el => { const active = el.dataset.nav === state.nav; el.classList.toggle('active', active); if (active) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); });
  const title = state.nav === 'saved' ? '저장한 학회' : '전체 일정';
  $('#schedule-title').textContent = title;
}
function renderSync() {
  const s = state.sync;
  const busy = s.status === 'syncing';
  $('#refresh').disabled = busy;
  $('#refresh').classList.toggle('spinning', busy);
  const checked = s.lastAttemptAt ? dateText(s.lastAttemptAt, true) : '';
  const statusText = STATIC_MODE && s.lastAttemptAt && Date.now() - Date.parse(s.lastAttemptAt) > 3 * 3600000 ? '정기 갱신 지연 · 마지막 확인값' : busy ? '공식 출처 확인 중' : s.status === 'error' ? '갱신 실패 · 저장된 일정 표시' : s.status === 'partial' ? '일부 출처 재확인 필요' : s.lastAttemptAt ? '출처 확인 완료' : '초기 확인 데이터';
  $('#sync-summary').textContent = `${statusText}${checked ? ` · ${checked}` : ''}`;
  $('#sync-summary').title = `${s.message || ''}\n다음 갱신: ${s.nextSyncAt ? dateText(s.nextSyncAt, true) : STATIC_MODE ? '30분 간격 예약 실행 · 지연 가능' : '서버 시작 후 예약'}`;
  if (busy && !refreshTimer) refreshTimer = setTimeout(() => { refreshTimer = null; fetchData(); }, 2500);
}
function renderAll() { renderStats(); renderViews(); renderDeadlineFlow(); renderSubmissionPlan(); renderRows(); renderSync(); }

function showDetail(id) {
  const c = state.conferences.find(c => c.id === id);
  if (!c) return;
  const sourceStatus = sourceWarning(c);
  const original = c.deadline && !dateOnly(c.deadline) ? `${c.deadline.replace('T', ' ').replace(/([+-]\d\d:\d\d|Z)$/, '')} ${c.timezone || ''}` : '';
  $('#dialog-content').innerHTML = `<div class="dialog-eyebrow">${c.type === 'journal' ? 'JOURNAL' : 'CONFERENCE'} DETAILS</div><h2 class="dialog-title" id="dialog-title">${escapeHtml(c.acronym)} ${c.year || ''}</h2><p class="dialog-subtitle">${escapeHtml(c.name)}</p><div class="dialog-badges">${badge(c)}<span class="category-badge">${c.type === 'journal' ? '상시 투고 저널' : `${c.year} 학회`}</span></div>
  <dl class="detail-grid"><dt class="submission-label">Submission Deadline</dt><dd class="submission-value">${c.type === 'journal' ? '상시 투고 · 일반 논문' : escapeHtml(longDate(c.deadline))}${!c.deadline ? previousDeadlineMarkup(c) : ''}${original ? `<small>원문: ${escapeHtml(original)}</small>` : ''}${dateOnly(c.deadline) ? `<small>${escapeHtml(c.timezone || '시간대 미발표')} · 날짜만 발표되어 시간대 변환을 하지 않습니다.</small>` : ''}</dd>
  ${c.abstractDeadline ? `<dt>${c.acronym === 'CVPR' ? '논문 등록 마감' : '초록 제출 마감'}</dt><dd>${escapeHtml(longDate(c.abstractDeadline))}${isPast(c.abstractDeadline) && !isPast(c.deadline) ? '<small>사전 등록이 마감되었습니다. 기존 등록 논문의 본문 제출 여부를 공식 안내에서 확인하세요.</small>' : ''}</dd>` : ''}
  ${c.finalPaperDeadline ? `<dt>2단계 최종 논문</dt><dd>${escapeHtml(longDate(c.finalPaperDeadline))}<small>1단계 제출 후 초청받은 논문만 제출할 수 있습니다.</small></dd>` : ''}
  <dt>개최 일정</dt><dd>${periodText(c)}</dd><dt>장소</dt><dd>${escapeHtml(c.location || (c.type === 'journal' ? '해당 없음' : '발표 대기'))}</dd>
  <dt>과거 Acceptance Rate</dt><dd>${acceptanceMarkup(c, true)}</dd>
  <dt>갱신 방식</dt><dd>${c.syncMode === 'automatic' ? '공식 날짜 자동 반영' : c.syncMode === 'monitor' ? '공식 페이지 변경 감지' : '초기 자료 · 출처 접속 확인 대기'}<small>${c.syncMode === 'monitor' ? '변경 시 재확인 표시 · 날짜는 원문 검토 후 반영합니다.' : '안전하게 해석할 수 있는 일정 항목만 자동 반영합니다.'}</small></dd>
  <dt>일정 확인</dt><dd>${c.verifiedAt ? escapeHtml(dateText(c.verifiedAt, true)) : '공식 원문 재확인 필요'}<small>${escapeHtml(sourceStatus || '공식 자료를 기준으로 확인했습니다.')}</small></dd>
  ${c.sourceCheckedAt ? `<dt>최근 출처 접속</dt><dd>${escapeHtml(dateText(c.sourceCheckedAt, true))}<small>출처 접속 시각과 일정 검증 시각은 다를 수 있습니다.</small></dd>` : ''}</dl>
  ${c.notes ? `<div class="detail-note">${c.autoUpdatedFields?.length ? '<strong>초기 확인 메모 · 자동 갱신 전 기준</strong><br>' : ''}${escapeHtml(c.notes)}</div>` : ''}
  <div class="dialog-actions"><a class="button primary" href="${safeUrl(c.sourceUrl)}" target="_blank" rel="noopener noreferrer">공식 일정 확인${icon('arrow-up-right')}</a><a class="button secondary" href="${safeUrl(c.website)}" target="_blank" rel="noopener noreferrer">홈페이지${icon('arrow-up-right')}</a><button class="button secondary" data-save="${escapeHtml(c.id)}">${icon('bookmark')}${state.saved.has(c.id) ? '저장 해제' : '학회 저장'}</button></div>`;
  openDialog();
}
function showSources() {
  const s = state.sync;
  $('#dialog-content').innerHTML = `<div class="dialog-eyebrow">A NOTE ON OUR DATA</div><h2 class="dialog-title" id="dialog-title">믿을 수 있는 일정의 기준</h2><div class="source-description"><p>공식 홈페이지와 논문 모집 공고를 우선합니다. 아직 확인되지 않은 마감일은 비워두고, 저널의 일반 투고는 상시 투고로 구분합니다.</p><p>공식 출처는 <strong>${Number(s.intervalMinutes) || 60}분 간격</strong>으로 확인합니다. 이 화면은 1분마다 공개된 결과를 불러옵니다. ${STATIC_MODE ? "화면 새로고침은 최신 공개 데이터를 다시 읽습니다. 예약 실행은 지연되거나 중단될 수 있습니다." : ""} 원문 변경 직후의 즉시 반영을 보장하지는 않습니다.</p><p>지원되는 형식의 제출 마감은 자동 반영합니다. 날짜를 안전하게 읽을 수 없는 페이지의 내용이 달라지면 <strong>재확인 필요</strong>로 표시합니다. 연결 실패 시에는 마지막 확인 일정을 유지합니다. 개최 일정과 출처의 연도 전환도 원문 재확인이 필요할 수 있습니다.</p><p>마감 시각·시간대가 명시된 경우에만 한국 시간·AoE·UTC로 변환합니다. 날짜만 발표된 일정은 원문의 날짜를 그대로 표시합니다.</p><p>마지막 시도: <strong>${s.lastAttemptAt ? dateText(s.lastAttemptAt, true) : '아직 없음'}</strong><br>다음 확인: <strong>${s.nextSyncAt ? dateText(s.nextSyncAt, true) : STATIC_MODE ? '30분 간격 예약 실행 · 지연 가능' : '서버에서 예약 중'}</strong><br>${escapeHtml(s.message || '')}</p></div><div class="source-list">${state.conferences.map(c => `<div class="source-row"><a href="${safeUrl(c.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.acronym)} ${c.year || ''} ↗</a><span class="${sourceWarning(c) ? 'error' : ''}">${escapeHtml(sourceWarning(c) || (c.sourceCheckedAt ? '출처 접속 완료' : c.verifiedAt ? '초기 공식 자료 확인' : '확인 대기'))}</span></div>`).join('')}</div>`;
  openDialog();
}
function toggleSaved(id) {
  const wasSaved = state.saved.has(id);
  if (wasSaved) state.saved.delete(id); else state.saved.add(id);
  persistSavedIds(state.saved);
  renderStats(); renderDeadlineFlow(); renderSubmissionPlan(); renderRows();
  if ($('#detail-dialog').open && $('#dialog-content [data-save]')) { showDetail(id); $('#dialog-content [data-save]')?.focus(); }
  showToast(wasSaved ? '저장한 학회에서 제외했어요.' : '학회를 저장했어요. 이 브라우저에서 다시 확인할 수 있어요.');
}
async function fetchData() {
  if (loading) return;
  loading = true;
  try {
    const response = await fetch(STATIC_MODE ? './data.json' : './api/conferences', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.conferences)) throw new Error('일정 데이터 형식이 올바르지 않습니다.');
    state.conferences = payload.conferences; state.sync = payload.sync || {}; state.loaded = true;
    for (const conference of state.conferences) {
      for (const previousId of conference.previousIds || []) {
        if (state.saved.delete(previousId)) {
          state.saved.add(conference.id);
          persistSavedIds(state.saved);
        }
      }
    }
    const years = [...new Set(state.conferences.map(c => c.year).filter(Boolean))].sort();
    $('#year-filter').innerHTML = '<option value="all">모든 연도</option>' + years.map(y => `<option value="${Number(y)}">${Number(y)}년</option>`).join('');
    if (!years.map(String).includes(state.year)) state.year = 'all';
    $('#year-filter').value = state.year;
    $('#load-error').hidden = true;
    renderAll();
  } catch (error) {
    $('#load-error').textContent = STATIC_MODE
      ? (state.loaded ? '최신 공개 데이터를 불러오지 못했습니다. 마지막으로 불러온 일정을 표시합니다.' : '공개된 일정 데이터를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.')
      : (state.loaded ? '서버 연결을 확인할 수 없습니다. 마지막으로 불러온 일정을 표시합니다. 잠시 후 새로고침해 주세요.' : '일정을 불러오지 못했어요. 서버가 실행 중인지 확인하고 새로고침해 주세요.');
    $('#load-error').hidden = false;
    $('#sync-summary').textContent = STATIC_MODE ? '데이터 연결 실패' : '서버 연결 실패';
    if (!state.loaded) $('#conference-rows').innerHTML = '';
  } finally { loading = false; }
}
async function requestRefresh() {
  if (STATIC_MODE) { await fetchData(); showToast('공개된 최신 데이터를 불러왔습니다. 공식 출처는 30분 간격으로 확인합니다.'); return; }
  const button = $('#refresh'); button.disabled = true; button.classList.add('spinning');
  try {
    const response = await fetch('./api/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000) });
    if (response.status === 429) { showToast('최근 갱신이 진행되었습니다. 잠시 후 다시 시도해 주세요.'); }
    else if (!response.ok) throw new Error('refresh failed');
    else showToast('공식 출처를 확인하고 있어요. 결과가 도착하면 화면에 반영됩니다.');
    await fetchData();
    if (!refreshTimer) refreshTimer = setTimeout(() => { refreshTimer = null; fetchData(); }, 2500);
  } catch { showToast('갱신 요청에 실패했어요. 서버 연결을 확인해 주세요.'); }
  finally { if (state.sync.status !== 'syncing') { button.disabled = false; button.classList.remove('spinning'); } }
}
function resetFilters() { state.search = ''; state.category = 'all'; state.year = 'all'; state.status = 'all'; $('#search').value = ''; $('#year-filter').value = 'all'; $('#status-filter').value = 'all'; renderRows(); }
function renderRequirementChecks() {
  document.querySelectorAll('[data-requirement-row]').forEach(row => {
    const done = state.requirementsDone.has(row.dataset.requirementRow);
    row.classList.toggle('completed', done);
    const button = row.querySelector('[data-requirement]');
    if (button) button.setAttribute('aria-pressed', String(done));
  });
}
document.addEventListener('click', event => {
  const requirement = event.target.closest('[data-requirement]');
  if (requirement) {
    const id = requirement.dataset.requirement;
    if (requirementIds.has(id)) {
      if (state.requirementsDone.has(id)) state.requirementsDone.delete(id); else state.requirementsDone.add(id);
      storage.set(REQUIREMENTS_KEY, [...state.requirementsDone]);
      renderRequirementChecks();
    }
    return;
  }
  const detail = event.target.closest('[data-detail]'); if (detail) { showDetail(detail.dataset.detail); return; }
  const planVenue = event.target.closest('[data-plan-venue]'); if (planVenue) { showPlanDetail(planVenue.dataset.planVenue); return; }
  const save = event.target.closest('[data-save]'); if (save) { toggleSaved(save.dataset.save); return; }
  const category = event.target.closest('[data-category]'); if (category) { state.category = category.dataset.category; renderRows(); return; }
  const area = event.target.closest('button[data-area]'); if (area) { state.category = area.dataset.area; state.nav = 'all'; renderRows(); return; }
  const nav = event.target.closest('[data-nav]'); if (nav) { state.nav = nav.dataset.nav; resetFilters(); renderAll(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const browse = event.target.closest('[data-plan-browse]'); if (browse) { state.nav = 'all'; resetFilters(); renderAll(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
});
$('#search').addEventListener('input', event => { state.search = event.target.value.trim(); renderRows(); });
document.addEventListener('input', event => {
  const memo = event.target.closest('[data-memo]');
  if (!memo) return;
  const value = memo.value.slice(0, 200);
  if (value.trim()) state.memos[memo.dataset.memo] = value; else delete state.memos[memo.dataset.memo];
  storage.set('papertrail-memos', state.memos);
});
$('#year-filter').addEventListener('change', event => { state.year = event.target.value; renderRows(); });
$('#status-filter').addEventListener('change', event => { state.status = event.target.value; renderRows(); });
document.addEventListener('change', event => {
  const planStatus = event.target.closest('[data-plan-status]');
  if (!planStatus) return;
  state.planStatuses[planStatus.dataset.planStatus] = planStatus.value;
  storage.set('papertrail-plan-status', state.planStatuses);
  planStatus.closest('.plan-detail').dataset.status = planStatus.value;
  renderSubmissionPlan();
});
$('#timezone').addEventListener('change', event => { state.timezone = event.target.value; storage.set('papertrail-timezone', state.timezone); renderAll(); });
$('#sort-deadline').addEventListener('click', () => { state.reverse = !state.reverse; $('#sort-deadline').closest('th').setAttribute('aria-sort', state.reverse ? 'descending' : 'ascending'); renderRows(); });
$('#reset-filters').addEventListener('click', resetFilters);
$('#theme-toggle').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, next); } catch { /* Theme still applies for this session. */ }
  applyTheme(next);
});
$('#refresh').addEventListener('click', requestRefresh);

$('#footer-sources').addEventListener('click', showSources);
$('#close-dialog').addEventListener('click', () => $('#detail-dialog').close());
$('#detail-dialog').addEventListener('close', () => { if (dialogReturnFocus) $(dialogReturnFocus)?.focus({ preventScroll: true }); });
$('#detail-dialog').addEventListener('keydown', event => {
  if (event.key !== 'Tab') return;
  const focusable = [...$('#detail-dialog').querySelectorAll('a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(element => element.getClientRects().length);
  if (!focusable.length) return;
  const first = focusable[0], last = focusable.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});
$('#detail-dialog').addEventListener('click', event => { if (event.target === $('#detail-dialog')) { const rect = event.target.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close(); } });
document.addEventListener('keydown', event => { if (event.key === '/' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName) && !$('#detail-dialog').open) { event.preventDefault(); $('#search').focus(); } });
window.addEventListener('storage', event => {
  if (event.key === THEME_KEY) applyTheme(event.newValue === 'dark' ? 'dark' : 'light');
  if (event.key === SAVED_KEY) { state.saved = new Set(readSavedIds()); renderStats(); renderDeadlineFlow(); renderSubmissionPlan(); renderRows(); }
  if (event.key === 'papertrail-memos') { state.memos = normalizeMemos(storage.get('papertrail-memos', {})); renderRows(); }
  if (event.key === 'papertrail-plan-status') { state.planStatuses = normalizePlanStatuses(storage.get('papertrail-plan-status', {})); renderSubmissionPlan(); }
  if (event.key === REQUIREMENTS_KEY) {
    const value = storage.get(REQUIREMENTS_KEY, []);
    state.requirementsDone = new Set(Array.isArray(value) ? value.filter(id => requirementIds.has(id)) : []);
    renderRequirementChecks();
  }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) fetchData(); });
renderStats();
renderRequirementChecks();
fetchData();
setInterval(() => { if (!document.hidden) fetchData(); }, 60000);
