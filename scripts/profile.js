(() => {
  const {user, site} = accountProfile;
  const {progress, lessons, url, certificateUrl} = Imperial;
  const $ = selector => document.querySelector(selector);
  const text = (selector, value) => { $(selector).textContent = value; };
  const date = (iso, time = false) => iso ? new Date(iso).toLocaleString('ru-RU', {
    day:'numeric', month:'short', year:'numeric', ...(time && {hour:'2-digit', minute:'2-digit'}),
  }) : '—';

  text('#profile-login', user.login);
  text('#profile-role', user.is_admin ? 'Администратор' : 'Сотрудник');
  $('#profile-photo').innerHTML = ImperialUI.avatar(user, 'xl');

  async function loadDetails() {
    try {
      const response = await fetch('/api/me/profile');
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (data.id !== user.id) return location.reload();
      text('#member-since', date(data.created_at));
      text('#last-login', date(data.last_login, true));
      text('#login-count', data.session_count);
      text('#session-count', data.active_sessions);
    } catch {
      ImperialUI.alert($('#profile-error'), {type:'danger', text:'Не удалось загрузить данные входов. Обновите страницу.'});
    }
  }

  const input = $('#photo-file');
  const drop = $('#photo-drop');
  const editor = $('#photo-editor');
  const preview = $('#photo-preview');
  const review = $('#photo-review');
  const remove = $('#photo-remove');
  const save = $('#photo-save');
  const cancel = $('#photo-cancel');
  const error = $('#photo-error');
  let file;

  function showActions() {
    text('#photo-action', user.avatar_url ? 'Замените фото' : 'Выберите фото');
    remove.hidden = !user.avatar_url || !review.hidden;
  }
  function resetPhoto() {
    file = null;
    input.value = '';
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.removeAttribute('src');
    error.hidden = true;
    review.hidden = true;
    drop.hidden = false;
    showActions();
  }
  function rejectPhoto(message) {
    resetPhoto();
    ImperialUI.alert(error, {type:'danger', text:message});
    drop.focus({preventScroll:true});
  }
  function selectPhoto(files) {
    if (!files.length) return;
    if (files.length !== 1) return rejectPhoto('Выберите одно фото.');
    const image = files[0];
    if (!input.accept.split(',').includes(image.type)) return rejectPhoto('Подойдут файлы JPG, PNG или WebP.');
    if (image.size > 5 * 1024 * 1024) return rejectPhoto('Выберите файл размером до 5 МБ.');
    resetPhoto();
    file = image;
    preview.src = URL.createObjectURL(image);
  }
  preview.onload = () => {
    if (preview.naturalWidth * preview.naturalHeight > 16000000) {
      return rejectPhoto('Разрешение фотографии не должно превышать 16 Мп.');
    }
    text('#photo-name', file.name);
    drop.hidden = true;
    review.hidden = false;
    showActions();
    ImperialUI.motion.enter(review);
    save.focus({preventScroll:true});
  };
  preview.onerror = () => {
    if (file) rejectPhoto('Не удалось открыть фото. Выберите другой файл.');
  };
  drop.onclick = () => input.click();
  input.onchange = () => selectPhoto(input.files);
  drop.ondragover = event => {
    event.preventDefault();
    drop.classList.add('drag-over');
  };
  drop.ondragleave = () => drop.classList.remove('drag-over');
  drop.ondrop = event => {
    event.preventDefault();
    drop.classList.remove('drag-over');
    if (!drop.disabled) selectPhoto(event.dataTransfer.files);
  };
  cancel.onclick = () => { resetPhoto(); drop.focus({preventScroll:true}); };

  async function updatePhoto(method) {
    const uploading = method === 'POST';
    editor.setAttribute('aria-busy', 'true');
    for (const button of editor.querySelectorAll('button')) button.disabled = true;
    error.hidden = true;
    if (uploading) save.textContent = 'Сохранение…';
    try {
      const response = await fetch('/api/me/avatar?account=' + user.id, {
        method, headers:{'X-Requested-With':'fetch'}, body:uploading ? file : null,
      });
      if ([401,409].includes(response.status)) return location.reload();
      const data = await response.json();
      if (!response.ok) return rejectPhoto(data.detail);
      accountStorage.setAvatar(data.avatar_url);
      resetPhoto();
      ImperialUI.notify({type:'success', title:uploading ? 'Фото обновлено' : 'Фото удалено'});
    } catch {
      ImperialUI.alert(error, {type:'danger', text:'Не удалось сохранить изменения. Проверьте соединение и повторите попытку.'});
    } finally {
      editor.removeAttribute('aria-busy');
      for (const button of editor.querySelectorAll('button')) button.disabled = false;
      save.textContent = 'Сохранить';
      (review.hidden ? drop : save).focus({preventScroll:true});
    }
  }
  save.onclick = () => updatePhoto('POST');
  remove.onclick = async () => {
    if (await ImperialUI.confirm({
      title:'Удалить фото?', text:'Вместо фотографии будут отображаться инициалы.',
      type:'danger', icon:'trash-2', confirm:'Удалить', cancel:'Отмена',
    })) updatePhoto('DELETE');
  };
  document.addEventListener('imperial:avatar', showActions);
  showActions();

  function renderActivity(history) {
    const seconds = lessons.reduce((sum, item) => {
      const n = history.time[item.slug];
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
    const minutes = Math.floor(seconds / 60);
    text('#study-time', minutes >= 60 ? Math.floor(minutes / 60) + ' ч ' + minutes % 60 + ' мин'
      : seconds && !minutes ? '< 1 мин' : minutes + ' мин');
    const days = new Set(history.days);
    const calendar = $('.study-days');
    calendar.replaceChildren();
    let count = 0;
    for (let i = 13; i >= 0; i--) {
      const day = new Date();
      day.setDate(day.getDate() - i);
      const active = days.has(day.toLocaleDateString('sv-SE'));
      if (active) count++;
      const cell = document.createElement('li');
      cell.classList.toggle('studied', active);
      if (!i) cell.setAttribute('aria-current', 'date');
      cell.setAttribute('aria-label', date(day) + (active ? ', были занятия' : ', без занятий'));
      const label = document.createElement('span');
      label.textContent = day.toLocaleDateString('ru-RU', {weekday:'short'});
      const number = document.createElement('b');
      number.textContent = day.getDate();
      cell.append(label, number);
      calendar.append(cell);
    }
    text('#activity-summary', 'Дней с занятиями за две недели — ' + count);
  }

  function renderLearning() {
    const {percent, done} = progress.overall();
    const next = progress.next();
    $('.profile-ring').setAttribute('aria-valuenow', percent);
    $('.ring-value').style.strokeDashoffset = 100 - percent;
    text('#progress-value', percent + '%');
    text('#next-caption', next ? 'Модуль ' + (next.moduleIndex + 1) + ' · ' + next.module.title : 'Курс завершён');
    text('#next-title', next ? next.title : 'Ваш сертификат готов');
    $('#next-link').href = next ? url(next.slug) : certificateUrl;
    text('#next-link span', next ? (done ? site.continue_label : site.start_label) : 'Открыть сертификат');
    for (const [selector, quiz] of [['#lessons-count', false], ['#tests-count', true]]) {
      const items = lessons.filter(item => (item.type === 'quiz') === quiz);
      text(selector, items.filter(item => progress.isDone(item.slug)).length + ' из ' + items.length);
    }
    const rows = Imperial.site.modules.map(module => {
      const stats = progress.moduleStats(module);
      const test = module.lessons.find(item => item.type === 'quiz');
      const result = test && progress.quizResult(test.slug);
      const row = document.createElement('a');
      row.className = 'result-row';
      row.href = '/#module-' + module.id;
      const title = document.createElement('span');
      const icon = stats.percent === 100 ? 'circle-check' : progress.isModuleLocked(module) ? 'lock' : 'book-open';
      title.append(lucide.icon(icon), module.title);
      const count = document.createElement('span');
      count.textContent = stats.done + ' / ' + stats.total;
      const score = document.createElement('span');
      score.textContent = result ? result.score + ' / ' + result.total : '—';
      row.classList.toggle('complete', stats.percent === 100);
      row.append(title, count, score);
      return row;
    });
    $('#module-results').replaceChildren(...rows);
    renderActivity(progress.history());
  }
  loadDetails();
  renderLearning();
  document.addEventListener('imperial:progress', renderLearning);
  window.addEventListener('account-change', event => {
    if (event.key === 'imperial-activity') renderActivity(progress.history());
  });
})();
