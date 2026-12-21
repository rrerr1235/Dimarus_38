// tutorial.js — обучение: затемнение экрана, подсветка нужного элемента и пузырь с текстом.
// Предлагается при нажатии «Играть», если обучение ещё не пройдено (первый запуск или
// сброс прогресса). Ведёт игрока от вкладки «Персонажи» до выпадения Грибника.
// Как работает: вокруг цели рисуются 4 тёмные плашки (сама цель остаётся нажимаемой),
// поверх цели — пульсирующая рамка. Позиции пересчитываются каждый кадр, поэтому
// подсветка следует за элементом (переворот карты, прокрутка, перерисовка экрана).
// Шаги описаны в массиве STEPS ниже — чтобы поменять текст или порядок, правь только его.
// Другие модули сообщают о боевых событиях: AB.Tutorial.notify('battleStart' | 'battleClosed', результат).
// Экспорт: window.AB.Tutorial (подключать после campaign.js, перед startmenu.js).

(function (AB) {
  'use strict';

  const D = AB.Data;
  const S = AB.State;

  const $ = function (id) { return document.getElementById(id); };

  const PAD = 6;          // поля подсветки вокруг цели
  const CLICK_DELAY = 450; // пауза после нажатия на цель перед следующим шагом (мс)

  let root = null;
  let blocks = [];
  let ring = null;
  let bubble = null;
  let textEl = null;
  let btnsEl = null;
  let skipEl = null;
  let domReady = false;

  let active = false;
  let idx = -1;
  let step = null;
  let clickMode = false;   // шаг ждёт нажатия на цель
  let clickHandler = null;
  let advanceTimer = 0;
  let rafId = 0;

  // ---------- Вспомогательное ----------
  function firstHeroId() {
    return S.getUnlockedHeroes()[0] || D.HERO_ORDER[0];
  }

  function firstHero() {
    return D.getHero(firstHeroId());
  }

  function rewardHeroId() {
    const lvl = D.getLevel(1);
    return lvl && lvl.reward ? lvl.reward.hero : null;
  }

  function gotoTab(tab) {
    const btn = document.querySelector('.nav-btn[data-tab="' + tab + '"]');
    if (btn) btn.click();
  }

  // ---------- Шаги ----------
  // Поля шага:
  //   id        — имя шага (для переходов);
  //   target    — CSS-селектор подсвечиваемого элемента (нет — просто затемнение);
  //   text      — строка или функция, возвращающая строку;
  //   click     — true (нажать на target) или селектор элемента, нажатие на который идёт дальше;
  //   fallback  — для click-шага: если элемент нажать нельзя (кнопка серая), вместо нажатия
  //               показывается кнопка «Дальше» и textAlt;
  //   buttons   — свои кнопки [{ label, primary, fn }] (иначе одна кнопка «Дальше»);
  //   nextLabel — подпись кнопки «Дальше»;
  //   noButton  — без кнопки (шаг идёт дальше по событию on);
  //   tip       — без затемнения: подсказка внизу экрана (во время боя);
  //   noSkip    — не показывать «Пропустить обучение»;
  //   when      — функция: если вернёт false, шаг пропускается;
  //   on        — обработчики событий notify: { battleStart, battleClosed };
  //   onNext    — действие вместо перехода по кнопке «Дальше» (должно само вызвать next()).
  const STEPS = [
    {
      id: 'offer',
      text: 'Хочешь пройти обучение?',
      noSkip: true,
      buttons: [
        { label: 'Пройти обучение', primary: true, fn: function () { next(); } },
        { label: 'Нет, сам разберусь', primary: false, fn: function () { end(true); } }
      ]
    },
    {
      id: 'hello',
      text: 'Отлично! (Хотя зачем оно тебе, тут все интуитивно понятно)\nПогнали!',
      nextLabel: 'Погнали',
      onNext: function () {
        gotoTab('campaign');
        next();
      }
    },
    {
      id: 'tab-heroes',
      target: '.nav-btn[data-tab="heroes"]',
      click: true,
      text: 'Это вкладка с твоими Персонажами. Перейди, чтобы увидеть список доступных персонажей.'
    },
    {
      id: 'hero-card',
      target: '.hero-card',
      click: true,
      text: function () {
        return 'Это твой первый боец — ' + firstHero().name + '. Нажми на него, чтобы узнать о нём больше.';
      }
    },
    {
      id: 'level',
      target: '.detail-level',
      text: function () {
        return 'Это уровень героя. Чем он выше, тем сильнее боец. Максимум — ' + D.getMaxLevel(firstHero()) + ' уровень.';
      }
    },
    {
      id: 'stats',
      target: '#stats-card',
      text: 'Характеристики героя:\n' +
        '❤️ HP — здоровье. Когда оно кончается, боец выбывает из боя.\n' +
        '⚔️ Атака — сила удара.\n' +
        '🛡️ Защита — ослабляет урон, который наносят по герою.\n' +
        'Зелёное «+N» справа — на сколько параметр вырастет на следующем уровне.'
    },
    {
      id: 'skills-btn',
      target: '#btn-skills',
      click: true,
      text: 'Под характеристиками — кнопка «Навыки». Нажми на неё, чтобы увидеть способность героя.'
    },
    {
      id: 'skill',
      target: '#skills-main',
      text: function () {
        const h = firstHero();
        const sk = h.skill;
        return 'Это способность героя. Она срабатывает в бою сама.\n«' + (sk ? sk.text : 'Способностей пока нет') + '»' +
          (h.skillUpgrades && h.skillUpgrades.length ? '\nНиже — следующее улучшение: оно откроется, когда герой достигнет нужного уровня.' : '');
      },
      onNext: function () {
        // закрыть экран навыков и вернуться к герою
        const back = $('skills-back');
        if (back) back.click();
        next();
      }
    },
    {
      id: 'resources',
      target: '#header .res-row',
      text: 'Вверху — твои ресурсы: 💵 деньги и ⭐ опыт. Они тратятся на улучшение героев. Пока их нет, но первое улучшение бесплатное, а за победу в бою дают награду. Тапни по ресурсу — появится подсказка.'
    },
    {
      id: 'upgrade',
      target: '.upgrade-box',
      click: '#btn-upgrade',
      fallback: true,
      text: 'Здесь цена улучшения: деньги и опыт. Если чего-то не хватает, цена красная, а кнопка серая. Первое улучшение бесплатное — нажми «Улучшить», и герой станет сильнее.',
      textAlt: 'Здесь цена улучшения: деньги и опыт. Сейчас ресурсов не хватает (цена красная). Их можно добавить кнопкой «+Ресурсы» вверху — она тестовая.'
    },
    {
      id: 'back',
      target: '#btn-back',
      click: true,
      text: 'Теперь вернись назад.'
    },
    {
      id: 'tab-battle',
      target: '.nav-btn[data-tab="campaign"]',
      click: true,
      text: 'Теперь самое интересное — вкладка «Бой». Нажми на неё.'
    },
    {
      id: 'level-btn',
      target: '#btn-level',
      click: true,
      text: 'Это кнопка текущего уровня кампании. Нажми — откроется подготовка к бою.'
    },
    {
      id: 'squad-own',
      target: '.squad-side-player',
      text: 'Слева — твой отряд. В нём до 5 бойцов: 2 места в переднем ряду и 3 в заднем. Передний ряд ходит раньше заднего.'
    },
    {
      id: 'squad-enemy',
      target: '.squad-side-enemy',
      text: 'Справа — враги этого уровня, тоже в двух рядах. В бою вы ходите по очереди: твой боец — враг — твой боец — враг…'
    },
    {
      id: 'squad-reward',
      target: '.squad-reward',
      when: function () { return !!document.querySelector('.squad-reward') && document.querySelector('.squad-reward').style.display !== 'none'; },
      text: 'Здесь написано, что ты получишь за победу на этом уровне: деньги и опыт. Их можно потратить на улучшение героев.'
    },
    {
      id: 'enemy-flip',
      target: '.enemy-slot:not(.empty)',
      click: true,
      text: 'Нажми на врага — карта перевернётся и покажет его характеристики.'
    },
    {
      id: 'enemy-stats',
      target: '.enemy-slot:not(.empty)',
      text: 'На обороте: ❤️ HP, ⚔️ Атака и 🛡️ Защита врага. Чем выше защита, тем слабее по нему удар. Сравнивай их со своими героями. Нажмёшь ещё раз — карта перевернётся обратно.'
    },
    {
      id: 'pick-slot',
      target: '.squad-side-player .squad-slot:not(.filled)',
      click: true,
      when: function () { return S.getSquad().indexOf(firstHeroId()) === -1; },
      text: 'Теперь собери отряд. Нажми на пустой слот — снизу появится список твоих героев.'
    },
    {
      id: 'pick-hero',
      target: '#squad-heroes',
      click: '.squad-hero',
      when: function () { return S.getSquad().indexOf(firstHeroId()) === -1; },
      text: function () {
        return 'Ниже — твои герои. Нажми на героя ' + firstHero().name + ', чтобы поставить его в отряд.';
      }
    },
    {
      id: 'squad-done',
      target: '.squad-side-player',
      text: 'Герой встал в отряд. Нажми на героя в слоте — он уберётся. Нажми на пустой слот — снизу снова откроется список героев, и ты выберешь, кого поставить. Состав сохраняется сам.'
    },
    {
      id: 'rules-1',
      text: 'Как проходит бой:\nОн полностью автоматический — ты только смотришь. Бойцы ходят по очереди: твой — враг — твой — враг… Передний ряд ходит раньше заднего. Атакующий подбегает к случайному живому врагу и бьёт.'
    },
    {
      id: 'rules-2',
      text: function () {
        const sk = firstHero().skill;
        return 'Урон зависит от Атаки бьющего и Защиты цели. Над каждым бойцом — полоска HP. Когда она кончается, боец выбывает. Побеждает сторона, у которой остался живой боец.' +
          (sk ? '\n\nИ не забывай про способности. У ' + firstHero().name + ': ' + sk.text.charAt(0).toLowerCase() + sk.text.slice(1) + '.' : '');
      }
    },
    {
      id: 'go',
      target: '#squad-go',
      noButton: true,
      on: { battleStart: function () { goTo('battle'); } },
      text: 'Всё готово! Нажми «В бой».'
    },
    {
      id: 'battle',
      tip: true,
      noSkip: true,
      buttons: [{ label: 'Понятно', primary: true, fn: function () { hideBubble(); } }],
      on: {
        battleClosed: function (result) {
          if (result === 'win') goTo('win-1');
          else goTo('go');
        }
      },
      text: 'Бой идёт сам. Красные числа — нанесённый урон, жёлтое — усиленный удар способности, зелёное — лечение. Просто смотри!'
    },
    {
      id: 'win-1',
      text: function () {
        const hero = D.getHero(rewardHeroId());
        if (!hero) return 'Победа! Уровень пройден.';
        const sk = hero.skill;
        const lvl = D.getLevel(1);
        const r = lvl && lvl.reward;
        const gain = r && (r.gold || r.exp)
          ? '\nНаграда: ' + (r.gold ? '💵 ' + r.gold + ' ' : '') + (r.exp ? '⭐ ' + r.exp : '') + ' — потрать на улучшение героев.'
          : '';
        return 'Победа! 🎉\nИз врага выпала карта — к тебе присоединился новый боец: ' + hero.name + '!\n' +
          hero.role + (sk ? '. ' + sk.text + '.' : '.') + gain;
      },
      noSkip: true
    },
    {
      id: 'win-2',
      target: '.nav-btn[data-tab="heroes"]',
      text: 'Новый боец уже ждёт во вкладке «Персонажи». Прокачивай героев, собирай отряд из 5 бойцов и проходи уровни.\nОбучение завершено — удачи!',
      nextLabel: 'Завершить',
      noSkip: true,
      onNext: function () { end(true); }
    }
  ];

  function indexOfId(id) {
    for (let i = 0; i < STEPS.length; i++) {
      if (STEPS[i].id === id) return i;
    }
    return -1;
  }

  // ---------- Переходы ----------
  function clearStepState() {
    clearTimeout(advanceTimer);
    advanceTimer = 0;
    if (clickHandler) {
      document.removeEventListener('click', clickHandler, true);
      clickHandler = null;
    }
    clickMode = false;
    if (root) root.classList.remove('lock');
  }

  function go(i) {
    clearStepState();
    while (i < STEPS.length && STEPS[i].when && !STEPS[i].when()) i++;
    if (i >= STEPS.length) {
      end(true);
      return;
    }
    idx = i;
    step = STEPS[i];
    renderStep();
  }

  function next() { go(idx + 1); }

  function goTo(id) {
    const i = indexOfId(id);
    if (i !== -1) go(i);
  }

  function hideBubble() {
    bubble.style.display = 'none';
  }

  // Завершение: убрать затемнение. markDone — запомнить, что обучение больше не предлагать.
  function end(markDone) {
    clearStepState();
    active = false;
    step = null;
    idx = -1;
    cancelAnimationFrame(rafId);
    rafId = 0;
    if (root) {
      root.classList.remove('open', 'lock');
      root.setAttribute('aria-hidden', 'true');
    }
    if (markDone) S.setTutorialDone(true);
  }

  // ---------- Показ шага ----------
  function makeBtn(label, primary, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = primary ? 'btn-primary' : 'btn-menu';
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }

  function renderStep() {
    let text = typeof step.text === 'function' ? step.text() : step.text;

    // Нажатие на цель двигает обучение дальше.
    let clickSel = step.click === true ? step.target : (step.click || null);
    if (clickSel && step.fallback) {
      const ce = document.querySelector(clickSel);
      if (!ce || ce.disabled) {
        clickSel = null;
        if (step.textAlt) text = step.textAlt;
      }
    }
    clickMode = !!clickSel;

    textEl.textContent = text;
    btnsEl.innerHTML = '';
    if (step.buttons) {
      step.buttons.forEach(function (b) {
        btnsEl.appendChild(makeBtn(b.label, b.primary !== false, b.fn));
      });
    } else if (!clickSel && !step.noButton) {
      btnsEl.appendChild(makeBtn(step.nextLabel || 'Дальше', true, step.onNext || next));
    }
    skipEl.hidden = !!step.noSkip;
    bubble.style.display = 'block';

    if (clickSel) {
      const from = idx;
      clickHandler = function (e) {
        const el = e.target && e.target.closest ? e.target.closest(clickSel) : null;
        if (!el) return;
        document.removeEventListener('click', clickHandler, true);
        clickHandler = null;
        root.classList.add('lock'); // пока идёт пауза, остальные нажатия не проходят
        advanceTimer = setTimeout(function () {
          if (active && idx === from) next();
        }, CLICK_DELAY);
      };
      document.addEventListener('click', clickHandler, true);
    }

    root.classList.add('open');
    root.setAttribute('aria-hidden', 'false');

    ensureVisible();
    setTimeout(ensureVisible, 120);
    layout();
    if (!rafId) rafId = requestAnimationFrame(frame);
  }

  // Если цель внутри прокручиваемого экрана (герой, отряд) и не видна — прокрутить его.
  function ensureVisible() {
    if (!active || !step || !step.target || step.tip) return;
    const el = document.querySelector(step.target);
    if (!el) return;
    const sc = el.closest('.hero-detail, .squad-screen');
    if (!sc) return;
    const r = el.getBoundingClientRect();
    const s = sc.getBoundingClientRect();
    if (r.bottom > s.bottom - 8) sc.scrollTop += r.bottom - s.bottom + 8;
    else if (r.top < s.top + 8) sc.scrollTop -= s.top + 8 - r.top;
  }

  // ---------- Раскладка (каждый кадр) ----------
  function frame() {
    rafId = 0;
    if (!active) return;
    layout();
    rafId = requestAnimationFrame(frame);
  }

  function setRect(el, x, y, w, h) {
    if (w > 0.5 && h > 0.5) {
      el.style.display = 'block';
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.width = w + 'px';
      el.style.height = h + 'px';
    } else {
      el.style.display = 'none';
    }
  }

  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }

  function layout() {
    if (!active || !step) return;
    const rr = root.getBoundingClientRect();
    const W = rr.width;
    const H = rr.height;

    // Окошко подсветки вокруг цели.
    let hole = null;
    if (!step.tip && step.target) {
      const el = document.querySelector(step.target);
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          hole = {
            left: clamp(r.left - rr.left - PAD, 0, W),
            top: clamp(r.top - rr.top - PAD, 0, H),
            right: clamp(r.right - rr.left + PAD, 0, W),
            bottom: clamp(r.bottom - rr.top + PAD, 0, H)
          };
        }
      }
    }

    if (step.tip) {
      blocks.forEach(function (b) { b.style.display = 'none'; });
      ring.style.display = 'none';
    } else if (!hole) {
      setRect(blocks[0], 0, 0, W, H);
      setRect(blocks[1], 0, 0, 0, 0);
      setRect(blocks[2], 0, 0, 0, 0);
      setRect(blocks[3], 0, 0, 0, 0);
      ring.style.display = 'none';
    } else {
      const hh = hole.bottom - hole.top;
      setRect(blocks[0], 0, 0, W, hole.top);
      setRect(blocks[1], 0, hole.bottom, W, H - hole.bottom);
      setRect(blocks[2], 0, hole.top, hole.left, hh);
      setRect(blocks[3], hole.right, hole.top, W - hole.right, hh);
      setRect(ring, hole.left, hole.top, hole.right - hole.left, hh);
    }

    // Пузырь с текстом: под целью, если есть место, иначе над ней.
    if (bubble.style.display === 'none') return;
    const cs = getComputedStyle(root);
    const minY = (parseFloat(cs.paddingTop) || 0) + 8;
    const maxY = H - (parseFloat(cs.paddingBottom) || 0) - 8;
    const bw = bubble.offsetWidth;
    const bh = bubble.offsetHeight;

    let y;
    if (step.tip) {
      y = maxY - bh;
    } else if (!hole) {
      y = (H - bh) / 2;
    } else {
      const below = maxY - hole.bottom - 12;
      const above = hole.top - minY - 12;
      if (below >= bh) y = hole.bottom + 12;
      else if (above >= bh) y = hole.top - 12 - bh;
      else if (below >= above) y = hole.bottom + 12;
      else y = hole.top - 12 - bh;
    }
    y = clamp(y, minY, Math.max(minY, maxY - bh));
    const x = (W - bw) / 2;

    bubble.style.left = x + 'px';
    bubble.style.top = y + 'px';

    // Если пузырь закрывает цель, на которую надо нажать, нажатия проходят сквозь него.
    let overlap = false;
    if (clickMode && hole) {
      overlap = x < hole.right && x + bw > hole.left && y < hole.bottom && y + bh > hole.top;
    }
    bubble.style.pointerEvents = overlap ? 'none' : 'auto';
  }

  // ---------- Запуск ----------
  function ensureDom() {
    if (domReady) return;
    root = $('tutorial');
    blocks = Array.prototype.slice.call(root.querySelectorAll('.tut-block'));
    ring = $('tut-ring');
    bubble = $('tut-bubble');
    textEl = $('tut-text');
    btnsEl = $('tut-btns');
    skipEl = $('tut-skip');
    skipEl.addEventListener('click', function () { end(true); });
    window.addEventListener('resize', layout);
    domReady = true;
  }

  // Вызывается при нажатии «Играть».
  function start() {
    if (active || S.isTutorialDone()) return;

    // Прогресс уже ушёл дальше начала (старое сохранение): обучение не нужно.
    const rw = rewardHeroId();
    if (S.getCampaignLevel() > 1 || (rw && S.isHeroUnlocked(rw))) {
      S.setTutorialDone(true);
      return;
    }

    ensureDom();
    active = true;
    go(0);
  }

  // Сообщения от боя и экрана отряда (см. campaign.js).
  function notify(name, arg) {
    if (!active || !step || !step.on || !step.on[name]) return;
    step.on[name](arg);
  }

  AB.Tutorial = { start, notify };
})(window.AB = window.AB || {});
