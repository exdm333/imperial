'use strict';

// The frame has an opaque origin: it cannot read cookies or fetch private
// course files. Package trusted static files once in the authenticated editor.
(() => {
  const nonce = document.currentScript.nonce;
  const assets = new Map();

  function dataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function load(path) {
    const response = await fetch(path, {mode:'same-origin', redirect:'error'});
    if (!response.ok) throw new Error('Не удалось загрузить файл предпросмотра.');
    if (!path.endsWith('.css')) return dataURL(await response.blob());

    // Flatten the same @imports and font files that the browser uses on the site.
    const css = await response.text();
    const imports = /@import url\("([^"]+)"\);|url\((\/panel\/[\w-]+\.woff2)\)/g;
    const replacements = await Promise.all([...css.matchAll(imports)].map(async ([,file,font]) =>
      file ? asset(new URL(file, location.origin + path).pathname) : 'url(' + await asset(font) + ')'
    ));
    return css.replace(imports, () => replacements.shift());
  }

  function asset(path) {
    if (!assets.has(path)) assets.set(path, load(path).catch(error => {
      assets.delete(path);
      throw error;
    }));
    return assets.get(path);
  }

  function pathname(node, attr) {
    return new URL(node.getAttribute(attr), location.origin).pathname;
  }

  async function offline(html) {
    // Parse in a document without a browsing context, never the active editor.
    const doc = document.implementation.createHTMLDocument();
    doc.documentElement.innerHTML = html;
    doc.documentElement.lang = document.documentElement.lang;
    const policy = doc.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'unsafe-inline'; " +
      "font-src data:; img-src data: blob:; form-action 'none'; base-uri 'none'";
    doc.head.prepend(policy);
    const data = doc.head.querySelector('#account-data');
    const profile = JSON.parse(data.textContent);
    profile.state['imperial-theme'] = document.documentElement.dataset.theme;

    const entry = doc.head.querySelector('script[src*="scripts/main.js"]');
    for (const name of resolveCourseScripts(doc)) {
      if (name === 'site-data.js' || name === 'profile.js') continue;
      const script = doc.createElement('script');
      script.src = '/scripts/' + name;
      script.defer = true;
      entry.before(script);
    }
    entry.remove();

    // Only application scripts from the trusted head receive a nonce. The
    // draft lives inside <body> and cannot add scripts, styles or arbitrary URLs.
    await Promise.all([
      ...[...doc.head.querySelectorAll('script[src]')].map(async node => {
        const path = pathname(node, 'src');
        if (!/^\/(?:scripts|panel)\/[\w./-]+\.js$/.test(path)) throw new Error('Неизвестный скрипт.');
        node.setAttribute('nonce', nonce);
        node.src = await asset(path);
      }),
      ...[...doc.head.querySelectorAll('link')].map(async node => {
        if (node.rel !== 'stylesheet') return node.remove();
        const path = pathname(node, 'href');
        if (!/^\/(?:styles|panel)\/[\w-]+\.css$/.test(path)) throw new Error('Неизвестный стиль.');
        const style = doc.createElement('style');
        style.textContent = await asset(path);
        node.replaceWith(style);
      }),
      ...[...doc.querySelectorAll('img[src]')].map(async image => {
        const path = pathname(image, 'src');
        if (!path.startsWith('/assets/')) return image.removeAttribute('src');
        try { image.src = await asset(path); } catch { image.removeAttribute('src'); }
      }),
    ]);
    if (profile.page === 'index') {
      profile.previewImages = {};
      for (const image of ['/assets/store/greeting.webp', '/assets/store/door.webp', '/assets/store/walk.webp']) {
        profile.previewImages[image] = await asset(image);
      }
    }
    data.textContent = JSON.stringify(profile).replaceAll('<', '\\u003c');
    return '<!doctype html>' + doc.documentElement.outerHTML;
  }

  function syncTheme() {
    const frame = document.querySelector('.ed-viewport iframe.is-ready');
    const theme = document.documentElement.dataset.theme;
    frame?.contentWindow?.postMessage({type:'preview-theme', theme}, '*');
  }
  new MutationObserver(syncTheme).observe(document.documentElement, {
    attributes:true, attributeFilter:['data-theme'],
  });

  window.createLessonPreview = (form, page, position) => {
    const container = form.querySelector('.ed-viewport');
    const notice = form.querySelector('.ed-preview-status');
    let timer, revision = 0, current;

    function focusBlock(smooth = true) {
      current?.contentWindow?.postMessage({type:'preview-block', index:position(), smooth}, '*');
    }

    async function render(id) {
      if (!form.isConnected) return;
      const draft = {title:form.elements.title.value.trim(), html:form.elements.html.value, version:page.version};
      try {
        if (!draft.title || !draft.html.trim()) throw new Error('Заполните название и содержимое страницы.');
        const result = await request(ADMIN + 'pages/' + encodeURIComponent(page.slug) + '/preview', 'POST', draft);
        if (revision !== id || !form.isConnected) return;
        const html = await offline(result.html);
        if (revision !== id || !form.isConnected) return;

        const frame = document.createElement('iframe');
        frame.title = 'Предпросмотр страницы';
        frame.setAttribute('sandbox', 'allow-scripts');
        frame.srcdoc = html;
        frame.onload = () => {
          if (revision !== id) return frame.remove();
          current?.remove();
          current = frame;
          focusBlock(false);
          frame.classList.add('is-ready');
          syncTheme();
          container.setAttribute('aria-busy','false');
          notice.hidden = true;
        };
        container.append(frame);
      } catch (error) {
        if (revision !== id || !form.isConnected) return;
        container.setAttribute('aria-busy','false');
        notice.hidden = false;
        ImperialUI.alert(notice, {title:'Предпросмотр недоступен', text:error.message, type:'danger'});
        current?.remove();
      }
    }
    function refresh(delay = 350) {
      clearTimeout(timer);
      revision++;
      container.setAttribute('aria-busy','true');
      timer = setTimeout(() => render(revision), delay);
    }

    form.addEventListener('input', () => refresh());
    form.querySelector('[data-reload]').onclick = () => refresh(0);
    for (const button of form.querySelectorAll('[data-viewport]')) {
      button.onclick = () => {
        container.classList.toggle('is-phone', button.dataset.viewport === 'phone');
        for (const option of form.querySelectorAll('[data-viewport]')) {
          option.setAttribute('aria-pressed', String(option === button));
        }
        focusBlock(false);
      };
    }
    refresh(0);
    return {focusBlock, refresh};
  };
})();
