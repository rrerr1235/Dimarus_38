// main.js — главный контроллер: запуск игры, переключение вкладок.
// Подключается ПОСЛЕДНИМ (после data.js, assets.js, state.js, menu.js, battle.js, campaign.js, missions.js, cheats.js, startmenu.js).

(function (AB) {
  'use strict';

  const D = AB.Data;
  const S = AB.State;
  const M = AB.Menu;
  const C = AB.Campaign;
  const MS = AB.Missions;
  const A = AB.Assets;
  const SM = AB.StartMenu;
  const SH = AB.Shop;
  const CH = AB.Cheats;

  // Вкладки, закрытые до награды уровня: data-tab -> ключ функции (D.FEATURES).
  const TAB_FEATURE = { shop: 'shop' };

  function tabLocked(tab) {
    return !!TAB_FEATURE[tab] && !S.isFeatureUnlocked(TAB_FEATURE[tab]);
  }

  function switchTab(tab) {
    if (tabLocked(tab)) {
      M.showToast('Магазин пока закрыт');
      return;
    }
    M.closeHeroDetail();
    C.closeSquad();
    MS.closeScreen();

    document.querySelectorAll('.screen').forEach(function (el) {
      el.classList.toggle('active', el.dataset.screen === tab);
    });
    document.querySelectorAll('.nav-btn').forEach(function (el) {
      el.classList.toggle('active', el.dataset.tab === tab);
    });
  }

  // Иконки вкладок: PNG из корневой папки. Имена-кандидаты берутся из
  // data-icons у кнопки и пробуются по порядку. Если ни один файл не
  // найден, остаётся эмодзи-заглушка из index.html.
  function initTabIcons() {
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      const names = (btn.dataset.icons || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      const holder = btn.querySelector('.nav-icon');
      if (!names.length || !holder) return;

      let i = 0;
      const tryNext = function () {
        if (i >= names.length) {
          console.warn('[icons] PNG-иконка не найдена, оставлен эмодзи:', names.join(', '));
          return;
        }
        const img = new Image();
        img.onload = function () {
          img.className = 'nav-icon-img';
          img.alt = '';
          img.draggable = false;
          holder.textContent = '';
          holder.appendChild(img);
        };
        img.onerror = tryNext;
        img.src = './' + names[i++];
      };
      tryNext();
    });
  }

  // Закрытые вкладки приглушены и со значком замка; если открытая вкладка закрылась (чит) — на «Персонажей».
  function updateNavLocks() {
    document.querySelectorAll('.nav-btn').forEach(function (el) {
      const locked = tabLocked(el.dataset.tab);
      el.classList.toggle('locked', locked);
      if (locked && el.classList.contains('active')) switchTab('heroes');
    });
  }

  function init() {
    S.loadState();
    M.initMenu();
    initTabIcons();
    S.subscribe(updateNavLocks);
    updateNavLocks();
    C.init();
    MS.init();
    SH.init();
    CH.init();

    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.dataset.tab); });
    });

    // Предзагрузка боевых спрайтов героев. Ошибки не критичны.
    D.HERO_ORDER.forEach(function (id) {
      A.preloadImage(D.getHero(id).sprites.battle);
    });

    // Запрет pinch-zoom в Safari.
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

    switchTab('heroes');

    // Стартовое меню показывается поверх игры при каждом запуске.
    SM.init();
  }

  init();
})(window.AB = window.AB || {});
