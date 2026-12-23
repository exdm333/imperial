// The editor's live preview and the staff feed use the same plain-text article.
(() => {
  const ui = window.ImperialUI;
  const format = new Intl.DateTimeFormat('ru-RU', {
    day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit'
  });

  ui.newsPin = `<span class="news-pin" data-slot="badge">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m14 3 7 7-3 1-4 5v4L4 10h4l5-4zM9 15l-6 6"/>
    </svg>Закреплено</span>`;

  function story({title, body, published_at, pinned}) {
    const article = ui.slot('article', 'card');
    article.className = 'news-article';
    const meta = document.createElement('div');
    meta.className = 'news-meta';
    if (pinned) meta.insertAdjacentHTML('beforeend', ui.newsPin);
    const time = document.createElement('time');
    time.dateTime = published_at;
    time.textContent = format.format(new Date(published_at));
    meta.append(time);
    const heading = document.createElement('h2');
    heading.textContent = title;
    const text = document.createElement('div');
    text.className = 'news-copy';
    // Keep markup inert and link only explicit web addresses.
    for (const part of body.split(/(https?:\/\/[^\s<>"«»]+)/gi)) {
      if (/^https?:\/\//i.test(part)) {
        const address = part.replace(/[.,!?;:)\]]+$/, '');
        if (URL.canParse(address)) {
          const link = document.createElement('a');
          link.href = address;
          link.textContent = address;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          text.append(link, part.slice(address.length));
          continue;
        }
      }
      text.append(part);
    }
    article.append(meta, heading, text);
    return article;
  }
  ui.newsArticle = story;

  const feed = document.querySelector('#news-feed');
  if (!feed) return;
  if (accountProfile.user.is_admin) {
    const link = ui.slot('a', 'button', 'Управление новостями');
    link.href = '/admin#news';
    link.dataset.variant = 'outline';
    link.prepend(lucide.icon('square-pen'));
    document.querySelector('.news-heading').append(link);
  }
  const more = document.querySelector('#news-more');
  const error = document.querySelector('#news-error');
  // Observe the last line, so loading a page of articles doesn't read it all.
  const pending = new Map();
  const visible = new Set();
  // Retain receipts so an older feed response cannot recreate a cleared dot.
  const seen = new Set();
  const key = ({id, published_at}) => id + '/' + published_at;
  let reading, saving = false;
  function scheduleRead(delay = 800) {
    clearTimeout(reading);
    if (!document.hidden && visible.size && !saving) reading = setTimeout(markRead, delay);
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting && pending.has(entry.target)) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    scheduleRead();
  }, {rootMargin:'-96px 0px 0px'});
  document.addEventListener('visibilitychange', () => scheduleRead());

  ui.clearNewsDots = (items = pending.values()) => {
    for (const item of items) seen.add(key(item));
    for (const [end, item] of pending) {
      if (!seen.has(key(item))) continue;
      observer.unobserve(end);
      pending.delete(end);
      visible.delete(end);
      end.parentElement.querySelector('.news-dot').remove();
      end.remove();
    }
  };

  function watch(card, {id, published_at}) {
    if (seen.has(key({id, published_at}))) return;
    const dot = document.createElement('span');
    dot.className = 'news-dot';
    dot.setAttribute('role', 'img');
    dot.setAttribute('aria-label', 'Непрочитанная новость');
    card.querySelector('.news-meta').prepend(dot);
    const end = document.createElement('span');
    end.className = 'news-end';
    card.append(end);
    pending.set(end, {id, published_at});
    observer.observe(end);
  }

  async function markRead() {
    if (document.hidden || !visible.size) return;
    const items = Array.from(visible, end => pending.get(end));
    const update = ui.beginNewsUpdate();
    saving = true;
    let retry = false;
    try {
      const response = await fetch('/api/news/read', {
        method:'POST', headers:{'Content-Type':'application/json', 'X-Requested-With':'fetch'},
        body:JSON.stringify({account:accountProfile.user.id, items}), keepalive:true
      });
      if (response.status === 401 || response.status === 409) return location.replace('/login');
      if (!response.ok) throw new Error();
      const {unread_news} = await response.json();
      update(unread_news, items);
    } catch {
      retry = true;
    } finally {
      saving = false;
      scheduleRead(retry ? 10000 : 800);
    }
  }

  let offset = 0;
  async function load() {
    const update = ui.beginNewsUpdate();
    feed.setAttribute('aria-busy', 'true');
    more.disabled = true;
    error.hidden = true;
    try {
      const response = await fetch('/api/news?offset=' + offset, {cache:'no-store'});
      if (response.status === 401) return location.replace('/login');
      if (!response.ok) throw new Error();
      const {items, has_more, unread_news} = await response.json();
      const cards = items.map(story);
      if (!offset) feed.replaceChildren();
      for (const [index, card] of cards.entries()) {
        feed.append(card);
        if (items[index].unread) watch(card, items[index]);
        ui.motion.enter(card);
      }
      update(unread_news);
      if (!offset && !cards.length) {
        const empty = ui.slot('div', 'empty');
        empty.className = 'news-empty';
        empty.append(lucide.icon('bell'), ui.slot('h2', 'empty-title', 'Новостей пока нет'),
          ui.slot('p', 'empty-description', 'Здесь появятся объявления для сотрудников.'));
        feed.append(empty);
      }
      if (offset && cards.length) {
        cards[0].tabIndex = -1;
        cards[0].focus({preventScroll:true});
      }
      offset += items.length;
      more.hidden = !has_more;
      more.textContent = 'Показать ещё';
    } catch {
      feed.querySelector('.news-loading')?.remove();
      ui.alert(error, {type:'danger', title:'Не удалось загрузить новости', text:'Проверьте соединение и попробуйте ещё раз.'});
      more.hidden = false;
      more.textContent = 'Повторить';
    } finally {
      more.disabled = false;
      feed.setAttribute('aria-busy', 'false');
    }
  }
  more.onclick = load;
  load();
})();
