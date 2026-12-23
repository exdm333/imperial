// One illustration per chapter. The panels share a grid cell so the page stays still.
(() => {
  const section = document.querySelector('.academy-tour');
  const stage = section.querySelector('.tour-stage');
  const tabs = [...section.querySelectorAll('[role=tab]')];

  function select(current) {
    for (const tab of tabs) {
      const active = tab === current;
      const id = tab.getAttribute('aria-controls');
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(id).inert = !active;
      stage.querySelector('[data-scene="' + id + '"]').classList.toggle('is-current', active);
    }
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', event => {
      const keys = {Home:0, End:tabs.length - 1, ArrowLeft:index - 1, ArrowRight:index + 1};
      if (!Object.hasOwn(keys, event.key)) return;
      event.preventDefault();
      const next = tabs[(keys[event.key] + tabs.length) % tabs.length];
      select(next);
      next.focus();
    });
  });

  // Pause the orbit, shadows and moving parts while this section is off-screen.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      const visible = entries.at(-1).isIntersecting;
      stage.classList.toggle('in-view', visible);
      if (visible) section.classList.add('arrived');
    }).observe(stage);
  }
})();
