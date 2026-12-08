// Выполняет настоящий скрипт index.html на структуре настоящего HTML без браузера
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {test} = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const registry = JSON.parse(fs.readFileSync(path.join(root, 'data/statyi.json'), 'utf8')).statyi;
const liveCount = registry.filter(article => article.status === 'live').length;
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const fixture = JSON.parse(execFileSync(process.env.SITE_PYTHON || 'python3', ['-c', 'import json; from tests.test_site import catalog_dom_fixture; print(json.dumps(catalog_dom_fixture(), ensure_ascii=False))'], {cwd: root, encoding: 'utf8'}));

class Element {
  constructor(attrs = {}, text = '') {
    this.attrs = {...attrs}; this.textContent = text; this.style = {}; this.listeners = {};
    this.classes = new Set((attrs.class || '').split(' '));
    this.classList = {
      add: value => this.classes.add(value),
      remove: value => this.classes.delete(value),
      toggle: (value, on) => on ? this.classes.add(value) : this.classes.delete(value),
    };
  }
  getAttribute(name) { return this.attrs[name] ?? null; }
  setAttribute(name, value) { this.attrs[name] = value; }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  querySelectorAll(selector) { return selector === '.track' ? this.tracks : this.links; }
  appendChild(link) {
    if (link.parentNode) link.parentNode.links = link.parentNode.links.filter(item => item !== link);
    this.links.push(link); link.parentNode = this;
  }
  closest(selector) { assert.equal(selector, '.tool-block'); return this.section; }
  querySelector(selector) {
    assert.equal(selector, '.guide-link.kod-hit');
    return this.tracks.flatMap(track => track.links).find(link => link.classes.has('kod-hit')) || null;
  }
}

function page(source = script, reducedMotion = false) {
  const sections = fixture.sections.map(row => {
    const section = new Element({'data-section': row.tag});
    section.tracks = row.tracks.map(row => {
      const track = new Element();
      track.links = row.links.map(row => {
        const link = new Element(row.attrs, row.text); link.section = section; link.parentNode = track; return link;
      });
      return track;
    });
    return section;
  });
  const tracks = sections.flatMap(section => section.tracks);
  const links = tracks.flatMap(track => track.links);
  const select = new Element(); select.value = 'all';
  const go = new Element();
  const input = new Element(); input.value = ''; input.focused = false; input.focus = () => { input.focused = true; };
  const reset = new Element();
  const results = new Element(); results.links = []; results.hidden = true;
  const noResults = new Element();
  const lager = new Element();
  const resultCount = new Element();
  const orientation = new Element();
  const buttons = [...html.matchAll(/<button class="tag-btn"[^>]+data-filter="([^"]+)"/g)].map(match => new Element({'data-filter': match[1]}));
  const document = {
    getElementById(id) { return {'search-results': results, 'search-reset': reset, 'guide-search': input, 'metka': select, 'search-go': go, 'lager': lager, 'result-count': resultCount, 'catalog-orientation': orientation}[id] || noResults; },
    querySelectorAll(selector) {
      return {'.guide-link': links, '.track': tracks, '.tool-block': sections, '.tag-btn': buttons}[selector];
    },
  };
  const window = {location: {href: ''}, matchMedia(query) { assert.equal(query, '(prefers-reduced-motion: reduce)'); return {matches: reducedMotion}; }};
  const state = {};
  vm.createContext(state);
  Object.assign(state, {document, window});
  vm.runInContext(source, state);
  return {
    sections, tracks, links, select, go, input, reset, noResults, lager, resultCount, orientation, buttons, window, state, results,
    key(key) { if (input.listeners.keydown) input.listeners.keydown({type: 'keydown', key, preventDefault() {}}); },
    search(value) { input.value = value; input.listeners.input(); },
    filter(tag) { select.value = tag; select.listeners.change(); },
    find() { go.listeners.click(); },
    visible() { return (results.hidden ? links : results.links).filter(link => link.style.display !== 'none'); },
  };
}

test('Начальная страница: все опубликованные карточки и пять рубрик', () => {
  const p = page(); assert.equal(p.visible().length, liveCount); assert.equal(p.sections.length, 5);
  assert.deepEqual(p.sections.map(s => s.attrs['data-section']), ['start', 'kazhdyy-den', 'kartinki', 'vaybkoding', 'servisy']);
});

test('Название уровня не входит в видимый текст карточек и поиск', () => {
  const p = page();
  for (const name of ['Начальный уровень', 'Средний уровень']) {
    assert.ok(p.links.every(link => !link.textContent.includes(name)));
    p.search(name);
    assert.equal(p.visible().length, 0);
    assert.ok(p.noResults.classes.has('show'));
  }
  p.search('');
  assert.equal(p.visible().length, liveCount);
});

test('Каждое настоящее название статьи находится целиком', () => {
  const p = page();
  for (const article of registry.filter(article => article.status === 'live')) {
    const href = articleHref(article.slug);
    p.search(article.title);
    assert.ok(p.visible().some(link => link.attrs.href === href), href);
  }
});

test('Поиск игнорирует регистр и пробелы с краёв', () => {
  const p = page(); p.search('  ГОЛОСОВОЙ  ');
  const expected = page(); expected.search('голосовой');
  assert.deepEqual(p.visible().map(x => x.attrs.href), expected.visible().map(x => x.attrs.href));
  assert.ok(p.visible().some(x => x.attrs.href.includes('golosovoy-vvod')));
});

test('Ненайденный запрос скрывает карточки, трассы, разделы и показывает сообщение', () => {
  const p = page(); p.search('zzzzzzнебывает'); assert.equal(p.visible().length, 0);
  assert.ok(p.tracks.every(track => track.style.display === 'none'));
  assert.ok(p.sections.every(section => section.style.display === 'none'));
  assert.ok(p.noResults.classes.has('show'));
});

test('Поиск и фильтры скрывают служебный блок под каталогом, сброс возвращает его', () => {
  const p = page();
  p.search('голосовой');
  assert.equal(p.lager.hidden, true);
  p.search('');
  assert.equal(p.lager.hidden, false);
  p.filter('codex');
  assert.equal(p.lager.hidden, true);
  p.filter('all');
  assert.equal(p.lager.hidden, false);
});

test('Стирание запроса возвращает карточки и пустые разделы', () => {
  const p = page(); p.search('zzzzzzнебывает'); p.search('');
  assert.equal(p.visible().length, liveCount); assert.ok(p.sections.every(s => s.style.display !== 'none'));
  assert.ok(!p.noResults.classes.has('show'));
});

for (const tag of ['claude-chat', 'claude-code', 'chatgpt', 'codex', 'kartinki', 'video', 'sayt', 'bot', 'dostup', 'besplatno']) {
  test('Метка ' + tag + ' показывает ровно статьи с этой меткой', () => {
    const p = page();
    const expected = p.links.filter(link => link.attrs['data-metki'].split(' ').includes(tag));
    assert.ok(expected.length > 0, tag);
    p.filter(tag);
    assert.deepEqual(p.visible(), expected);
    assert.ok(p.sections.every(s => s.style.display === 'none' || s.tracks.some(t => t.links.some(l => expected.includes(l)))));
  });
}

test('Поиск и метка совместно, затем смена метки без потери запроса', () => {
  const p = page(); p.filter('claude-chat'); p.search('голосовой'); assert.equal(p.visible().length, 1);
  p.filter('codex');
  const expected = page(); expected.search('голосовой');
  assert.deepEqual(p.visible().map(x => x.attrs.href), expected.visible().filter(x => x.attrs['data-metki'].split(' ').includes('codex')).map(x => x.attrs.href));
  p.filter('all'); assert.deepEqual(p.visible().map(x => x.attrs.href), expected.visible().map(x => x.attrs.href));
  assert.equal(p.input.value, 'голосовой');
});

test('Регрессия: совпадение без выбранной метки не подавляет сообщение «Ничего не нашлось»', () => {
  const p = page(); p.filter('claude-chat'); p.search('10 бесплатных');
  assert.equal(p.visible().length, 0); assert.ok(p.noResults.classes.has('show'));
});

test('«Все метки» после фильтра возвращает все опубликованные карточки и все рубрики', () => {
  const p = page(); p.filter('codex'); p.filter('all');
  assert.equal(p.visible().length, liveCount); assert.ok(p.sections.every(s => s.style.display !== 'none'));
});

test('«Другое» снимает метку и ставит курсор в поле поиска', () => {
  const p = page(); p.filter('codex'); p.filter('drugoe');
  assert.equal(p.visible().length, liveCount); assert.ok(p.input.focused);
});

test('Кнопка «Найти» открывает единственный результат', () => {
  const p = page(); p.filter('claude-chat'); p.search('golosovoy'); p.find();
  assert.equal(p.window.location.href, articleHref('golosovoy-vvod-v-claude'));
});

test('Скрипт не выполняет сетевых запросов и работает из локального HTML', () => {
  const p = page(); p.search('проект'); p.filter('all'); assert.ok(p.visible().length > 0);
  assert.ok(!/\b(fetch|XMLHttpRequest|import)\b/.test(script));
});


const articleHref = slug => 'claude-ai/' + slug + '/';

test('ЖЕМЧУГ находится по слову, транслиту и раскладке; Enter открывает новую статью', () => {
  const article = registry.find(a => a.slug === '10-saytov-starogo-interneta');
  assert.equal(article.kod_slovo, 'ЖЕМЧУГ');
  for (const query of ['ЖЕМЧУГ', '  жемчуг  ', 'zhemchug', ';tvxeu']) {
    const p = page(); p.filter('sravnenie'); p.search(query);
    assert.deepEqual(p.visible().map(link => link.attrs.href), [articleHref(article.slug)]);
    assert.ok(p.visible()[0].classes.has('kod-hit'));
    p.key('Enter'); assert.equal(p.window.location.href, articleHref(article.slug));
  }
});

test('Все кодовые слова реальных live-статей находят каждый связанный гайд при любом фильтре', () => {
  for (const code of new Set(registry.filter(a => a.status === 'live' && a.kod_slovo).map(a => a.kod_slovo))) {
    const p = page(); p.filter('sravnenie'); p.search(code);
    for (const article of registry.filter(a => a.status === 'live' && a.kod_slovo === code)) {
      assert.ok(p.visible().some(link => link.attrs.href === articleHref(article.slug)), code + ': ' + article.slug);
    }
    assert.ok(p.visible().every(link => link.classes.has('kod-hit') || link.attrs['data-metki'].split(' ').includes('sravnenie')));
    assert.ok(!p.noResults.classes.has('show'));
  }
});

test('Темы из реестра находятся после удаления видимого названия с карточек', () => {
  const p = page();
  for (const article of registry.filter(a => a.status === 'live')) {
    for (const term of article.ponyatiya) {
      p.search(term);
      assert.ok(p.visible().some(link => link.attrs.href === articleHref(article.slug)), article.slug + ': ' + term);
    }
  }
});

for (const query of ['ДОСТУП', 'dostup', 'ljcneg', 'достп', 'досттуп', 'достуб']) {
  test('Кодовое слово с регистром, транслитом, раскладкой или одной правкой: ' + query, () => {
    const p = page(); p.filter('sravnenie'); p.search(query);
    assert.ok(p.visible().some(link => link.attrs.href === articleHref('podklyuchenie-iz-rossii')));
    assert.ok(p.visible().some(link => link.classes.has('kod-hit')));
  });
}

for (const [query, slug] of [['голосовои', 'golosovoy-vvod-v-claude'],
  ['golosovoy', 'golosovoy-vvod-v-claude'], ['ujkjcjdjq', 'golosovoy-vvod-v-claude'],
  ['эксел', 'gotovye-fayly-excel-word-pdf'], ['джимейл', 'podklyuchit-gmail-drive-calendar'],
  ['маркдаун', 'pdf-v-markdown-markitdown'], ['клод память', 'kak-rasskazat-o-sebe']]) {
  test('Тема: ' + query, () => {
    const p = page(); p.search(query);
    assert.ok(p.visible().some(link => link.attrs.href === articleHref(slug)), slug);
  });
}

test('Нормализация ё/е, й/и и мягкого знака, границы допуска опечатки', () => {
  const p = page();
  assert.equal(p.state.normalize('Ёж Йод соль'), 'еж иод сол');
  for (const [a, b] of [['достп', 'доступ'], ['досттуп', 'доступ'], ['достуб', 'доступ']]) {
    assert.ok(p.state.oneEdit(a, b));
  }
  assert.ok(!p.state.oneEdit('дстп', 'доступ'));
  assert.ok(!p.state.wordHits('кот', ['код']));
  assert.ok(!p.state.kodMatches('пам', 'памят'));
});

test('Общее кодовое слово сохраняет несколько результатов и Enter не открывает случайный', () => {
  const p = page();
  const code = p.links[0].attrs['data-kod'];
  // Две настоящие карточки моделируют допустимое общее кодовое слово
  p.links[1].setAttribute('data-kod', code);
  p.search(code); assert.ok(p.visible().includes(p.links[0])); assert.ok(p.visible().includes(p.links[1]));
  assert.ok(p.visible().length > 1);
  p.key('Enter'); assert.equal(p.window.location.href, '');
});

test('Enter открывает единственный результат, обычная клавиша ничего не открывает', () => {
  const p = page(); p.filter('claude-chat'); p.search('ujkjcjdjq'); assert.equal(p.visible().length, 1);
  p.key('x'); assert.equal(p.window.location.href, '');
  p.key('Enter'); assert.equal(p.window.location.href, articleHref('golosovoy-vvod-v-claude'));
});

test('Enter при пустом или ненайденном запросе ничего не открывает', () => {
  const p = page(); p.key('Enter'); assert.equal(p.window.location.href, '');
  p.search('zzzzzzнебывает'); p.key('Enter'); assert.equal(p.window.location.href, '');
});

test('Enter не открывает совпадение, скрытое выбранной меткой', () => {
  const p = page(); p.filter('codex'); p.search('голосовой');
  assert.equal(p.visible().length, 0); p.key('Enter'); assert.equal(p.window.location.href, '');
});

test('Стирание кодового слова снимает подсветку и сохраняет выбранный фильтр', () => {
  const p = page(); p.filter('codex'); p.search('ДОСТУП'); assert.ok(p.visible().length > 0);
  p.search(''); assert.ok(p.links.every(link => !link.classes.has('kod-hit')));
  assert.ok(p.visible().every(link => link.attrs['data-metki'].split(' ').includes('codex')));
  assert.equal(p.select.value, 'codex');
});

test('Поисковый ввод с разметкой остаётся данными', () => {
  const p = page(); p.search('<img src=x onerror=alert(1)>');
  assert.equal(p.window.location.href, ''); assert.ok(!/innerHTML|eval\(/.test(script));
});


test('Сравнение моделей: ровно ЭВОЛЮЦИЯ, МОНТАЖ и МОДЕЛЬ', () => {
  const p = page(); p.filter('sravnenie');
  assert.deepEqual(p.visible().map(link => link.attrs['data-kod']).sort(), ['МОДЕЛЬ', 'МОНТАЖ', 'ЭВОЛЮЦИЯ']);
});

test('Эволюция находится по кодовому слову и открывается через Enter', () => {
  const p = page(); p.search('эволюция');
  assert.deepEqual(p.visible().map(link => link.attrs.href), [articleHref('opus-55-protiv-gpt-6-astra')]);
  p.key('Enter'); assert.equal(p.window.location.href, articleHref('opus-55-protiv-gpt-6-astra'));
});

test('Опубликованная КОМАНДА находится и подсвечивается по кодовому слову', () => {
  const p = page(); p.search('команда');
  assert.deepEqual(p.visible().filter(link => link.classes.has('kod-hit')).map(link => link.attrs.href),
    [articleHref('komanda-ii-agentov-dlya-bloga')]);
});

// Регрессия F3: выполняем изменённый источник генерации до пересборки index.html
const template = fs.readFileSync(path.join(root, 'scripts/shablon_glavnoy.html'), 'utf8');
const templateScript = template.match(/<script>([\s\S]*?)<\/script>/)[1].replaceAll('{{', '{').replaceAll('}}', '}');
for (const [label, source] of [['HTML', script], ['шаблон', templateScript]]) {
  test('Регрессия ФОТО: код, точный заголовок и тема идут раньше нечётких совпадений ' + label, () => {
    const p = page(source); p.search('ФОТО');
    assert.equal(p.visible().length, 27);
    assert.ok(p.visible().slice(0, 2).every(link => link.attrs['data-kod'] === 'ФОТО'));
    const exact = p.visible().filter(link => p.state.normalize(link.attrs['data-poisk']).includes('фото'));
    assert.deepEqual(p.visible().slice(0, exact.length), exact);
    assert.ok(p.visible()[0].attrs.href.includes('foto'));
    const scrolled = [];
    p.links.forEach(link => { link.scrollIntoView = () => scrolled.push(link); });
    p.key('Enter'); assert.equal(scrolled[0], p.visible()[0]);
  });
  test('Ранжирование не дублирует карточки и восстанавливает каталог после Escape ' + label, () => {
    const p = page(source);
    for (const query of ['ФОТО', 'клод', 'дизайн', 'ФОТО']) {
      p.search(query); assert.equal(new Set(p.visible()).size, p.visible().length);
    }
    p.key('Escape');
    assert.deepEqual(p.visible(), p.links);
    assert.ok(p.results.hidden);
    assert.deepEqual(p.tracks.flatMap(track => track.links), p.links);
  });
}
for (const query of ['голосовой', 'проект', 'zzzzzzнебывает', '']) {
  test('Enter и Найти выполняют одно действие на свежем значении поля: ' + query, () => {
    const outcomes = ['keydown', 'click'].map(type => {
      const p = page(templateScript);
      if (query === 'голосовой') p.filter('claude-chat');
      const scrolled = [];
      p.links.forEach(link => {link.scrollIntoView = () => scrolled.push(link.attrs.href);});
      p.input.value = query;
      const event = {type, key: 'Enter', preventDefault() {this.prevented = true;}};
      (type === 'keydown' ? p.input : p.go).listeners[type](event);
      assert.equal(event.prevented, true);
      return {href: p.window.location.href, visible: p.visible().map(link => link.attrs.href), scrolled};
    });
    assert.deepEqual(outcomes[0], outcomes[1]);
    if (query === 'голосовой') assert.equal(outcomes[0].href, articleHref('golosovoy-vvod-v-claude'));
    if (query === 'проект') assert.equal(outcomes[0].scrolled.length, 1);
    if (query === 'zzzzzzнебывает') assert.equal(outcomes[0].scrolled.length, 0);
  });
}

test('Клавиши кроме Enter не отправляют поиск и не меняют результаты', () => {
  const p = page(templateScript); p.input.value = 'голосовой';
  p.input.listeners.keydown({type: 'keydown', key: 'a', preventDefault() {throw Error('unexpected submit');}});
  assert.equal(p.visible().length, liveCount); assert.equal(p.window.location.href, '');
});

// Reduced motion must change actual JS scrolling, while keeping result selection intact
for (const reducedMotion of [false, true]) {
  for (const type of ['keydown', 'click']) {
    test('Поиск: ' + type + ', reduced motion ' + reducedMotion + ' сохраняет выбор и прокрутку', () => {
      const p = page(templateScript, reducedMotion);
      const scrolls = [];
      p.links.forEach(link => {link.scrollIntoView = options => scrolls.push({href: link.attrs.href, options});});
      p.input.value = 'проект';
      (type === 'keydown' ? p.input : p.go).listeners[type]({type, key: 'Enter', preventDefault() {}});
      assert.ok(p.visible().length > 1);
      assert.equal(p.window.location.href, '');
      assert.equal(scrolls.length, 1);
      assert.equal(scrolls[0].href, p.visible()[0].attrs.href);
      assert.equal(scrolls[0].options.behavior, reducedMotion ? 'auto' : 'smooth');
      assert.equal(scrolls[0].options.block, 'center');
    });
  }
}


test('Счётчик и пояснения соответствуют видимым результатам, Escape сохраняет фильтр', () => {
  const p = page();
  p.search('несуществующийслучайныйзапрос');
  assert.equal(p.visible().length, 0);
  assert.equal(p.resultCount.textContent, 'Найдено инструкций: 0');
  assert.equal(p.orientation.hidden, true);
  assert.ok(p.noResults.classes.has('show'));
  p.key('Escape');
  assert.equal(p.input.value, '');
  assert.equal(p.visible().length, liveCount);
  assert.equal(p.resultCount.textContent, 'Найдено инструкций: ' + liveCount);
  assert.equal(p.orientation.hidden, false);
  p.filter('claude-chat');
  const expected = p.visible().length;
  p.search('несуществующийслучайныйзапрос');
  p.key('Escape');
  assert.equal(p.visible().length, expected);
  assert.equal(p.select.value, 'claude-chat');
  assert.equal(p.orientation.hidden, true);
});

test('Лента кнопок использует действующий поиск и синхронизирует aria-pressed', () => {
  const p = page();
  const claude = p.buttons.find(button => button.getAttribute('data-filter') === 'claude-chat');
  claude.listeners.click();
  assert.equal(p.select.value, 'claude-chat');
  assert.equal(claude.getAttribute('aria-pressed'), 'true');
  assert.equal(p.buttons.filter(button => button.getAttribute('aria-pressed') === 'true').length, 1);
  p.search('ДОСТУП');
  assert.ok(p.visible().length > 0, 'кодовое слово работает при выбранной теме');
  p.buttons.find(button => button.getAttribute('data-filter') === 'all').listeners.click();
  p.key('Escape');
  assert.equal(p.visible().length, liveCount);
  assert.equal(p.orientation.hidden, false);
});

for (const [label, source] of [['HTML', script], ['шаблон', templateScript]]) {
  for (const query of ['сдфгву', 'СДФГВУ', 'claxdx', 'clde', 'chxtgpx', 'голасавой']) {
    test('№08: раскладка или две правки: ' + query + ' ' + label, () => {
      const p = page(source); p.search(query);
      const term = query === 'chxtgpx' ? 'chatgpt' : query === 'голасавой' ? 'golosovoy-vvod-v-claude' : 'claude';
      assert.ok(p.visible().some(link => link.attrs.href.includes(term)), query);
    });
  }
  test('№08: явный сброс очищает запрос, фильтр, подсветку и пустое состояние', () => {
    const p = page(source); p.filter('codex'); p.search('zzzzzzнебывает');
    p.reset.listeners.click();
    assert.equal(p.input.value, ''); assert.equal(p.select.value, 'all');
    assert.equal(p.visible().length, liveCount); assert.equal(p.input.focused, true);
    assert.ok(!p.noResults.classes.has('show'));
    assert.ok(p.links.every(link => !link.classes.has('kod-hit')));
    assert.equal(p.buttons.find(b => b.attrs['data-filter'] === 'all').attrs['aria-pressed'], 'true');
  });
}

for (const query of ['ФОТО', 'ДИЗАЙН', 'claude', 'клод', 'chatgpt', 'чатгпт', 'clade', 'claudexx', 'clau', 'срфепзе']) {
  test('№08: сервисы и слова комментариев: ' + query, () => {
    const p = page(); p.search(query); assert.ok(p.visible().length > 0, query);
    if (['ФОТО', 'ДИЗАЙН'].includes(query)) {
      p.filter('codex');
      const expected = p.links.filter(l => l.attrs['data-kod'] === query);
      assert.ok(expected.length > 0);
      assert.ok(expected.every(l => p.visible().includes(l) && l.classes.has('kod-hit')));
    }
  });
}

test('№08: пределы двух правок и короткие слова', () => {
  const p = page();
  for (const word of ['claxdx', 'claudexx', 'clau', 'clde']) assert.ok(p.state.typoMatches(word, 'claude'));
  assert.ok(!p.state.typoMatches('xyzude', 'claude'));
  assert.ok(!p.state.typoMatches('кот', 'код'));
});

if (process.env.SEARCH_REPORT) {
  const rows = ['claude', 'клод', 'chatgpt', 'чатгпт', 'сдфгву', 'срфепзе', 'clade', 'claxdx', 'claudexx', 'голасавой', 'ФОТО', 'ДИЗАЙН', 'zzzzzzнебывает'].map(query => {
    const p = page(); p.search(query);
    return {query, found: p.visible().map(l => ({title: l.attrs['aria-label'], href: l.attrs.href}))};
  });
  fs.writeFileSync(process.env.SEARCH_REPORT, JSON.stringify(rows, null, 2));
}

test('№08: русские названия и обратная раскладка дают те же результаты', () => {
  for (const queries of [['claude', 'клод', 'сдфгву'], ['chatgpt', 'чатгпт', 'срфепзе']]) {
    const results = queries.map(q => {const p = page(); p.search(q); return p.visible().map(l => l.attrs.href);});
    assert.deepEqual(results[0], results[1]); assert.deepEqual(results[0], results[2]);
  }
});

// Пачка 4: проверяем весь настоящий реестр в неверной раскладке и с пропуском буквы.
for (const [label, source] of [['HTML', script], ['шаблон', templateScript]]) {
  test('Все кодовые слова: неверная раскладка и опечатка при активном фильтре ' + label, () => {
    const p = page(source);
    const codes = [...new Set(registry.filter(a => a.status === 'live' && a.kod_slovo).map(a => a.kod_slovo))];
    for (const code of codes) {
      const raw = code.toLowerCase();
      const wrongLayout = p.state.rasklad(raw, p.state.OBRATNAYA);
      const queries = [wrongLayout];
      if (p.state.normalize(raw).length >= 5) queries.push(raw.slice(0, 2) + raw.slice(3));
      for (const query of queries) {
        p.filter('sravnenie'); p.search(query);
        for (const article of registry.filter(a => a.status === 'live' && a.kod_slovo === code)) {
          assert.ok(p.visible().some(link => link.attrs.href === articleHref(article.slug)), code + ' / ' + query + ': ' + article.slug);
        }
        p.reset.listeners.click();
        assert.equal(p.input.value, '');
        assert.equal(p.select.value, 'all');
        assert.equal(p.visible().length, liveCount);
        assert.deepEqual(p.visible(), p.links);
      }
    }
  });
}
