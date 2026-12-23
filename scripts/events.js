// Report interactions that do not have a dedicated server action. Never send
// field values, pasted text, file names, search terms or URL parameters.
(() => {
  const profile = window.accountProfile;
  if (!profile) return;
  const admin = profile.page === 'admin';
  function report(action, target = '') {
    fetch('/api/events', {
      method: 'POST', keepalive: true,
      headers: {'Content-Type': 'application/json', 'X-Requested-With': 'fetch'},
      body: JSON.stringify({account:profile.user.id, path:location.pathname, action, target})
    }).catch(() => {}); // Navigation must still work when the network drops.
  }

  // Use only IDs present in the published course and question positions.
  function targetFor(el) {
    const link = el.closest('a[href]');
    if (link && link.origin === location.origin) {
      const slug = link.pathname.match(/^\/pages\/([a-z0-9_-]{1,59})\.html$/)?.[1];
      if (slug && window.Imperial?.all.some(item => item.slug === slug)) return 'page-' + slug;
    }
    const question = el.closest('.quiz-q');
    if (question) return 'question-' + (Array.from(document.querySelectorAll('.quiz-q')).indexOf(question) + 1);
    return '';
  }

  const controls = [
    ['a[data-locked]', 'lesson_locked'],
    ['[data-search-open], [data-find-scope]', 'search'],
    ['.search-result a, [data-find=next], [data-find=prev]', 'search_result'],
    ['[data-find=clear]', 'search_clear'],
    ['.search-scope', 'change_filter'],
    ['[aria-controls="hub-tests"]', 'toggle_tests'],
    ['[aria-controls="hub-modules"]', 'toggle_lessons'],
    ['[data-hub-tip-next]', 'open_help'],
    ['[data-practice-answers] button', 'practice_answer'],
    ['[data-practice-next]', 'practice_next'],
    ['.quick-check-option', 'quick_check'],
    ['.quiz-submit', 'quiz_submit'],
    ['.quiz-retry', 'quiz_retry'],
    ['.quiz [data-choice], .quiz-match-item, .quiz-pick-item', 'quiz_answer'],
    ['.quiz button, .quiz-chip, .quiz-bin', 'quiz_interaction'],
    ['[data-trainer] [data-scenario]', 'trainer_start'],
    ['[data-trainer] button', 'trainer_action'],
    ['[data-download]', 'barcode_download'],
    ['[download]', 'download'],
    ['[data-copy]', 'copy'],
    ['[data-progress-reset], [data-reset], [data-barcode-clear]', 'reset'],
    ['[data-salary] button', 'salary_calculate'],
    ['.flashcard', 'lesson_interaction'],
    ['.shot-img', 'view_image'],
    ['.to-top', 'back_to_top'],
    ['#profile-photo', 'open_photo'],
    ['#photo-camera', 'take_photo'],
    ['#photo-upload, #photo-capture', 'select_photo'],
    ['#photo-cancel, #photo-close, [data-close], .search-close, [role=alertdialog] button:has([data-slot=alert-dialog-cancel])', 'cancel'],
    ['[role=alertdialog] button:has([data-slot=alert-dialog-action])', 'confirm'],
    ['#create, #password', 'form_open'],
    ['#refresh', 'refresh'],
    ['[data-mode=preview], [data-reload], [data-viewport]', 'preview'],
    ['[data-mode], [role=tab]', 'change_tab'],
    ['#close-nav, .sidebar-backdrop, .backdrop', 'close_menu'],
    ['[data-slot=page-history] button, #toggle-nav, .sidebar-toggle', 'menu'],
    ['a[href]', 'open_link'],
    ['.doc-content button', 'lesson_interaction'],
    ['button, [role=button]', 'click']
  ];
  let started = false;
  function interaction(action, el) {
    if (el.closest('.quiz')) {
      if (!started && action !== 'quiz_retry') report('quiz_start');
      started = action !== 'quiz_retry';
    }
    report(action, targetFor(el));
  }

  document.addEventListener('click', event => {
    if (!event.isTrusted) return;
    const el = event.target;
    if (el.closest('#logout, .account-panel button, [data-theme-toggle], #photo-save, [data-barcode-print], .cert-form button')) return;
    if (admin) {
      if (el.closest('.logs tr[data-row]')) return report('view_log');
      if (el.closest('.sessions tr[data-row]')) return report('view_session');
      if (el.closest('tr[data-row]')) return report('view_user');
      if (el.closest('a[href^="#"]')) return; // Recorded after the route has loaded.
    }
    const summary = el.closest('summary');
    if (summary) {
      const row = summary.parentElement;
      if (row.matches('.account')) return report(row.open ? 'close_menu' : 'open_menu');
      if (row.matches('.course-module')) {
        const index = Array.from(document.querySelectorAll('.course-module')).indexOf(row);
        return report(row.open ? 'collapse' : 'open_module', 'module-' + (index + 1));
      }
      return report(row.open ? 'collapse' : 'expand');
    }
    if (el.closest('[data-expand]')) {
      return report(document.querySelector('.course-module:not([open])') ? 'expand' : 'collapse');
    }
    const match = controls.find(([selector]) => el.closest(selector));
    if (match) interaction(match[1], el);
  }, true);

  document.addEventListener('change', ({target:el, isTrusted}) => {
    if (!isTrusted) return;
    if (el.closest('.quiz')) interaction('quiz_answer', el);
    else if (el.closest('[data-cell-helper]')) report('cell_search');
    else if (el.closest('.checklist')) report('checklist_toggle');
    else if (el.matches('[data-barcode-input]')) report('barcode_create');
    else if (el.closest('[data-salary]')) report('salary_calculate');
    else if (el.matches('select')) report('change_filter');
    else if (el.matches('input[type=search], .find-input')) report('search');
  }, true);
  document.addEventListener('imperial:quiz-drop', ({target}) => interaction('quiz_interaction', target));
  document.addEventListener('drop', event => {
    if (event.isTrusted && event.target.closest('#profile-photo')) report('select_photo');
  }, true);
  document.addEventListener('submit', event => {
    if (event.isTrusted) report('form_submit');
  }, true);
  window.addEventListener('beforeprint', () => report('print'));
  if (admin) {
    document.addEventListener('imperial:admin-section', ({detail}) => report('admin_' + detail.name, detail.target));
  } else {
    document.addEventListener('keydown', e => {
      if (!e.isTrusted || e.repeat) return;
      if ((e.target.closest('.quiz-pick-item') && ['Enter', ' '].includes(e.key)) ||
          (e.target.closest('.quiz-deck') && ['ArrowLeft', 'ArrowRight'].includes(e.key))) {
        return interaction('quiz_answer', e.target);
      }
      if (e.key === 'Enter' && e.target.closest('.search-modal input') && document.querySelector('.search-result')) report('search_result');
      if (((e.ctrlKey || e.metaKey) && e.code === 'KeyK') ||
          (e.key === '/' && !e.target.closest('input,textarea,select,[contenteditable]'))) report('search');
    });
  }
})();
