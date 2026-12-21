// campaign.js — вкладка «Бой»: кнопка текущего уровня и экран выбора отряда.
// Отряд: до 5 героев, 2 в переднем ряду (слоты 0–1) и 3 в заднем (слоты 2–4).
// Экран отряда: слева твой отряд, справа враги уровня (тап по врагу переворачивает
// карту и показывает HP / атаку / защиту).
// Кнопка «Тренировка» (#btn-training) открывает тот же экран отряда с D.TRAINING:
// бой без наград (манекены с 9999 HP, бьют на 1).
// Экспорт: window.AB.Campaign (подключать после menu.js и battle.js).

(function (AB) {
  'use strict';

  const D = AB.Data;
  const S = AB.State;
  const A = AB.Assets;
  const M = AB.Menu;
  const B = AB.Battle;

  const $ = function (id) { return document.getElementById(id); };

  let draft = [];      // выбранный отряд: 5 слотов (id героя или null)
  let selected = null; // выбранный пустой слот
  let levelNo = 1;
  let training = false; // открыт экран «Тренировка» (D.TRAINING), а не уровень кампании
  const flipped = new Set(); // слоты врагов, чьи карты перевёрнуты

  // Уровень, для которого открыт экран отряда: тренировка или текущий уровень кампании.
  function curLevel() {
    return training ? D.TRAINING : D.getLevel(levelNo);
  }

  // ---------- Кнопка уровня ----------
  function updateLevelButton() {
    const btn = $('btn-level');
    if (btn) btn.textContent = 'Уровень ' + S.getCampaignLevel();
  }

  // ---------- Отряд ----------
  function firstFreeSlot() {
    for (let i = 0; i < D.SQUAD_SIZE; i++) {
      if (!draft[i]) return i;
    }
    return null;
  }

  function squadCount() {
    return draft.filter(Boolean).length;
  }

  function heroThumb(hero) {
    return A.createSprite(hero.sprites.list || hero.sprites.card, {
      alt: hero.name,
      icon: hero.icon,
      label: hero.id
    });
  }

  // Чиби героя для слота отряда (бой использует тот же спрайт).
  function slotThumb(hero) {
    return A.createSprite(hero.sprites.battle || hero.sprites.list || hero.sprites.card, {
      alt: hero.name,
      icon: hero.icon,
      label: hero.id,
      mirror: !!hero.mirrorBattle
    });
  }

  function saveDraft() {
    S.setSquad(draft);
  }

  function onSlotTap(i) {
    if (draft[i]) {
      draft[i] = null; // тап по занятому слоту убирает героя (список героев не открывается)
      selected = null;
    } else {
      selected = selected === i ? null : i; // тап по пустому слоту открывает / закрывает список героев
    }
    saveDraft();
    renderSquad();
  }

  function onHeroTap(id) {
    if (S.isHeroBusy(id)) {
      M.showToast(D.getHero(id).name + ' на миссии');
      return;
    }
    const at = draft.indexOf(id);
    if (at !== -1) {
      draft[at] = null; // тап по герою из отряда убирает его
      selected = at;
    } else {
      let slot = (selected !== null && !draft[selected]) ? selected : firstFreeSlot();
      if (slot === null) {
        M.showToast('Отряд полон (' + D.SQUAD_SIZE + '/' + D.SQUAD_SIZE + ')');
        return;
      }
      draft[slot] = id;
      selected = null; // герой поставлен — список героев закрывается
    }
    saveDraft();
    renderSquad();
  }

  // Слот отряда: чиби героя и уровень под ним.
  function slotEl(i) {
    const id = draft[i];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'squad-slot' + (id ? ' filled' : '') + (selected === i ? ' selected' : '');

    if (id) {
      const hero = D.getHero(id);
      const thumb = document.createElement('div');
      thumb.className = 'squad-slot-thumb';
      thumb.appendChild(slotThumb(hero));

      const lvl = document.createElement('div');
      lvl.className = 'squad-slot-lvl';
      lvl.textContent = 'Ур. ' + S.getHeroLevel(id);

      b.appendChild(thumb);
      b.appendChild(lvl);
    } else {
      b.innerHTML = '<span class="squad-slot-plus">+</span>';
    }

    b.addEventListener('click', function () { onSlotTap(i); });
    return b;
  }

  // Слот врага: спереди чиби и имя, сзади HP / атака / защита. Тап переворачивает карту.
  function enemySlotEl(i, entry) {
    const enemy = entry ? D.getEnemy(entry.enemyId) : null;
    const d = document.createElement('div');

    if (!enemy) {
      d.className = 'enemy-slot empty';
      return d;
    }

    d.className = 'enemy-slot' + (flipped.has(i) ? ' flipped' : '');
    d.setAttribute('role', 'button');
    d.innerHTML =
      '<div class="enemy-slot-inner">' +
      '<div class="enemy-face enemy-front">' +
      '<div class="enemy-thumb"></div>' +
      '<div class="enemy-name"></div>' +
      '</div>' +
      '<div class="enemy-face enemy-back">' +
      '<div class="enemy-stat" data-k="hp"></div>' +
      '<div class="enemy-stat" data-k="atk"></div>' +
      '<div class="enemy-stat" data-k="def"></div>' +
      '</div>' +
      '</div>';

    d.querySelector('.enemy-thumb').appendChild(
      A.createSprite(enemy.sprites.battle, { alt: enemy.name, icon: enemy.icon, label: enemy.id })
    );
    d.querySelector('.enemy-name').textContent = enemy.name;
    d.querySelector('[data-k="hp"]').textContent = '❤️ ' + enemy.stats.hp;
    d.querySelector('[data-k="atk"]').textContent = '⚔️ ' + enemy.stats.atk;
    d.querySelector('[data-k="def"]').textContent = '🛡️ ' + enemy.stats.def;

    d.addEventListener('click', function () {
      if (flipped.has(i)) flipped.delete(i);
      else flipped.add(i);
      d.classList.toggle('flipped', flipped.has(i));
    });
    return d;
  }

  function columnEl(title, slots, makeSlot) {
    const col = document.createElement('div');
    col.className = 'squad-col';

    const head = document.createElement('div');
    head.className = 'squad-col-title';
    head.textContent = title;
    col.appendChild(head);

    const wrap = document.createElement('div');
    wrap.className = 'squad-col-slots';
    slots.forEach(function (i) { wrap.appendChild(makeSlot(i)); });
    col.appendChild(wrap);
    return col;
  }

  function sideEl(title, cls, cols) {
    const side = document.createElement('div');
    side.className = 'squad-side ' + cls;

    const head = document.createElement('div');
    head.className = 'squad-side-title';
    head.textContent = title;
    side.appendChild(head);

    const row = document.createElement('div');
    row.className = 'squad-side-cols';
    cols.forEach(function (c) { row.appendChild(c); });
    side.appendChild(row);
    return side;
  }

  function heroChipEl(id) {
    const hero = D.getHero(id);
    const used = draft.indexOf(id) !== -1;
    const busy = S.isHeroBusy(id);

    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'squad-hero' + (used || busy ? ' used' : '');
    b.innerHTML =
      '<div class="squad-hero-thumb"></div>' +
      '<div class="squad-hero-name"></div>' +
      '<div class="squad-hero-lvl"></div>';
    b.querySelector('.squad-hero-thumb').appendChild(heroThumb(hero));
    b.querySelector('.squad-hero-name').textContent = hero.name;
    b.querySelector('.squad-hero-lvl').textContent = busy ? 'На миссии' : (used ? 'В отряде' : 'Ур. ' + S.getHeroLevel(id));
    b.addEventListener('click', function () { onHeroTap(id); });
    return b;
  }

  function renderSquad() {
    const root = $('squad-screen');
    const level = curLevel();
    const count = squadCount();

    const enemyBySlot = {};
    level.enemies.forEach(function (e) { enemyBySlot[e.slot] = e; });
    const makeEnemy = function (i) { return enemySlotEl(i, enemyBySlot[i]); };

    // Список героев виден только пока выбран пустой слот отряда.
    const showHeroes = selected !== null && !draft[selected];
    const heroesHtml = showHeroes
      ? '<div class="squad-sub">Герои</div><div id="squad-heroes" class="squad-heroes"></div>'
      : '';

    root.innerHTML =
      '<div class="squad-top">' +
      '<button id="squad-back" class="btn-back" type="button">← Назад</button>' +
      '<div class="squad-title"></div>' +
      '<div class="squad-count">Отряд <b>' + count + '/' + D.SQUAD_SIZE + '</b></div>' +
      '</div>' +
      '<div class="squad-reward"></div>' +
      '<div id="squad-formation" class="squad-formation"></div>' +
      heroesHtml +
      '<button id="squad-go" class="btn-primary squad-go" type="button"' + (count ? '' : ' disabled') + '>В бой</button>';

    root.querySelector('.squad-title').textContent = training ? level.name : 'Уровень ' + level.id + ' · ' + level.name;

    // Награда за первое прохождение уровня (деньги и опыт).
    const rewardEl = root.querySelector('.squad-reward');
    const rt = rewardText(level);
    if (rt) rewardEl.textContent = 'Награда за победу: ' + rt;
    else rewardEl.style.display = 'none';

    // Как на поле боя: слева твой отряд (задний ряд у края, передний ближе к центру),
    // справа враги (передний ряд ближе к центру, задний у края).
    const formation = $('squad-formation');
    formation.appendChild(sideEl('Твой отряд', 'squad-side-player', [
      columnEl('Задний ряд', D.BACK_SLOTS, slotEl),
      columnEl('Передний ряд', D.FRONT_SLOTS, slotEl)
    ]));
    formation.appendChild(sideEl('Враги', 'squad-side-enemy', [
      columnEl('Передний ряд', D.FRONT_SLOTS, makeEnemy),
      columnEl('Задний ряд', D.BACK_SLOTS, makeEnemy)
    ]));

    const heroes = $('squad-heroes');
    if (heroes) S.getUnlockedHeroes().forEach(function (id) { heroes.appendChild(heroChipEl(id)); });

    $('squad-back').addEventListener('click', closeSquad);
    $('squad-go').addEventListener('click', startBattle);
  }

  function openSquad(isTraining) {
    training = isTraining === true;
    levelNo = S.getCampaignLevel();
    if (!training && !D.getLevel(levelNo)) {
      M.showToast('Уровень ' + levelNo + ' пока в разработке');
      return;
    }
    // Герои на миссии в отряд не попадают (сохранённый отряд при этом не меняется).
    draft = S.getSquad().map(function (id) { return id && S.isHeroBusy(id) ? null : id; });
    flipped.clear();
    selected = null;

    const root = $('squad-screen');
    root.classList.add('open');
    root.setAttribute('aria-hidden', 'false');
    renderSquad();
    root.scrollTop = 0;
  }

  function closeSquad() {
    const root = $('squad-screen');
    if (!root) return;
    root.classList.remove('open');
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
  }

  // ---------- Бой ----------
  // Текст награды уровня за деньги и опыт (без героя): «💵 150  ⭐ 80».
  function rewardText(level) {
    const r = level && level.reward;
    if (!r) return '';
    const parts = [];
    if (r.gold) parts.push('💵 ' + r.gold);
    if (r.exp) parts.push('⭐ ' + r.exp);
    return parts.join('  ');
  }

  function startBattle() {
    if (!squadCount()) {
      M.showToast('Выбери хотя бы одного героя');
      return;
    }
    const level = curLevel();
    const startedLevel = levelNo;
    const squad = draft.map(function (id) { return id && S.isHeroBusy(id) ? null : id; });
    if (!squad.some(Boolean)) {
      M.showToast('Выбранные герои на миссии');
      return;
    }

    B.start({
      level: level,
      squad: squad,
      onOutcome: function (outcome) {
        if (outcome === 'win' && !level.training) {
          const first = S.completeCampaignLevel(startedLevel);
          if (first && level.reward) S.addResources(level.reward.gold, level.reward.exp);
          if (level.reward && level.reward.hero) S.unlockHero(level.reward.hero);
          if (level.reward && level.reward.feature) S.unlockFeature(level.reward.feature);
        }
      },
      onClose: function (result) {
        if (result === 'win' && !level.training) {
          closeSquad();
          const rewardHero = level.reward ? D.getHero(level.reward.hero) : null;
          const gain = rewardText(level);
          const rewardFeat = level.reward && level.reward.feature ? D.FEATURES[level.reward.feature] : null;
          const head = rewardHero ? 'Открыт герой: ' + rewardHero.name
            : (rewardFeat ? 'Открыто: ' + rewardFeat.name : 'Уровень ' + startedLevel + ' пройден!');
          M.showToast(gain ? head + ' · +' + gain.replace(/  /g, ' +') : head);
        }
        if (AB.Tutorial && !level.training) AB.Tutorial.notify('battleClosed', result);
      }
    });
    if (AB.Tutorial && !level.training) AB.Tutorial.notify('battleStart');
  }

  function init() {
    $('btn-level').addEventListener('click', function () { openSquad(false); });
    const tb = $('btn-training');
    if (tb) tb.addEventListener('click', function () { openSquad(true); });
    S.subscribe(updateLevelButton);
    updateLevelButton();
  }

  AB.Campaign = { init, closeSquad };
})(window.AB = window.AB || {});
