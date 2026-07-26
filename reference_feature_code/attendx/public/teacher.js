'use strict';
let user = null;

function logout() {
  fetch('/api/auth/logout', { method: 'POST', credentials: 'include', headers: { 'Cache-Control': 'no-store' } })
    .finally(() => {
      window.location.replace('/');
    });
}

const api = (url, opts = {}) => fetch(url, {
  ...opts,
  credentials: 'include',
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(opts.headers || {}) },
});

let sessId = null, sessStatus = null, sessWin = null, sessDisputeWin = 120, sessWarnThreshold = 10;
let qrInterval = null, cdInterval = null, dispInterval = null, sseSource = null;
let attendanceData = { present: [], absent: [], disputes: [], fallbackRequests: [] };
let knownNonces    = new Set();
let confirmResolver = null;

const ts = () => new Date().toLocaleTimeString('en-IN', { hour12: false });

function toast(msg, type = 'ok', ttl = 2800) {
  const wrap = document.getElementById('toast-wrap');
  const el   = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), ttl);
}

function setupConfirmModal() {
  const overlay = document.getElementById('confirm-overlay');
  const okBtn   = document.getElementById('confirm-ok');
  const cancelBtn = document.getElementById('confirm-cancel');

  function close(value) {
    overlay.classList.remove('show');
    const resolver = confirmResolver;
    confirmResolver = null;
    if (resolver) resolver(value);
  }

  okBtn.addEventListener('click', () => close(true));
  cancelBtn.addEventListener('click', () => close(false));
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && confirmResolver) close(false);
  });
}

function confirmDialog({ title = 'Confirm action', message = 'Are you sure?', confirmText = 'Confirm', tone = 'danger' } = {}) {
  if (confirmResolver) return Promise.resolve(false);

  const overlay = document.getElementById('confirm-overlay');
  const titleEl = document.getElementById('confirm-title');
  const msgEl   = document.getElementById('confirm-msg');
  const okBtn   = document.getElementById('confirm-ok');

  titleEl.textContent = title;
  msgEl.textContent   = message;
  okBtn.textContent   = confirmText;
  okBtn.className = `confirm-btn ${tone}`;

  overlay.classList.add('show');
  return new Promise(resolve => { confirmResolver = resolve; });
}

function fmtMMSS(sec) {
  return `${Math.floor(sec/60).toString().padStart(2,'0')}:${(sec%60).toString().padStart(2,'0')}`;
}

function fmtDurationLabel(sec) {
  const min = Math.floor(sec / 60);
  if (sec % 60 === 0) return `${min} min`;
  return `${min}m ${sec % 60}s`;
}

function feed(msg, type = 'sys', roll = 'SYS', icon = '·') {
  const c  = document.getElementById('feed');
  const d  = document.createElement('div');
  d.className = `feed-item ${type}`;
  const rc = type === 'ok' ? 'ok' : type === 'fail' ? 'fail' : type === 'warn' ? 'warn' : 'sys';
  d.innerHTML = `<span class="fi-icon">${icon}</span><span class="fi-roll ${rc}">${roll}</span><span class="fi-msg">${msg}</span><span class="fi-ts">${ts()}</span>`;
  c.prepend(d);
}

/* ── Start session ── */
async function startSession() {
  const btn = document.getElementById('btn-start');
  btn.disabled  = true;
  btn.textContent = 'Starting…';

  const cls  = document.getElementById('sel-class');
  const opt  = cls.options[cls.selectedIndex];
  const body = {
    className:       cls.value,
    subject:         opt.getAttribute('data-subject'),
    windowDuration:  parseInt(document.getElementById('sel-window').value),
    refreshRate:     parseInt(document.getElementById('sel-refresh').value),
    gracePeriod:     parseInt(document.getElementById('sel-grace').value),
    disputeWindow:   parseInt(document.getElementById('sel-dispute-window').value),
    warnThreshold:   parseInt(document.getElementById('sel-warn').value),
    feedbackEnabled: document.getElementById('chk-feedback').checked,
  };

  try {
    const res  = await api('/api/sessions/start', { method: 'POST', body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Could not start session', 'err', 3400);
      btn.disabled = false; btn.textContent = '▶ Start Session';
      return;
    }
    sessId  = data.sessionId;
    sessWin = body.windowDuration;
    sessDisputeWin   = data.disputeWindow   || body.disputeWindow;
    sessWarnThreshold = data.warnThreshold  || body.warnThreshold || 10;
    onSessionActive(data.sessionId);
    setupSSE(data.sessionId);
    startQrPolling(data.sessionId, body.refreshRate);
    startSessionTimer(body.windowDuration);
    toast(`Session ${data.sessionId} started`, 'ok');
  } catch (e) {
    toast('Failed to start: ' + e.message, 'err', 3600);
    btn.disabled = false; btn.textContent = '▶ Start Session';
  }
}

function onSessionActive(id) {
  sessStatus = 'active';
  document.getElementById('setup-card').style.opacity      = '0.5';
  document.getElementById('setup-card').style.pointerEvents = 'none';
  document.getElementById('btn-start').style.display       = 'none';
  document.getElementById('btn-end').disabled              = false;
  document.getElementById('btn-reset-session').disabled    = false;
  document.getElementById('btn-override').disabled         = false;
  document.getElementById('timer-section').style.display   = 'block';
  setSessPill('active', id);
  document.getElementById('sess-info-card').style.display  = 'block';

  const cls = document.getElementById('sel-class');
  document.getElementById('sess-info-body').innerHTML = `
    <div>ID: <span style="color:var(--accent)">${id}</span></div>
    <div>Class: <span style="color:var(--text)">${cls.value}</span></div>
    <div>Subject: <span style="color:var(--text)">${cls.options[cls.selectedIndex].getAttribute('data-subject')}</span></div>
    <div>Window: <span style="color:var(--text)">${document.getElementById('sel-window').options[document.getElementById('sel-window').selectedIndex].text}</span></div>
    <div>QR Refresh: <span style="color:var(--text)">${document.getElementById('sel-refresh').options[document.getElementById('sel-refresh').selectedIndex].text}</span></div>
    <div>Dispute Window: <span style="color:var(--text)">${fmtDurationLabel(sessDisputeWin)}</span></div>`;

  feed(`Session ${id} started`, 'sys', 'SYS', '🚀');
  loadAttendance();
}

/* ── QR Polling ── */
function startQrPolling(id, rr) {
  let cd = rr;
  pollQr(id);
  qrInterval = setInterval(async () => {
    cd--;
    const el = document.getElementById('qr-cd');
    if (el) { el.textContent = cd; el.className = cd <= 3 ? 'qr-cd warn' : 'qr-cd'; }
    if (cd <= 0) { cd = rr; await pollQr(id); }
  }, 1000);
}

async function pollQr(id) {
  try {
    const res  = await api(`/api/sessions/${id}/qr`);
    const data = await res.json();
    if (!res.ok) return;

    const box   = document.getElementById('qr-box');
    const img   = document.getElementById('qr-img');
    box.classList.add('spin');
    setTimeout(() => box.classList.remove('spin'), 300);

    img.src = data.qrDataUrl;
    img.style.display = 'block';
    document.getElementById('qr-ph').style.display    = 'none';
    document.getElementById('qr-badge').style.display  = 'block';
    document.getElementById('qr-badge').className      = 'qr-badge live';
    document.getElementById('qr-badge').textContent    = 'LIVE';
    document.getElementById('qr-meta').style.display   = 'block';
    document.getElementById('qr-gen').textContent      = data.gen;
    document.getElementById('qr-cd').textContent       = data.countdown;

    if (data.nonce) updateNonces(data.nonce, data.gen);
  } catch {}
}

function updateNonces(nonce, gen) {
  if (knownNonces.size > 5) knownNonces.delete(knownNonces.values().next().value);
  knownNonces.add(nonce + ':' + gen);
  document.getElementById('nonce-store').innerHTML = [...knownNonces].reverse().map((n, i) =>
    `<span class="np ${i === 0 ? 'active' : 'grace'}">${n.split(':')[0]}</span>`
  ).join('');
}

/* ── Session timer ── */
function startSessionTimer(win) {
  const start = Date.now();
  cdInterval  = setInterval(() => {
    const rem       = Math.max(0, win - Math.floor((Date.now() - start) / 1000));
    const pct       = Math.max(0, rem / win * 100);
    const fmt       = s => `${Math.floor(s/60).toString().padStart(2,'0')}:${(s%60).toString().padStart(2,'0')}`;
    const isWarn    = rem <= sessWarnThreshold;
    const cd        = document.getElementById('t-cd');
    const barEl     = document.getElementById('t-bar');
    const timerSec  = document.getElementById('timer-section');
    cd.textContent = fmt(rem);
    cd.className   = isWarn ? 'countdown warn' : 'countdown';
    if (barEl) { barEl.style.width = pct + '%'; barEl.style.background = isWarn ? 'var(--red)' : 'var(--accent)'; }
    if (timerSec) timerSec.classList.toggle('ax-timer--warn', isWarn);
    document.getElementById('t-pct').textContent = Math.round(pct) + '%';
    if (rem <= 0) { clearInterval(cdInterval); onSessionExpired(); }
  }, 1000);
}

/* ── SSE ── */
function setupSSE(id) {
  if (sseSource) { sseSource.close(); sseSource = null; }
  sseSource = new EventSource(`/api/sessions/${id}/events`, { withCredentials: true });

  sseSource.addEventListener('attendance_update', e => {
    const d = JSON.parse(e.data);
    feed(`Marked present (${d.method})`, 'ok', `#${d.roll} ${d.name}`, '✅');
    applyAttendanceEvent(d);
    loadExport();
    loadAttendance();
  });
  sseSource.addEventListener('dispute_raised', e => {
    const d = JSON.parse(e.data);
    feed('Dispute raised', 'warn', `#${d.roll} ${escapeHtml(d.name||'')}`, '🙋');
    loadAttendance();
    addDisputeRow(d.roll, d.name);
  });
  sseSource.addEventListener('dispute_resolved', e => {
    const d = JSON.parse(e.data);
    document.getElementById(`dr-${d.roll}`)?.remove();
    if (d.status === 'approved') {
      upsertPresentEntry(d.roll, d.name || `Roll #${d.roll}`, d.method || 'dispute_approved');
      loadExport();
      loadAttendance();
    }
  });
  sseSource.addEventListener('fallback_requested', e => {
    const d = JSON.parse(e.data);
    feed(`Fallback requested (${d.code})`, 'warn', `#${d.roll} ${d.name || ''}`.trim(), '🔐');
    addFallbackRow(d.roll, d.code, d.expiresAt);
  });
  sseSource.addEventListener('fallback_resolved', e => {
    const d = JSON.parse(e.data);
    document.getElementById(`fb-${d.roll}`)?.remove();
  });
  sseSource.addEventListener('session_closed', () => onSessionExpired());
  sseSource.addEventListener('session_reset', () => resetTeacherUi('Session reset'));
  sseSource.onerror = () => {};
}

/* ── Attendance ── */
function renderAttendanceSummary() {
  const present = (attendanceData.present || []).map(normalizeAttendanceEntry).filter(Boolean);
  attendanceData.present = present;

  document.getElementById('st-present').textContent  = attendanceData.presentCount || present.length || 0;
  document.getElementById('st-absent').textContent   = attendanceData.absentCount || 0;
  document.getElementById('st-override').textContent = present.filter(a => a.method !== 'qr_scan').length;
  document.getElementById('st-total').textContent    = attendanceData.totalEnrolled || 0;

  const chips = document.getElementById('present-chips');
  chips.innerHTML = present.length === 0
    ? '<span style="font-size:10px;color:var(--muted);font-family:var(--mono)">None yet</span>'
    : present.map(a => {
        const cls = a.method === 'qr_scan' ? 'qr' : a.method === 'override' ? 'ov' : 'disp';
        const label = a.name ? `#${a.roll} · ${escapeHtml(a.name)}` : `#${a.roll}`;
        return `<span class="pchip ${cls}">${label}</span>`;
      }).join('');
}

function normalizeAttendanceEntry(entry) {
  const roll = parseInt(entry?.roll, 10);
  if (!Number.isFinite(roll)) return null;
  return {
    roll,
    name: entry.student_name || entry.name || '',
    method: entry.method || 'qr_scan',
  };
}

function upsertPresentEntry(roll, name, method) {
  if (!attendanceData.present) attendanceData.present = [];
  if (!attendanceData.absent) attendanceData.absent = [];

  const numericRoll = parseInt(roll, 10);
  if (!Number.isFinite(numericRoll)) return;

  const existing = attendanceData.present.find(a => parseInt(a.roll, 10) === numericRoll);
  if (existing) {
    existing.roll = numericRoll;
    if (name) {
      existing.student_name = name;
      existing.name = name;
    }
    if (method) existing.method = method;
  } else {
    attendanceData.present.push({
      roll: numericRoll,
      student_name: name || '',
      name: name || '',
      method: method || 'qr_scan',
    });
  }

  attendanceData.absent = attendanceData.absent.filter(s => parseInt(s.roll, 10) !== numericRoll);
  attendanceData.disputes = (attendanceData.disputes || []).filter(d => parseInt(d.roll, 10) !== numericRoll);
  attendanceData.presentCount = attendanceData.present.length;
  attendanceData.absentCount = attendanceData.totalEnrolled
    ? Math.max(0, attendanceData.totalEnrolled - attendanceData.presentCount)
    : (attendanceData.absent || []).length;

  renderAttendanceSummary();
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function applyAttendanceEvent(entry) {
  upsertPresentEntry(entry.roll, entry.name || entry.student_name || '', entry.method || 'qr_scan');
}

async function loadAttendance() {
  if (!sessId) return;
  try {
    const res  = await api(`/api/sessions/${sessId}/attendance`);
    const data = await res.json();
    if (!res.ok) return;
    attendanceData = data;
    renderAttendanceSummary();

    if (data.disputes?.length > 0) {
      data.disputes.forEach(d => {
        const s = (data.absent || []).find(s => s.roll === d.roll) || { name: '?' };
        addDisputeRow(d.roll, s.name);
      });
    }

    const fl = document.getElementById('fb-list');
    fl.innerHTML = '<span style="font-size:9px;color:var(--muted);font-family:var(--mono);font-style:italic">No fallback requests</span>';
    if (data.fallbackRequests?.length > 0) {
      data.fallbackRequests.forEach(r => addFallbackRow(r.roll, r.code, r.expires_at));
    }
  } catch {}
}

function addDisputeRow(roll, name) {
  const dl = document.getElementById('disp-list');
  if (document.getElementById(`dr-${roll}`)) return;
  const first = dl.querySelector('span');
  if (first) dl.innerHTML = '';
  const row = document.createElement('div');
  row.className = 'disp-row'; row.id = `dr-${roll}`;
  row.innerHTML = `<span class="disp-roll">#${roll} ${escapeHtml(name||'')} </span>
    <div class="disp-btns">
      <button class="btn-approve" onclick="resolveDispute(${roll},'approve')">✓ Approve</button>
      <button class="btn-deny"    onclick="resolveDispute(${roll},'deny')">✕ Deny</button>
    </div>`;
  dl.appendChild(row);
}

function addFallbackRow(roll, code, expiresAt) {
  const fl = document.getElementById('fb-list');
  if (document.getElementById(`fb-${roll}`)) return;
  const first = fl.querySelector('span');
  if (first) fl.innerHTML = '';

  const row = document.createElement('div');
  row.className = 'fb-row';
  row.id = `fb-${roll}`;

  const ttl = Math.max(0, Number(expiresAt || 0) - Math.floor(Date.now() / 1000));
  row.innerHTML = `<div>
      <div class="fb-code">#${roll} · ${code}</div>
      <div class="fb-meta">expires in ${ttl}s</div>
    </div>
    <div class="fb-btns">
      <button class="btn-fb-ok" onclick="resolveFallback(${roll},'approve')">Approve</button>
      <button class="btn-fb-no" onclick="resolveFallback(${roll},'deny')">Deny</button>
    </div>`;
  fl.appendChild(row);
}

async function resolveFallback(roll, action) {
  const res = await api(`/api/sessions/${sessId}/fallback/${roll}/${action}`, { method: 'POST' });
  const data = await res.json();
  if (!res.ok) {
    toast(data?.error || 'Could not resolve fallback request', 'err');
    return;
  }

  document.getElementById(`fb-${roll}`)?.remove();
  if (action === 'approve') {
    feed(`Fallback approved for #${roll}`, 'ok', `#${roll}`, '✅');
    toast(data?.alreadyPresent ? `#${roll} already present` : `Fallback approved for #${roll}`, data?.alreadyPresent ? 'warn' : 'ok');
  } else {
    feed(`Fallback denied for #${roll}`, 'fail', `#${roll}`, '✕');
    toast(`Fallback denied for #${roll}`, 'warn');
  }
  loadAttendance();
}

async function resolveDispute(roll, action) {
  const res = await api(`/api/sessions/${sessId}/dispute/${roll}/${action}`, { method: 'POST' });
  const data = await res.json();
  if (res.ok) {
    document.getElementById(`dr-${roll}`)?.remove();
    feed(`Dispute ${action === 'approve' ? 'APPROVED' : 'DENIED'} for #${roll}`,
         action === 'approve' ? 'ok' : 'fail', `#${roll}`, action === 'approve' ? '✅' : '✕');
    if (action === 'approve') {
      upsertPresentEntry(data.roll || roll, data.name || `Roll #${roll}`, data.method || 'dispute_approved');
    }
    if (action === 'approve' && data?.alreadyPresent) toast(`Roll #${roll} was already present`, 'warn');
    else toast(`Dispute ${action === 'approve' ? 'approved' : 'denied'} for #${roll}`, action === 'approve' ? 'ok' : 'warn');
    if (action === 'approve') loadExport();
    loadAttendance();
  } else {
    toast(data?.error || 'Could not resolve dispute', 'err');
  }
}

/* ── Override ── */
async function applyOverride() {
  const roll   = parseInt(document.getElementById('ov-roll').value);
  const reason = document.getElementById('ov-reason').value;
  if (!roll || isNaN(roll)) { toast('Enter a valid roll number', 'warn'); return; }

  const res  = await api(`/api/sessions/${sessId}/override`, { method: 'POST', body: JSON.stringify({ roll, reason }) });
  const data = await res.json();
  if (!res.ok) {
    if (data?.error === 'already_present') toast(data.message || `Roll #${roll} is already present`, 'warn');
    else toast(data?.error || 'Could not apply override', 'err');
    return;
  }

  document.getElementById('ov-roll').value = '';
  feed(`Override: ${reason}`, 'warn', `#${roll}`, '✏️');
  toast(`Override applied for #${roll}`, 'ok');
  const log = document.getElementById('ov-log');
  if (log.querySelector('span')) log.innerHTML = '';
  const row = document.createElement('div');
  row.className = 'ov-row';
  row.innerHTML = `<span class="ov-roll">#${roll}</span><span class="ov-reason">${escapeHtml(reason)}</span><span class="ov-time">${ts()}</span>`;
  log.prepend(row);
  upsertPresentEntry(data.roll || roll, data.name || `Roll #${roll}`, data.method || 'override');
  loadExport();
  loadAttendance();
}

/* ── End session ── */
async function endSession() {
  if (!sessId) return;
  if (!await confirmDialog({
    title: 'End Session',
    message: 'This will close live QR scanning and open the dispute window.',
    confirmText: 'End Session',
    tone: 'warn',
  })) return;
  await api(`/api/sessions/${sessId}/end`, { method: 'POST' });
  onSessionExpired();
}

function onSessionExpired() {
  sessStatus = 'dispute';
  clearInterval(qrInterval); clearInterval(cdInterval);
  document.getElementById('btn-end').disabled            = true;
  document.getElementById('btn-reset-session').disabled  = false;
  document.getElementById('qr-badge').style.display      = 'none';
  document.getElementById('qr-meta').style.display       = 'none';
  setSessPill('dispute', `Dispute window open — ${fmtDurationLabel(sessDisputeWin)}`);
  feed('Session closed — dispute window open', 'warn', 'SYS', '⏰');

  document.getElementById('disp-timer-txt').style.display = 'inline';
  let sec = sessDisputeWin;
  dispInterval = setInterval(() => {
    sec--;
    const el  = document.getElementById('disp-cd');
    if (el) el.textContent = fmtMMSS(sec);
    if (sec <= 0) { clearInterval(dispInterval); setSessPill('closed', 'Session finalised'); }
  }, 1000);
  loadExport();
}

function resetTeacherUi(note = 'State cleared') {
  clearInterval(qrInterval); qrInterval = null;
  clearInterval(cdInterval); cdInterval = null;
  clearInterval(dispInterval); dispInterval = null;
  if (sseSource) { sseSource.close(); sseSource = null; }

  sessId = null;
  sessStatus = null;
  sessWin = null;
  sessDisputeWin = parseInt(document.getElementById('sel-dispute-window').value) || 120;
  attendanceData = { present: [], absent: [], disputes: [], fallbackRequests: [] };
  knownNonces = new Set();

  document.getElementById('setup-card').style.opacity = '1';
  document.getElementById('setup-card').style.pointerEvents = 'auto';
  document.getElementById('btn-start').style.display = 'block';
  document.getElementById('btn-start').disabled = false;
  document.getElementById('btn-start').textContent = '▶ Start Session';
  document.getElementById('btn-end').disabled = true;
  document.getElementById('btn-reset-session').disabled = true;
  document.getElementById('btn-override').disabled = true;
  document.getElementById('timer-section').style.display = 'none';
  document.getElementById('disp-timer-txt').style.display = 'none';
  document.getElementById('disp-cd').textContent = fmtMMSS(sessDisputeWin);
  document.getElementById('sess-info-card').style.display = 'none';
  document.getElementById('export-section').style.display = 'none';
  document.getElementById('sess-info-body').innerHTML = '';
  document.getElementById('nonce-store').innerHTML = '<span style="font-size:9px;color:var(--muted);font-style:italic;font-family:var(--mono)">Empty</span>';
  document.getElementById('disp-list').innerHTML = '<span style="font-size:9px;color:var(--muted);font-family:var(--mono);font-style:italic">No disputes raised</span>';
  document.getElementById('fb-list').innerHTML = '<span style="font-size:9px;color:var(--muted);font-family:var(--mono);font-style:italic">No fallback requests</span>';
  document.getElementById('ov-log').innerHTML = '<span style="font-size:9px;color:var(--muted);font-family:var(--mono);font-style:italic">No overrides this session</span>';
  document.getElementById('present-chips').innerHTML = '<span style="font-size:10px;color:var(--muted);font-family:var(--mono)">None yet</span>';
  document.getElementById('st-present').textContent = '0';
  document.getElementById('st-absent').textContent = '0';
  document.getElementById('st-override').textContent = '0';
  document.getElementById('st-total').textContent = '0';
  document.getElementById('exp-present').textContent = '—';
  document.getElementById('exp-absent').textContent = '—';
  document.getElementById('qr-ph').style.display = 'flex';
  document.getElementById('qr-img').style.display = 'none';
  document.getElementById('qr-badge').style.display = 'none';
  document.getElementById('qr-meta').style.display = 'none';
  setSessPill('idle', 'No active session');
  feed(note, 'sys', 'SYS', '↺');
}

async function resetSessionAdmin() {
  if (!await confirmDialog({
    title: 'Reset Current Session',
    message: 'This will delete attendance, disputes, and scan logs for the current session.',
    confirmText: 'Reset Session',
    tone: 'danger',
  })) return;
  const res = await api('/api/admin/reset-session', { method: 'POST' });
  const data = await res.json();
  if (!res.ok) { toast(data.error || 'Could not reset session', 'err'); return; }
  resetTeacherUi(`Session ${data.sessionId} reset`);
  toast(`Session ${data.sessionId} reset`, 'warn');
}

async function resetDb() {
  if (!await confirmDialog({
    title: 'Reset Database',
    message: 'This will clear all sessions, attendance, disputes, and scan logs.',
    confirmText: 'Reset DB',
    tone: 'danger',
  })) return;
  const res = await api('/api/admin/reset-db', { method: 'POST' });
  const data = await res.json();
  if (!res.ok) { toast(data.error || 'Could not reset DB', 'err'); return; }
  resetTeacherUi('Database reset');
  toast('Database reset completed', 'warn');
}

async function resetAndSeedDb() {
  if (!await confirmDialog({
    title: 'Reset and Seed',
    message: 'This will reset the database and recreate demo users.',
    confirmText: 'Reset + Seed',
    tone: 'danger',
  })) return;
  const res = await api('/api/admin/reset-and-seed', { method: 'POST' });
  const data = await res.json();
  if (!res.ok) { toast(data.error || 'Could not reset and seed DB', 'err'); return; }
  resetTeacherUi(`Database reset and ${data.usersSeeded || 0} demo users seeded`);
  toast(`Database reset and ${data.usersSeeded || 0} users seeded`, 'ok');
}

function setSessPill(cls, txt) {
  document.getElementById('sess-pill').className = `sess-pill ${cls}`;
  document.getElementById('sess-text').textContent = txt;
}

/* ── Export ── */
async function loadExport() {
  if (!sessId) return;
  try {
    const res  = await api(`/api/sessions/${sessId}/export`);
    const data = await res.json();
    if (!res.ok) return;
    document.getElementById('exp-present').textContent = data.presentString || '—';
    document.getElementById('exp-absent').textContent  = data.absentString  || '—';
    document.getElementById('export-section').style.display = 'block';
  } catch {}
}

function copyList(type) {
  const el  = document.getElementById(`exp-${type}`);
  const btn = el.nextElementSibling;
  navigator.clipboard.writeText(el.textContent).catch(() => {});
  const orig = btn.textContent;
  btn.textContent = '✓ Copied!';
  setTimeout(() => btn.textContent = orig, 2000);
}

/* ── Report ── */
async function loadReport() {
  if (!sessId) return;
  document.getElementById('report-overlay').style.display = 'block';
  const d = await (await api(`/api/sessions/${sessId}/report`)).json();

  document.getElementById('rep-meta').textContent      = `Session ${sessId} · ${new Date().toLocaleDateString('en-IN')}`;
  document.getElementById('rep-rate').textContent      = d.successRate + '%';
  document.getElementById('rep-rate').style.color      = d.successRate >= 90 ? 'var(--green)' : d.successRate >= 70 ? 'var(--yellow)' : 'var(--red)';
  document.getElementById('rep-total').textContent     = d.totalAttempts;
  document.getElementById('rep-fails').textContent     = d.failures;
  document.getElementById('rep-overrides').textContent = (attendanceData.present || []).filter(a => a.method !== 'qr_scan').length;

  const TL = { qr_expired:'QR Expired', nonce_invalid:'Nonce Invalid', window_closed:'Late Scan',
               device_conflict:'Device Conflict', hmac_invalid:'Tampered Token',
               already_present:'Duplicate', network_timeout:'Network Timeout' };
  const TC = { qr_expired:'#f59e0b', nonce_invalid:'#ef4444', window_closed:'#8b5cf6',
               device_conflict:'#ec4899', hmac_invalid:'#ef4444', already_present:'#6b7280', network_timeout:'#f97316' };
  const mf = Math.max(...Object.values(d.failTypes || {}), 1);

  document.getElementById('rep-breakdown').innerHTML = Object.entries(d.failTypes || {}).sort((a,b)=>b[1]-a[1]).map(([t,c]) =>
    `<div class="fail-row"><div class="fail-row-hdr"><span>${TL[t]||t}</span><span style="color:${TC[t]||'#fff'}">${c}</span></div>
     <div class="fail-bar-bg"><div class="fail-bar-fill" style="width:${c/mf*100}%;background:${TC[t]||'#3b82f6'}"></div></div></div>`
  ).join('') || '<div style="font-size:11px;color:var(--green);font-family:var(--mono);padding:8px">No failures recorded</div>';

  document.getElementById('rep-anomalies').innerHTML = (d.anomalies||[]).map(a =>
    `<div class="anomaly ${a.type==='warn'?'warn':'ok'}"><span class="a-icon">${a.type==='warn'?'⚠️':'✅'}</span><div><div class="a-title">${escapeHtml(a.title||'')} </div><div class="a-desc">${escapeHtml(a.desc||'')} </div></div></div>`
  ).join('');

  document.getElementById('rep-recs').innerHTML = (d.recommendations||[]).map((r,i) =>
    `<div class="rec"><span class="rec-n">${i+1}</span><div>${r}</div></div>`
  ).join('');

  // D-010: render absent-by-advisor grouping
  {
    const advisorEl = document.getElementById('rep-advisor-groups');
    if (advisorEl) {
      advisorEl.innerHTML = (d.advisorGroups||[]).length === 0
        ? '<div style="font-size:11px;color:var(--green);font-family:var(--mono);padding:8px">All students present, or no advisor assignments for this year.</div>'
        : (d.advisorGroups||[]).map(g =>
          `<div style="margin-bottom:10px;padding:10px 12px;background:var(--s2);border:1px solid var(--border);border-radius:10px;">
             <div style="font-family:var(--mono);font-size:11px;color:var(--accent);margin-bottom:6px;">&#x1F9D1;&#x200D;&#x1F3EB; ${escapeHtml(g.advisorName)}</div>
             <div style="display:flex;flex-wrap:wrap;gap:4px;">${g.absentStudents.map(st =>
               `<span style="font-size:10px;font-family:var(--mono);padding:2px 8px;border-radius:12px;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.25);color:var(--red);">#${st.roll} ${escapeHtml(st.name)}</span>`
             ).join('')}</div>
           </div>`).join('');
    }
  }

    // B-2: Wire up PDF download button
  const pdfBtn = document.getElementById('btn-report-pdf');
  if (pdfBtn) {
    pdfBtn.onclick = () => {
      const year = new Date().getFullYear();
      window.open(`/api/sessions/${sessId}/report.pdf?year=${year}`, '_blank');
    };
  }

  document.getElementById('rep-students').innerHTML = (d.perStudent||[]).map(s =>
    `<tr class="${s.present?'':'absent'}"><td>${s.roll}</td><td>${escapeHtml(s.name||'')}</td>
     <td>${s.present?'✅ Present':'❌ Absent'}</td><td>${s.attempts}</td>
     <td style="color:var(--dim);font-size:10px">${s.failures.slice(-2).join(', ')||'—'}</td></tr>`
  ).join('');
}

/* ── bfcache fix ── */
window.addEventListener('pageshow', e => { if (e.persisted) window.location.reload(); });

/* ── Init ── */
(async () => {
  const meRes = await api('/api/auth/me');
  if (!meRes.ok) { window.location.replace('/'); return; }
  user = await meRes.json();
  if (user.role !== 'teacher') { window.location.replace('/'); return; }
  document.getElementById('t-name').textContent = user.name;
  setupConfirmModal();
  const res  = await api('/api/sessions/my-active');
  const data = await res.json();
  if (data.session) {
    sessId         = data.session.id;
    sessWin        = data.session.window_duration;
    sessDisputeWin = data.session.dispute_window || 120;

    if (data.session.status === 'dispute') {
      // Reconnected during dispute window — restore dispute UI without QR polling
      onSessionActive(data.session.id);
      setupSSE(data.session.id);
      onSessionExpired();
      feed('Reconnected — dispute window open', 'warn', 'SYS', '⏳');
    } else {
      onSessionActive(data.session.id);
      setupSSE(data.session.id);
      startQrPolling(data.session.id, data.session.refresh_rate);
      const rem = data.session.remaining;
      if (rem > 0) startSessionTimer(rem);
      feed('Reconnected to existing session', 'sys', 'SYS', '🔄');
    }
  }
})();
