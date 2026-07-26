
'use strict';

/* ── Auth ─────────────────────────────────────────────── */
let USER = null;
const DEVICE_KEY_STORAGE = 'attendx_device_id';
const RESPONSE_TTL_MS = 30000;
let RESPONSE_STORAGE_KEY = 'attendx_last_response_unknown';

function logout() {
  fetch('/api/auth/logout', { method: 'POST', credentials: 'include', headers: { 'Cache-Control': 'no-store' } })
    .finally(() => {
      window.location.replace('/');
    });
}

function getDeviceId() {
  let id = localStorage.getItem(DEVICE_KEY_STORAGE);
  if (id) return id;

  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(DEVICE_KEY_STORAGE, id);
  return id;
}

const deviceId = getDeviceId();

function api(url, opts = {}) {
  return fetch(url, {
    ...opts,
    credentials: 'include',
    headers: {
      'Content-Type':  'application/json',
      'Cache-Control': 'no-store',
      'X-AttendX-Device-Id': deviceId,
      ...(opts.headers || {}),
    },
  });
}

/* ═══════════════════════════════════════════════════════
   STATE MACHINE
   Single source of truth. All UI flows through setState().
   ═══════════════════════════════════════════════════════ */
const ALL_PANELS = [
  'p-no-session','p-feedback','p-scanner','p-error','p-warn',
  'p-next','p-code','p-confirmed','p-dispute-ok',
  'p-dispute-denied','p-dispute-pending',
];

// App state
let state         = 'boot';   // current state name
let sessionData   = null;     // current session from server
let deviceBlocked = false;    // this IP is bound to a different roll
let failCount     = 0;        // consecutive genuine scan failures
let countdownSec  = 0;        // remaining seconds in session window
let scanInFlight  = false;    // mutex: only one scan POST at a time
let feedbackRating   = 0;        // 0 = not yet selected
let alreadyFeedback    = false;    // server confirmed feedback submitted
let selectedSessionId  = null;     // A-1: sticky session selection for multi-session picker
let fetching      = false;    // mutex: only one /current/student fetch at a time

// Timers / resources
let cdTimer      = null;  // session countdown setInterval
let pollTimer    = null;  // background poll setInterval
let sseSource    = null;  // student SSE EventSource
let videoStream  = null;
let scanLoop     = null;
let barcodeApi   = null;
let holdStateUntil = 0;
let skipPersistOnce = false;
let fallbackRequestInFlight = false;
let fallbackCodeValue = '';
let fallbackCodeUntilMs = 0;

function clearSavedResponse() {
  localStorage.removeItem(RESPONSE_STORAGE_KEY);
  holdStateUntil = 0;
}

function clearFallbackCodeState() {
  fallbackCodeValue = '';
  fallbackCodeUntilMs = 0;
}

function saveResponse(nextState, payload = {}) {
  const keep = new Set(['confirmed', 'dispute-pending', 'dispute-approved', 'dispute-denied', 'scan-error', 'session-closed']);
  if (!keep.has(nextState)) {
    clearSavedResponse();
    return;
  }

  const expiresAt = Date.now() + RESPONSE_TTL_MS;
  holdStateUntil = expiresAt;
  localStorage.setItem(RESPONSE_STORAGE_KEY, JSON.stringify({
    state: nextState,
    payload: {
      ...payload,
      session: payload.session || sessionData || null,
      sessionId: payload.sessionId || sessionData?.id || null,
      deviceBlocked,
    },
    expiresAt,
  }));
}

function restoreSavedResponse() {
  try {
    const raw = localStorage.getItem(RESPONSE_STORAGE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved?.state || !saved?.expiresAt || saved.expiresAt <= Date.now()) {
      clearSavedResponse();
      return false;
    }
    holdStateUntil = saved.expiresAt;
    skipPersistOnce = true;
    go(saved.state, saved.payload || {});
    return true;
  } catch {
    clearSavedResponse();
    return false;
  }
}

/* ── Reset everything before transitioning ── */
function resetAll() {
  // Hide all panels
  for (const id of ALL_PANELS) document.getElementById(id).style.display = 'none';
  document.getElementById('p-next').style.display = 'none';
  document.getElementById('p-code').style.display = 'none';
  document.getElementById('dispute-row').style.display = 'none';
  document.getElementById('sess-bar-slot').innerHTML = '';
  // D-1: picker uses CSS .open class, not display
  document.getElementById('p-session-picker').classList.remove('open');

  // Cancel countdown
  clearInterval(cdTimer); cdTimer = null;

  // Release camera
  clearInterval(scanLoop); scanLoop = null;
  if (videoStream) { videoStream.getTracks().forEach(t => t.stop()); videoStream = null; }
  document.getElementById('cam-wrap').style.display = 'none';
  barcodeApi   = null;
  scanInFlight = false;
}

/* ── State transition ── */
function go(nextState, payload = {}) {
  // Close SSE only when leaving dispute-pending
  if (state === 'dispute-pending' && nextState !== 'dispute-pending') closeSse();

  state = nextState;
  resetAll();

  switch (nextState) {

    /* ─ No session ─────────────────── */
    case 'no-session':
      show('p-no-session');
      startPoll();
      break;

    /* ─ Active scanner ──────────────── */
    /* ─ Multi-session picker ────────────── */
    case 'session-picker':
      // D-1: shown when multiple sessions have dispute windows open.
      // Uses CSS .open class for animated slide-in (bottom sheet / side panel).
      renderSessionPicker(payload.openSessions || []);
      document.getElementById('p-session-picker').classList.add('open');
      startPoll();
      break;

    case 'feedback':
      stopPoll();
      if (payload.session) { sessionData = payload.session; deviceBlocked = !!payload.deviceBlocked; countdownSec = payload.session.remaining || countdownSec; }
      feedbackRating = 0;
      document.querySelectorAll('.star-btn').forEach(b => b.classList.remove('active'));
      document.getElementById('btn-feedback').disabled = true;
      document.getElementById('btn-feedback').style.opacity = '.5';
      document.getElementById('btn-feedback').style.cursor = 'not-allowed';
      document.getElementById('feedback-comment').value = '';
      renderSessBar();
      document.getElementById('p-feedback').style.display = 'block';
      startCountdown();
      break;

    case 'scanner':
      stopPoll();
      sessionData   = payload.session;
      deviceBlocked = !!payload.deviceBlocked;
      countdownSec  = payload.session.remaining || 0;
      failCount     = 0;
      renderSessBar();
      show('p-scanner');
      if (deviceBlocked) applyDeviceConflictUi();
      else resetScanBtn('ready');
      startCountdown();
      break;

    /* ─ Session window closed ───────── */
    case 'session-closed':
      stopPoll();
      sessionData   = payload.session || sessionData;
      deviceBlocked = payload.deviceBlocked !== undefined ? payload.deviceBlocked : deviceBlocked;
      renderSessBar();
      show('p-scanner');
      resetScanBtn('closed');

      if (!deviceBlocked) {
        document.getElementById('dispute-row').style.display = 'block';
        showWarn('⏰', 'Session Closed',
          'The attendance window has closed. If you were present, tap "I Was Present" below.');
        showNext([
          { icon:'🙋', text:'Tap <strong>"I Was Present"</strong> if you were in class but couldn\'t scan.' },
          { icon:'🤝', text:'Or ask the teacher for a manual override.' },
        ]);
      } else {
        showErr('📱', 'Device Already Used',
          'This device was used by another student. You cannot raise a dispute from this device.');
        showNext([{ icon:'🤝', text:'Approach the teacher directly if you need your attendance corrected.' }]);
      }
      break;

    /* ─ Confirmed present ────────────── */
    case 'confirmed':
      stopPoll();
      if (sessionData) renderSessBar();
      document.getElementById('conf-icon').textContent = payload.icon  || '✅';
      document.getElementById('conf-title').textContent = payload.title || 'Attendance Marked!';
      const subEl = document.getElementById('conf-sub');
      subEl.textContent   = payload.sub || '';
      subEl.style.display = payload.sub ? 'inline-block' : 'none';
      document.getElementById('conf-msg').textContent = payload.msg || '';
      show('p-confirmed');
      break;

    /* ─ Dispute pending ──────────────── */
    case 'dispute-pending':
      stopPoll();
      if (payload.session) sessionData = payload.session;
      if (sessionData) renderSessBar();
      document.getElementById('dp-msg').textContent =
        `Your dispute for Roll #${USER.roll} has been sent. Wait for the teacher's decision.`;
      show('p-dispute-pending');
      if (payload.sessionId) openSse(payload.sessionId);
      break;

    /* ─ Dispute approved ─────────────── */
    case 'dispute-approved':
      stopPoll();
      if (sessionData) renderSessBar();
      document.getElementById('disp-ok-sub').textContent =
        sessionData ? `${sessionData.class_name} · ${sessionData.subject}` : '';
      show('p-dispute-ok');
      break;

    /* ─ Dispute denied ───────────────── */
    case 'dispute-denied':
      stopPoll();
      if (sessionData) renderSessBar();
      document.getElementById('disp-deny-msg').textContent =
        payload.message || 'Your dispute was reviewed and denied by the teacher.';
      show('p-dispute-denied');
      showNext([{ icon:'🤝', text:'You can approach the teacher directly for further assistance.' }]);
      break;

    /* ─ Scan error (below scanner) ───── */
    case 'scan-error':
      // Keep scanner visible; show error below
      show('p-scanner');
      resetScanBtn('ready');
      renderSessBar();
      handleFailureUI(payload.reason, payload.message);
      break;

    /* ─ Generic error ────────────────── */
    case 'error':
      showErr(payload.icon || '⚠️', payload.title || 'Error', payload.message || 'Something went wrong.');
      break;
  }

  if (skipPersistOnce) skipPersistOnce = false;
  else saveResponse(nextState, payload);
}

/* ── UI helpers ── */
function show(id) { document.getElementById(id).style.display = 'block'; }

// D-2: Four explicit scan button modes using ax-scan-btn--* classes.
function resetScanBtn(mode) {
  const btn = document.getElementById('btn-scan');
  if (!btn) return;
  btn.className = 'ax-scan-btn';
  switch (mode) {
    case 'ready':
      btn.disabled = false;
      btn.innerHTML = '📷 Scan QR Code';
      btn.classList.add('ax-scan-btn--ready');
      btn.setAttribute('aria-label', 'Scan QR Code');
      break;
    case 'closed':
      btn.disabled = true;
      btn.innerHTML = '⏰ Attendance Closed';
      btn.classList.add('ax-scan-btn--closed');
      btn.setAttribute('aria-label', 'Attendance window is closed');
      break;
    case 'blocked':
      btn.disabled = true;
      btn.innerHTML = '🔒 Device Already Used';
      btn.classList.add('ax-scan-btn--blocked');
      btn.setAttribute('aria-label', 'Device already used by another student');
      break;
    case 'scanning':
      btn.disabled = true;
      btn.innerHTML = '<span class="ax-spinner"></span> Verifying…';
      btn.classList.add('ax-scan-btn--scanning');
      btn.setAttribute('aria-label', 'Verifying QR code');
      break;
  }
}

function applyDeviceConflictUi() {
  if (!deviceBlocked) return;

  stopCamera();
  resetScanBtn('blocked');

  showErr('📱', 'Device Already Used',
    'This device is already linked to another roll for this session. QR scan is locked.');
  showNext([{ icon:'🤝', text:'Ask the teacher for manual override from the dashboard.' }]);
}

function renderSessBar() {
  if (!sessionData) return;
  document.getElementById('sess-bar-slot').innerHTML = `
    <div class="sess-bar">
      <div class="sess-info">
        <div class="sess-id">${sessionData.id}</div>
        <div class="sess-name">${sessionData.class_name} · ${sessionData.subject}</div>
      </div>
      <div class="sess-right">
        <div class="sess-progress"><div class="sess-fill" id="sess-fill" style="width:100%"></div></div>
        <div class="sess-cd" id="sess-cd">${fmt(countdownSec)}</div>
      </div>
    </div>`;
}

function startCountdown() {
  clearInterval(cdTimer);
  cdTimer = setInterval(() => {
    countdownSec = Math.max(0, countdownSec - 1);
    const pct       = sessionData?.window_duration ? countdownSec / sessionData.window_duration * 100 : 0;
    const threshold = sessionData?.warn_threshold ?? 10;
    const isWarn    = countdownSec <= threshold;
    const fill = document.getElementById('sess-fill');
    const cd   = document.getElementById('sess-cd');
    const bar  = document.querySelector('.sess-bar');
    if (fill) {
      fill.style.width      = pct + '%';
      fill.style.background = isWarn ? 'var(--red)' : 'var(--accent)';
    }
    if (cd)  cd.textContent = fmt(countdownSec);
    if (bar) bar.classList.toggle('ax-timer--warn', isWarn);
    if (countdownSec <= 0) {
      clearInterval(cdTimer); cdTimer = null;
      if (state === 'scanner' || state === 'scan-error') {
        go('session-closed', { session: sessionData, deviceBlocked });
      }
    }
  }, 1000);
}

function showErr(icon, title, msg) {
  document.getElementById('err-icon').textContent  = icon;
  document.getElementById('err-title').textContent = title;
  document.getElementById('err-msg').textContent   = msg;
  show('p-error');
}
function showWarn(icon, title, msg) {
  document.getElementById('warn-icon').textContent  = icon;
  document.getElementById('warn-title').textContent = title;
  document.getElementById('warn-msg').textContent   = msg;
  show('p-warn');
}
function showNext(steps) {
  if (!steps.length) return;
  document.getElementById('next-list').innerHTML = steps.map(s =>
    `<div class="next-item"><span class="next-icon">${s.icon}</span><div class="next-text">${s.text}</div></div>`
  ).join('');
  show('p-next');
}
function fmt(s) {
  s = Math.max(0, Math.floor(s));
  return `${Math.floor(s/60).toString().padStart(2,'0')}:${(s%60).toString().padStart(2,'0')}`;
}

/* ═══════════════════════════════════════════════════════
   POLLING — fetches server state every 8s
   One fetch at a time (fetching mutex).
   Terminal states are protected from being overwritten.
   ═══════════════════════════════════════════════════════ */
const TERMINAL = new Set(['confirmed','dispute-approved','dispute-denied']);

async function sync() {
  if (fetching) return;
  if (holdStateUntil > Date.now()) return;
  if (scanInFlight) return;

  fetching = true;
  try {
    // A-1: pass preferredSessionId so server prioritises the session
    // the student explicitly selected (avoids old-dispute-row hijacking).
    const qs   = selectedSessionId ? `?preferredSessionId=${encodeURIComponent(selectedSessionId)}` : '';
    const res  = await api(`/api/sessions/current/student${qs}`);
    if (!res.ok) return;
    const data = await res.json();

    // Still in-flight? bail — don't overwrite scan result.
    // Note: dispute-pending is intentionally NOT terminal because the session
    // can be finalised without an explicit resolve event, and UI must advance.
    if (scanInFlight || TERMINAL.has(state)) return;

    if (!data.session) {
      // A-1: ambiguous = multiple dispute sessions open, no clear match
      if (data.ambiguous && data.openSessions?.length > 0) {
        if (state !== 'session-picker') go('session-picker', { openSessions: data.openSessions });
        return;
      }
      if (state !== 'no-session') go('no-session');
      return;
    }

    const sess = data.session;

    if (data.alreadyPresent) {
      go('confirmed', { icon:'✅', title:'You\'re Marked Present',
        sub: `${sess.class_name} · ${sess.subject}`, msg: 'Your attendance has been recorded.' });
      return;
    }
    if (data.disputeStatus === 'pending') {
      if (state !== 'dispute-pending') go('dispute-pending', { session: sess, sessionId: sess.id });
      return;
    }
    if (data.disputeStatus === 'approved') { go('dispute-approved'); return; }
    if (data.disputeStatus === 'denied')   { go('dispute-denied');   return; }

    if (sess.status === 'dispute') {
      if (state !== 'session-closed') go('session-closed', { session: sess, deviceBlocked: data.deviceBlocked });
      return;
    }

    // Active session — feedback gate
    alreadyFeedback = !!data.alreadyFeedback;
    if (state === 'no-session' || state === 'boot') {
      if (!alreadyFeedback) go('feedback', { session: sess, deviceBlocked: data.deviceBlocked });
      else go('scanner', { session: sess, deviceBlocked: data.deviceBlocked });
    } else if (state === 'feedback' && alreadyFeedback) {
      go('scanner', { session: sess, deviceBlocked: data.deviceBlocked });
    } else if (state === 'scanner' || state === 'scan-error') {
      // Quietly sync remaining time without resetting the UI
      sessionData   = sess;
      const prevBlocked = deviceBlocked;
      deviceBlocked = !!data.deviceBlocked;
      if (!prevBlocked && deviceBlocked) {
        go('scanner', { session: sess, deviceBlocked: true });
        return;
      }
      if (Math.abs(countdownSec - sess.remaining) > 5) countdownSec = sess.remaining;
    }

  } catch {
    // Network error during poll — silently retry next cycle
  } finally {
    fetching = false;
  }
}

function startPoll() {
  if (pollTimer) return;
  pollTimer = setInterval(sync, 8000);
}
function stopPoll() {
  clearInterval(pollTimer); pollTimer = null;
}

/* ═══════════════════════════════════════════════════════
   CAMERA & QR SCANNING
   ═══════════════════════════════════════════════════════ */
async function toggleCamera() {
  if (state !== 'scanner' && state !== 'scan-error') return;
  if (deviceBlocked) { applyDeviceConflictUi(); return; }
  if (videoStream) { stopCamera(); resetScanBtn('ready'); return; }
  await startCamera();
}

async function startCamera() {
  const btn = document.getElementById('btn-scan');
  btn.className = 'ax-scan-btn ax-scan-btn--scanning';
  btn.disabled  = true;
  btn.innerHTML = '<span class="ax-spinner"></span> Opening camera…';

  try {
    videoStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    const vid = document.getElementById('video');
    vid.srcObject = videoStream;
    await vid.play();

    document.getElementById('cam-wrap').style.display = 'block';
    btn.className = 'ax-scan-btn ax-scan-btn--scanning';
    btn.disabled  = false;
    btn.innerHTML = '⏹ Stop Camera';
    btn.setAttribute('aria-label', 'Stop camera');

    // Prefer native BarcodeDetector API (faster on supported devices)
    if ('BarcodeDetector' in window) {
      try {
        const fmts = await BarcodeDetector.getSupportedFormats();
        if (fmts.includes('qr_code')) barcodeApi = new BarcodeDetector({ formats: ['qr_code'] });
      } catch { barcodeApi = null; }
    }

    const canvas = document.getElementById('scan-canvas');
    const ctx    = canvas.getContext('2d');
    let lastScan = 0;

    scanLoop = setInterval(async () => {
      if (state !== 'scanner' && state !== 'scan-error') { stopCamera(); return; }
      if (!videoStream) return;
      const vid = document.getElementById('video');
      if (vid.readyState !== vid.HAVE_ENOUGH_DATA) return;
      if (Date.now() - lastScan < 1500) return; // throttle

      let raw = null;

      if (barcodeApi) {
        try {
          const codes = await barcodeApi.detect(vid);
          if (codes.length) raw = codes[0].rawValue;
        } catch { barcodeApi = null; }
      }

      if (!raw) {
        canvas.width  = vid.videoWidth;
        canvas.height = vid.videoHeight;
        ctx.drawImage(vid, 0, 0);
        const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data,
                          canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
        if (code?.data) raw = code.data;
      }

      if (raw && !scanInFlight) {
        lastScan = Date.now();
        submitScan(raw);
      }
    }, 200);

  } catch (e) {
    stopCamera();
    resetScanBtn('ready');
    if (e.name === 'NotAllowedError')
      go('scan-error', { reason: 'cam_denied',   message: 'Camera permission denied. Allow camera access in browser settings.' });
    else
      go('scan-error', { reason: 'cam_error',    message: 'Camera could not be accessed. Try refreshing.' });
  }
}

function stopCamera() {
  clearInterval(scanLoop); scanLoop = null;
  if (videoStream) { videoStream.getTracks().forEach(t => t.stop()); videoStream = null; }
  document.getElementById('cam-wrap').style.display = 'none';
  barcodeApi = null;
}

/* ═══════════════════════════════════════════════════════
   SCAN SUBMISSION — single request at a time (mutex)
   ═══════════════════════════════════════════════════════ */
async function submitScan(raw) {
  if (scanInFlight) return;
  scanInFlight = true;

  document.getElementById('scan-hint').textContent = '🔍 QR detected — verifying…';
  stopCamera();

  resetScanBtn('scanning');
  const btn = document.getElementById('btn-scan');
  btn.innerHTML = '<span class="ax-spinner"></span> Marking attendance…';

  // Hide previous error banners while request is in-flight
  document.getElementById('p-error').style.display = 'none';
  document.getElementById('p-warn').style.display  = 'none';
  document.getElementById('p-next').style.display  = 'none';
  document.getElementById('p-code').style.display  = 'none';

  try {
    const res  = await api('/api/attendance/scan', {
      method: 'POST',
      body:   JSON.stringify({ token: raw, sessionId: sessionData?.id }),
    });
    const data = await res.json();
    scanInFlight = false;

    if (data.ok) {
      failCount = 0;
      clearFallbackCodeState();
      // A-3: store session from scan response so the confirmed state
      // can render the session bar with the correct remaining time
      // and window_duration (previously showed 00:00 after scan).
      if (data.session) {
        sessionData   = data.session;
        countdownSec  = data.session.remaining || countdownSec;
      }
      go('confirmed', {
        icon:  '✅',
        title: 'Attendance Marked!',
        sub:   `Roll #${USER.roll} · ${USER.name}`,
        msg:   data.message || 'Your attendance has been recorded.',
      });
      return;
    }

    // device_conflict: hard block — no failCount, no fallback code, no dispute
    if (data.reason === 'device_conflict') {
      deviceBlocked = true;
      resetScanBtn('ready');
      state = 'scan-error';
      handleFailureUI(data.reason, data.message);
      return;
    }

    // All other failures
    failCount++;
    resetScanBtn('ready');
    btn.innerHTML = '📷 Scan Again';
    state = 'scan-error';
    handleFailureUI(data.reason, data.message);

  } catch {
    scanInFlight = false;
    failCount++;
    resetScanBtn('ready');
    btn.innerHTML = '📷 Scan Again';
    state = 'scan-error';
    handleFailureUI('network_timeout', 'Could not reach the server. Check your connection.');
  }
}

function showFallbackCode(code, expiresSec) {
  showWarn('⚠️', 'Show Verified Code to Teacher',
    'After repeated failures, this server-issued code can be approved by the teacher:');
  document.getElementById('p-code').style.display = 'block';
  document.getElementById('code-num').textContent = code;
  document.querySelector('.code-exp').textContent = `Expires in ${expiresSec}s · show immediately`;
  showNext([
    { icon:'📟', text:'<strong>Show this code to your teacher</strong> for verification.' },
    { icon:'🪪', text:'Keep your app open until approval is confirmed.' },
  ]);
}

async function requestFallbackCode() {
  if (!sessionData || fallbackRequestInFlight) return;

  const now = Date.now();
  if (fallbackCodeValue && fallbackCodeUntilMs > now) {
    showFallbackCode(fallbackCodeValue, Math.max(1, Math.ceil((fallbackCodeUntilMs - now) / 1000)));
    return;
  }

  fallbackRequestInFlight = true;
  showWarn('⏳', 'Generating Verified Code', 'Requesting a secure fallback code from server...');

  try {
    const res = await api(`/api/sessions/${sessionData.id}/fallback/request`, { method: 'POST' });
    const data = await res.json();

    if (res.ok) {
      fallbackCodeValue = data.code;
      fallbackCodeUntilMs = Date.now() + (Number(data.expiresIn || 120) * 1000);
      showFallbackCode(data.code, Number(data.expiresIn || 120));
      return;
    }

    if (data.error === 'already_present') {
      go('confirmed', { icon:'✅', title:'Already Marked Present',
        sub: `Roll #${USER.roll} · ${USER.name}`, msg: 'Your attendance is already recorded.' });
      return;
    }

    if (data.error === 'device_conflict') {
      deviceBlocked = true;
      applyDeviceConflictUi();
      return;
    }

    showErr('⚠️', 'Fallback Unavailable', data.message || 'Please keep scanning the live QR code.');
  } catch {
    showErr('🌐', 'Connection Error', 'Could not request fallback code from server.');
  } finally {
    fallbackRequestInFlight = false;
  }
}

/* ── Failure display logic ── */
function handleFailureUI(reason, message) {
  // 3+ real failures → show 6-digit fallback code
  if (reason !== 'device_conflict' && failCount >= 3) {
    requestFallbackCode();
    return;
  }

  const C = {
    qr_expired:      ['⏱️','QR Just Rotated',       'error',
      [{ icon:'🔄', text:'<strong>Scan again immediately</strong> — the new QR is on screen.' },
       { icon:'📍', text:'Move closer to the screen if needed.' }]],
    nonce_invalid:   ['🔁','QR Already Used',        'warn',
      [{ icon:'⏳', text:'Wait for the <strong>QR to refresh</strong>, then scan the new one.' }]],
    window_closed:   ['⏰','Session Closed',          'error',
      [{ icon:'🙋', text:'Tap <strong>"I Was Present"</strong> below to raise a dispute.' },
       { icon:'🤝', text:'Or approach the teacher for a manual override.' }]],
    device_conflict: ['📱','Device Already Used',    'error',
      [{ icon:'📱', text:'Each device can only mark attendance for <strong>one account per session</strong>.' },
       { icon:'🤝', text:'If this is your device, see the teacher for a manual override.' }]],
    hmac_invalid:    ['🔨','Invalid QR Code',         'error',
      [{ icon:'📵', text:'<strong>Scan the live QR</strong> on the screen — screenshots don\'t work.' },
       { icon:'🔄', text:'Try again with the current QR.' }]],
    already_present: ['✅','Already Present',         'warn', []],
    network_timeout: ['🌐','Connection Timed Out',   'error',
      [{ icon:'🔄', text:'<strong>Try again immediately</strong> — the session is still open.' },
       { icon:'📶', text:'Check your network connection.' }]],
    cam_denied:      ['🚫','Camera Permission Denied','error',
      [{ icon:'⚙️', text:'Go to browser Settings → Camera → Allow for this site.' },
       { icon:'🔄', text:'Then tap "Scan QR Code" again.' }]],
    cam_error:       ['📷','Camera Unavailable',      'error',
      [{ icon:'🔄', text:'Try refreshing the page.' }]],
  };

  const [icon, title, type, steps] = C[reason] || ['❌','Scan Failed','error',
    [{ icon:'🔄', text:'Try scanning the QR code again.' }]];

  if (type === 'error') showErr(icon, title, message || 'Please try again.');
  else                  showWarn(icon, title, message || 'Please try again.');

  // Only show dispute if session is closed AND device is not blocked
  if (reason === 'window_closed' && !deviceBlocked) {
    document.getElementById('dispute-row').style.display = 'block';
  }
  if (steps.length) showNext(steps);
}

/* ═══════════════════════════════════════════════════════
   DISPUTE
   ═══════════════════════════════════════════════════════ */
async function raiseDispute() {
  if (!sessionData) return;
  const btn = document.querySelector('#dispute-row .btn');
  btn.disabled  = true;
  btn.textContent = '⏳ Sending…';

  try {
    const res  = await api(`/api/sessions/${sessionData.id}/dispute`, { method: 'POST' });
    const data = await res.json();

    if (res.ok) {
      go('dispute-pending', { session: sessionData, sessionId: sessionData.id });
    } else if (data.error === 'already_present') {
      go('confirmed', { icon:'✅', title:'Already Marked Present',
        sub: `Roll #${USER.roll} · ${USER.name}`, msg: 'Your attendance is already recorded.' });
    } else {
      btn.disabled  = false;
      btn.textContent = '🙋 I Was Present — Dispute Absence';
      showErr('⚠️', 'Could Not Raise Dispute', data.message || data.error || 'Try again.');
    }
  } catch {
    btn.disabled  = false;
    btn.textContent = '🙋 I Was Present — Dispute Absence';
    showErr('⚠️', 'Connection Error', 'Could not reach server.');
  }
}

/* =======================================================
   D-007 FEEDBACK GATE
   ======================================================= */
function selectStar(v) {
  feedbackRating = v;
  document.querySelectorAll('.star-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.v) <= v);
  });
  const btn = document.getElementById('btn-feedback');
  btn.disabled = false;
  btn.style.opacity = '1';
  btn.style.cursor  = 'pointer';
}

async function submitFeedback() {
  if (!feedbackRating || !sessionData) return;
  const btn = document.getElementById('btn-feedback');
  btn.disabled = true;
  btn.textContent = '⏳ Submitting…';
  const comment = (document.getElementById('feedback-comment').value || '').trim();
  try {
    const res  = await api('/api/sessions/' + sessionData.id + '/feedback', {
      method: 'POST',
      body: JSON.stringify({ rating: feedbackRating, comment: comment || undefined }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      alreadyFeedback = true;
      go('scanner', { session: sessionData, deviceBlocked });
    } else {
      btn.disabled = false;
      btn.textContent = 'Submit & Open Scanner';
      showErr('⚠️', 'Submission Failed', data.error || 'Could not submit.');
      document.getElementById('p-feedback').style.display = 'block';
    }
  } catch {
    btn.disabled = false;
    btn.textContent = 'Submit & Open Scanner';
    showErr('⚠️', 'Connection Error', 'Could not reach server.');
    document.getElementById('p-feedback').style.display = 'block';
  }
}

/* ═══════════════════════════════════════════════════════
   STUDENT SSE — real-time dispute resolution
   ═══════════════════════════════════════════════════════ */
function openSse(sessionId) {
  if (sseSource) return;
  sseSource = new EventSource(`/api/sessions/${sessionId}/student-events`, { withCredentials: true });

  sseSource.addEventListener('dispute_resolved', e => {
    const d = JSON.parse(e.data);
    closeSse();
    if (d.status === 'approved') go('dispute-approved');
    else go('dispute-denied', { message: d.message });
  });

  sseSource.addEventListener('attendance_confirmed', e => {
    const d = JSON.parse(e.data);
    closeSse();
    go('confirmed', { icon:'✅', title:'Attendance Confirmed',
      sub: `Roll #${USER.roll} · ${USER.name}`, msg: d.message || 'Manually confirmed by the teacher.' });
  });

  sseSource.onerror = () => {}; // suppress console noise; browser auto-reconnects
}

function closeSse() {
  if (sseSource) { sseSource.close(); sseSource = null; }
}

/* ═══════════════════════════════════════════════════════
   A-1: MULTI-SESSION PICKER
   ═══════════════════════════════════════════════════════ */

// Render the list of open dispute sessions the student can pick from.
// D-1: Cards are injected into #picker-list inside #p-session-picker.
function renderSessionPicker(sessions) {
  const list = document.getElementById('picker-list');
  if (!list) return;
  if (!sessions.length) {
    list.innerHTML = '<div style="font-size:13px;color:var(--muted);padding:8px">No open sessions found.</div>';
    return;
  }
  list.innerHTML = sessions
    .filter(s => s.status === 'dispute')
    .map(s => `
      <div class="ax-session-card ${selectedSessionId === s.id ? 'selected' : ''}"
           onclick="selectPickerSession('${s.id}')"
           role="button" tabindex="0" aria-label="Select ${escapeHtml(s.class_name)} ${escapeHtml(s.subject)}">
        <div class="ax-session-card__name">${escapeHtml(s.class_name)} · ${escapeHtml(s.subject)}</div>
        <div class="ax-session-card__meta">${escapeHtml(s.teacherName || 'Your teacher')} · ${s.status}</div>
        <button class="ax-btn ax-btn--primary" style="margin-top:10px;width:100%" aria-label="Open dispute for ${escapeHtml(s.class_name)}">
          Open Dispute
        </button>
      </div>`).join('');
}

// Called when student taps a session card in the picker.
function selectPickerSession(id) {
  selectedSessionId = id;
  document.getElementById('p-session-picker').classList.remove('open');
  sync(); // re-sync with preferred session
}

/* ═══════════════════════════════════════════════════════
   BOOT
   ═══════════════════════════════════════════════════════ */
(async () => {
  const meRes = await api('/api/auth/me');
  if (!meRes.ok) { window.location.replace('/'); return; }
  USER = await meRes.json();
  if (USER.role !== 'student') { window.location.replace('/'); return; }

  RESPONSE_STORAGE_KEY = `attendx_last_response_${USER.username}`;
  document.getElementById('s-name').textContent = USER.name;
  document.getElementById('s-roll').textContent = `Roll #${USER.roll}`;

  // Restore the last result briefly after refresh, then resume normal sync
  restoreSavedResponse();
  window.addEventListener('pageshow', e => { if (e.persisted) window.location.reload(); });
  // A-2: Removed global setInterval(sync, 8000) — polling is managed
  // entirely by startPoll()/stopPoll() inside the state machine.
  // go('no-session') -> startPoll() handles the 8s interval.
  // Any other entry path that needs polling also calls startPoll().
  sync();
})();
