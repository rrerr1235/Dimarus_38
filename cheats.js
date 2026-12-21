// cheats.js — чит-меню для проверки игры (кнопка «🛠 Читы» в шапке, рядом с «+Ресурсы»).
// Что умеет: выдать ресурсы, менять уровни героев (в т.ч. сразу до максимума), открыть всех
// героев, выбрать уровень кампании, пропустить время миссий и обновить их список,
// включить бессмертие своей команды и убийство врагов с одного удара в бою,
// сбросить обучение и бесплатное первое улучшение.
// Все изменения идут через AB.State и сохраняются как обычный прогресс; флаги боя
// (бессмертие / убийство с 1 удара) в сохранение не пишутся — после перезагрузки выключены.
// Перед выпуском игры чит-меню убрать (кнопка в index.html, этот файл, style-cheats.css,
// проверка AB.Cheats в battle.js, функция dealDamage).
// Экспорт: window.AB.Cheats = { init, flags } (подключать после missions.js, перед tutorial.js).

(function (AB) {
  'use strict';

  const D = AB.Data;
  const S = AB.State;
  const M = AB.Menu;

  const $ = function (id) { return document.getElementById(id); };

  // Флаги читов боя: battle.js читает AB.Cheats.flags при каждом ударе.
  const flags = { god: false, oneHit: false };

  const RES_PACKS = [
    { gold: 10000, exp: 5000 },
    { gold: 100000, exp: 100000 }
  ];
  const LEVEL_PRESETS = [10, 20, 30, 40, 50];

  let root = null;

  function toast(text) {
    if (M && M.showToast) M.showToast(text);
  }

  function isOpen() {
    return !!root && root.classList.contains('open');
  }

  function fmt(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  function btn(act, label, attrs, cls) {
    return '<button type="button" class="cheat-btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' +
      (attrs || '') + '>' + label + '</button>';
  }

  function block(title, body, note) {
    return '<div class="cheat-block"><div class="cheat-h">' + title + '</div>' + body +
      (note ? '<div class="cheat-note">' + note + '</div>' : '') + '</div>';
  }

  // ---------- Разметка ----------
  function heroRow(id) {
    const hero = D.getHero(id);
    const a = ' data-id="' + id + '"';
    return '<div class="cheat-hero">' +
      '<div class="cheat-hero-name"><span>' + hero.name + (S.isHeroUnlocked(id) ? '' : ' 🔒') + '</span>' +
      '<b>Ур. ' + S.getHeroLevel(id) + ' / ' + D.getMaxLevel(hero) + '</b></div>' +
      '<div class="cheat-row">' +
      btn('hero', '−10', a + ' data-d="-10"') +
      btn('hero', '−1', a + ' data-d="-1"') +
      btn('hero', '+1', a + ' data-d="1"') +
      btn('hero', '+10', a + ' data-d="10"') +
      btn('hero-max', 'Макс', a) +
      '</div></div>';
  }

  function render() {
    if (!root) return;
    const res = S.getResources();
    const lastLevel = D.LEVELS.length + 1;
    const now = Date.now();
    const slots = S.getMissions().slots;
    const running = slots.filter(function (s) { return s && s.heroes && s.endsAt > now; }).length;
    const ready = slots.filter(function (s) { return s && s.heroes && s.endsAt <= now; }).length;

    let html =
      '<div class="cheat-top"><div class="cheat-title">🛠 Чит-меню</div>' +
      '<button type="button" class="btn-back" data-act="close">✕ Закрыть</button></div>';

    html += block('Ресурсы · сейчас 💵 ' + fmt(res.gold) + '  ⭐ ' + fmt(res.exp),
      '<div class="cheat-row">' +
      RES_PACKS.map(function (p, i) {
        return btn('res', '+' + fmt(p.gold) + ' 💵  +' + fmt(p.exp) + ' ⭐', ' data-i="' + i + '"');
      }).join('') + '</div>',
      'Для прокачки героя с 1 до 50 уровня нужно около 64 000 💵 и 32 000 ⭐.');

    html += block('Герои',
      D.HERO_ORDER.map(heroRow).join('') +
      '<div class="cheat-sub">Всем героям сразу:</div>' +
      '<div class="cheat-row">' +
      LEVEL_PRESETS.map(function (n) { return btn('all-level', 'Ур. ' + n, ' data-n="' + n + '"'); }).join('') +
      btn('all-level', 'Макс', ' data-n="max"') +
      '</div>' +
      '<div class="cheat-row cheat-gap">' + btn('unlock-all', 'Открыть всех героев') + '</div>',
      'Ур. 10 / 20 / 30 / 40 / 50 — пороги улучшений способности Димы. Уровень выше максимума героя обрезается.');

    html += block('Кампания · текущий уровень ' + S.getCampaignLevel(),
      '<div class="cheat-row">' +
      btn('camp', '−1', ' data-d="-1"') +
      btn('camp', '+1', ' data-d="1"') +
      btn('camp-set', 'На 1', ' data-n="1"') +
      btn('camp-set', 'Все пройдены (' + lastLevel + ')', ' data-n="' + lastLevel + '"') +
      '</div>',
      'Уровень N — тот, что сейчас на кнопке «Бой». Герои-награды пройденных уровней открываются сами. Повторное прохождение уровня награду не даёт.');

    html += block('Миссии · в пути ' + running + ', готово ' + ready,
      '<div class="cheat-row">' +
      btn('ms-skip', '⏩ Пропустить время') +
      btn('ms-refresh', '🔄 Обновить список') +
      btn('ms-count', 'Сбросить цену обновления') +
      '</div>',
      '«Пропустить время» возвращает всех героев из миссий — награду забираешь вручную. «Обновить список» заменяет неотправленные миссии через секунду.');

    html += block('Бой',
      '<div class="cheat-row">' +
      btn('flag-god', (flags.god ? '✅' : '⬜') + ' Бессмертие команды', '', flags.god ? 'on' : '') +
      btn('flag-one', (flags.oneHit ? '✅' : '⬜') + ' Убийство с 1 удара', '', flags.oneHit ? 'on' : '') +
      '</div>',
      'Действуют со следующего боя и до перезагрузки страницы. Для проверки способностей Димы лучше включить только бессмертие.');

    html += block('Прочее',
      '<div class="cheat-row">' +
      btn('tut-reset', 'Сбросить обучение') +
      btn('free-reset', 'Вернуть бесплатное улучшение') +
      btn('shop-open', 'Открыть магазин') +
      btn('shop-close', 'Закрыть магазин') +
      '</div>',
      'Обучение предложится при следующем запуске игры (перезагрузи страницу и нажми «Играть»). Чтобы снова увидеть сундук: «Закрыть магазин», кампания → уровень 5, победить.');

    const keep = root.scrollTop;
    root.innerHTML = html;
    root.scrollTop = keep;
  }

  // ---------- Действия ----------
  function setAllLevels(n) {
    D.HERO_ORDER.forEach(function (id) {
      S.setHeroLevel(id, n === 'max' ? D.getMaxLevel(D.getHero(id)) : n);
    });
    toast(n === 'max' ? 'Все герои — максимальный уровень' : 'Все герои — уровень ' + n);
  }

  function skipMissions() {
    const m = S.getMissions();
    const now = Date.now();
    let count = 0;
    m.slots.forEach(function (s) {
      if (s && s.heroes && s.endsAt > now) {
        s.endsAt = now - 1000;
        count++;
      }
    });
    if (!count) {
      toast('Нет миссий в пути');
      return;
    }
    S.setMissions(m);
    toast('Время пропущено, миссий вернулось: ' + count);
  }

  function refreshMissions() {
    const m = S.getMissions();
    m.nextRefresh = 1; // время обновления давно прошло: missions.js обновит список по таймеру
    S.setMissions(m);
    toast('Список миссий обновится через секунду');
  }

  function resetRefreshCount() {
    const m = S.getMissions();
    m.refreshCount = 0;
    S.setMissions(m);
    toast('Платное обновление снова стоит 💵 ' + D.getMissionRefreshCost(0));
  }

  function setCampaign(n) {
    const top = D.LEVELS.length + 1;
    S.setCampaignLevel(Math.max(1, Math.min(n, top)));
    toast('Текущий уровень кампании: ' + S.getCampaignLevel());
  }

  function onClick(e) {
    const b = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b) return;
    const act = b.dataset.act;
    const id = b.dataset.id;
    const d = Number(b.dataset.d);
    const n = b.dataset.n === 'max' ? 'max' : Number(b.dataset.n);

    if (act === 'close') {
      closeMenu();
    } else if (act === 'res') {
      const p = RES_PACKS[Number(b.dataset.i)];
      if (p) {
        S.addResources(p.gold, p.exp);
        toast('Выдано: +' + fmt(p.gold) + ' 💵  +' + fmt(p.exp) + ' ⭐');
      }
    } else if (act === 'hero') {
      S.setHeroLevel(id, S.getHeroLevel(id) + d);
    } else if (act === 'hero-max') {
      S.setHeroLevel(id, D.getMaxLevel(D.getHero(id)));
    } else if (act === 'all-level') {
      setAllLevels(n);
    } else if (act === 'unlock-all') {
      S.unlockAllHeroes();
      toast('Все герои открыты');
    } else if (act === 'camp') {
      setCampaign(S.getCampaignLevel() + d);
    } else if (act === 'camp-set') {
      setCampaign(n);
    } else if (act === 'ms-skip') {
      skipMissions();
    } else if (act === 'ms-refresh') {
      refreshMissions();
    } else if (act === 'ms-count') {
      resetRefreshCount();
    } else if (act === 'flag-god') {
      flags.god = !flags.god;
      render();
    } else if (act === 'flag-one') {
      flags.oneHit = !flags.oneHit;
      render();
    } else if (act === 'tut-reset') {
      S.setTutorialDone(false);
      toast('Обучение сброшено');
    } else if (act === 'shop-open') {
      S.unlockFeature('shop');
      toast('Магазин открыт');
    } else if (act === 'shop-close') {
      S.lockFeature('shop');
      toast('Магазин закрыт');
    } else if (act === 'free-reset') {
      S.resetFreeUpgrade();
      toast('Первое улучшение Димы снова бесплатное');
    }
  }

  // ---------- Открытие / закрытие ----------
  function openMenu() {
    if (!root) return;
    root.classList.add('open');
    root.setAttribute('aria-hidden', 'false');
    render();
    root.scrollTop = 0;
  }

  function closeMenu() {
    if (!root) return;
    root.classList.remove('open');
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
  }

  function init() {
    root = $('cheat-menu');
    const open = $('btn-cheats');
    if (!root || !open) return;
    open.addEventListener('click', openMenu);
    root.addEventListener('click', onClick);
    S.subscribe(function () { if (isOpen()) render(); });
  }

  AB.Cheats = { init, flags };
})(window.AB = window.AB || {});
