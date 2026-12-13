/* ==========================================================================
   Classroom Timer — page UI
   1) colour theme switch (light / dark / projector), remembered locally
   2) hub search + length filters
   3) embed dialog + copy to clipboard
   ========================================================================== */
(function () {
  'use strict';

  var lang = (document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
  var isKo = lang === 'ko';
  var root = document.documentElement;

  /* ---------- 1. theme switch ---------- */

  (function theme() {
    var buttons = document.querySelectorAll('[data-theme-set]');
    if (!buttons.length) return;

    var active = root.getAttribute('data-theme') || 'light';

    function apply(name) {
      if (name !== 'light' && name !== 'dark' && name !== 'projector') name = 'light';
      active = name;
      if (name === 'light') root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', name);

      for (var i = 0; i < buttons.length; i++) {
        buttons[i].setAttribute('aria-pressed', buttons[i].getAttribute('data-theme-set') === name ? 'true' : 'false');
      }

      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', name === 'dark' ? '#0b1120' : name === 'projector' ? '#000000' : '#f8fafc');

      try { window.localStorage.setItem('ct-theme', name); } catch (err) {}
    }

    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function () {
        apply(this.getAttribute('data-theme-set'));
      });
    }

    // Reflect the theme already applied by the inline boot script.
    apply(active);
  })();

  /* ---------- 2. hub search + length filters ---------- */

  (function hubFilters() {
    var cards = document.querySelectorAll('[data-card]');
    var tabs = document.querySelectorAll('[data-filter]');
    var search = document.querySelector('[data-hub-search]');
    var countEl = document.querySelector('[data-hub-count]');
    var emptyEl = document.querySelector('[data-hub-empty]');
    var groups = document.querySelectorAll('[data-group]');
    if (!cards.length || !tabs.length) return;

    var filter = 'all';
    var query = '';
    var suffix = (countEl && countEl.getAttribute('data-count-suffix')) || (isKo ? '개 타이머' : 'timers');

    function matches(card) {
      if (filter !== 'all') {
        var tags = (card.getAttribute('data-tags') || '').split(' ');
        if (tags.indexOf(filter) === -1) return false;
      }
      if (query) {
        var haystack = card.getAttribute('data-search') || '';
        if (haystack.indexOf(query) === -1) return false;
      }
      return true;
    }

    function apply() {
      var shown = 0;
      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        var item = card.parentNode;
        var ok = matches(card);
        item.hidden = !ok;
        if (ok) shown++;
      }
      for (var g = 0; g < groups.length; g++) {
        var any = false;
        var inner = groups[g].querySelectorAll('[data-card]');
        for (var k = 0; k < inner.length; k++) {
          if (!inner[k].parentNode.hidden) { any = true; break; }
        }
        groups[g].hidden = !any;
      }
      if (countEl) countEl.textContent = shown + ' ' + suffix;
      if (emptyEl) emptyEl.classList.toggle('is-visible', shown === 0);
    }

    for (var t = 0; t < tabs.length; t++) {
      tabs[t].addEventListener('click', function () {
        filter = this.getAttribute('data-filter');
        for (var j = 0; j < tabs.length; j++) {
          tabs[j].setAttribute('aria-pressed', tabs[j] === this ? 'true' : 'false');
        }
        apply();
      });
    }

    if (search) {
      search.addEventListener('input', function () {
        query = this.value.trim().toLowerCase();
        apply();
      });
    }

    apply();
  })();

  /* ---------- 3. embed dialog ---------- */

  (function embed() {
    var dialog = document.getElementById('embed-dialog');
    if (!dialog) return;

    var L = isKo
      ? { copied: '복사됨', copy: '코드 복사', failed: '직접 선택해 복사해 주세요' }
      : { copied: 'Copied', copy: 'Copy code', failed: 'Select and copy the code' };

    var textarea = document.getElementById('embed-code');
    var source = document.getElementById('embed-source');
    var copyBtn = dialog.querySelector('[data-copy-embed]');
    var openers = document.querySelectorAll('[data-open-embed]');
    var closers = dialog.querySelectorAll('[data-close-embed]');
    var code = source ? source.content.textContent.trim() : '';
    var resetTimer = null;

    function fill() {
      if (textarea && textarea.value !== code) textarea.value = code;
    }

    function open() {
      fill();
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      if (textarea) {
        textarea.focus();
        textarea.select();
      }
    }

    function close() {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      else dialog.removeAttribute('open');
    }

    for (var i = 0; i < openers.length; i++) openers[i].addEventListener('click', open);
    for (var j = 0; j < closers.length; j++) closers[j].addEventListener('click', close);

    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) close();
    });

    function feedback(text) {
      if (!copyBtn) return;
      if (resetTimer) window.clearTimeout(resetTimer);
      copyBtn.textContent = text;
      resetTimer = window.setTimeout(function () {
        copyBtn.textContent = L.copy;
      }, 1800);
    }

    function legacyCopy() {
      if (!textarea) return;
      textarea.focus();
      textarea.select();
      try {
        var ok = document.execCommand('copy');
        feedback(ok ? L.copied : L.failed);
      } catch (e) {
        feedback(L.failed);
      }
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        fill();
        var value = textarea ? textarea.value : code;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(value).then(function () {
            feedback(L.copied);
          }).catch(legacyCopy);
        } else {
          legacyCopy();
        }
      });
    }
  })();
})();
