/* ==========================================================================
   Classroom Timer — timer engine
   Date.now() based countdown, SVG Time-Timer disc, Web Audio school bell.
   No dependencies. One <section data-timer> per page.
   ========================================================================== */
(function () {
  'use strict';

  var I18N = {
    en: {
      ready: 'Ready',
      running: 'Running',
      paused: 'Paused',
      ending: 'Almost done',
      done: "Time's up",
      start: 'Start',
      pause: 'Pause',
      toDisc: 'Disc view',
      toDigits: 'Digits view',
      soundOn: 'Sound on',
      soundOff: 'Sound off',
      sec: 'seconds',
      min: 'minutes'
    },
    ko: {
      ready: '준비',
      running: '진행 중',
      paused: '일시정지',
      ending: '마무리',
      done: '시간 종료',
      start: '시작',
      pause: '일시정지',
      toDisc: '원판 보기',
      toDigits: '숫자 보기',
      soundOn: '소리 켜짐',
      soundOff: '소리 꺼짐',
      sec: '초',
      min: '분'
    }
  };

  var card = document.querySelector('[data-timer]');
  if (!card) return;

  var lang = (document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
  var t = I18N[lang] || I18N.en;
  var digits = card.querySelector('[data-digits]');
  var statusEl = card.querySelector('[data-status]');
  var statusText = card.querySelector('[data-status-text]');
  var lengthEl = card.querySelector('.timer-length');
  var startBtn = card.querySelector('[data-action="start"]');
  var viewBtn = card.querySelector('[data-action="view"]');
  var soundBtn = card.querySelector('[data-action="sound"]');
  var soundText = card.querySelector('[data-sound-text]');
  var ring = card.querySelector('.disc-ring');
  var knob = card.querySelector('.disc-knob');
  var svg = card.querySelector('.disc');
  var minInput = card.querySelector('[data-custom-min]');
  var secInput = card.querySelector('[data-custom-sec]');
  var customForm = card.querySelector('[data-custom-form]');
  var chipButtons = card.querySelectorAll('[data-preset]');

  var baseTitle = document.title;
  var params = new URLSearchParams(window.location.search);

  /* ---------- configuration ---------- */

  function parseMinutes(value, fallback) {
    var n = parseFloat(value);
    if (!isFinite(n) || n <= 0 || n > 600) return fallback;
    return n;
  }

  var startMinutes = parseMinutes(card.getAttribute('data-minutes'), 5);
  if (params.has('m')) startMinutes = parseMinutes(params.get('m'), startMinutes);

  var totalMs = Math.round(startMinutes * 60000);
  var baseMs = totalMs;
  var remainingMs = totalMs;
  var endAt = 0;
  var running = false;
  var done = false;
  var ticking = null;

  var silent = card.getAttribute('data-silent') === '1';
  if (params.has('sound')) {
    var s = params.get('sound').toLowerCase();
    silent = s === '0' || s === 'off' || s === 'false';
  } else {
    // Remember the sound choice between visits (local only — see /privacy/).
    try {
      var storedSound = window.localStorage.getItem('ct-sound');
      if (storedSound === 'off') silent = true;
      else if (storedSound === 'on') silent = false;
    } catch (err) {}
  }

  var view = card.getAttribute('data-view') === 'disc' ? 'disc' : 'digital';
  if (params.get('view') === 'disc' || params.get('view') === 'digits' || params.get('view') === 'digital') {
    view = params.get('view') === 'disc' ? 'disc' : 'digital';
  }

  /* ---------- disc geometry (ring gauge) ---------- */

  var R = ring ? parseFloat(ring.getAttribute('r')) || 82 : 82;
  var CIRC = 2 * Math.PI * R;
  var CX = 100;
  var CY = 100;

  function pointAt(fraction) {
    var a = (fraction * 360 - 90) * Math.PI / 180;
    return [CX + R * Math.cos(a), CY + R * Math.sin(a)];
  }

  // 60 minute ticks, every fifth longer — drawn once.
  if (svg && !svg.querySelector('.disc-ticks')) {
    var NS = 'http://www.w3.org/2000/svg';
    var g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'disc-ticks');
    for (var i = 0; i < 60; i++) {
      var angle = (i * 6 - 90) * Math.PI / 180;
      var outer = i % 5 === 0 ? 98.8 : 98.2;
      var inner = i % 5 === 0 ? 95.2 : 96.6;
      var line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', (CX + inner * Math.cos(angle)).toFixed(2));
      line.setAttribute('y1', (CY + inner * Math.sin(angle)).toFixed(2));
      line.setAttribute('x2', (CX + outer * Math.cos(angle)).toFixed(2));
      line.setAttribute('y2', (CY + outer * Math.sin(angle)).toFixed(2));
      line.setAttribute('stroke', 'currentColor');
      line.setAttribute('stroke-opacity', i % 5 === 0 ? '0.32' : '0.16');
      line.setAttribute('stroke-width', '1.4');
      line.setAttribute('stroke-linecap', 'round');
      g.appendChild(line);
    }
    svg.appendChild(g);
  }

  /* ---------- audio ---------- */

  var audioCtx = null;

  function ensureAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch (e) { return null; }
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function strike(ctx, when, base, vol) {
    [1, 2.01, 2.99].forEach(function (mult, idx) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(base * mult, when);
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(vol / (idx + 2), when + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 1.7);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(when);
      osc.stop(when + 1.8);
    });
  }

  function playBell() {
    if (silent) return;
    var ctx = ensureAudio();
    if (!ctx) return;
    var now = ctx.currentTime + 0.03;
    [0, 0.55, 1.1].forEach(function (offset) {
      strike(ctx, now + offset, 880, 0.42);
    });
  }

  /* ---------- rendering ---------- */

  function format(ms) {
    var total = Math.ceil(Math.max(0, ms) / 1000);
    var mm = Math.floor(total / 60);
    var ss = total % 60;
    return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  }

  function lengthLabel(ms) {
    var mins = ms / 60000;
    if (mins < 1) {
      return Math.round(mins * 60) + ' ' + t.sec;
    }
    var rounded = Math.round(mins * 100) / 100;
    if (lang === 'ko') return rounded + t.min;
    return rounded + ' ' + (rounded === 1 ? 'minute' : t.min);
  }

  function warnMs() {
    // Last quarter of the timer, at least 10s and at most 5min — but never more
    // than half of a very short timer (a 10s countdown still has a running phase).
    var quarter = Math.min(300000, Math.max(10000, totalMs * 0.25));
    return Math.min(quarter, totalMs * 0.5);
  }

  function render() {
    var now = running ? Math.max(0, endAt - Date.now()) : remainingMs;
    remainingMs = now;

    if (digits) {
      digits.textContent = format(now);
      digits.classList.toggle('is-final', !done && now <= Math.min(10000, totalMs * 0.5) && now > 0);
      digits.classList.toggle('is-done', done);
    }

    var frac = totalMs > 0 ? now / totalMs : 0;
    if (ring) {
      ring.setAttribute('stroke-dasharray', CIRC.toFixed(2));
      ring.setAttribute('stroke-dashoffset', (CIRC * (1 - frac)).toFixed(2));
    }
    if (knob) {
      if (frac >= 0.9999 || frac <= 0.0001) {
        knob.style.display = 'none';
      } else {
        var p = pointAt(frac);
        knob.style.display = '';
        knob.setAttribute('cx', p[0].toFixed(2));
        knob.setAttribute('cy', p[1].toFixed(2));
      }
    }

    var state = done ? 'done' : (now <= warnMs() ? 'ending' : (running ? 'running' : (remainingMs < totalMs ? 'paused' : 'ready')));
    if (statusEl) statusEl.setAttribute('data-status', state);
    card.setAttribute('data-status', state);
    if (statusText) statusText.textContent = t[state] || t.ready;

    if (statusEl) {
      statusEl.setAttribute('aria-label', t[state] || t.ready);
    }

    if (startBtn) startBtn.textContent = running ? t.pause : t.start;

    if (running || done) {
      document.title = (done ? '⏰ ' : '') + format(now) + ' · ' + card.getAttribute('data-label');
    } else {
      document.title = baseTitle;
    }
  }

  /* ---------- state changes ---------- */

  function startLoop() {
    stopLoop();
    ticking = window.setInterval(function () {
      if (!running) return;
      if (endAt - Date.now() <= 0) {
        finish();
      } else {
        render();
      }
    }, 100);
  }

  function stopLoop() {
    if (ticking) {
      window.clearInterval(ticking);
      ticking = null;
    }
  }

  function start() {
    if (done || remainingMs <= 0) reset();
    if (!silent) ensureAudio(); // unlock audio on the user gesture
    running = true;
    endAt = Date.now() + remainingMs;
    document.body.classList.remove('bell-flash');
    startLoop();
    render();
    requestWakeLock();
  }

  function pause() {
    if (!running) return;
    remainingMs = Math.max(0, endAt - Date.now());
    running = false;
    stopLoop();
    render();
  }

  function toggle() {
    if (running) pause(); else start();
  }

  function reset() {
    running = false;
    done = false;
    stopLoop();
    totalMs = baseMs;
    remainingMs = baseMs;
    if (lengthEl) lengthEl.textContent = lengthLabel(totalMs);
    document.body.classList.remove('bell-flash');
    render();
  }

  function addMinute() {
    var add = 60000;
    totalMs += add;
    remainingMs += add;
    if (running) endAt += add;
    if (lengthEl) lengthEl.textContent = lengthLabel(totalMs);
    if (done) {
      done = false;
      remainingMs = add;
      render();
      start();
      return;
    }
    render();
  }

  function syncLengthInputs() {
    var mins = totalMs / 60000;
    var mm = Math.floor(mins);
    var ss = Math.round((mins - mm) * 60);
    if (ss === 60) { mm += 1; ss = 0; }
    if (minInput && minInput.value !== String(mm)) minInput.value = String(mm);
    if (secInput) {
      var sv = String(ss).padStart(2, '0');
      if (secInput.value !== sv) secInput.value = sv;
    }
    for (var i = 0; i < chipButtons.length; i++) {
      var target = parseFloat(chipButtons[i].getAttribute('data-preset'));
      chipButtons[i].setAttribute('aria-pressed', Math.abs(mins - target) < 0.001 ? 'true' : 'false');
    }
  }

  /** Set a new timer length (minutes, fractions allowed) and optionally start it. */
  function setDuration(minutes, autoStart) {
    var ms = Math.round(minutes * 60000);
    if (!isFinite(ms) || ms <= 0) ms = 60000;
    if (ms > 600 * 60000) ms = 600 * 60000;
    stopLoop();
    running = false;
    done = false;
    totalMs = ms;
    baseMs = ms;
    remainingMs = ms;
    document.body.classList.remove('bell-flash');
    if (lengthEl) lengthEl.textContent = lengthLabel(totalMs);
    syncLengthInputs();
    render();
    if (autoStart) start();
  }

  function finish() {
    running = false;
    done = true;
    remainingMs = 0;
    stopLoop();
    render();
    playBell();
    if (!card.classList.contains('is-calm')) {
      document.body.classList.add('bell-flash');
      window.setTimeout(function () { document.body.classList.remove('bell-flash'); }, 3000);
    }
  }

  /* ---------- full screen ---------- */

  var fauxFullscreen = false;

  function syncFullscreen() {
    var isFull = !!document.fullscreenElement || !!document.webkitFullscreenElement || fauxFullscreen;
    document.body.classList.toggle('fullscreen', isFull);
  }

  function toggleFullscreen() {
    var el = document.documentElement;
    var isFull = document.fullscreenElement || document.webkitFullscreenElement;
    if (isFull) {
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) exit.call(document);
      return;
    }
    if (fauxFullscreen) {
      fauxFullscreen = false;
      syncFullscreen();
      return;
    }
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) {
      try {
        var p = req.call(el);
        if (p && p.catch) p.catch(function () { fauxFullscreen = true; syncFullscreen(); });
      } catch (e) {
        fauxFullscreen = true;
        syncFullscreen();
      }
    } else {
      fauxFullscreen = true;
      syncFullscreen();
    }
  }

  document.addEventListener('fullscreenchange', function () {
    fauxFullscreen = false;
    syncFullscreen();
    render();
  });
  document.addEventListener('webkitfullscreenchange', syncFullscreen);

  /* ---------- wake lock (keeps the projector awake) ---------- */

  var wakeLock = null;

  function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    navigator.wakeLock.request('screen').then(function (lock) {
      wakeLock = lock;
    }).catch(function () { /* unsupported or denied — no problem */ });
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      if (running && Date.now() >= endAt) finish();
      else render();
    }
  });

  /* ---------- controls ---------- */

  card.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-action]');
    if (!btn) return;
    var action = btn.getAttribute('data-action');
    if (action === 'start') toggle();
    else if (action === 'reset') reset();
    else if (action === 'plus') addMinute();
    else if (action === 'view') {
      view = view === 'disc' ? 'digital' : 'disc';
      card.setAttribute('data-view', view);
      btn.textContent = view === 'disc' ? t.toDigits : t.toDisc;
      btn.setAttribute('aria-pressed', view === 'disc' ? 'true' : 'false');
      render();
    } else if (action === 'sound') {
      silent = !silent;
      if (!silent) ensureAudio();
      card.setAttribute('data-silent', silent ? '1' : '0');
      btn.setAttribute('aria-pressed', silent ? 'false' : 'true');
      btn.setAttribute('aria-label', silent ? t.soundOff : t.soundOn);
      if (soundText) soundText.textContent = silent ? t.soundOff : t.soundOn;
      try { window.localStorage.setItem('ct-sound', silent ? 'off' : 'on'); } catch (err) {}
    } else if (action === 'fullscreen') {
      toggleFullscreen();
    }
  });

  for (var c = 0; c < chipButtons.length; c++) {
    chipButtons[c].addEventListener('click', function () {
      setDuration(parseFloat(this.getAttribute('data-preset')), true);
    });
  }

  if (customForm) {
    customForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var mm = parseInt(minInput && minInput.value, 10);
      var ss = parseInt(secInput && secInput.value, 10);
      if (!isFinite(mm) || mm < 0) mm = 0;
      if (!isFinite(ss) || ss < 0) ss = 0;
      if (ss > 59) ss = 59;
      if (mm > 600) mm = 600;
      var minutes = mm + ss / 60;
      if (minutes <= 0) minutes = 1;
      setDuration(minutes, true);
    });
  }

  document.addEventListener('keydown', function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    var el = event.target;
    if (el && el.closest && el.closest('input, textarea, select, [contenteditable], dialog[open]')) return;

    var key = event.key;
    if (event.code === 'Space' || key === ' ') {
      if (el && el.tagName === 'BUTTON') return; // let the focused button handle it
      event.preventDefault();
      toggle();
    } else if (key === 'r' || key === 'R') {
      reset();
    } else if (key === 'f' || key === 'F') {
      toggleFullscreen();
    } else if (key === '+' || key === '=') {
      addMinute();
    } else if (key === 'Escape' && fauxFullscreen) {
      fauxFullscreen = false;
      syncFullscreen();
    }
  });

  /* ---------- init ---------- */

  card.setAttribute('data-view', view);
  card.setAttribute('data-silent', silent ? '1' : '0');
  if (lengthEl) lengthEl.textContent = lengthLabel(totalMs);
  if (viewBtn) {
    viewBtn.textContent = view === 'disc' ? t.toDigits : t.toDisc;
    viewBtn.setAttribute('aria-pressed', view === 'disc' ? 'true' : 'false');
  }
  if (soundBtn) {
    soundBtn.setAttribute('aria-pressed', silent ? 'false' : 'true');
    soundBtn.setAttribute('aria-label', silent ? t.soundOff : t.soundOn);
  }
  if (soundText) soundText.textContent = silent ? t.soundOff : t.soundOn;

  // Unlock audio on the first pointer interaction anywhere, so the bell can sound later.
  document.addEventListener('pointerdown', function once() {
    if (!silent) ensureAudio();
    document.removeEventListener('pointerdown', once);
  }, { once: true });

  syncLengthInputs();
  render();
  window.addEventListener('pagehide', function () { stopLoop(); });
})();
