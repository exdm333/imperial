'use strict';

// Shares the panel's routing, unsaved-change guard and confirmation dialogs.
function renderNewsList({items, has_more, size}, status, start) {
  actions.innerHTML = `<a ${buttonAttrs()} href="/news">${icon('external-link')}На сайте</a>
    <a ${buttonAttrs('default')} href="#news/new">${icon('plus')}Создать новость</a>`;
  const tabs = {all:'Все', published:'Опубликованные', draft:'Черновики'};
  const previous = Math.max(0, start - size);
  view.innerHTML = `<section class="panel" data-slot="card" aria-label="Новости">
    <div class="bar">
      <nav data-slot="toggle-group" aria-label="Статус публикации" class="news-tabs">
        ${Object.entries(tabs).map(([id, title]) =>
          `<a data-slot="toggle" href="#news?status=${id}" ${status === id ? 'data-state="on" aria-current="page"' : ''}>${title}</a>`
        ).join('')}
      </nav>
    </div>
    ${items.length ? items.map(item => `<a class="news-item" data-slot="item" href="#news/${item.id}">
      <div>
        <strong>${esc(item.title)}</strong>
        <small>Изменено ${date(item.updated_at)}</small>
      </div>
      <span class="news-status">
        ${item.pinned ? icon('book-marked') + '<span class="news-pin">Закреплено</span>' : ''}
        ${item.published_at ? tag('Опубликовано', true) : tag('Черновик', false)}
      </span>
      ${icon('pencil')}
    </a>`).join('') : empty(status === 'draft' ? 'Черновиков пока нет' :
        status === 'published' ? 'Опубликованных новостей пока нет' : 'Новостей пока нет')}
    ${start || has_more ? `<div class="bar bottom"><div data-slot="button-group" aria-label="Страницы" role="group">
      ${start ? `<a ${buttonAttrs()} href="#news?status=${status}&offset=${previous}">${icon('chevron-left')}Назад</a>` : ''}
      ${has_more ? `<a ${buttonAttrs()} href="#news?status=${status}&offset=${start + size}">Далее${icon('chevron-right')}</a>` : ''}
    </div></div>` : ''}
  </section>`;
}

function renderNewsEditor(post) {
  const published = Boolean(post?.published_at);
  actions.innerHTML = `<a ${buttonAttrs()} href="#news">${icon('arrow-left')}К новостям</a>`;
  view.innerHTML = `<div class="news-layout">
    <form class="panel padded stack" id="news-editor">
      <div class="row"><h2>Публикация</h2>${published ? tag('Опубликовано', true) : tag('Черновик', false)}</div>
      <label>Заголовок
        <input data-slot="input" name="title" title="" maxlength="160" placeholder="Например, график работы в праздники" required>
      </label>
      <label>Текст новости
        <textarea data-slot="textarea" name="body" title="" maxlength="12000" rows="10" placeholder="Что нужно знать сотрудникам?" required></textarea>
        <small>Ссылки, начинающиеся с https:// или http://, станут активными.</small>
      </label>
      <label class="news-check"><input type="checkbox" name="pinned">Закрепить в начале ленты</label>
      <div class="error" hidden></div>
      <div class="actions">
        ${published ? '' : `<button type="submit" value="draft" ${buttonAttrs()}>${icon('file-pen-line')}Сохранить черновик</button>`}
        <button type="submit" value="publish" ${buttonAttrs('default')}>${icon('save')}${published ? 'Сохранить изменения' : 'Опубликовать'}</button>
      </div>
      ${post ? `<div class="actions news-manage">
        ${published ? `<button type="submit" value="withdraw" ${buttonAttrs()}>${icon('eye-off')}Снять с публикации</button>` : ''}
        <button type="button" id="news-delete" ${buttonAttrs('destructive')}>${icon('trash-2')}Удалить</button>
      </div>` : ''}
    </form>
    <section class="news-preview">
      <h2>Предпросмотр</h2>
      <div id="news-sample"></div>
    </section>
  </div>`;
  const form = $('#news-editor');
  const error = form.querySelector('.error');
  const {title, body, pinned} = form.elements;
  title.value = post?.title || '';
  body.value = post?.body || '';
  pinned.checked = post?.pinned || false;
  const timestamp = post?.published_at || new Date().toISOString();
  function preview() {
    $('#news-sample').replaceChildren(ImperialUI.newsArticle({
      title:title.value.trim() || 'Заголовок новости', body:body.value.trim() || 'Текст новости',
      pinned:pinned.checked, published_at:timestamp
    }));
  }
  preview();
  form.oninput = () => {
    modified = true;
    error.hidden = true;
    preview();
  };

  const url = ADMIN + 'news' + (post ? '/' + post.id : '');
  async function submit(action) {
    const remove = action === 'delete';
    if (!remove && (!title.value.trim() || !body.value.trim())) {
      showError(error, 'Заполните заголовок и текст новости', new Error('Поля не могут состоять только из пробелов.'));
      (!title.value.trim() ? title : body).focus();
      return;
    }
    if (remove && !await ImperialUI.confirm({
      title:'Удалить новость?', text:'Публикация и все её правки будут удалены без возможности восстановления.',
      type:'danger', confirm:'Удалить', cancel:'Отмена'
    })) return;
    if (action === 'withdraw' && !await ImperialUI.confirm({
      title:'Снять новость с публикации?', text:'Сотрудники больше не увидят эту новость. Текущие правки сохранятся в черновике.',
      confirm:'Снять с публикации', cancel:'Отмена'
    })) return;
    form.inert = true;
    error.hidden = true;
    try {
      if (remove) {
        await request(url + '?version=' + post.version, 'DELETE');
      } else {
        await request(url, post ? 'PUT' : 'POST', {
          title:title.value.trim(), body:body.value.trim(), published:action === 'publish',
          pinned:pinned.checked, version:post?.version
        });
      }
      if (!form.isConnected) return;
      modified = false;
      notice({delete:'Новость удалена', withdraw:'Новость снята с публикации',
        draft:'Черновик сохранён', publish:published ? 'Изменения сохранены' : 'Новость опубликована'}[action]);
      location.hash = 'news';
    } catch (reason) {
      showError(error, 'Не удалось сохранить изменения', reason);
    } finally {
      form.inert = false;
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    submit(event.submitter?.value || (published ? 'publish' : 'draft'));
  };
  if (post) $('#news-delete').onclick = () => submit('delete');
}
