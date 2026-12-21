// startmenu.js — стартовое меню: Играть / Настройки / Справочник для Димы / Выйти из игры.
// Разметка лежит в index.html (#start-menu) и видна сразу при запуске.
// «Играть» скрывает меню и открывает игру. «Настройки» и «Справочник для Димы»
// пока открывают пустую страницу с кнопкой «Назад».
// «Играть» также вызывает AB.Tutorial.start() (обучение, см. tutorial.js).
// Экспорт: window.AB.StartMenu (подключать после tutorial.js, перед main.js).

(function (AB) {
  'use strict';

  const $ = function (id) { return document.getElementById(id); };

  const PAGES = {
    settings: 'Настройки',
    guide: 'Справочник для Димы'
  };

  let root = null;

  // Показывает один из трёх видов: main (кнопки), page (пустая страница), closed («Игра закрыта»).
  function showView(name) {
    ['main', 'page', 'closed'].forEach(function (v) {
      $('start-' + v).hidden = (v !== name);
    });
  }

  function showMenu() {
    root.classList.remove('hide');
    root.setAttribute('aria-hidden', 'false');
    showView('main');
  }

  function play() {
    root.classList.add('hide');
    root.setAttribute('aria-hidden', 'true');
    // Первый запуск (или после сброса прогресса): предложить обучение.
    if (AB.Tutorial) AB.Tutorial.start();
  }

  function openPage(key) {
    $('start-page-title').textContent = PAGES[key] || '';
    showView('page');
  }

  // Закрыть вкладку скриптом браузер разрешает не всегда (особенно в iPhone / Koder),
  // поэтому сначала показывается экран «Игра закрыта», затем пробуется window.close().
  function exitGame() {
    showView('closed');
    try {
      window.close();
    } catch (e) {
      console.warn('[startmenu] window.close() недоступен:', e);
    }
  }

  function init() {
    root = $('start-menu');
    if (!root) return;

    root.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'play') play();
      else if (act === 'settings' || act === 'guide') openPage(act);
      else if (act === 'exit') exitGame();
      else if (act === 'back' || act === 'menu') showView('main');
    });

    showMenu();
  }

  AB.StartMenu = { init, show: showMenu };
})(window.AB = window.AB || {});
