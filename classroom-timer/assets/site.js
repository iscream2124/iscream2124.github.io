/* ==========================================================================
   Classroom Timer — page UI (embed dialog, copy to clipboard)
   ========================================================================== */
(function () {
  'use strict';

  var lang = (document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
  var L = lang === 'ko'
    ? { copied: '복사됨', copy: '코드 복사', failed: '직접 선택해 복사해 주세요' }
    : { copied: 'Copied', copy: 'Copy code', failed: 'Select and copy the code' };

  var dialog = document.getElementById('embed-dialog');
  if (!dialog) return;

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

  for (var i = 0; i < openers.length; i++) {
    openers[i].addEventListener('click', open);
  }
  for (var j = 0; j < closers.length; j++) {
    closers[j].addEventListener('click', close);
  }

  // Click on the backdrop closes the dialog.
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
