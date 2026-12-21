// menu.js — интерфейс: панель ресурсов, список героев, карточка героя, тосты.
// Экспорт: window.AB.Menu (подключать после data.js, assets.js, state.js).

(function (AB) {
  'use strict';

  const D = AB.Data;
  const S = AB.State;
  const A = AB.Assets;

  const STAT_LABELS = [
    { key: 'hp', icon: '❤️', name: 'HP' },
    { key: 'atk', icon: '⚔️', name: 'Атака' },
    { key: 'def', icon: '🛡️', name: 'Защита' }
  ];

  let currentHeroId = null;
  let toastTimer = null;
  let resetTimer = null;

  const $ = function (id) { return document.getElementById(id); };

  function showToast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  // ---------- Header ----------
  function renderHeader() {
    const res = S.getResources();
    $('res-gold').textContent = res.gold;
    $('res-exp').textContent = res.exp;
  }

  // ---------- Hero list ----------
  function renderHeroList() {
    const list = $('heroes-list');
    list.innerHTML = '';

    S.getUnlockedHeroes().forEach(function (id) {
      const hero = D.getHero(id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'hero-card';
      card.innerHTML =
        '<div class="hero-card-thumb"></div>' +
        '<div class="hero-card-name"></div>' +
        '<div class="hero-card-role"></div>' +
        '<div class="hero-card-level"></div>';

      card.querySelector('.hero-card-thumb').appendChild(
        A.createSprite(hero.sprites.list || hero.sprites.card, { alt: hero.name, icon: hero.icon, label: hero.id + ' (list)' })
      );
      card.querySelector('.hero-card-name').textContent = hero.name;
      card.querySelector('.hero-card-role').textContent = hero.role;
      card.querySelector('.hero-card-level').textContent = 'Ур. ' + S.getHeroLevel(id);
      card.addEventListener('click', function () { openHeroDetail(id); });
      list.appendChild(card);
    });
  }

  // ---------- Hero detail ----------
  function renderHeroDetail() {
    const root = $('hero-detail');
    if (!currentHeroId) return;

    const hero = D.getHero(currentHeroId);
    const level = S.getHeroLevel(currentHeroId);
    const isMax = level >= D.getMaxLevel(hero);
    const stats = D.getStatsAtLevel(hero, level);
    const next = isMax ? null : D.getStatsAtLevel(hero, level + 1);
    const cost = isMax ? null : S.getUpgradeCost(currentHeroId);
    const res = S.getResources();

    const statsHtml = STAT_LABELS.map(function (s) {
      const delta = next ? '<span class="stat-next">+' + (next[s.key] - stats[s.key]) + '</span>' : '';
      return (
        '<div class="stat-row">' +
        '<span class="stat-name">' + s.icon + ' ' + s.name + '</span>' +
        '<span class="stat-value">' + stats[s.key] + '</span>' +
        delta +
        '</div>'
      );
    }).join('');

    let upgradeHtml;
    if (isMax) {
      upgradeHtml = '<div class="max-note">Максимальный уровень</div>';
    } else {
      const goldClass = res.gold >= cost.gold ? 'cost' : 'cost lack';
      const expClass = res.exp >= cost.exp ? 'cost' : 'cost lack';
      upgradeHtml =
        '<div class="cost-row">' +
        (cost.free
          ? '<span class="cost free">🎁 Бесплатно</span>'
          : '<span class="' + goldClass + '">💵 ' + cost.gold + '</span>' +
            '<span class="' + expClass + '">⭐ ' + cost.exp + '</span>') +
        '</div>' +
        '<button id="btn-upgrade" class="btn-primary" type="button"' +
        (S.canAfford(cost) ? '' : ' disabled') + '>Улучшить</button>';
    }

    root.innerHTML =
      '<div class="detail-top">' +
      '<button id="btn-back" class="btn-back" type="button">← Назад</button>' +
      '<div class="detail-level">Ур. ' + level + ' / ' + D.getMaxLevel(hero) + '</div>' +
      '</div>' +
      '<div class="detail-portrait"></div>' +
      '<h2 class="detail-name"></h2>' +
      '<div class="detail-role"></div>' +
      '<div id="stats-card" class="stats"><div class="stats-face">' + statsHtml + '</div></div>' +
      '<button id="btn-skills" class="btn-skills" type="button">✨ Навыки</button>' +
      '<div class="upgrade-box">' + upgradeHtml + '</div>';

    const portraitSrc = hero.sprites.list || hero.sprites.card;
    root.querySelector('.detail-portrait').appendChild(
      A.createSprite(portraitSrc, { alt: hero.name, icon: hero.icon, label: portraitSrc })
    );
    const bg = $('hero-detail-bg');
    if (hero.sprites.fon) {
      bg.style.setProperty('--detail-fon', 'url("' + hero.sprites.fon + '")');
    } else {
      bg.style.removeProperty('--detail-fon');
    }
    updateDetailParallax(true);
    root.querySelector('.detail-name').textContent = hero.name;
    root.querySelector('.detail-role').textContent = hero.role;

    $('btn-skills').addEventListener('click', openSkills);

    $('btn-back').addEventListener('click', closeHeroDetail);

    const upBtn = $('btn-upgrade');
    if (upBtn) {
      upBtn.addEventListener('click', function () {
        const result = S.upgradeHero(currentHeroId);
        if (result.ok) {
          showToast('Уровень повышен: ' + result.level);
        } else if (result.reason === 'resources') {
          showToast('Не хватает ресурсов');
        } else if (result.reason === 'max') {
          showToast('Максимальный уровень');
        }
      });
    }
  }

  // Параллакс экрана героя.
  // Фон: едет вверх с коэффициентом 0.5 от прокрутки (запас слоя 180px).
  // Герой: прогресс p = прокрутка / максимальная прокрутка (0..1).
  // При p = 1 (прокручено до конца) ступни героя опускаются до нижнего
  // края блока характеристик, а сам герой уменьшен на HERO_SHRINK
  // (точка опоры — низ картинки). Между — линейно, с лёгкой задержкой
  // (transition в style.css). Герой лежит под именем и характеристиками.
  // HERO_FEET_PAD — доля высоты картинки героя от её нижнего края до
  // ступней (прозрачное поле внизу выреза); подгоняется на глаз.
  const PARALLAX_K = 0.5;
  const PARALLAX_MAX = 180;
  const HERO_SHRINK = 0.10;
  const HERO_FEET_PAD = 0.08;
  let parallaxBound = false;

  function updateDetailParallax(instant) {
    const root = $('hero-detail');
    const bg = $('hero-detail-bg');
    const portrait = root.querySelector('.detail-portrait');
    const stats = root.querySelector('.stats');

    // сначала читаем геометрию, потом пишем стили
    const s = Math.max(root.scrollTop, 0);
    let ty = 0;
    let sc = 1;
    if (portrait && stats) {
      const maxScroll = Math.max(root.scrollHeight - root.clientHeight, 1);
      const p = Math.min(s / maxScroll, 1);
      const boxBottom = portrait.offsetTop + portrait.offsetHeight;
      const statsBottom = stats.offsetTop + stats.offsetHeight;
      const scEnd = 1 - HERO_SHRINK;
      const tyMax = Math.max(statsBottom - boxBottom + portrait.offsetHeight * HERO_FEET_PAD * scEnd, 0);
      ty = p * tyMax;
      sc = 1 - p * HERO_SHRINK;
    }

    const shift = Math.min(s * PARALLAX_K, PARALLAX_MAX);
    bg.style.transform = 'translateY(' + (-shift) + 'px)';

    if (portrait) {
      if (instant === true) portrait.style.transition = 'none';
      portrait.style.transform = 'translateY(' + ty + 'px) scale(' + sc + ')';
      if (instant === true) {
        portrait.offsetHeight; // применить без анимации
        portrait.style.transition = '';
      }
    }
  }

  function onDetailScroll() { updateDetailParallax(); }

  // Нажатие на героя: уменьшается, при отпускании пальца возвращается.
  function setPortraitPressed(on) {
    const portrait = $('hero-detail').querySelector('.detail-portrait');
    if (portrait) portrait.classList.toggle('pressed', on);
  }

  function bindDetailEvents() {
    if (parallaxBound) return;
    parallaxBound = true;
    const root = $('hero-detail');
    root.addEventListener('scroll', onDetailScroll, { passive: true });
    root.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.detail-portrait')) setPortraitPressed(true);
    });
    ['pointerup', 'pointercancel'].forEach(function (name) {
      document.addEventListener(name, function () { setPortraitPressed(false); });
    });
    window.addEventListener('blur', function () { setPortraitPressed(false); });
  }

  function openHeroDetail(id) {
    if (!D.getHero(id)) return;
    currentHeroId = id;
    closeSkills();
    const root = $('hero-detail');
    root.classList.add('open');
    root.setAttribute('aria-hidden', 'false');
    const bg = $('hero-detail-bg');
    bg.style.transition = 'none';
    bg.classList.add('open');
    bindDetailEvents();
    renderHeroDetail();
    root.scrollTop = 0;
    updateDetailParallax(true);
    bg.offsetHeight; // применить без анимации
    bg.style.transition = '';
  }

  function closeHeroDetail() {
    closeSkills();
    currentHeroId = null;
    const root = $('hero-detail');
    root.classList.remove('open');
    root.setAttribute('aria-hidden', 'true');
    const bg = $('hero-detail-bg');
    bg.classList.remove('open');
    bg.style.removeProperty('--detail-fon');
    bg.style.transform = '';
    root.innerHTML = '';
  }

  // ---------- Навыки героя ----------
  // Экран «Навыки» (кнопка на экране героя): способность героя, уже открытые улучшения и
  // ТОЛЬКО ближайшее следующее улучшение (остальные скрыты). Улучшения — hero.skillUpgrades
  // в data.js: [{ level, text }]. Пока это описание, в бою улучшения не работают.
  function skillBlock(title) {
    const block = document.createElement('div');
    block.className = 'skills-block';
    const t = document.createElement('div');
    t.className = 'skill-title';
    t.textContent = title;
    block.appendChild(t);
    return block;
  }

  function skillRow(cls, text) {
    const r = document.createElement('div');
    r.className = cls;
    r.textContent = text;
    return r;
  }

  function renderSkills() {
    const root = $('skills-screen');
    if (!currentHeroId) return;
    const hero = D.getHero(currentHeroId);
    const level = S.getHeroLevel(currentHeroId);
    const ups = (hero.skillUpgrades || []).slice().sort(function (a, b) { return a.level - b.level; });
    const done = ups.filter(function (u) { return u.level <= level; });
    const nextUp = ups.find(function (u) { return u.level > level; }) || null;

    root.innerHTML =
      '<div class="skills-top">' +
      '<button id="skills-back" class="btn-back" type="button">← Назад</button>' +
      '<div class="skills-hero"></div>' +
      '</div>';
    root.querySelector('.skills-hero').textContent = hero.name + ' · Ур. ' + level;

    const main = skillBlock('Способность');
    main.id = 'skills-main';
    main.appendChild(skillRow('skill-text', hero.skill ? hero.skill.text : 'Способностей пока нет'));
    root.appendChild(main);

    if (done.length) {
      const opened = skillBlock('Открытые улучшения');
      done.forEach(function (u) {
        opened.appendChild(skillRow('skill-up done', '✅ Ур. ' + u.level + ' — ' + u.text));
      });
      root.appendChild(opened);
    }

    const nxt = skillBlock('Следующее улучшение');
    nxt.id = 'skills-next';
    if (nextUp) {
      nxt.appendChild(skillRow('skill-up', '🔒 Ур. ' + nextUp.level + ' — ' + nextUp.text));
      nxt.appendChild(skillRow('skill-note', 'Откроется на уровне ' + nextUp.level + ' (сейчас ' + level + ')'));
    } else if (ups.length) {
      nxt.appendChild(skillRow('skill-note', 'Все улучшения открыты'));
    } else {
      nxt.appendChild(skillRow('skill-note', 'Улучшений пока нет'));
    }
    root.appendChild(nxt);

    $('skills-back').addEventListener('click', closeSkills);
  }

  function openSkills() {
    if (!currentHeroId) return;
    const root = $('skills-screen');
    renderSkills();
    root.classList.add('open');
    root.setAttribute('aria-hidden', 'false');
    root.scrollTop = 0;
  }

  function closeSkills() {
    const root = $('skills-screen');
    if (!root) return;
    root.classList.remove('open');
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
  }

  // ---------- Debug buttons ----------
  function initDebugButtons() {
    $('btn-add-res').addEventListener('click', function () {
      S.addDebugResources();
      showToast('Ресурсы добавлены');
    });

    // Сброс в два нажатия (системный confirm() в Koder может не работать).
    const resetBtn = $('btn-reset');
    resetBtn.addEventListener('click', function () {
      if (resetBtn.classList.contains('armed')) {
        clearTimeout(resetTimer);
        resetBtn.classList.remove('armed');
        resetBtn.textContent = 'Сброс прогресса';
        closeHeroDetail();
        S.resetProgress();
        showToast('Прогресс сброшен');
      } else {
        resetBtn.classList.add('armed');
        resetBtn.textContent = 'Нажми ещё раз';
        resetTimer = setTimeout(function () {
          resetBtn.classList.remove('armed');
          resetBtn.textContent = 'Сброс прогресса';
        }, 3000);
      }
    });
  }

  // ---------- Подсказки у валют ----------
  // Тап по валюте открывает «облачко» под ней, повторный тап
  // или тап в любом другом месте закрывает его.
  function initTooltips() {
    const tip = $('tooltip');
    let activeItem = null;
    let tipTimer = null;

    function hide() {
      tip.classList.remove('show');
      activeItem = null;
      clearTimeout(tipTimer);
    }

    function show(item) {
      const app = $('app').getBoundingClientRect();
      const r = item.getBoundingClientRect();

      tip.innerHTML = '<div class="tooltip-title"></div><div class="tooltip-text"></div>';
      tip.querySelector('.tooltip-title').textContent = item.dataset.tipTitle || '';
      tip.querySelector('.tooltip-text').textContent = item.dataset.tip || '';

      const w = tip.offsetWidth;
      const center = r.left + r.width / 2 - app.left;
      const left = Math.min(Math.max(center - w / 2, 12), app.width - w - 12);
      const arrowX = Math.min(Math.max(center - left - 7, 16), w - 30);

      tip.style.left = left + 'px';
      tip.style.top = (r.bottom - app.top + 12) + 'px';
      tip.style.setProperty('--arrow-x', arrowX + 'px');
      tip.classList.add('show');
      activeItem = item;

      clearTimeout(tipTimer);
      tipTimer = setTimeout(hide, 5000);
    }

    document.querySelectorAll('.res-item').forEach(function (item) {
      item.addEventListener('click', function (e) {
        e.stopPropagation();
        if (activeItem === item) hide();
        else show(item);
      });
    });
    document.addEventListener('click', hide);
  }

  // ---------- Init ----------
  function renderAll() {
    renderHeader();
    renderHeroList();
    if (currentHeroId) renderHeroDetail();
  }

  function initMenu() {
    initDebugButtons();
    initTooltips();
    S.subscribe(renderAll);
    renderAll();
  }

  AB.Menu = { initMenu, openHeroDetail, closeHeroDetail, showToast };
})(window.AB = window.AB || {});
