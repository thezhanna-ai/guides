const gallery = document.querySelector('.image-dialog');
const expandedImage = gallery.querySelector('img');
const closeImage = gallery.querySelector('.close-image');
const sizeButton = gallery.querySelector('.image-size');
let lastScreenshot;

if (!expandedImage.parentElement.classList.contains('image-scroll')) {
  const scrollArea = document.createElement('div');
  scrollArea.className = 'image-scroll';
  expandedImage.before(scrollArea);
  scrollArea.append(expandedImage);
}

for (const link of document.querySelectorAll('[data-zoom]')) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    lastScreenshot = link;
    expandedImage.src = link.href;
    expandedImage.alt = link.querySelector('img').alt;
    setImageSize(false);
    gallery.showModal();
    closeImage.focus();
  });
}

function setImageSize(original) {
  const scrollArea = expandedImage.parentElement;
  scrollArea.classList.toggle('is-native', original);
  scrollArea.scrollTo(0, 0);
  sizeButton.setAttribute('aria-pressed', String(original));
  sizeButton.textContent = original ? 'По размеру окна' : 'Исходный размер';
}

sizeButton.addEventListener('click', () => setImageSize(sizeButton.getAttribute('aria-pressed') !== 'true'));
closeImage.addEventListener('click', () => gallery.close());
gallery.addEventListener('click', event => {
  if (event.target !== gallery) return;
  const bounds = gallery.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) gallery.close();
});
gallery.addEventListener('close', () => lastScreenshot?.focus({ preventScroll: true }));

function copyWithSelection(text, trigger) {
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.className = 'clipboard-field';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    trigger.focus({ preventScroll: true });
  }
}

for (const copyButton of document.querySelectorAll('[data-copy]')) {
  const label = copyButton.textContent.trim();
  let resetLabel;
  copyButton.addEventListener('click', async () => {
    const prompt = document.getElementById(copyButton.dataset.copy);
    const status = copyButton.closest('.code-card').querySelector('.copy-status');
    const plainText = prompt.textContent.trim();
    let copied = false;
    try {
      await navigator.clipboard.writeText(plainText);
      copied = true;
    } catch {
      try { copied = copyWithSelection(plainText, copyButton); } catch { /* The prompt itself remains selectable. */ }
    }
    clearTimeout(resetLabel);
    if (copied) {
      copyButton.textContent = '✓ Скопировано';
      copyButton.classList.add('is-copied');
      status.textContent = 'Запрос скопирован';
      resetLabel = setTimeout(() => {
        copyButton.textContent = label;
        copyButton.classList.remove('is-copied');
        status.textContent = '';
      }, 1800);
      return;
    }
    copyButton.textContent = label;
    copyButton.classList.remove('is-copied');
    const selection = document.getSelection();
    const range = document.createRange();
    range.selectNodeContents(prompt);
    selection.removeAllRanges();
    selection.addRange(range);
    status.textContent = 'Текст выделен. Скопируй его сочетанием клавиш.';
  });
}

const themeButton = document.querySelector('.theme-toggle');
if (themeButton) {
  const root = document.documentElement;
  const storageKey = 'guide-theme';
  function setTheme(theme) {
    const dark = theme === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    themeButton.setAttribute('aria-pressed', String(dark));
    themeButton.setAttribute('aria-label', dark ? 'Включить светлую тему' : 'Включить тёмную тему');
  }
  const preference = localStorage.getItem(storageKey);
  setTheme(preference ?? 'light');
  themeButton.addEventListener('click', () => {
    const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(theme);
    localStorage.setItem(storageKey, theme);
  });
}

const readingProgress = document.querySelector('.reading-progress');
if (readingProgress) {
  const sections = [...document.querySelectorAll('article section[id]')];
  const links = [...document.querySelectorAll('.toc a, .mobile-toc a')];
  const updateProgress = () => {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const progress = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
    readingProgress.style.setProperty('--read-progress', progress);
    const active = sections.findLast(section => section.getBoundingClientRect().top <= 110) ?? sections[0];
    for (const link of links) {
      if (active && link.hash === `#${active.id}`) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  };
  window.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('resize', updateProgress);
  updateProgress();
}
