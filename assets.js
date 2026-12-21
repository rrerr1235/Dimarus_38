// assets.js — загрузка PNG-спрайтов с кэшем и безопасной заглушкой.
// Правило проекта: персонажей не рисуем кодом, всегда подключаем PNG.
// Заглушка — единственное исключение: если файла нет, игра не падает.
// Экспорт: window.AB.Assets (подключать после data.js).

(function (AB) {
  'use strict';

  const imageCache = new Map(); // src -> { status: 'loading' | 'ok' | 'error', img, promise }

  // Предзагрузка картинки (пригодится боевому движку для Canvas).
  // Всегда резолвится: { ok: boolean, img: HTMLImageElement | null }.
  function preloadImage(src) {
    const cached = imageCache.get(src);
    if (cached) return cached.promise;

    const entry = { status: 'loading', img: null, promise: null };
    entry.promise = new Promise(function (resolve) {
      const img = new Image();
      img.onload = function () {
        entry.status = 'ok';
        entry.img = img;
        resolve({ ok: true, img: img });
      };
      img.onerror = function () {
        entry.status = 'error';
        console.warn('[assets] Не удалось загрузить спрайт:', src);
        resolve({ ok: false, img: null });
      };
      img.src = src;
    });
    imageCache.set(src, entry);
    return entry.promise;
  }

  // Синхронно получить уже загруженную картинку (или null).
  function getCachedImage(src) {
    const entry = imageCache.get(src);
    return entry && entry.status === 'ok' ? entry.img : null;
  }

  // Стилизованная заглушка: рамка с иконкой и подписью файла.
  function createPlaceholder(icon, label) {
    const box = document.createElement('div');
    box.className = 'sprite-placeholder';

    const iconEl = document.createElement('div');
    iconEl.className = 'sprite-placeholder-icon';
    iconEl.textContent = icon || '❓';

    const labelEl = document.createElement('div');
    labelEl.className = 'sprite-placeholder-label';
    labelEl.textContent = label || '';

    box.appendChild(iconEl);
    box.appendChild(labelEl);
    return box;
  }

  // Создаёт DOM-элемент со спрайтом для меню.
  // opts: { alt, icon, label, mirror } — icon/label используются в заглушке; mirror: true — отзеркалить картинку.
  // Если PNG не загрузился — подменяет картинку заглушкой.
  function createSprite(src, opts) {
    opts = opts || {};
    const wrap = document.createElement('div');
    wrap.className = 'sprite' + (opts.mirror ? ' mirror' : '');

    const showPlaceholder = function () {
      wrap.innerHTML = '';
      wrap.appendChild(createPlaceholder(opts.icon, opts.label || src));
    };

    const cached = imageCache.get(src);
    if (cached && cached.status === 'error') {
      showPlaceholder();
      return wrap;
    }

    const img = document.createElement('img');
    img.alt = opts.alt || '';
    img.draggable = false;
    img.addEventListener('error', function () {
      console.warn('[assets] Спрайт не найден, показана заглушка:', src);
      imageCache.set(src, { status: 'error', img: null, promise: Promise.resolve({ ok: false, img: null }) });
      showPlaceholder();
    });
    img.addEventListener('load', function () {
      if (!imageCache.has(src)) {
        imageCache.set(src, { status: 'ok', img: img, promise: Promise.resolve({ ok: true, img: img }) });
      }
    });
    img.src = src;
    wrap.appendChild(img);
    return wrap;
  }

  AB.Assets = { preloadImage, getCachedImage, createSprite };
})(window.AB = window.AB || {});
