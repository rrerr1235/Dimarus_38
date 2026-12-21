// battle.js — боевой движок (Canvas 2D) и экран боя.
// Команда игрока — слева, противники — справа. Бойцы ходят по очереди:
// атакующий плавно летит к случайному живому противнику, при касании
// наносит урон; пораженный на мгновение краснеет. Над каждым бойцом — полоска HP.
// Способности (поле skill у героя или противника в data.js). Счётчик атак свой у
// каждого бойца, каждый его ход — одна атака:
//   type 'double' — каждая N-я атака наносит урон в mult раз больше;
//   type 'heal'   — каждая N-я атака не бьёт врагов: боец идёт к самому раненому
//                   живому союзнику (или подпрыгивает на месте, если раненых нет)
//                   и восстанавливает ему amount HP (цель вспыхивает зелёным).
// Улучшения способностей (hero.skillUpgrades[].effect в data.js) применяются по уровню героя
// в начале боя: эффект того же type ДОПОЛНЯЕТ предыдущий (поля перезаписываются: ур.20 меняет
// every у 'double', ур.10 / 30 задают upChance / upMult), разные type работают вместе. Если в ход
// сработало несколько множителей урона, берётся наибольший (не перемножаются):
//   type 'double' + upChance / upMult — на сработавшей атаке с шансом upChance удар в upMult раз
//                    сильнее (вместо mult);
//   type 'lowhp'   — пока HP бойца < below от максимума, каждая атака в mult раз сильнее;
//   type 'opening' — первый ход вместо атаки: прыжок в центр врагов и удар по ВСЕМ живым
//                    врагам, каждому — обычный урон × mult.
//   type 'guard'   — пассивная: когда у живого союзника HP < threshold от максимума, ему +bonus
//                    защиты до конца боя (один раз за бой, одному союзнику; self: false — не себе).
//                    Ход не тратит; проверяется после каждого удара (checkGuard).
// Окно результата и сцена награды вынесены в battle-ui.js (AB.BattleUI).
// Экспорт: window.AB.Battle (подключать после data.js, assets.js, state.js, battle-ui.js).
//
// API:
//   AB.Battle.start({ level, squad, onOutcome(outcome), onClose(outcome) })
//     level   — объект уровня из data.js (LEVELS). Если у него есть reward: { hero }
//               и герой ещё не открыт, при победе играет сцена выпадения карты героя
//     squad   — массив из 5 слотов с id героев (или null)
//     onOutcome — вызывается один раз, когда исход определён: 'win' | 'lose'
//     onClose   — вызывается при закрытии экрана боя: 'win' | 'lose' | 'exit'
//   AB.Battle.close()
// Управление в бою: кнопка «Пауза» (меню: Продолжить / Настройки / Сдаться) и кнопка
// скорости x1 / x2. Сдача закрывает бой с результатом 'exit': ничего не выдаётся.

(function (AB) {
  'use strict';

  const D = AB.Data;
  const S = AB.State;
  const A = AB.Assets;
  const UI = AB.BattleUI;

  // ---------- Тайминги (секунды) ----------
  const T_START = 0.9;   // пауза перед первым ходом
  const T_PAUSE = 0.35;  // пауза между ходами
  const T_GO = 0.55;     // полёт к противнику
  const T_HOLD = 0.18;   // задержка после удара
  const T_BACK = 0.45;   // возвращение на место
  const T_FLASH = 0.4;   // покраснение пораженного
  const T_DEATH = 0.5;   // исчезновение погибшего
  const T_END = 0.9;     // пауза перед экраном результата

  const ART = 256;       // размер внутреннего буфера картинки бойца

  // Позиции колонок (доля ширины экрана).
  const COL = {
    player: { front: 0.36, back: 0.13 },
    enemy: { front: 0.64, back: 0.87 }
  };

  const $ = function (id) { return document.getElementById(id); };

  let root = null;
  let canvas = null;
  let ctx = null;
  let titleEl = null;
  let resultEl = null;
  let probeEl = null;
  let domReady = false;

  let opts = null;
  let units = [];
  let W = 0;
  let H = 0;
  let dpr = 1;
  let size = 70;
  let arenaTop = 0;
  let arenaH = 0;

  let running = false;
  let rafId = 0;
  let lastTs = 0;
  let token = 0;

  let phase = 'idle';
  let t = 0;
  let queue = [];
  let attacker = null;
  let target = null;
  let flightTo = { x: 0, y: 0 };
  let outcome = null;
  let turnMode = 'attack'; // 'attack' | 'heal' | 'aoe' — что делает атакующий в этом ходу
  let turnJump = 0.3;      // высота дуги полёта (доля size): у прыжка в толпу выше
  let turnMult = 1;        // множитель урона (способность 'double')
  let floats = [];         // всплывающие числа урона / лечения
  let lastDead = null;     // последний погибший боец (откуда выпадает карта)
  let loseExp = 0;         // опыт, выданный за поражение в этом бою
  let rewardHero = null;   // id героя-награды, если за эту победу он открывается
  let rewardFeature = null; // id функции-награды (сундук с запиской), если за эту победу она открывается
  let rewardEl = null;
  let pauseEl = null;
  let btnPause = null;
  let btnSpeed = null;
  let paused = false;      // пауза: ходы и анимации стоят, арена рисуется
  let speed = 1;           // скорость боя: 1 или 2 (сохраняется между боями до перезагрузки)
  let surrenderTimer = null;

  // ---------- Вспомогательное ----------
  function lerp(a, b, k) { return a + (b - a) * k; }

  function ease(k) {
    return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  }

  function roundRectPath(g, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // ---------- Картинки бойцов ----------
  // Заглушка (единственное исключение из правила «персонажей кодом не рисуем»):
  // рамка со штриховкой, иконка и имя, если PNG не найден.
  function drawPlaceholder(g, icon, label) {
    roundRectPath(g, 14, 14, ART - 28, ART - 28, 26);
    g.fillStyle = 'rgba(58, 47, 92, 0.85)';
    g.fill();

    g.save();
    g.clip();
    g.strokeStyle = 'rgba(155, 147, 184, 0.25)';
    g.lineWidth = 6;
    for (let i = -ART; i < ART * 2; i += 26) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i - ART, ART);
      g.stroke();
    }
    g.restore();

    roundRectPath(g, 14, 14, ART - 28, ART - 28, 26);
    g.strokeStyle = 'rgba(155, 147, 184, 0.7)';
    g.lineWidth = 5;
    g.setLineDash([16, 10]);
    g.stroke();
    g.setLineDash([]);

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '96px sans-serif';
    g.fillStyle = '#ffffff';
    g.fillText(icon || '❓', ART / 2, ART / 2 - 14);
    g.font = 'bold 22px sans-serif';
    g.fillStyle = '#c9c2e3';
    g.fillText(label || '', ART / 2, ART - 44);
  }

  // Готовит два буфера: обычную картинку и её «красную» копию (для вспышки удара).
  function buildArt(img, icon, label) {
    const c = document.createElement('canvas');
    c.width = ART;
    c.height = ART;
    const g = c.getContext('2d');

    if (img) {
      const k = Math.min(ART / img.naturalWidth, ART / img.naturalHeight);
      const w = img.naturalWidth * k;
      const h = img.naturalHeight * k;
      g.drawImage(img, (ART - w) / 2, (ART - h) / 2, w, h);
    } else {
      drawPlaceholder(g, icon, label);
    }

    const r = document.createElement('canvas');
    r.width = ART;
    r.height = ART;
    const rg = r.getContext('2d');
    rg.drawImage(c, 0, 0);
    rg.globalCompositeOperation = 'source-atop';
    rg.fillStyle = 'rgb(255, 30, 30)';
    rg.fillRect(0, 0, ART, ART);

    // Зелёная копия для вспышки лечения.
    const gr = document.createElement('canvas');
    gr.width = ART;
    gr.height = ART;
    const gg = gr.getContext('2d');
    gg.drawImage(c, 0, 0);
    gg.globalCompositeOperation = 'source-atop';
    gg.fillStyle = 'rgb(70, 255, 120)';
    gg.fillRect(0, 0, ART, ART);

    // Синяя копия для вспышки защиты.
    const bl = document.createElement('canvas');
    bl.width = ART;
    bl.height = ART;
    const bg = bl.getContext('2d');
    bg.drawImage(c, 0, 0);
    bg.globalCompositeOperation = 'source-atop';
    bg.fillStyle = 'rgb(90, 170, 255)';
    bg.fillRect(0, 0, ART, ART);

    return { art: c, red: r, green: gr, blue: bl };
  }

  // ---------- Создание бойцов ----------
  function makeUnit(def) {
    return {
      side: def.side,
      name: def.name,
      icon: def.icon,
      src: def.src,
      row: def.slot < 2 ? 'front' : 'back',
      slot: def.slot,
      mirror: !!def.mirror, // обычно не зеркалим: герои смотрят вправо, противники — влево; чиби с mirrorBattle (data.js) отзеркалены
      maxHp: def.stats.hp,
      hp: def.stats.hp,
      shownHp: def.stats.hp,
      atk: def.stats.atk,
      def: def.stats.def,
      hx: 0, hy: 0,
      x: 0, y: 0,
      lift: 0,
      alpha: 1,
      flash: 0,
      dying: false,
      deathDelay: 0,
      heal: 0,
      guard: 0,        // вспышка синим при получении защиты
      guardUsed: false, // способность 'guard' в этом бою уже сработала
      defBonus: 0,     // сколько защиты добавлено в бою (значок щита у полоски HP)
      attacks: 0,
      skills: def.skills || {},
      art: null,
      red: null,
      green: null,
      blue: null
    };
  }

  // Способности бойца: { type: параметры }. Базовая способность, затем улучшения героя
  // (level <= его уровня) по возрастанию уровня; эффект того же type дополняет прежний.
  function buildSkills(skill, upgrades, level) {
    const map = {};
    if (skill && skill.type) map[skill.type] = skill;
    (upgrades || []).slice().sort(function (a, c) { return a.level - c.level; }).forEach(function (u) {
      if (u.level <= level && u.effect && u.effect.type) {
        map[u.effect.type] = Object.assign({}, map[u.effect.type], u.effect);
      }
    });
    return map;
  }

  function buildUnits() {
    const list = [];

    opts.squad.forEach(function (id, slot) {
      if (!id) return;
      const hero = D.getHero(id);
      if (!hero) return;
      list.push(makeUnit({
        side: 'player',
        name: hero.name,
        icon: hero.icon,
        src: hero.sprites.battle,
        mirror: !!hero.mirrorBattle,
        slot: slot,
        skills: buildSkills(hero.skill, hero.skillUpgrades, S.getHeroLevel(id)),
        stats: D.getStatsAtLevel(hero, S.getHeroLevel(id))
      }));
    });

    opts.level.enemies.forEach(function (e) {
      const enemy = D.getEnemy(e.enemyId);
      if (!enemy) return;
      list.push(makeUnit({
        side: 'enemy',
        name: enemy.name,
        icon: enemy.icon,
        src: enemy.sprites.battle,
        slot: e.slot,
        skills: buildSkills(enemy.skill, null, 1),
        stats: enemy.stats
      }));
    });

    return list;
  }

  function loadArts(list) {
    return Promise.all(list.map(function (u) {
      return A.preloadImage(u.src).then(function (r) {
        const built = buildArt(r.ok ? r.img : null, u.icon, u.name);
        u.art = built.art;
        u.red = built.red;
        u.green = built.green;
        u.blue = built.blue;
      });
    }));
  }

  // ---------- Раскладка ----------
  function layoutCanvas() {
    W = root.clientWidth;
    H = root.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));

    const cs = getComputedStyle(probeEl);
    const safeTop = parseFloat(cs.paddingTop) || 0;
    const safeBottom = parseFloat(cs.paddingBottom) || 0;

    arenaTop = safeTop + 78;
    arenaH = Math.max(H - arenaTop - safeBottom - 36, 200);
    size = Math.min(W * 0.2, arenaH / 4.4, 110);

    assignHomes();
  }

  // Места бойцов: в каждом ряду — равномерно по высоте, по центру.
  function assignHomes() {
    ['player', 'enemy'].forEach(function (side) {
      ['front', 'back'].forEach(function (row) {
        const group = units.filter(function (u) { return u.side === side && u.row === row; })
          .sort(function (a, b) { return a.slot - b.slot; });
        group.forEach(function (u, i) {
          u.hx = W * COL[side][row];
          u.hy = arenaTop + arenaH * (i + 1) / (group.length + 1);
          if (u !== attacker) {
            u.x = u.hx;
            u.y = u.hy;
          }
        });
      });
    });
  }

  // ---------- Ходы ----------
  function setPhase(p) {
    phase = p;
    t = 0;
  }

  function aliveOf(side) {
    return units.filter(function (u) { return u.side === side && u.hp > 0; })
      .sort(function (a, b) {
        if (a.row !== b.row) return a.row === 'front' ? -1 : 1;
        return a.slot - b.slot;
      });
  }

  // Раунд: игрок, противник, игрок, противник... (живые, передний ряд первым).
  function buildRound() {
    const p = aliveOf('player');
    const e = aliveOf('enemy');
    const round = [];
    const n = Math.max(p.length, e.length);
    for (let i = 0; i < n; i++) {
      if (p[i]) round.push(p[i]);
      if (e[i]) round.push(e[i]);
    }
    return round;
  }

  function nextAttacker() {
    for (;;) {
      if (!queue.length) {
        queue = buildRound();
        if (!queue.length) return null;
      }
      const u = queue.shift();
      if (u.hp > 0) return u;
    }
  }

  function beginTurn() {
    const att = nextAttacker();
    if (!att) {
      setPhase('end');
      return;
    }
    const foes = aliveOf(att.side === 'player' ? 'enemy' : 'player');
    if (!foes.length) {
      setPhase('end');
      return;
    }
    attacker = att;
    att.attacks += 1;

    // Что делает боец в этот ход: прыжок в толпу (opening), лечение (heal) или атака
    // с множителем урона (double / lowhp — берётся наибольший сработавший).
    const sk = att.skills;
    turnMode = 'attack';
    turnMult = 1;
    turnJump = 0.3;
    if (sk.opening && att.attacks === 1) {
      turnMode = 'aoe';
      turnMult = sk.opening.mult || 1;
      turnJump = 0.7;
    } else if (sk.heal && sk.heal.every && att.attacks % sk.heal.every === 0) {
      turnMode = 'heal';
    } else {
      if (sk.double && sk.double.every && att.attacks % sk.double.every === 0) {
        const up = sk.double.upChance && Math.random() < sk.double.upChance;
        turnMult = Math.max(turnMult, (up && sk.double.upMult) || sk.double.mult || 1);
      }
      if (sk.lowhp && att.hp / att.maxHp < sk.lowhp.below) {
        turnMult = Math.max(turnMult, sk.lowhp.mult || 1);
      }
    }

    if (turnMode === 'aoe') {
      // Прыжок в центр группы врагов.
      target = null;
      const cx = foes.reduce(function (s, u) { return s + u.hx; }, 0) / foes.length;
      const cy = foes.reduce(function (s, u) { return s + u.hy; }, 0) / foes.length;
      flightTo = { x: cx, y: cy };
    } else if (turnMode === 'heal') {
      // Самый раненый союзник — с наименьшей долей HP (может быть сам лекарь).
      const wounded = aliveOf(att.side)
        .filter(function (u) { return u.hp < u.maxHp; })
        .sort(function (a, b) { return a.hp / a.maxHp - b.hp / b.maxHp; });
      target = wounded.length ? wounded[0] : att;
      if (target === att) {
        flightTo = { x: att.hx, y: att.hy }; // подпрыгивает на месте
      } else {
        const side = att.side === 'player' ? 1 : -1; // к центру поля
        flightTo = { x: target.hx + side * size * 0.6, y: target.hy };
      }
    } else {
      target = foes[Math.floor(Math.random() * foes.length)];
      // Точка касания: рядом с целью, со стороны атакующего.
      const dx = size * 0.78;
      flightTo = {
        x: att.side === 'player' ? target.hx - dx : target.hx + dx,
        y: target.hy
      };
    }
    setPhase('go');
  }

  function finishBattle(result) {
    if (outcome) return;
    outcome = result;
    if (btnPause) btnPause.disabled = true; // исход определён — ставить на паузу и сдаваться поздно
    if (result === 'lose' && !(opts && opts.level && opts.level.training)) {
      // Фарм: за поражение выдаётся случайное количество опыта (D.LOSE_EXP_TABLE).
      loseExp = D.rollLoseExp();
      S.addResources(0, loseExp);
    }
    if (opts && opts.onOutcome) opts.onOutcome(result);
  }

  // Всплывающее число над полоской HP бойца. kind: 'dmg' | 'crit' | 'heal'.
  function spawnFloat(u, text, kind, dy) {
    const bh = Math.max(10, size * 0.14);
    floats.push({
      x: u.x,
      y: u.y - u.lift - size * 0.52 - bh - 10 - (dy || 0),
      text: text,
      kind: kind,
      age: 0,
      life: 1.1
    });
  }

  // Способность 'guard' (пассивная): живой боец с ней, пока не использовал её в этом бою, находит
  // союзника с долей HP ниже threshold (самого раненого) и навсегда (до конца боя) даёт ему +bonus защиты.
  function checkGuard() {
    units.forEach(function (k) {
      const gd = k.skills.guard;
      if (!gd || k.guardUsed || k.hp <= 0 || k.dying) return;
      const hurt = units.filter(function (u) {
        return u.side === k.side && u.hp > 0 && !u.dying && (gd.self || u !== k) &&
          u.hp / u.maxHp < (gd.threshold || 0.5);
      }).sort(function (a, c) { return a.hp / a.maxHp - c.hp / c.maxHp; });
      if (!hurt.length) return;
      const t = hurt[0];
      k.guardUsed = true;
      t.def += gd.bonus || 0;
      t.defBonus += gd.bonus || 0;
      t.guard = 1;
      spawnFloat(t, '🛡️+' + (gd.bonus || 0), 'guard', size * 0.3);
    });
  }

  // Удар атакующего по одной цели: урон × множитель хода, вспышка, число, гибель.
  function dealDamage(v) {
    const ch = AB.Cheats && AB.Cheats.flags; // читы (cheats.js)
    if (ch && ch.god && v.side === 'player') return; // бессмертие команды
    let dmg = Math.max(1, Math.round(D.calcDamage(attacker.atk, v.def) * turnMult));
    if (ch && ch.oneHit && attacker.side === 'player') dmg = v.hp; // убийство с 1 удара
    v.hp = Math.max(0, v.hp - dmg);
    v.flash = 1;
    spawnFloat(v, '-' + dmg, turnMult > 1 ? 'crit' : 'dmg');
    if (v.hp <= 0) {
      v.dying = true;
      v.deathDelay = 0.2;
      lastDead = v;
    }
  }

  function hit() {
    if (turnMode === 'heal') {
      const amount = (attacker.skills.heal && attacker.skills.heal.amount) || 0;
      const before = target.hp;
      target.hp = Math.min(target.maxHp, target.hp + amount);
      target.heal = 1;
      if (target.hp > before) spawnFloat(target, '+' + (target.hp - before), 'heal');
      setPhase('hold');
      return;
    }

    // 'aoe' бьёт всех живых врагов, обычный ход — одну цель.
    const victims = turnMode === 'aoe'
      ? aliveOf(attacker.side === 'player' ? 'enemy' : 'player')
      : [target];
    victims.forEach(dealDamage);
    checkGuard();

    const playersAlive = units.some(function (u) { return u.side === 'player' && u.hp > 0; });
    const enemiesAlive = units.some(function (u) { return u.side === 'enemy' && u.hp > 0; });
    if (!enemiesAlive) finishBattle('win');
    else if (!playersAlive) finishBattle('lose');

    setPhase('hold');
  }

  function update(dt) {
    t += dt;

    floats.forEach(function (f) { f.age += dt; });
    floats = floats.filter(function (f) { return f.age < f.life; });

    units.forEach(function (u) {
      u.shownHp += (u.hp - u.shownHp) * Math.min(1, dt * 10);
      if (Math.abs(u.hp - u.shownHp) < 0.05) u.shownHp = u.hp;
      if (u.flash > 0) u.flash = Math.max(0, u.flash - dt / T_FLASH);
      if (u.heal > 0) u.heal = Math.max(0, u.heal - dt / T_FLASH);
      if (u.guard > 0) u.guard = Math.max(0, u.guard - dt / (T_FLASH * 1.5));
      if (u.dying) {
        if (u.deathDelay > 0) {
          u.deathDelay -= dt;
        } else {
          u.alpha = Math.max(0, u.alpha - dt / T_DEATH);
        }
      }
    });

    if (phase === 'start') {
      if (t >= T_START) beginTurn();
    } else if (phase === 'pause') {
      if (t >= T_PAUSE) beginTurn();
    } else if (phase === 'go') {
      const k = Math.min(t / T_GO, 1);
      const e = ease(k);
      attacker.x = lerp(attacker.hx, flightTo.x, e);
      attacker.y = lerp(attacker.hy, flightTo.y, e);
      attacker.lift = Math.sin(Math.PI * k) * size * turnJump;
      if (k >= 1) hit();
    } else if (phase === 'hold') {
      attacker.lift = 0;
      if (t >= T_HOLD) setPhase('back');
    } else if (phase === 'back') {
      const k = Math.min(t / T_BACK, 1);
      const e = ease(k);
      attacker.x = lerp(flightTo.x, attacker.hx, e);
      attacker.y = lerp(flightTo.y, attacker.hy, e);
      attacker.lift = Math.sin(Math.PI * k) * size * 0.12;
      if (k >= 1) {
        attacker.x = attacker.hx;
        attacker.y = attacker.hy;
        attacker.lift = 0;
        attacker = null;
        target = null;
        setPhase(outcome ? 'end' : 'pause');
      }
    } else if (phase === 'end') {
      if (t >= T_END) {
        setPhase('over');
        if (outcome === 'win' && (rewardHero || rewardFeature)) showReward();
        else showResult();
      }
    }
  }

  // ---------- Отрисовка ----------
  function drawArena() {
    const g = ctx;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b1630');
    bg.addColorStop(0.55, '#2a2146');
    bg.addColorStop(1, '#16122a');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    const midY = arenaTop + arenaH / 2;
    const glowE = g.createRadialGradient(W * 0.75, midY, 10, W * 0.75, midY, W * 0.6);
    glowE.addColorStop(0, 'rgba(255, 90, 90, 0.13)');
    glowE.addColorStop(1, 'rgba(255, 90, 90, 0)');
    g.fillStyle = glowE;
    g.fillRect(0, 0, W, H);

    const glowP = g.createRadialGradient(W * 0.25, midY, 10, W * 0.25, midY, W * 0.6);
    glowP.addColorStop(0, 'rgba(110, 160, 255, 0.13)');
    glowP.addColorStop(1, 'rgba(110, 160, 255, 0)');
    g.fillStyle = glowP;
    g.fillRect(0, 0, W, H);

    g.strokeStyle = 'rgba(155, 147, 184, 0.2)';
    g.lineWidth = 2;
    g.setLineDash([8, 10]);
    g.beginPath();
    g.moveTo(W / 2, arenaTop - 10);
    g.lineTo(W / 2, arenaTop + arenaH + 10);
    g.stroke();
    g.setLineDash([]);
  }

  function drawUnit(u) {
    const g = ctx;
    if (u.alpha <= 0 || !u.art) return;

    // Тень на земле (не поднимается вместе с прыжком).
    g.save();
    g.globalAlpha = u.alpha * 0.35 * (1 - Math.min(u.lift / (size * 0.6), 0.5));
    g.fillStyle = '#000';
    g.beginPath();
    g.ellipse(u.x, u.y + size * 0.42, size * 0.34, size * 0.09, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    g.save();
    g.translate(u.x, u.y - u.lift);
    if (u.mirror) g.scale(-1, 1);
    g.globalAlpha = u.alpha;
    g.drawImage(u.art, -size / 2, -size / 2, size, size);
    if (u.flash > 0) {
      g.globalAlpha = u.alpha * Math.min(1, u.flash) * 0.9;
      g.drawImage(u.red, -size / 2, -size / 2, size, size);
    }
    if (u.heal > 0 && u.green) {
      g.globalAlpha = u.alpha * Math.min(1, u.heal) * 0.85;
      g.drawImage(u.green, -size / 2, -size / 2, size, size);
    }
    if (u.guard > 0 && u.blue) {
      g.globalAlpha = u.alpha * Math.min(1, u.guard) * 0.85;
      g.drawImage(u.blue, -size / 2, -size / 2, size, size);
    }
    g.restore();
  }

  function drawBar(u) {
    const g = ctx;
    if (u.alpha <= 0) return;

    const bw = size * 0.86;
    const bh = Math.max(10, size * 0.14);
    const bx = u.x - bw / 2;
    const by = u.y - u.lift - size * 0.52 - bh - 4;

    g.save();
    g.globalAlpha = u.alpha;

    roundRectPath(g, bx - 1.5, by - 1.5, bw + 3, bh + 3, bh / 2 + 1.5);
    g.fillStyle = 'rgba(10, 6, 24, 0.78)';
    g.fill();

    const p = Math.max(0, Math.min(1, u.shownHp / u.maxHp));
    if (p > 0) {
      roundRectPath(g, bx, by, bw * p, bh, bh / 2);
      g.fillStyle = u.side === 'player' ? '#6fd08c' : '#ff7a7a';
      g.fill();
    }

    g.font = 'bold ' + Math.round(bh * 0.95) + 'px -apple-system, BlinkMacSystemFont, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    g.strokeText(String(Math.ceil(u.shownHp)), u.x, by + bh / 2 + 0.5);
    g.fillStyle = '#ffffff';
    g.fillText(String(Math.ceil(u.shownHp)), u.x, by + bh / 2 + 0.5);
    if (u.defBonus > 0) {
      // Значок щита у полоски: защита повышена способностью до конца боя.
      g.font = Math.round(bh * 1.1) + 'px sans-serif';
      g.textAlign = 'left';
      g.fillText('🛡️', bx + bw + 2, by + bh / 2 + 0.5);
    }
    g.restore();
  }

  // Числа урона / лечения: всплывают над полоской HP, поднимаются и гаснут.
  function drawFloats() {
    const g = ctx;
    floats.forEach(function (f) {
      const k = Math.min(f.age / f.life, 1);
      const rise = (1 - Math.pow(1 - k, 2)) * size * 0.55;
      const alpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      const pop = 1 + Math.max(0, 1 - f.age / 0.18) * 0.35;
      const big = f.kind === 'crit' ? 1.3 : 1;
      const px = Math.round(size * 0.27 * big * pop);

      g.save();
      g.globalAlpha = Math.max(0, alpha);
      g.font = '800 ' + px + 'px -apple-system, BlinkMacSystemFont, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = Math.max(3, px * 0.2);
      g.strokeStyle = 'rgba(0, 0, 0, 0.9)';
      g.strokeText(f.text, f.x, f.y - rise);
      g.fillStyle = f.kind === 'heal' ? '#6fd08c' : (f.kind === 'guard' ? '#7fb4ff' : (f.kind === 'crit' ? '#ffcc4d' : '#ff6b6b'));
      g.fillText(f.text, f.x, f.y - rise);
      g.restore();
    });
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawArena();

    const order = units.slice().sort(function (a, b) {
      const fa = a === attacker ? 1 : 0;
      const fb = b === attacker ? 1 : 0;
      if (fa !== fb) return fa - fb;
      return a.y - b.y;
    });
    order.forEach(drawUnit);
    order.forEach(drawBar);
    drawFloats();
  }

  function tick(ts) {
    if (!running) return;
    const dt = Math.min(Math.max((ts - lastTs) / 1000, 0), 0.05);
    lastTs = ts;
    if (!paused) update(dt * speed);
    draw();
    rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  // ---------- Окна результата и награды (battle-ui.js) ----------
  function showResult() {
    UI.showResult(resultEl, { win: outcome === 'win', level: opts.level, loseExp: loseExp, training: !!opts.level.training });
  }

  function showReward() {
    const ok = UI.showReward({
      el: rewardEl,
      root: root,
      heroId: rewardHero,
      featureId: rewardFeature,
      level: opts.level,
      x: lastDead ? lastDead.x : W / 2,
      y: lastDead ? lastDead.y : H / 2,
      size: size
    });
    if (!ok) showResult();
  }


  // ---------- Пауза и скорость ----------
  function setSpeed(n) {
    speed = n;
    if (!btnSpeed) return;
    btnSpeed.textContent = '⏩ x' + speed;
    btnSpeed.classList.toggle('on', speed === 2);
  }

  function showPauseView(name) {
    $('pause-main').hidden = name !== 'main';
    $('pause-settings').hidden = name !== 'settings';
  }

  function resetSurrenderBtn() {
    clearTimeout(surrenderTimer);
    const b = $('btn-surrender');
    if (!b) return;
    b.classList.remove('armed');
    b.textContent = 'Сдаться';
  }

  function openPause() {
    if (paused || !running || outcome || phase === 'idle' || phase === 'over') return;
    paused = true;
    resetSurrenderBtn();
    showPauseView('main');
    pauseEl.classList.add('show');
    pauseEl.setAttribute('aria-hidden', 'false');
  }

  function closePause() {
    paused = false;
    if (!pauseEl) return;
    resetSurrenderBtn();
    pauseEl.classList.remove('show');
    pauseEl.setAttribute('aria-hidden', 'true');
  }

  function onPauseClick(e) {
    const btn = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'resume') {
      closePause();
    } else if (act === 'settings') {
      showPauseView('settings');
    } else if (act === 'back') {
      showPauseView('main');
    } else if (act === 'surrender') {
      // Сдача в два нажатия: награды и опыта не будет.
      if (btn.classList.contains('armed')) {
        close('exit');
      } else {
        btn.classList.add('armed');
        btn.textContent = 'Точно сдаться?';
        clearTimeout(surrenderTimer);
        surrenderTimer = setTimeout(resetSurrenderBtn, 3000);
      }
    }
  }

  // ---------- Запуск и закрытие ----------
  function ensureDom() {
    if (domReady) return;
    root = $('battle-screen');
    canvas = $('battle-canvas');
    ctx = canvas.getContext('2d');
    titleEl = $('battle-title');
    resultEl = $('battle-result');
    probeEl = $('battle-probe');
    rewardEl = $('battle-reward');
    pauseEl = $('battle-pause');
    btnPause = $('btn-battle-pause');
    btnSpeed = $('btn-battle-speed');

    btnPause.addEventListener('click', openPause);
    btnSpeed.addEventListener('click', function () { setSpeed(speed === 1 ? 2 : 1); });
    pauseEl.addEventListener('click', onPauseClick);
    setSpeed(speed);

    resultEl.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'retry') retry();
      else if (act === 'continue') close('win');
      else close('lose');
    });

    rewardEl.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (btn && btn.dataset.act === 'reward-ok') close('win');
    });

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    domReady = true;
  }

  function onResize() {
    if (!root || !root.classList.contains('open')) return;
    layoutCanvas();
  }

  function start(options) {
    ensureDom();
    stopLoop();
    token++;
    const myToken = token;

    opts = options;
    outcome = null;
    loseExp = 0;
    attacker = null;
    target = null;
    queue = [];
    units = [];
    phase = 'idle';
    floats = [];
    lastDead = null;
    turnMode = 'attack';
    turnMult = 1;
    UI.clearTimers();
    rewardEl.classList.remove('show', 'dim');
    rewardEl.innerHTML = '';
    closePause();
    btnPause.disabled = false;

    // Награда-герой: только если он ещё не открыт (проверяем до боя).
    const rw = opts.level.reward;
    rewardHero = (rw && rw.hero && D.getHero(rw.hero) && !S.isHeroUnlocked(rw.hero)) ? rw.hero : null;
    rewardFeature = (rw && rw.feature && D.FEATURES[rw.feature] && !S.isFeatureUnlocked(rw.feature)) ? rw.feature : null;

    resultEl.classList.remove('show');
    resultEl.innerHTML = '';
    titleEl.textContent = opts.level.training ? opts.level.name : 'Уровень ' + opts.level.id + ' · ' + opts.level.name;
    root.classList.add('open');
    root.setAttribute('aria-hidden', 'false');

    units = buildUnits();
    layoutCanvas();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawArena();

    loadArts(units).then(function () {
      if (myToken !== token) return; // бой уже закрыт или перезапущен
      layoutCanvas();
      setPhase('start');
      running = true;
      lastTs = performance.now();
      rafId = requestAnimationFrame(tick);
    });
  }

  function retry() {
    const o = opts;
    if (o) start(o);
  }

  function close(result) {
    token++;
    stopLoop();
    if (root) {
      root.classList.remove('open');
      root.setAttribute('aria-hidden', 'true');
    }
    if (resultEl) {
      resultEl.classList.remove('show');
      resultEl.innerHTML = '';
    }
    UI.clearTimers();
    closePause();
    if (rewardEl) {
      rewardEl.classList.remove('show', 'dim');
      rewardEl.innerHTML = '';
    }
    const cb = opts && opts.onClose;
    units = [];
    if (cb) cb(result || 'exit');
  }

  AB.Battle = { start, close };
})(window.AB = window.AB || {});
