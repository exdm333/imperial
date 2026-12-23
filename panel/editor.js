'use strict';

// The detached template is the editable document. Keep application-specific
// markup there, never insert a lesson's HTML into the admin page.
(() => {
  const kinds = {
    single: 'Один ответ', multi: 'Несколько ответов', tf: 'Верно или неверно',
    order: 'Порядок действий', match: 'Пары', sort: 'Группы', input: 'Ввод ответа',
    range: 'Шкала', fill: 'Пропуски', pick: 'Поиск ошибок', swipe: 'Карточки', game: 'Сценарий'
  };
  const games = {
    access: 'Безопасность входа', service: 'Общение с клиентами', incident: 'Экстренные ситуации',
    audit: 'Сверка отправки', shelf: 'Поиск посылок'
  };
  const shifts = {arrival:'Приход', opening:'Открытие', returns:'Сбор возвратов'};
  const blockTypes = {
    paragraph: 'Абзац', heading: 'Заголовок', list: 'Список', steps: 'Порядок действий',
    callout: 'Заметка', quote: 'Цитата', chat: 'Диалог', check: 'Самопроверка',
  };
  const checkPrompt = '<p>Задайте вопрос</p><button>Первый вариант</button><button>Второй вариант</button>';
  const blocks = {
    paragraph:'<p>Новый абзац</p>', heading:'<h2>Новый раздел</h2>',
    list:'<ul class="list"><li>Первый пункт</li><li>Второй пункт</li></ul>',
    steps:'<ol class="steps"><li>Первое действие</li><li>Второе действие</li></ol>',
    callout:'<div class="callout callout--tip"><div class="callout-title">Заметка</div><p>Текст заметки</p></div>',
    quote:'<blockquote class="key-idea">Главная мысль</blockquote>',
    chat:'<div class="chat"><p data-who="Клиент">Вопрос</p><p data-who="Вы" data-me>Ответ</p></div>',
    check:'<div class="quick-check" data-answer="1">' + checkPrompt + '<p class="quick-check-explain">Пояснение</p></div>',
  };
  const option = text => '<label class="quiz-option"><input> <span>' + text + '</span></label>';
  const choices = option('Первый вариант') + option('Второй вариант');
  const templates = {
    single: choices, multi: choices,
    tf:'<div class="quiz-tf" data-answer="true">Верное утверждение</div><div class="quiz-tf" data-answer="false">Неверное утверждение</div>',
    order:'<ol class="quiz-order"><li data-pos="1">Первый шаг</li><li data-pos="2">Второй шаг</li></ol>',
    match:'<ul class="quiz-match"><li><span>Вопрос</span><span>Ответ</span></li><li><span>Термин</span><span>Значение</span></li></ul>',
    sort:'<div class="quiz-sort"><div class="quiz-bin" data-bin="1">Группа 1</div><div class="quiz-bin" data-bin="2">Группа 2</div><span class="quiz-chip" data-bin="1">Карточка 1</span><span class="quiz-chip" data-bin="2">Карточка 2</span></div>',
    input:'<input class="quiz-input" type="text" autocomplete="off" placeholder="Ответ">',
    fill:'<p class="quiz-fill">Вставьте <span class="quiz-gap">слово</span> в пропуск.</p>',
    pick:'<p class="quiz-pick"><span>Верное утверждение.</span> <span data-wrong>Ошибка.</span></p>',
    swipe:'<div class="quiz-card" data-answer="false">Миф</div><div class="quiz-card" data-answer="true">Правда</div>',
    range:'', game:'',
  };
  const defaults = {
    single:{answer:'1'}, multi:{answer:'1,2'}, input:{answer:'Ответ'},
    range:{min:'0', max:'10', answer:'5'}, game:{game:'service'}, swipe:{labels:'Миф|Правда'}
  };
  const names = {
    H1:'Название', H2:'Раздел', H3:'Подраздел', H4:'Заголовок', P:'Абзац', UL:'Список', OL:'Шаги',
    BLOCKQUOTE:'Цитата', IMG:'Изображение', SECTION:'Раздел', DL:'Словарь', LI:'Пункт',
    TD:'Ячейка', TH:'Столбец', BUTTON:'Кнопка', SUMMARY:'Вопрос', DT:'Термин', DD:'Определение'
  };
  const labels = {
    lead:'Введение', callout:'Заметка', 'quick-check':'Самопроверка', chat:'Диалог',
    'table-wrap':'Таблица', flashcards:'Карточки', 'grid-2':'Карточки', 'grid-3':'Карточки',
    faq:'Вопросы и ответы', 'check-group':'Чек-лист', caption:'Подпись', timeline:'Этапы',
    'callout-title':'Заголовок', 'quiz-chat-who':'Участник', 'quiz-question':'Вопрос', 'quiz-explain':'Пояснение'
  };
  const kind = q => q.dataset.type || 'single';
  const label = n => labels[n.classList[0]] || names[n.tagName] || 'Блок';
  const all = (n, selector) => [...n.querySelectorAll(selector)];
  const plain = n => n.textContent.replace(/\s+/g,' ').trim();
  const element = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const parse = html => {
    const t = document.createElement('template');
    t.innerHTML = html;
    return t;
  };
  const fragment = html => parse(html).content.firstElementChild;
  const row = (...nodes) => {
    const n = element('div','ed-row');
    n.append(...nodes);
    return n;
  };
  const hint = text => element('p','hint',text);
  function toolGroup(label) {
    const group = element('div','ed-tools');
    group.dataset.slot = 'button-group';
    group.setAttribute('role','group');
    group.setAttribute('aria-label', label);
    return group;
  }
  function countBadge(value, variant = 'secondary') {
    const count = element('span','ed-count',value);
    Object.assign(count.dataset, {slot:'badge', variant});
    return count;
  }
  async function confirmRemoval(title, remove) {
    if (await ImperialUI.confirm({
      title, text: 'Изменение появится на сайте после сохранения страницы.',
      type: 'danger', confirm: 'Удалить', cancel: 'Отмена',
    })) remove();
  }
  function button(symbol, title, action, onlyIcon = false) {
    const b = element('button');
    Object.assign(b.dataset, {
      slot: 'button', variant: symbol === 'trash-2' ? 'destructive' : 'outline',
      size: onlyIcon ? 'icon-sm' : 'sm',
    });
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = icon(symbol);
    if (!onlyIcon) b.append(title);
    b.onclick = action;
    return b;
  }
  function field(title, control) {
    control.setAttribute('aria-label',title);
    const line = element('label','ed-field',title);
    line.append(control);
    return line;
  }
  function dropdown(title, options, value, change) {
    const s = element('select');
    s.setAttribute('aria-label', title);
    for (const [k,v] of Object.entries(options)) s.add(new Option(v,k));
    s.value = value;
    s.onchange = () => change(s.value);
    return s;
  }
  function input(title, value, onEdit, type='text') {
    const n = element(type==='area' ? 'textarea' : 'input');
    n.dataset.slot = n.localName;
    if (type !== 'area') n.type = type;
    else n.rows = Math.max(1, Math.min(7, Math.ceil((value || '').length / 64)));
    n.value = value ?? '';
    n.setAttribute('aria-label', title);
    n.oninput = () => onEdit(n.value);
    return n;
  }
  function attr(node, key, title, type) {
    return field(title, input(title, node.dataset[key], v => {
      if (v.trim()) node.dataset[key] = v;
      else delete node.dataset[key];
    }, type));
  }
  // Restrict the projection to text and inert formatting. Links, media and
  // scripts from the HTML source must not navigate or load in the editor.
  function project(node, rich = false, originals = []) {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.data);
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.localName;
    if (['script','style','svg','noscript','iframe','object'].includes(tag)) return '';
    if (rich && !['b','strong','em','i','br','u','a'].includes(tag)) {
      const token = element('span','ed-token',shifts[node.dataset.shift] ||
        (node.hasAttribute('data-quiz-goal')?'Проходной балл':plain(node)) || 'Подстановка');
      token.dataset.token = originals.push(node) - 1;
      token.contentEditable = 'false';
      return token;
    }
    const blockTags = ['h2','h3','h4','p','li','ul','ol','details','summary','blockquote','table','tr','th','td','div','section','label','dt','dd'];
    const safeTag = ['b','strong','em','i','br','u'].includes(tag) || blockTags.includes(tag) ? tag : 'span';
    const out = element(tag === 'h1' ? 'h2' : safeTag);
    if (tag === 'a') {
      out.className = 'ed-link-text';
      out.dataset.link = node.getAttribute('href') || '';
      if (rich) out.dataset.original = originals.push(node) - 1;
    }
    if (!rich && node.hasAttribute('data-shift')) out.textContent = shifts[node.dataset.shift] || '';
    if (!rich && tag === 'img') out.textContent = node.alt;
    if (node.matches('.quiz-option, .quiz-card, .quiz-tf, .quiz-chip, .quiz-bin, .quiz-gap, .callout, .quiz-question')) {
      out.classList.add('ed-sample-' + node.classList[0]);
    }
    for (const child of node.childNodes) out.append(project(child,rich,originals));
    return out;
  }

  function richText(target, title) {
    const group = element('div','ed-rich');
    const bar = toolGroup('Формат текста');
    const box = element('div','ed-copy');
    box.dataset.slot = 'textarea';
    box.setAttribute('role','textbox');
    box.setAttribute('aria-multiline','true');
    box.setAttribute('aria-label',title);
    box.contentEditable = 'true';
    const tokens = [];
    for (const n of target.childNodes) box.append(project(n,true,tokens));
    function update() {
      const copy = box.cloneNode(true);
      for (const n of all(copy,'[data-link]')) {
        const a = tokens[n.dataset.original]?.cloneNode(false) || element('a');
        a.setAttribute('href', n.dataset.link);
        a.append(...n.childNodes);
        n.replaceWith(a);
      }
      for (const n of all(copy,'[data-token]')) n.replaceWith(tokens[n.dataset.token].cloneNode(true));
      const goal = target.querySelector('[data-quiz-goal]');
      if (goal && !copy.querySelector('[data-quiz-goal]')) copy.append(' ',goal);
      target.replaceChildren(...copy.childNodes);
    }
    box.oninput = update;
    box.ondrop = e => e.preventDefault();
    box.onpaste = e => {
      e.preventDefault();
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    };
    box.onkeydown = e => {
      if (e.key==='Enter') {
        e.preventDefault();
        document.execCommand('insertLineBreak');
      }
    };
    const tools = [['bold','Полужирный'],['italic','Курсив'],['link','Добавить ссылку']];
    for (const [symbol, name] of tools) {
      const b = button(symbol, name, () => {
        box.focus();
        if (symbol !== 'link') return document.execCommand(symbol);
        const selection = getSelection();
        const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
        if (!range || !box.contains(range.commonAncestorContainer)) return;
        const anchor = range.startContainer.parentElement?.closest('[data-link]');
        if (!anchor && !selection.toString()) {
          notice('Выделите фразу для ссылки', 'danger');
          return;
        }
        const dialog = document.querySelector('#account-dialog');
        dialog.innerHTML = `<form novalidate>
          <div class="stack">
            <h2 data-slot="dialog-title" id="modal-heading">Ссылка</h2>
            <label>Адрес ссылки<input data-slot="input" name="url" required title="" placeholder="https://"></label>
          </div>
          <div class="error" hidden></div>
          <div class="actions" data-slot="dialog-footer">
            ${anchor ? `<button type="button" ${buttonAttrs('destructive')} data-remove>Убрать ссылку</button>` : ''}
            <button type="button" ${buttonAttrs()} data-cancel>Отмена</button>
            <button type="submit" ${buttonAttrs('default')}>Применить</button>
          </div></form>`;
        const address = dialog.querySelector('input');
        const errorBox = dialog.querySelector('.error');
        address.value = anchor?.dataset.link || '';
        address.oninput = () => { errorBox.hidden = true; };
        const finish = () => {
          dialog.close();
          box.dispatchEvent(new Event('input',{bubbles:true}));
          box.focus();
        };
        dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
        if (anchor) dialog.querySelector('[data-remove]').onclick = () => confirmRemoval('Убрать ссылку?', () => {
          anchor.replaceWith(...anchor.childNodes);
          finish();
        });
        dialog.querySelector('form').onsubmit = e => {
          e.preventDefault();
          const url = address.value.trim();
          if (!/^(?:https?:\/\/[^\s/]+|(?:\.\.\/|\/)?(?:pages\/)?[\w-]+\.html|#)/i.test(url)) {
            showError(errorBox, 'Неверный адрес', new Error('Укажите адрес страницы или ссылку HTTPS.'));
            address.focus();
            return;
          }
          const span = anchor || element('span','ed-link-text');
          span.dataset.link = url;
          if (!anchor) {
            span.append(range.extractContents());
            range.insertNode(span);
          }
          finish();
        };
        dialog.showModal();
        address.focus();
      }, true);
      b.onmousedown = e => e.preventDefault();
      bar.append(b);
    }
    group.append(row(element('span','ed-caption',title),bar),box);
    return group;
  }

  function textField(n, title, format = false) {
    if (format || n.children?.length) return richText(n,title);
    // Keep boundary spaces around inline text without reapplying spaces typed
    // by the user on every keystroke.
    const original = n.textContent;
    const trimmed = original.trim();
    return field(title,input(title,trimmed,v=>{
      n.textContent = trimmed ? original.replace(trimmed,()=>v) : v;
    },'area'));
  }

  function validateQuestion(q) {
    const type = kind(q);
    if (!q.querySelector('.quiz-question')?.textContent.trim()) return 'Напишите вопрос.';
    if (['single','multi'].includes(type)) {
      const options = all(q,'.quiz-option');
      const right = (q.dataset.answer || '').split(',').map(Number);
      if (options.length<2 || options.some(o=>!plain(o))) return 'Нужны хотя бы два непустых ответа.';
      if (right.some(i=>!options[i-1]) || (type==='single' && right.length!==1)) return 'Отметьте верные ответы.';
    }
    if (type==='input' && !q.dataset.answerShift && !q.dataset.answer?.trim()) return 'Заполните правильный ответ.';
    if (type==='pick' && !q.querySelector('[data-wrong]')) return 'Отметьте хотя бы одну ошибку.';
    if (type==='fill' && !q.querySelector('.quiz-gap')) return 'Выделите пропуск квадратными скобками.';
    if (type==='range') {
      const [min,max] = [Number(q.dataset.min||0), Number(q.dataset.max||100)];
      const [lo,hi=lo] = (q.dataset.answer||'').split('-').map(Number);
      if (!(max>min && lo>=min && hi<=max && hi>=lo && Number(q.dataset.step||1)>0) ||
          !/^\d+(?:-\d+)?$/.test(q.dataset.answer||'')) return 'Проверьте диапазон шкалы и ответ.';
    }
    return '';
  }

  // Page-local editing state. No changes are published until the normal
  // version-checked admin save succeeds.
  window.renderArticle = page => {
    const slug = encodeURIComponent(page.slug);
    const path = page.slug==='index' ? '/' : '/pages/' + slug + '.html';
    actions.innerHTML = `<a ${buttonAttrs()} href="#pages">${icon('arrow-left')}Материалы</a>${save}`;
    view.innerHTML = `<form id="editor" class="article-editor">
      <div class="ed-top panel">
        <label class="ed-field">${page.slug==='index'?'Название сайта':'Название в меню'}
          <input data-slot="input" name="title" value="${esc(page.title)}" maxlength="${page.slug==='index'?100:200}" required title="">
        </label>
        <div class="ed-row ed-space">
          <div class="ed-tabs" data-slot="button-group" role="group" aria-label="Режим редактора">
            <button type="button" ${buttonAttrs('outline', 'sm')} data-mode="text">${icon('pencil')}Редактор</button>
            <button type="button" ${buttonAttrs('outline', 'sm')} data-mode="preview">${icon('eye')}Просмотр</button>
            <button type="button" ${buttonAttrs('outline', 'sm')} data-mode="html">${icon('code')}HTML</button>
          </div>
          <a ${buttonAttrs('link', 'sm')} href="${path}" target="_blank" rel="noopener">На сайте ${icon('external-link')}</a>
        </div>
        ${page.slug==='certificate' ? `<a ${buttonAttrs('link', 'sm')} href="#catalog/certificate">Изменить данные сертификата</a>` : ''}
      </div>
      <div class="error" hidden></div>
      <div class="ed-stage">
        <div id="fragments">
          <div class="ed-outline panel"></div>
          <div class="ed-active panel"></div>
        </div>
        <div class="ed-preview panel" hidden></div>
        <label id="source" class="panel ed-field" hidden>HTML страницы
          <textarea data-slot="textarea" name="html" class="code" maxlength="500000" spellcheck="false"></textarea>
        </label>
      </div>
      <div class="ed-row ed-foot">
        <button type="submit" ${buttonAttrs('default')}>${icon('save')}Сохранить</button>
      </div>
    </form>`;
    const form = view.querySelector('#editor');
    const source = form.elements.html;
    source.value = page.html;
    const stage = form.querySelector('.ed-stage');
    const fragments = form.querySelector('#fragments');
    const outline = form.querySelector('.ed-outline');
    const active = form.querySelector('.ed-active');
    const preview = form.querySelector('.ed-preview');
    let documentData = parse(page.html);
    let quiz, items, selected = 0, mode = 'text', sample, undo;
    const caption = n => quiz ? kinds[kind(n)] || 'Вопрос' : label(n);
    const summary = n => plain(n.querySelector('.quiz-question') || n).slice(0,120) || caption(n);

    function sync() {
      if (mode!=='text') return;
      source.value = documentData.innerHTML;
      if (!items[selected]) return;
      for (const n of all(outline,'[aria-current] .ed-summary')) n.textContent = summary(items[selected]);
      if (sample) sample.replaceChildren(project(items[selected]));
    }
    function mutate(action) {
      undo = {html:source.value,index:selected};
      action();
      source.value = documentData.innerHTML;
      source.dispatchEvent(new Event('input',{bubbles:true}));
      draw();
    }
    function reorder(list, i, move, remove, min=1, title='Удалить элемент?') {
      const strip = toolGroup('Действия с элементом');
      const up = button('chevron-up','Переместить выше',()=>move(i-1),true);
      up.disabled = i===0;
      const down = button('chevron-down','Переместить ниже',()=>move(i+1),true);
      down.disabled = i===list.length-1;
      const del = button('trash-2','Удалить',()=>confirmRemoval(title, remove),true);
      del.disabled = list.length<=min;
      del.classList.add('ed-danger');
      strip.append(up,down,del);
      return strip;
    }
    function itemControls(nodes, i, after, min) {
      const n = nodes[i];
      return reorder(nodes,i,
        j => mutate(() => {
          if (j<i) nodes[j].before(n); else nodes[j].after(n);
          after?.();
        }),
        () => mutate(() => {n.remove(); after?.();}), min);
    }
    function addAfter(node, html, title) {
      return button('plus',title,()=>mutate(()=>node.after(fragment(html))));
    }
    function checkboxes(box, quick=false) {
      const multi = kind(box)==='multi';
      const selector = quick ? ':scope > button' : '.quiz-option';
      const rows = all(box,selector);
      const selectedAnswers = new Set((box.dataset.answer || '').split(',').map(i=>rows[Number(i)-1]));
      function renumber() {
        box.dataset.answer = all(box,selector).flatMap((n,i)=>selectedAnswers.has(n)?[i+1]:[]).join(',');
      }
      const list = element('div','ed-stack');
      list.append(hint(multi ? 'Отметьте все верные ответы.' : 'Отметьте один верный ответ.'));
      rows.forEach((item,i) => {
        const check = element('input');
        check.type = multi ? 'checkbox' : 'radio';
        check.name = 'correct';
        check.checked = selectedAnswers.has(item);
        check.setAttribute('aria-label','Правильный ответ ' + (i+1));
        check.oninput = () => {
          if (!multi) selectedAnswers.clear();
          if (check.checked) selectedAnswers.add(item); else selectedAnswers.delete(item);
          renumber();
        };
        const target = quick ? item : item.querySelector('span') || item;
        const text = textField(target,'Вариант ' + (i+1));
        list.append(row(check,text,itemControls(rows,i,renumber,2)));
      });
      if (rows.length) list.append(addAfter(rows.at(-1),quick ? '<button>Новый вариант</button>' : option('Новый вариант'),'Добавить вариант'));
      active.append(list);
    }
    function answers(q) {
      const type = kind(q);
      if (['single','multi'].includes(type)) {
        const choose = dropdown('Выбор ответа',{single:kinds.single,multi:kinds.multi},type,value=>mutate(()=>{
          q.dataset.type = value;
          if (value==='single') q.dataset.answer = (q.dataset.answer||'1').split(',')[0];
        }));
        active.append(field('Выбор ответа',choose));
        checkboxes(q);
      } else if (['tf','swipe','pick'].includes(type)) {
        const pick = type==='pick';
        const swipe = type==='swipe';
        if (swipe) active.append(attr(q,'labels','Подписи слева и справа через |'));
        const nodes = all(q,pick?'.quiz-pick > span':swipe?'.quiz-card':'.quiz-tf');
        const choices = pick ? {true:'Ошибка',false:'Верно'} : {true:'Верно',false:'Неверно'};
        if (swipe) [choices.false,choices.true] = (q.dataset.labels || 'Миф|Правда').split('|');
        nodes.forEach((n,i) => {
          const key = pick ? String(n.hasAttribute('data-wrong')) : n.dataset.answer;
          const control = dropdown('Ответ '+(i+1),choices,key,value=>{
            if (pick) n.toggleAttribute('data-wrong',value==='true'); else n.dataset.answer=value;
          });
          active.append(row(textField(n,'Фраза '+(i+1)),field('Ответ '+(i+1),control),itemControls(nodes,i)));
          wrapSelect(control);
        });
        if (nodes.length) active.append(addAfter(nodes.at(-1),pick?'<span>Новая фраза.</span>':
          '<div class="' + (swipe?'quiz-card':'quiz-tf') + '" data-answer="false">Новая фраза</div>','Добавить фразу'));
      } else if (type==='match') {
        const pairs = all(q,'.quiz-match li');
        active.append(hint('В каждой строке укажите верную пару. В тесте ответы перемешаются.'));
        pairs.forEach((pair,i)=>{
          const [a,b] = pair.children;
          active.append(row(textField(a,'Условие '+(i+1)),textField(b,'Ответ '+(i+1)),itemControls(pairs,i,null,2)));
        });
        if (pairs.length) active.append(addAfter(pairs.at(-1),'<li><span>Условие</span><span>Ответ</span></li>','Добавить пару'));
      } else if (type==='order') {
        const steps = all(q,'.quiz-order li').sort((a,b)=>a.dataset.pos-b.dataset.pos);
        active.append(hint('Расставьте шаги в правильном порядке. В тесте они перемешаются.'));
        steps.forEach((step,i)=>{
          const tools = reorder(steps,i,
            j=>mutate(()=>{step.dataset.pos = j+1; steps[j].dataset.pos=i+1;}),
            ()=>mutate(()=>{
              step.remove();
              steps.splice(i,1);
              steps.forEach((n,k)=>{n.dataset.pos=k+1;});
            }),2);
          active.append(row(textField(step,'Шаг '+(i+1)),tools));
        });
        if (steps.length) active.append(addAfter(steps.at(-1),'<li data-pos="'+(steps.length+1)+'">Действие</li>','Добавить шаг'));
      } else if (type==='sort') {
        const bins = all(q,'.quiz-bin');
        const cards = all(q,'.quiz-chip');
        const options = Object.fromEntries(bins.map(b=>[b.dataset.bin,plain(b)]));
        const refreshLabels = [];
        bins.forEach((n,i)=>{
          const del = button('trash-2','Удалить группу',()=>confirmRemoval('Удалить группу?',()=>mutate(()=>n.remove())),true);
          del.disabled = bins.length<=2 || cards.some(c=>c.dataset.bin===n.dataset.bin);
          if (del.disabled) del.title = 'Оставьте две группы. Перед удалением перенесите карточки в другие группы.';
          const name = textField(n,'Группа '+(i+1));
          name.addEventListener('input',()=>{
            for (const option of active.querySelectorAll('option')) {
              if (option.value === n.dataset.bin) option.textContent = plain(n);
            }
            for (const refresh of refreshLabels) refresh();
          });
          active.append(row(name,del));
        });
        if (!bins.length || !cards.length) return;
        const nextId = Array.from({length:bins.length+1},(_,i)=>i+1).find(n=>!Object.hasOwn(options,n));
        active.append(addAfter(bins.at(-1),'<div class="quiz-bin" data-bin="'+nextId+'">Группа</div>','Добавить группу'));
        cards.forEach((c,i)=>{
          const to = dropdown('Ответ '+(i+1),options,c.dataset.bin,v=>{c.dataset.bin=v;});
          active.append(row(textField(c,'Карточка '+(i+1)),field('Ответ '+(i+1),to),itemControls(cards,i)));
          refreshLabels.push(wrapSelect(to));
        });
        active.append(addAfter(cards.at(-1),'<span class="quiz-chip" data-bin="'+esc(bins[0].dataset.bin)+'">Карточка</span>','Добавить карточку'));
      } else if (type==='fill') {
        const p = q.querySelector('.quiz-fill');
        const clone = p.cloneNode(true);
        for (const gap of all(clone,'.quiz-gap')) gap.replaceWith('['+gap.textContent+']');
        const fill = input('Предложение',clone.textContent,v=>{
          p.replaceChildren();
          v.split(/\[([^\[\]]+)\]/g).forEach((part,i)=>p.append(i%2 ? element('span','quiz-gap',part) : part));
        },'area');
        active.append(hint('Заключите верные ответы в квадратные скобки. Например, «Нажмите [Выход]».'),field('Предложение',fill),
          attr(q,'extra','Лишние варианты через |'));
      } else if (type==='input') {
        const from = dropdown('Источник ответа',{'':'Свой ответ',...shifts},q.dataset.answerShift || '',v=>mutate(()=>{
          if (v) {
            q.dataset.answerShift=v;
            q.dataset.format='time';
            delete q.dataset.answer;
          } else delete q.dataset.answerShift;
        }));
        active.append(field('Источник ответа',from));
        if (!q.dataset.answerShift) {
          const format = dropdown('Формат',{'':'Любой',time:'Время',number:'Число',text:'Текст'},q.dataset.format||'',v=>{
            if (v) q.dataset.format=v; else delete q.dataset.format;
          });
          active.append(row(field('Формат',format),attr(q,'max','Лимит символов','number')),attr(q,'answer','Ответ или варианты через |'));
        } else active.append(hint('Время берётся из настроек смены.'));
        const answer = q.querySelector('.quiz-input');
        active.append(field('Подсказка в поле',input('Подсказка в поле',answer.placeholder,v=>{answer.placeholder=v;})));
      } else if (type==='range') {
        active.append(row(attr(q,'min','От','number'),attr(q,'max','До','number'),attr(q,'step','Шаг','number')),
          attr(q,'answer','Верное число или диапазон, например 5-7'),attr(q,'unit','Единицы через |, например час|часа|часов'));
      } else if (type==='game') {
        active.append(field('Сценарий',dropdown('Сценарий',games,q.dataset.game,v=>{q.dataset.game=v;})),
          hint('Ситуации и ответы формируются автоматически по выбранному сценарию.'));
      }
    }

    // For composite lessons retain every container and binding. A leaf field
    // edits its own DOM node, not the entire HTML of a card or table.
    function parts(n) {
      if (n.matches('svg, script, style, noscript, [hidden]')) return;
      if (n.matches('img')) {
        active.append(field('Подпись к изображению',input('Подпись к изображению',n.alt,v=>{n.alt=v;})));
        return;
      }
      const inline = [...n.children].every(c => c.matches('b,i,strong,em,u,br,span,a,code,small'));
      if (inline && plain(n)) {
        const name = label(n);
        active.append(textField(n,name==='Блок'?'Текст':name,n.matches('p,blockquote')));
        return;
      }
      for (const child of n.childNodes) {
        if (child.nodeType===Node.ELEMENT_NODE) parts(child);
        else if (child.nodeType===Node.TEXT_NODE && plain(child)) active.append(textField(child,'Текст'));
      }
    }
    function editBlock(n) {
      if (n.matches('.quick-check')) {
        active.append(textField(n.querySelector('p'),'Вопрос'));
        checkboxes(n,true);
        const explanation = n.querySelector('.quick-check-explain');
        if (explanation) active.append(textField(explanation,'Пояснение',true));
      } else if (n.matches('ol,ul,.chat')) {
        const children = [...n.children];
        children.forEach((item,i)=>{
          const line = element('div','ed-stack');
          if (n.matches('.chat')) {
            line.append(row(attr(item,'who','Участник'),field('Сторона',dropdown('Сторона',
              {left:'Слева',right:'Справа'},item.hasAttribute('data-me')?'right':'left',v=>item.toggleAttribute('data-me',v==='right')))));
          }
          line.append(textField(item,(n.matches('.chat')?'Реплика ':'Пункт ')+(i+1),true));
          active.append(row(line,itemControls(children,i)));
        });
        if (children.length) active.append(n.matches('.chat')
          ? addAfter(children.at(-1),'<p data-who="Вы" data-me>Сообщение</p>','Добавить реплику')
          : addAfter(children.at(-1),'<li>Новый пункт</li>','Добавить пункт'));
      } else {
        if (n.matches('.callout')) {
          const options = {tip:'Совет',important:'Важно',danger:'Предупреждение'};
          const tone = Object.keys(options).find(t=>n.classList.contains('callout--'+t));
          active.append(field('Вид заметки',dropdown('Вид заметки',options,tone,v=>{
            for (const t of Object.keys(options)) n.classList.toggle('callout--'+t,t===v);
          })));
        }
        const count = active.childElementCount;
        parts(n);
        if (active.childElementCount===count) {
          active.append(hint('Содержимое этого блока формирует сайт. Структуру можно изменить на вкладке HTML.'));
        }
      }
    }
    function editQuestion(q) {
      active.append(textField(q.querySelector('.quiz-question'),'Вопрос'));
      for (const item of all(q,'.quiz-chat-who, .quiz-chat > p:not(.quiz-pick)')) {
        active.append(textField(item,item.matches('p')?'Реплика':'Участник'));
      }
      answers(q);
      const explanation = q.querySelector('.quiz-explain');
      if (explanation) active.append(textField(explanation,'Пояснение к ответу',true));
      else active.append(button('plus','Добавить пояснение',()=>mutate(()=>q.append(element('p','quiz-explain')))));
    }
    function editQuiz() {
      active.append(element('h2','','Настройки теста'));
      const pass = input('Проходной балл, %',quiz.dataset.pass,v=>{
        if (v) quiz.dataset.pass=v; else delete quiz.dataset.pass;
      },'number');
      pass.min = 1;
      pass.max = 100;
      pass.placeholder = 'Общий порог';
      request(ADMIN + 'catalog').then(({data})=>{
        pass.placeholder = 'По умолчанию — ' + data.passPercent + '%';
      }).catch(()=>{ /* The inherited threshold still works without a preview. */ });
      active.append(field('Проходной балл, %',pass),hint('От 1 до 100. Оставьте поле пустым, чтобы использовать общий порог курса.'));
      for (const n of documentData.content.children) if (n!==quiz) parts(n);
      const submit = quiz.querySelector('.quiz-submit');
      if (submit) active.append(textField(submit,'Подпись кнопки проверки'));
    }
    function insert(type) {
      const current = items[selected];
      let n;
      if (quiz) {
        n = fragment('<div class="quiz-q"><p class="quiz-question">Новый вопрос</p>'
          + templates[type] + '<p class="quiz-explain"></p></div>');
        Object.assign(n.dataset,defaults[type],{type});
        if (current) current.after(n);
        else if (quiz.querySelector('.quiz-actions')) quiz.querySelector('.quiz-actions').before(n);
        else quiz.append(n);
      } else {
        n = fragment(blocks[type]);
        if (current) current.after(n);
        else documentData.content.append(n);
      }
      selected = current ? selected+1 : items.length;
    }
    function outlineView() {
      const options = quiz?kinds:blockTypes;
      const title = quiz?'Вопросы':'Блоки';
      const choose = dropdown('Тип нового элемента',options,quiz?'single':'paragraph',()=>{});
      choose.addEventListener('input',e=>e.stopPropagation());
      const add = button('plus',quiz?'Добавить вопрос':'Добавить блок',()=>{
        mutate(()=>insert(choose.value));
        const first = active.querySelector('textarea,[contenteditable="true"]');
        if (first) {
          first.focus();
          if (first.select) first.select();
          else getSelection().selectAllChildren(first);
        }
      });
      // A selection only changes the editor. Keep the menu mounted so keyboard
      // focus and scroll position survive moving between questions.
      function select(index, button) {
        if (selected === index) return;
        outline.querySelector('[aria-current]')?.removeAttribute('aria-current');
        button.setAttribute('aria-current', 'true');
        selected = index;
        ImperialUI.motion.swap(active, renderActive);
        if (active.getBoundingClientRect().top < 0) active.scrollIntoView({block:'start'});
      }
      const heading = row(element('h2','',title),countBadge(items.length));
      const nav = element('div','ed-menu');
      const picker = element('div','ed-stack ed-insert');
      picker.append(choose,add);
      outline.replaceChildren(heading,picker);
      if (quiz) {
        const config = button('settings-2','Настройки теста',()=>select(-1,config));
        if (selected===-1) config.setAttribute('aria-current','true');
        outline.append(config);
      }
      items.forEach((n,i)=>{
        const btn = element('button','ed-item');
        btn.type='button';
        Object.assign(btn.dataset, {slot:'button', variant:'ghost', size:'sm', index:i});
        if (selected===i) btn.setAttribute('aria-current','true');
        const text = element('span','ed-description');
        text.append(element('small','',caption(n)),element('span','ed-summary',summary(n)));
        btn.append(element('span','ed-index',String(i+1).padStart(2,'0')),text);
        btn.onclick=()=>select(i,btn);
        nav.append(btn);
      });
      outline.append(nav);
      const current = nav.querySelector('[aria-current]');
      if (current) nav.scrollTop = current.offsetTop - nav.clientHeight/2 + current.clientHeight/2;
    }
    function draw(animate = true) {
      quiz = documentData.content.querySelector('.quiz');
      items = quiz ? all(quiz,':scope > .quiz-q') : [...documentData.content.children];
      selected = Math.min(items.length-1,Math.max(selected,quiz?-1:0));
      outlineView();
      if (!animate) return renderActive();
      const focused = document.activeElement;
      const label = active.contains(focused) && focused.getAttribute('aria-label');
      ImperialUI.motion.swap(active, renderActive);
      if (label) {
        const replacement = active.querySelector('[aria-label="' + CSS.escape(label) + '"]:not(:disabled)');
        (replacement || outline.querySelector('[aria-current]'))?.focus({preventScroll:true});
      }
    }
    function renderActive() {
      active.replaceChildren();
      sample=null;
      const current = items[selected];
      try {
        if (!current && quiz) editQuiz();
        else if (current) {
          const controls = reorder(items,selected,j=>mutate(()=>{
            if (j<selected) items[j].before(current); else items[j].after(current);
            selected=j;
          }),()=>mutate(()=>current.remove()),1,quiz?'Удалить вопрос?':'Удалить блок?');
          const copy = button('copy',quiz?'Дублировать вопрос':'Дублировать блок',()=>mutate(()=>{
            current.after(current.cloneNode(true));
            selected++;
          }),true);
          controls.prepend(copy);
          const title = row(countBadge(selected+1,'default'),element('h2','',caption(current)));
          const head = row(title,controls);
          head.classList.add('ed-space','ed-heading');
          active.append(head);
          if (quiz) editQuestion(current); else editBlock(current);
          sample=element('div','ed-sample');
          sample.append(project(current));
          const details = element('details','ed-local');
          details.open=!quiz;
          const summary = element('summary','','Предпросмотр');
          details.append(summary,sample);
          active.append(details);
        } else active.append(hint('Добавьте первый блок или откройте HTML.'));
      } catch (error) {
        active.append(hint('У блока нестандартная разметка. Для правки откройте вкладку HTML.'));
      }
      if (undo) {
        const back = button('undo-2','Отменить действие',()=>{
          selected=undo.index;
          source.value=undo.html;
          undo=null;
          documentData=parse(source.value);
          draw();
        });
        back.classList.add('ed-undo');
        active.append(back);
      }
      icons();
    }
    function setMode(next) {
      if (mode==='html') {
        documentData=parse(source.value);
        selected=0;
        undo=null;
      }
      mode=next;
      for (const n of all(form,'[data-mode]')) n.setAttribute('aria-pressed',String(n.dataset.mode===mode));
      fragments.hidden = mode!=='text';
      preview.hidden = mode!=='preview';
      form.querySelector('#source').hidden = mode!=='html';
      if (mode==='text') draw(false);
      if (mode==='preview') {
        const content=element('div','ed-sample');
        for (const n of documentData.content.childNodes) content.append(project(n));
        preview.replaceChildren(hint('Текст и структура страницы. Интерактивные задания доступны на сайте.'),content);
      }
    }
    for (const n of all(form,'[data-mode]')) n.onclick=()=>{
      if (n.dataset.mode !== mode) ImperialUI.motion.swap(stage, () => setMode(n.dataset.mode));
    };
    fragments.addEventListener('input',()=>{
      // Do not let an old structural undo replace newer text from the same
      // or a different block. Text fields retain the browser's own undo.
      undo=null;
      active.querySelector('.ed-undo')?.remove();
      sync();
    });
    active.addEventListener('change',sync);
    bindEditor('pages/'+slug,page.version,form=>{
      if (source.value.length>500000) throw new Error('Сократите содержимое до 500 000 символов.');
      const doc = mode==='html' ? parse(source.value) : documentData;
      for (const check of all(doc.content,'.quick-check')) {
        const options = all(check,':scope > button');
        if (!options[Number(check.dataset.answer)-1] || options.some(n=>!plain(n))) {
          if (mode==='text') {selected=items.indexOf(check); draw();}
          throw new Error('Самопроверка. Заполните все варианты и отметьте правильный ответ.');
        }
      }
      const quiz = doc.content.querySelector('.quiz');
      if (quiz) {
        if (quiz.dataset.pass && !/^(?:[1-9]\d?|100)$/.test(quiz.dataset.pass)) throw new Error('Проходной балл должен быть целым числом от 1 до 100.');
        const questions=all(quiz,'.quiz-q');
        if (!questions.length) throw new Error('Добавьте хотя бы один вопрос.');
        questions.forEach((q,i)=>{
          const error=validateQuestion(q);
          if (error) {
            if (mode==='text') {selected=i; draw();}
            throw new Error('Вопрос '+(i+1)+'. '+error);
          }
        });
      }
      return {title:form.elements.title.value.trim(),html:source.value};
    });
    setMode('text');
  };
})();
