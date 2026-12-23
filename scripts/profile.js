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
  const avatar = $('#profile-photo');
  avatar.insertAdjacentHTML('afterbegin', ImperialUI.avatar(user, 'xl'));
  $('.photo-overlay').append($('#photo-camera svg').cloneNode(true));

  async function loadDetails() {
    try {
      const response = await fetch('/api/me/profile');
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (data.id !== user.id) return location.reload();
      text('#member-since', date(data.created_at));
      text('#last-login', date(data.last_login, true));
    } catch {
      ImperialUI.alert($('#profile-error'), {type:'danger', text:'Не удалось загрузить данные профиля. Обновите страницу.'});
    }
  }

  const editor = $('#photo-editor');
  const options = $('#photo-options');
  const input = $('#photo-file');
  const nativeCamera = $('#photo-native');
  const camera = $('#photo-camera');
  const live = $('#photo-live');
  const video = $('#photo-video');
  const capture = $('#photo-capture');
  const preview = $('#photo-preview');
  const review = $('#photo-review');
  const save = $('#photo-save');
  const remove = $('#photo-remove');
  const error = $('#photo-error');
  let file;
  let revision = 0;

  function stopCamera() {
    video.srcObject?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
  }
  function show(panel) {
    const update = () => {
      options.hidden = panel !== options;
      live.hidden = capture.hidden = panel !== live;
      review.hidden = save.hidden = panel !== review;
      $('#photo-buttons').hidden = panel === options;
      error.hidden = true;
    };
    if (!editor.open) return update();
    ImperialUI.motion.resize(editor, update);
    ImperialUI.motion.enter(panel);
  }
  function releasePhoto() {
    // Invalidate pending camera permission requests and canvas callbacks.
    revision++;
    stopCamera();
    input.value = nativeCamera.value = '';
    if (file) URL.revokeObjectURL(preview.src);
    file = null;
  }
  function resetPhoto() {
    releasePhoto();
    preview.removeAttribute('src');
    remove.hidden = !user.avatar_url;
    show(options);
  }
  function rejectPhoto(message) {
    resetPhoto();
    ImperialUI.alert(error, {type:'danger', text:message});
    $('#photo-upload').focus({preventScroll:true});
  }
  function selectPhoto(image) {
    if (!image || !editor.open) return;
    if (!input.accept.split(',').includes(image.type)) return rejectPhoto('Подойдут файлы JPG, PNG или WebP.');
    if (image.size > 5 * 1024 * 1024) return rejectPhoto('Выберите файл размером до 5 МБ.');
    releasePhoto();
    file = image;
    preview.src = URL.createObjectURL(image);
  }
  preview.onload = () => {
    if (!file || !editor.open) return;
    if (preview.naturalWidth * preview.naturalHeight > 16000000) {
      return rejectPhoto('Разрешение фотографии не должно превышать 16 Мп.');
    }
    text('#photo-name', file.name);
    show(review);
    save.focus({preventScroll:true});
  };
  preview.onerror = () => {
    if (file) rejectPhoto('Не удалось открыть фото. Выберите другой файл.');
  };

  avatar.onclick = () => {
    resetPhoto();
    editor.showModal();
  };
  avatar.ondragover = event => {
    event.preventDefault();
    avatar.classList.add('drag-over');
  };
  avatar.ondragleave = () => avatar.classList.remove('drag-over');
  avatar.ondrop = event => {
    event.preventDefault();
    avatar.classList.remove('drag-over');
    avatar.click();
    if (event.dataTransfer.files.length !== 1) return rejectPhoto('Выберите одно фото.');
    selectPhoto(event.dataTransfer.files[0]);
  };
  $('#photo-upload').onclick = () => input.click();
  input.onchange = nativeCamera.onchange = event => selectPhoto(event.target.files[0]);
  $('#photo-cancel').onclick = () => {
    resetPhoto();
    camera.focus({preventScroll:true});
  };
  $('#photo-close').onclick = () => editor.close();
  editor.onkeydown = event => event.stopPropagation();
  editor.oncancel = event => {
    if (editor.hasAttribute('aria-busy')) event.preventDefault();
  };
  editor.onclose = () => {
    if (editor.open) return;
    releasePhoto();
    avatar.focus({preventScroll:true});
  };

  camera.onclick = async () => {
    if (matchMedia('(pointer:coarse)').matches || !navigator.mediaDevices?.getUserMedia) {
      if (!window.isSecureContext && !('capture' in nativeCamera)) {
        return rejectPhoto('Для доступа к камере откройте сайт по HTTPS или загрузите готовое фото.');
      }
      nativeCamera.click();
      return;
    }
    const current = ++revision;
    capture.disabled = true;
    live.querySelector('[role=status]').hidden = false;
    show(live);
    $('#photo-cancel').focus({preventScroll:true});
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'}, audio:false});
      if (current !== revision || !editor.open || document.hidden) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      stream.getVideoTracks()[0].onended = () => {
        if (current === revision) rejectPhoto('Камера отключена. Подключите её и попробуйте снова.');
      };
      video.srcObject = stream;
      await video.play();
      if (current !== revision) return;
      capture.disabled = false;
      live.querySelector('[role=status]').hidden = true;
      capture.focus({preventScroll:true});
    } catch (reason) {
      if (current === revision) rejectPhoto(reason.name === 'NotAllowedError'
        ? 'Разрешите доступ к камере в настройках браузера или загрузите готовое фото.'
        : 'Не удалось открыть камеру. Проверьте подключение или загрузите готовое фото.');
    }
  };
  capture.onclick = () => {
    const current = revision;
    const {videoWidth:w, videoHeight:h} = video;
    const side = Math.min(w, h);
    if (!side) return rejectPhoto('Нет изображения с камеры. Попробуйте ещё раз.');
    const canvas = document.createElement('canvas');
    const size = Math.min(side, 768);
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    // Keep the square crop and orientation identical to the mirrored live preview.
    ctx.setTransform(-1, 0, 0, 1, size, 0);
    ctx.drawImage(video, (w-side)/2, (h-side)/2, side, side, 0, 0, size, size);
    stopCamera();
    capture.disabled = true;
    canvas.toBlob(blob => {
      if (current !== revision) return;
      if (!blob) return rejectPhoto('Не удалось сделать снимок. Попробуйте ещё раз.');
      selectPhoto(new File([blob], 'Снимок.jpg', {type:'image/jpeg'}));
    }, 'image/jpeg', .94);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !live.hidden) resetPhoto();
  });
  window.addEventListener('pagehide', resetPhoto);
  document.addEventListener('imperial:avatar', () => { remove.hidden = !user.avatar_url; });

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
      editor.close();
      ImperialUI.notify({type:'success', title:uploading ? 'Фото обновлено' : 'Фото удалено'});
    } catch {
      ImperialUI.alert(error, {type:'danger', text:'Не удалось сохранить изменения. Проверьте соединение и повторите попытку.'});
    } finally {
      editor.removeAttribute('aria-busy');
      for (const button of editor.querySelectorAll('button')) button.disabled = false;
      save.textContent = 'Сохранить';
      if (editor.open) (review.hidden ? camera : save).focus({preventScroll:true});
    }
  }
  save.onclick = () => updatePhoto('POST');
  remove.onclick = async () => {
    if (await ImperialUI.confirm({
      title:'Удалить фото?', text:'Вместо фотографии будут отображаться инициалы.',
      type:'danger', icon:'trash-2', confirm:'Удалить', cancel:'Отмена',
    })) updatePhoto('DELETE');
  };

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
