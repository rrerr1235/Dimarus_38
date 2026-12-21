// battle-ui.js — окна боя: экран результата («Победа!» / «Поражение») и сцена награды
// (выпадение карты героя). Работает только с DOM, ничего не знает о Canvas и ходах.
// Вызывается из battle.js. Экспорт: window.AB.BattleUI (подключать после data.js,
// assets.js, state.js и ПЕРЕД battle.js).
//
// Награда: карта героя (heroId) или сундук с запиской, открывающий функцию (featureId, D.FEATURES).
// API:
//   AB.BattleUI.showResult(el, { win, level, loseExp })
//   AB.BattleUI.showReward({ el, root, heroId, featureId, level, x, y, size }) -> true | false
//   AB.BattleUI.clearTimers()   — отменить анимацию награды (закрытие / перезапуск боя)

(function (AB) {
  'use strict';

  const D = AB.Data;
  const S = AB.State;
  const A = AB.Assets;

  let timers = [];
  let gen = 0;

  // Деньги и опыт за уровень: «+150 💵  +80 ⭐» (пусто, если награды нет).
  function gainLine(level) {
    const r = level && level.reward;
    if (!r) return '';
    const parts = [];
    if (r.gold) parts.push('+' + r.gold + ' 💵');
    if (r.exp) parts.push('+' + r.exp + ' ⭐');
    return parts.join('  ');
  }

  // ---------- Экран результата ----------
  function showResult(resultEl, o) {
    const win = o.win;
    const gain = gainLine(o.level);
    // Тренировка: ни награды, ни опыта за поражение.
    let sub;
    if (o.training) sub = 'Тренировка завершена<br>Наград нет';
    else if (win) sub = 'Уровень пройден' + (gain ? '<br>' + gain : '');
    else sub = 'Вашу команду победили, но вы чувствуете, что бойцы набрались опыта!<br><b class="battle-result-gain">+' + o.loseExp + ' ⭐</b>';
    resultEl.innerHTML =
      '<div class="battle-result-box">' +
      '<div class="battle-result-title ' + (win ? 'win' : 'lose') + '">' + (win ? 'Победа!' : 'Поражение') + '</div>' +
      '<div class="battle-result-sub">' + sub + '</div>' +
      '<div class="battle-result-btns">' +
      (win
        ? '<button class="btn-primary" type="button" data-act="continue">Продолжить</button>'
        : '<button class="btn-primary" type="button" data-act="retry">Повторить</button>' +
          '<button class="btn-back" type="button" data-act="leave">Выйти</button>') +
      '</div></div>';
    resultEl.classList.add('show');
  }

  // ---------- Награда: выпадение карты героя ----------
  // Таймеры сцены. clearTimers() отменяет все ещё не сработавшие (при закрытии / перезапуске боя).
  function clearTimers() {
    gen++;
    timers.forEach(clearTimeout);
    timers = [];
  }

  function later(ms, fn) {
    const myGen = gen;
    timers.push(setTimeout(function () {
      if (myGen === gen) fn();
    }, ms));
  }

  function cardTransform(x, y, s, r) {
    return 'translate(' + x + 'px, ' + y + 'px) scale(' + s + ') rotate(' + r + 'deg)';
  }

  // Картинка сундука — иконка вкладки функции (в index.html у кнопки data-tab = id функции),
  // если она уже загружена; иначе запасной путь из D.FEATURES (при ошибке — заглушка).
  function featureSpriteSrc(feat) {
    const img = document.querySelector('.nav-btn[data-tab="' + feat.id + '"] .nav-icon-img');
    return (img && img.getAttribute('src')) || feat.sprite;
  }

  // Последний враг падает, из него выпадает карта героя, подпрыгивает, падает
  // на землю и приближается к экрану; на ней — информация о герое.
  // o: { el, root, heroId, level, x, y, size } — x, y: где упал последний враг (в пикселях экрана боя).
  // Возвращает false, если героя-награды нет (тогда показывается обычное окно результата).
  function showReward(o) {
    const rewardEl = o.el;
    const root = o.root;
    const size = o.size;
    const hero = o.heroId ? D.getHero(o.heroId) : null;
    const feat = !hero && o.featureId ? D.FEATURES[o.featureId] : null;
    if (!hero && !feat) return false;
    const gain = gainLine(o.level);
    const okBtn = '<button class="btn-primary reward-btn" type="button" data-act="reward-ok">Продолжить</button>';

    if (hero) {
      rewardEl.innerHTML =
        '<div class="reward-title">Победа!<small>Новый герой' + (gain ? '<br>' + gain : '') + '</small></div>' +
        '<div class="reward-card">' +
        '<div class="reward-art"></div>' +
        '<div class="reward-name"></div>' +
        '<div class="reward-role"></div>' +
        '<div class="reward-stats">' +
        '<div class="reward-stat" data-k="hp"></div>' +
        '<div class="reward-stat" data-k="atk"></div>' +
        '<div class="reward-stat" data-k="def"></div>' +
        '</div>' +
        '<div class="reward-skill-title">Способность</div>' +
        '<div class="reward-skill"></div>' +
        '</div>' + okBtn;
    } else {
      rewardEl.innerHTML =
        '<div class="reward-title">Победа!<small>Найден сундук' + (gain ? '<br>' + gain : '') + '</small></div>' +
        '<div class="reward-card feature">' +
        '<div class="reward-art"></div>' +
        '<div class="reward-name"></div>' +
        '<div class="reward-role"></div>' +
        '<div class="reward-skill-title">Записка</div>' +
        '<div class="reward-skill"></div>' +
        '</div>' + okBtn;
    }

    const title = rewardEl.querySelector('.reward-title');
    const card = rewardEl.querySelector('.reward-card');
    const btn = rewardEl.querySelector('.reward-btn');
    const art = rewardEl.querySelector('.reward-art');

    if (hero) {
      const stats = D.getStatsAtLevel(hero, S.getHeroLevel(hero.id));
      if (hero.sprites.fon) art.style.backgroundImage = 'url("' + hero.sprites.fon + '")';
      art.appendChild(A.createSprite(hero.sprites.list || hero.sprites.card, {
        alt: hero.name,
        icon: hero.icon,
        label: hero.id
      }));
      rewardEl.querySelector('.reward-name').textContent = hero.name;
      rewardEl.querySelector('.reward-role').textContent = hero.role;
      rewardEl.querySelector('[data-k="hp"]').textContent = '❤️ ' + stats.hp;
      rewardEl.querySelector('[data-k="atk"]').textContent = '⚔️ ' + stats.atk;
      rewardEl.querySelector('[data-k="def"]').textContent = '🛡️ ' + stats.def;
      rewardEl.querySelector('.reward-skill').textContent = hero.skill ? hero.skill.text : '—';
    } else {
      art.appendChild(A.createSprite(featureSpriteSrc(feat), {
        alt: feat.title,
        icon: feat.icon,
        label: feat.id
      }));
      rewardEl.querySelector('.reward-name').textContent = feat.title;
      rewardEl.querySelector('.reward-role').textContent = 'Откроется: ' + feat.name;
      rewardEl.querySelector('.reward-skill').textContent = feat.text;
    }

    rewardEl.classList.add('show');

    // Смещение карты от центра её места до точки, где упал последний враг.
    const rr = root.getBoundingClientRect();
    const cr = card.getBoundingClientRect();
    const ex = o.x;
    const ey = o.y;
    const dx = ex - (cr.left - rr.left + cr.width / 2);
    const dy = ey - (cr.top - rr.top + cr.height / 2);
    const small = 0.25;

    card.style.transition = 'none';
    card.style.opacity = '0';
    card.style.transform = cardTransform(dx, dy, small * 0.4, -10);
    card.offsetHeight; // применить без анимации

    // 1) выпадает из врага вверх
    later(30, function () {
      card.style.transition = 'transform 0.45s ease-out, opacity 0.2s';
      card.style.opacity = '1';
      card.style.transform = cardTransform(dx, dy - size * 0.7, small, 8);
    });
    // 2) падает на землю
    later(500, function () {
      card.style.transition = 'transform 0.4s ease-in';
      card.style.transform = cardTransform(dx, dy + size * 0.1, small, 0);
    });
    // 3) приближается к экрану
    later(1250, function () {
      card.style.transition = 'transform 1s cubic-bezier(0.22, 1, 0.36, 1)';
      card.style.transform = cardTransform(0, 0, 1, 0);
      rewardEl.classList.add('dim');
    });
    // 4) появляются заголовок и кнопка
    later(2100, function () {
      title.classList.add('on');
      btn.classList.add('on');
    });
    return true;
  }

  AB.BattleUI = { showResult, showReward, clearTimers };
})(window.AB = window.AB || {});
