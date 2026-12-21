// data.js — ДАННЫЕ игры: стартовые ресурсы, база героев, формулы роста.
// Здесь нет логики интерфейса и нет сохранений.
// Экспорт: window.AB.Data (подключать ПЕРВЫМ).

(function (AB) {
  'use strict';

  const SAVE_VERSION = 1;

  // Стартовые ресурсы нового игрока.
  const START_RESOURCES = { gold: 0, exp: 0 };

  // Первое улучшение этого героя бесплатно (один раз за игру, до сброса прогресса).
  const FREE_UPGRADE = { hero: 'dima' };

  // Сколько выдаёт тестовая кнопка «+Ресурсы».
  const DEBUG_BONUS = { gold: 500, exp: 250 };

  const DEFAULT_MAX_LEVEL = 50;

  /*
    ШАБЛОН ГЕРОЯ — чтобы добавить нового героя, скопируй любой объект
    в HEROES ниже, поменяй ключ и поля. Больше нигде ничего менять не нужно.

    {
      id: 'unique_id',                 // совпадает с ключом в HEROES
      name: 'Имя',
      role: 'Роль',
      icon: '🙂',                      // иконка для заглушки, пока нет PNG
      startLevel: 1,
      maxLevel: 50,                    // необязательно (по умолчанию DEFAULT_MAX_LEVEL)
      locked: true,                    // необязательно: герой закрыт, пока его не выдаст награда уровня (reward)
      sprites: {
        // Все спрайты героя лежат в его папке: ./<Папка героя>/<файл>
        card:   './<Папка>/hero_<id>_card.png',    // горизонтальный портрет (запасной вариант)
        list:   './<Папка>/hero_<id>_list.png',    // вырез героя: список героев И экран героя (иначе берётся card)
        fon:    './<Папка>/hero_<id>_fon.png',     // фон экрана героя (необязательно)
        battle: './<Папка>/hero_<id>_battle.png'   // чиби для боя (на будущее)
      },
      skill: {                                         // способность (необязательно)
        type: 'double',   // 'double' — каждая N-я атака бьёт в mult раз сильнее
                          // 'heal'   — каждая N-я атака не бьёт врагов, а лечит
                          //            самого раненого союзника на amount HP
        every: 3,         // N
        mult: 2,          // для 'double'
        amount: 10,       // для 'heal'
        //                   'guard'  — пассивная, ход не тратит (threshold, bonus, self): когда у
        //                              союзника HP < threshold от максимума, ему +bonus защиты до
        //                              конца боя (один раз за бой, одному союзнику)
        text: 'Описание способности (показывается на экране героя в разделе «Навыки»)'
      },
      skillUpgrades: [                                 // необязательно: улучшения способности по уровню героя
        { level: 10, text: 'Описание улучшения', effect: { type: 'double', upChance: 0.3, upMult: 3 } }   // на экране «Навыки» виден только ближайший следующий;
      ],                                               // effect работает в бою (battle.js); эффект с тем же type ДОПОЛНЯЕТ прежний (его поля перезаписываются), разные type работают вместе
    //   effect: { type: 'double', upChance: 0.3, upMult: 3 } — на сработавшей атаке шанс upChance ударить в upMult раз сильнее (вместо mult)
    //   effect: { type: 'double', every: 2 }                 — меняет частоту базовой способности (каждая every-я атака)
    //   effect: { type: 'lowhp', below: 0.2, mult: 2.5 }  — пока HP < below от максимума, каждая атака в mult раз сильнее
    //   effect: { type: 'opening', mult: 2.5 }            — первый ход: прыжок в толпу, удар по всем врагам (× mult)
      baseStats: { hp: 100, atk: 10, def: 5 },        // характеристики на 1 уровне
      growth:    { hp: 10, atk: 2, def: 1 },          // прирост за каждый уровень
      cost: {                                          // цена улучшения с уровня L на L+1
        gold: { base: 100, perLevel: 50 },             // = base + perLevel * (L - 1)
        exp:  { base: 50,  perLevel: 25 }
      }
    }

    Формула характеристики:  stat(L) = round(baseStats + growth * (L - 1))
    Формула цены улучшения:  price(L) = round(base + perLevel * (L - 1))
  */

  const HEROES = {
    mushroom: {
      id: 'mushroom',
      name: 'Грибник',
      role: 'Поддержка',
      icon: '🍄',
      startLevel: 1,
      maxLevel: 50,
      locked: true, // открывается наградой за уровень 1 (LEVELS[0].reward)
      sprites: {
        card: './Mushroom/Mushroom.JPEG',
        list: './Mushroom/Mushroom1_JPEG.png',
        fon: './Mushroom/Mushroom_fon.png',
        battle: './Mushroom/Mushroom_gibi.PNG'
      },
      skill: {
        type: 'heal',
        every: 2,
        amount: 10,
        text: 'Каждая 2 атака не наносит урон врагам, но восстанавливает 10 HP самому раненому союзнику'
      },
      baseStats: { hp: 95, atk: 9, def: 5 },
      growth: { hp: 12, atk: 2, def: 1.2 },
      cost: {
        gold: { base: 100, perLevel: 50 },
        exp: { base: 50, perLevel: 25 }
      }
    },
    dima: {
      id: 'dima',
      name: 'Дима',
      role: 'Воин',
      icon: '🧑',
      startLevel: 1,
      maxLevel: 50,
      sprites: {
        card: './Dima/Dima.PNG',
        list: './Dima/Dima.PNG',
        fon: './Dima/Street.JPEG',
        battle: './Dima/Dima_gibi.PNG'
      },
      skill: {
        type: 'double',
        every: 3,
        mult: 2,
        text: 'Каждая 3 атака наносит в 2 раза больше урона'
      },
      skillUpgrades: [
        { level: 10, text: 'Каждая 3 атака с шансом 30% наносит в 3 раза больше урона (вместо 2)', effect: { type: 'double', upChance: 0.3, upMult: 3 } },
        { level: 20, text: 'Способность срабатывает на каждой 2 атаке (вместо 3), шанс усиленного удара сохраняется', effect: { type: 'double', every: 2 } },
        { level: 30, text: 'Шанс нанести в 3 раза больше урона вместо 2 вырастает до 50%', effect: { type: 'double', upChance: 0.5 } },
        { level: 40, text: 'Когда здоровье меньше 20% от полного, каждая атака наносит в 2.5 раза больше урона', effect: { type: 'lowhp', below: 0.2, mult: 2.5 } },
        { level: 50, text: 'Вместо первого хода прыгает в толпу врагов и наносит всем врагам в 2.5 раза больше урона от обычной атаки', effect: { type: 'opening', mult: 2.5 } }
      ],
      baseStats: { hp: 120, atk: 14, def: 8 },
      growth: { hp: 12, atk: 2, def: 1.2 },
      cost: {
        gold: { base: 100, perLevel: 50 },
        exp: { base: 50, perLevel: 25 }
      }
    },
    schoolboy: {
      id: 'schoolboy',
      name: 'Школьник',
      role: 'Рыцарь',
      icon: '🛡️',
      startLevel: 1,
      maxLevel: 50,
      locked: true,        // открывается в магазине (SHOP_HEROES ниже), бесплатно
      mirrorBattle: true,  // чиби нарисована лицом влево: в бою и в слотах отряда отзеркалить
      sprites: {
        card: './Schoolboy/Schoolboy.PNG',
        list: './Schoolboy/Schoolboy.PNG',
        fon: './Schoolboy/Schoolboy_fon.JPEG',
        battle: './Schoolboy/Schoolboy_gibi.PNG'
      },
      // Пассивная способность: когда у союзника HP < threshold от максимума, ему +bonus защиты до
      // конца боя (один раз за бой, одному союзнику; self: false — не себе). Не тратит ход.
      skill: {
        type: 'guard',
        threshold: 0.5,
        bonus: 5,
        self: false,
        text: 'Когда у союзника здоровье меньше 50% от полного, повышает ему защиту на 5 до конца боя. Срабатывает один раз за бой и только на одного союзника'
      },
      // Рыцарь: повышенная защита, средняя атака, HP ниже среднего.
      baseStats: { hp: 100, atk: 12, def: 18 },
      growth: { hp: 11, atk: 2, def: 1.6 },
      cost: {
        gold: { base: 100, perLevel: 50 },
        exp: { base: 50, perLevel: 25 }
      }
    }
  };

  // ---------- Бой ----------
  const SQUAD_SIZE = 5;
  // Слоты отряда: 0–1 — передний ряд, 2–4 — задний ряд.
  const FRONT_SLOTS = [0, 1];
  const BACK_SLOTS = [2, 3, 4];

  /*
    ШАБЛОН ПРОТИВНИКА — добавить объект в ENEMIES, затем сослаться на него
    из уровня (LEVELS). Чиби всех противников лежат в общей папке The_enemy.
    Если PNG нет, в бою показывается заглушка (рамка с иконкой и именем).
    Особых способностей у врагов нет (поля skill нет).

    {
      id: 'enemy_id',
      name: 'Имя',
      role: 'Воин',                                // класс: 'Воин' / 'Поддержка' / 'Рыцарь' (как CLASS_* ниже)
      icon: '👾',                                  // иконка для заглушки
      sprites: { battle: './The_enemy/<Файл>.PNG' },       // чиби, смотрит влево
      stats: { hp: 100, atk: 10, def: 5 },         // характеристики на 1 уровне врага
      growth: { hp: 10, atk: 2, def: 0.5 }         // прирост за каждый уровень врага (lvl в LEVELS)
    }

    Формула (как у героев):  stat(n) = round(stats + growth * (n - 1)),  n = lvl врага в уровне.
    Если в записи врага в LEVELS нет lvl — берутся базовые stats (n = 1).
    Профили классов: Воин — много атаки, мало защиты; Рыцарь — много HP и защиты, мало атаки;
    Поддержка — мало HP и атаки.
  */
  const ENEMIES = {
    tima_1: {
      id: 'tima_1',
      name: 'Тима-1',
      role: 'Воин',
      icon: '👾',
      sprites: { battle: './The_enemy/Tima-1.PNG' },
      stats: { hp: 90, atk: 15, def: 3 },
      growth: { hp: 9, atk: 1.8, def: 0.4 }
    },
    tima_2: {
      id: 'tima_2',
      name: 'Тима-2',
      role: 'Поддержка',
      icon: '👾',
      sprites: { battle: './The_enemy/Tima-2.PNG' },
      stats: { hp: 70, atk: 8, def: 2 },
      growth: { hp: 7, atk: 1, def: 0.3 }
    },
    tima_3: {
      id: 'tima_3',
      name: 'Тима-3',
      role: 'Рыцарь',
      icon: '🛡️',
      sprites: { battle: './The_enemy/Tima-3.PNG' },
      stats: { hp: 150, atk: 11, def: 10 },
      growth: { hp: 15, atk: 1.3, def: 1 }
    },
    sanya_1: {
      id: 'sanya_1',
      name: 'Саня-1',
      role: 'Воин',
      icon: '👹',
      sprites: { battle: './The_enemy/Sanya-1.PNG' },
      stats: { hp: 100, atk: 17, def: 4 },
      growth: { hp: 10, atk: 2, def: 0.5 }
    },
    sanya_2: {
      id: 'sanya_2',
      name: 'Саня-2',
      role: 'Рыцарь',
      icon: '🛡️',
      sprites: { battle: './The_enemy/Sanya-2.PNG' },
      stats: { hp: 130, atk: 13, def: 8 },
      growth: { hp: 13, atk: 1.5, def: 0.8 }
    },
    maks_1: {
      id: 'maks_1',
      name: 'Макс-1',
      role: 'Воин',
      icon: '👹',
      sprites: { battle: './The_enemy/Maks-1.PNG' },
      stats: { hp: 80, atk: 20, def: 2 },
      growth: { hp: 8, atk: 2.4, def: 0.3 }
    },
    lexa_1: {
      id: 'lexa_1',
      name: 'Лёха-1',
      role: 'Поддержка',
      icon: '🦊',
      sprites: { battle: './The_enemy/Lexa-1.PNG' },
      stats: { hp: 60, atk: 10, def: 2 },
      growth: { hp: 6, atk: 1.2, def: 0.3 }
    },
    // Манекен для режима «Тренировка» (см. TRAINING ниже): много HP, бьёт всегда на 1.
    dummy: {
      id: 'dummy',
      name: 'Манекен',
      role: 'Рыцарь',
      icon: '🎯',
      sprites: { battle: './The_enemy/Tima-1.PNG' }, // пока спрайт Тимы-1; заменить на свой PNG
      stats: { hp: 9999, atk: 1, def: 0 }
    }
  };

  /*
    УРОВНИ кампании. enemies: список { enemyId, slot, lvl }, где slot 0–1 —
    передний ряд, 2–4 — задний ряд (как у отряда игрока), lvl — уровень врага
    (необязательно, по умолчанию 1; можно дробный, шаг 0.25): по нему считаются его
    характеристики (stats + growth, см. шаблон противника выше).
    Номер уровня = id; после победы открывается следующий id.
    reward: { hero: 'id', gold: 150, exp: 80 } — необязательно, все поля по отдельности:
    за первое прохождение открывается закрытый герой (в бою выпадает его карта)
    и выдаются деньги / опыт (показываются на экране отряда перед боем).
    reward.feature: 'shop' — открывается функция из FEATURES (в бою выпадает сундук).
    Баланс и награды уровней 2–10 описаны в паспорте (раздел 6.14).
  */
  const LEVELS = [
    {
      id: 1,
      name: 'Обучение',
      enemies: [
        { enemyId: 'tima_1', slot: 0 }
      ],
      reward: { hero: 'mushroom', gold: 150, exp: 80 }
    },
    {
      id: 2,
      name: 'Тропа',
      enemies: [
        { enemyId: 'tima_1', slot: 0, lvl: 1.25 },
        { enemyId: 'tima_2', slot: 2, lvl: 1.25 },
        { enemyId: 'lexa_1', slot: 3, lvl: 1.25 }
      ],
      reward: { gold: 160, exp: 85 }
    },
    {
      id: 3,
      name: 'Пустырь',
      enemies: [
        { enemyId: 'sanya_1', slot: 0, lvl: 1.5 },
        { enemyId: 'lexa_1', slot: 2, lvl: 1.5 },
        { enemyId: 'tima_2', slot: 3, lvl: 1.5 }
      ],
      reward: { gold: 220, exp: 115 }
    },
    {
      id: 4,
      name: 'Перекрёсток',
      enemies: [
        { enemyId: 'tima_1', slot: 0 },
        { enemyId: 'lexa_1', slot: 2 },
        { enemyId: 'lexa_1', slot: 3 },
        { enemyId: 'tima_2', slot: 4 }
      ],
      reward: { gold: 260, exp: 140 }
    },
    {
      id: 5,
      name: 'Подворотня',
      enemies: [
        { enemyId: 'tima_1', slot: 0, lvl: 2 },
        { enemyId: 'lexa_1', slot: 2, lvl: 2 },
        { enemyId: 'tima_2', slot: 3, lvl: 2 },
        { enemyId: 'lexa_1', slot: 4, lvl: 2 }
      ],
      reward: { gold: 340, exp: 180, feature: 'shop' }
    },
    {
      id: 6,
      name: 'Двор',
      enemies: [
        { enemyId: 'sanya_2', slot: 0, lvl: 1.25 },
        { enemyId: 'tima_1', slot: 1, lvl: 1.25 },
        { enemyId: 'lexa_1', slot: 2, lvl: 1.25 },
        { enemyId: 'tima_2', slot: 3, lvl: 1.25 }
      ],
      reward: { gold: 440, exp: 230 }
    },
    {
      id: 7,
      name: 'Стройка',
      enemies: [
        { enemyId: 'tima_3', slot: 0, lvl: 1.75 },
        { enemyId: 'maks_1', slot: 1, lvl: 1.75 },
        { enemyId: 'lexa_1', slot: 2, lvl: 1.75 },
        { enemyId: 'tima_2', slot: 3, lvl: 1.75 }
      ],
      reward: { gold: 600, exp: 310 }
    },
    {
      id: 8,
      name: 'Склад',
      enemies: [
        { enemyId: 'tima_3', slot: 0, lvl: 2.5 },
        { enemyId: 'sanya_2', slot: 1, lvl: 2.5 },
        { enemyId: 'lexa_1', slot: 2, lvl: 2.5 },
        { enemyId: 'tima_2', slot: 3, lvl: 2.5 }
      ],
      reward: { gold: 830, exp: 420 }
    },
    {
      id: 9,
      name: 'Толпа',
      enemies: [
        { enemyId: 'tima_3', slot: 0, lvl: 2.25 },
        { enemyId: 'sanya_1', slot: 1, lvl: 2.25 },
        { enemyId: 'lexa_1', slot: 2, lvl: 2.25 },
        { enemyId: 'tima_2', slot: 3, lvl: 2.25 },
        { enemyId: 'lexa_1', slot: 4, lvl: 2.25 }
      ],
      reward: { gold: 1100, exp: 550 }
    },
    {
      id: 10,
      name: 'Бастион',
      enemies: [
        { enemyId: 'tima_3', slot: 0, lvl: 2.5 },
        { enemyId: 'sanya_2', slot: 1, lvl: 2.5 },
        { enemyId: 'maks_1', slot: 2, lvl: 2.5 },
        { enemyId: 'lexa_1', slot: 3, lvl: 2.5 },
        { enemyId: 'tima_2', slot: 4, lvl: 2.5 }
      ],
      reward: { gold: 1400, exp: 700 }
    }
  ];

  // Функции игры, закрытые до награды уровня (LEVELS[].reward.feature). Сейчас — вкладка «Магазин».
  // Первая победа на уровне открывает функцию; в бою выпадает сундук с запиской (картинка —
  // иконка вкладки Shop.png, sprite — запасной путь). Ключ совпадает с data-tab вкладки.
  const FEATURES = {
    shop: {
      id: 'shop',
      name: 'Магазин',
      title: 'Сундук',
      icon: '🧰',
      sprite: './Shop.png',
      text: 'Дима нашёл сундук, в котором лежала записка с координатами древней лавки.'
    }
  };

  // Товары магазина: герои, которых можно забрать за цену price { gold, exp } (0 / 0 — бесплатно).
  // Герой должен быть с locked: true; купленный остаётся в списке с пометкой «Получен».
  const SHOP_HEROES = [
    { hero: 'schoolboy', price: { gold: 0, exp: 0 } }
  ];

  // Режим «Тренировка» (кнопка на вкладке «Бой»): бой без наград против 5 манекенов
  // (9999 HP, защита 0, урон по герою всегда 1). Не входит в LEVELS, прогресс кампании не
  // трогает. Поле training: true читают campaign.js, battle.js и battle-ui.js.
  const TRAINING = {
    id: 0,
    name: 'Тренировка',
    training: true,
    enemies: [
      { enemyId: 'dummy', slot: 0 },
      { enemyId: 'dummy', slot: 1 },
      { enemyId: 'dummy', slot: 2 },
      { enemyId: 'dummy', slot: 3 },
      { enemyId: 'dummy', slot: 4 }
    ]
  };

  // Характеристики врага на его уровне n: round(stats + growth * (n - 1)).
  function getEnemyStatsAtLevel(enemy, n) {
    const steps = Math.max(0, n - 1);
    const g = enemy.growth || { hp: 0, atk: 0, def: 0 };
    return {
      hp: Math.round(enemy.stats.hp + g.hp * steps),
      atk: Math.round(enemy.stats.atk + g.atk * steps),
      def: Math.round(enemy.stats.def + g.def * steps)
    };
  }

  // Враги с lvl > 1 получают собственную запись в ENEMIES с id вида 'maks_1@3'
  // (характеристики уже пересчитаны), а запись в LEVELS ссылается на неё.
  // Так бой и экран отряда работают как раньше: просто берут D.getEnemy(id).
  LEVELS.forEach(function (level) {
    level.enemies.forEach(function (e) {
      const lvl = e.lvl || 1;
      const base = ENEMIES[e.enemyId];
      if (!base || !base.growth || lvl <= 1) return;
      const id = base.id + '@' + lvl;
      if (!ENEMIES[id]) {
        ENEMIES[id] = Object.assign({}, base, { id: id, stats: getEnemyStatsAtLevel(base, lvl) });
      }
      e.enemyId = id;
    });
  });

  function getLevel(id) {
    return LEVELS.find(function (l) { return l.id === id; }) || null;
  }

  function getEnemy(id) {
    return ENEMIES[id] || null;
  }

  // Утешительный опыт за поражение (фарм): шансы в процентах, сумма = 100.
  const LOSE_EXP_TABLE = [
    { exp: 50, chance: 55 },
    { exp: 75, chance: 30 },
    { exp: 150, chance: 10 },
    { exp: 500, chance: 5 }
  ];

  // Случайная награда опытом за проигранный бой по таблице LOSE_EXP_TABLE.
  function rollLoseExp() {
    let total = 0;
    LOSE_EXP_TABLE.forEach(function (e) { total += e.chance; });
    let r = Math.random() * total;
    for (let i = 0; i < LOSE_EXP_TABLE.length; i++) {
      r -= LOSE_EXP_TABLE[i].chance;
      if (r < 0) return LOSE_EXP_TABLE[i].exp;
    }
    return LOSE_EXP_TABLE[0].exp;
  }

  // Урон: атака, ослабленная защитой цели. Минимум 1.
  function calcDamage(atk, def) {
    return Math.max(1, Math.round(atk * 100 / (100 + def)));
  }

  // ---------- Миссии ----------
  // Классы героев (поле role у героя). Рыцаря пока нет ни у одного героя.
  const CLASS_WARRIOR = 'Воин';
  const CLASS_SUPPORT = 'Поддержка';
  const CLASS_KNIGHT = 'Рыцарь';

  const MISSION_SLOTS = 3;                              // сколько миссий в списке одновременно
  const MISSION_REFRESH_INTERVAL_MS = 4 * 60 * 60 * 1000; // авто-обновление списка: раз в 4 часа
  const MISSION_REFRESH_COST_STEP = 100;                // платное обновление: 100, 200, 300 ... денег

  /*
    МИССИИ по рангам (от худшей к лучшей). Герои уходят на durationMin минут
    РЕАЛЬНОГО времени и приносят reward { gold, exp }.
    chance — вес появления в процентах (сумма = 100).
    slots — требования к каждому отправляемому герою:
      role      — нужный класс (необязательно);
      minHp     — HP героя на его текущем уровне не меньше (необязательно);
      minLevel  — уровень героя не меньше (необязательно).
    distinctRoles: true — герои на миссии должны быть РАЗНЫХ классов.
  */
  const MISSION_ORDER = ['B', 'A', 'S', 'SSS'];
  const MISSIONS = {
    B: {
      rank: 'B',
      chance: 50,
      durationMin: 30,
      reward: { gold: 75 },
      slots: [{ role: CLASS_SUPPORT }]
    },
    A: {
      rank: 'A',
      chance: 25,
      durationMin: 45,
      reward: { gold: 150 },
      slots: [{ role: CLASS_KNIGHT }]
    },
    S: {
      rank: 'S',
      chance: 20,
      durationMin: 60,
      reward: { gold: 1000, exp: 200 },
      slots: [{ role: CLASS_WARRIOR, minHp: 250 }]
    },
    SSS: {
      rank: 'SSS',
      chance: 5,
      durationMin: 180,
      reward: { gold: 5000, exp: 3000 },
      slots: [{ minLevel: 20 }, { minLevel: 20 }],
      distinctRoles: true
    }
  };

  function getMission(rank) {
    return MISSIONS[rank] || null;
  }

  // Случайный ранг миссии с учётом шансов (chance).
  function rollMissionRank() {
    let total = 0;
    MISSION_ORDER.forEach(function (r) { total += MISSIONS[r].chance; });
    let x = Math.random() * total;
    for (let i = 0; i < MISSION_ORDER.length; i++) {
      x -= MISSIONS[MISSION_ORDER[i]].chance;
      if (x < 0) return MISSION_ORDER[i];
    }
    return MISSION_ORDER[0];
  }

  // Цена платного обновления списка миссий: первое 100, второе 200 и т.д.
  function getMissionRefreshCost(refreshCount) {
    return MISSION_REFRESH_COST_STEP * (Math.max(0, refreshCount) + 1);
  }

  // Подходит ли герой (на уровне level) под требование слота миссии.
  // Возвращает null, если подходит, иначе короткий текст причины.
  function missionSlotProblem(hero, level, req) {
    if (req.role && hero.role !== req.role) return 'Нужен: ' + req.role;
    if (req.minHp && getStatsAtLevel(hero, level).hp < req.minHp) return 'Нужно ❤️ ' + req.minHp + '+';
    if (req.minLevel && level < req.minLevel) return 'Нужен ур. ' + req.minLevel + '+';
    return null;
  }

  // Порядок показа героев в списке.
  const HERO_ORDER = Object.keys(HEROES);

  function getHero(id) {
    return HEROES[id] || null;
  }

  function getMaxLevel(hero) {
    return hero.maxLevel || DEFAULT_MAX_LEVEL;
  }

  // Характеристики героя на заданном уровне.
  function getStatsAtLevel(hero, level) {
    const steps = Math.max(0, level - 1);
    return {
      hp: Math.round(hero.baseStats.hp + hero.growth.hp * steps),
      atk: Math.round(hero.baseStats.atk + hero.growth.atk * steps),
      def: Math.round(hero.baseStats.def + hero.growth.def * steps)
    };
  }

  // Цена улучшения героя с уровня `level` на `level + 1`.
  function getUpgradeCost(hero, level) {
    const steps = Math.max(0, level - 1);
    return {
      gold: Math.round(hero.cost.gold.base + hero.cost.gold.perLevel * steps),
      exp: Math.round(hero.cost.exp.base + hero.cost.exp.perLevel * steps)
    };
  }

  AB.Data = {
    SAVE_VERSION,
    START_RESOURCES,
    FREE_UPGRADE,
    DEBUG_BONUS,
    DEFAULT_MAX_LEVEL,
    HEROES,
    HERO_ORDER,
    SQUAD_SIZE,
    FRONT_SLOTS,
    BACK_SLOTS,
    ENEMIES,
    LEVELS,
    TRAINING,
    FEATURES,
    SHOP_HEROES,
    getHero,
    getLevel,
    getEnemy,
    calcDamage,
    LOSE_EXP_TABLE,
    rollLoseExp,
    CLASS_WARRIOR,
    CLASS_SUPPORT,
    CLASS_KNIGHT,
    MISSION_SLOTS,
    MISSION_REFRESH_INTERVAL_MS,
    MISSION_REFRESH_COST_STEP,
    MISSION_ORDER,
    MISSIONS,
    getMission,
    rollMissionRank,
    getMissionRefreshCost,
    missionSlotProblem,
    getMaxLevel,
    getStatsAtLevel,
    getUpgradeCost
  };
})(window.AB = window.AB || {});
