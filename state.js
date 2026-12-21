// state.js — состояние игрока (ресурсы, уровни героев) и сохранение в localStorage.
// Интерфейс подписывается через subscribe() и перерисовывается при любом изменении.
// Экспорт: window.AB.State (подключать после data.js).

(function (AB) {
  'use strict';

  const D = AB.Data;
  const SAVE_KEY = 'autobattler_save';
  const listeners = new Set();

  function emptySquad() {
    const squad = [];
    for (let i = 0; i < D.SQUAD_SIZE; i++) squad.push(null);
    return squad;
  }

  // Приводит отряд к безопасному виду: 5 слотов, известные и открытые герои, без повторов.
  function sanitizeSquad(src, unlocked) {
    const squad = emptySquad();
    if (!Array.isArray(src)) return squad;
    const seen = new Set();
    for (let i = 0; i < D.SQUAD_SIZE; i++) {
      const id = src[i];
      if (typeof id === 'string' && D.getHero(id) && unlocked && unlocked[id] === true && !seen.has(id)) {
        squad[i] = id;
        seen.add(id);
      }
    }
    return squad;
  }

  function emptyMissions() {
    const slots = [];
    for (let i = 0; i < D.MISSION_SLOTS; i++) slots.push(null);
    // nextRefresh = 0 — список ещё не создавался, missions.js заполнит его при запуске.
    return { slots: slots, nextRefresh: 0, refreshCount: 0 };
  }

  // Приводит миссии к безопасному виду. Слот: null (пусто) или
  // { rank, heroes: null | [id героев], endsAt: null | время возврата (мс) }.
  function sanitizeMissions(src) {
    const out = emptyMissions();
    if (!src || typeof src !== 'object') return out;
    out.nextRefresh = toInt(src.nextRefresh, 0, 0);
    out.refreshCount = toInt(src.refreshCount, 0, 0);
    if (!Array.isArray(src.slots)) return out;

    for (let i = 0; i < D.MISSION_SLOTS; i++) {
      const s = src.slots[i];
      if (!s || !D.getMission(s.rank)) continue;
      const mission = D.getMission(s.rank);

      let heroes = null;
      let endsAt = null;
      if (Array.isArray(s.heroes) && s.heroes.length === mission.slots.length && Number.isFinite(s.endsAt)) {
        const ok = s.heroes.every(function (id) { return typeof id === 'string' && !!D.getHero(id); });
        if (ok) {
          heroes = s.heroes.slice();
          endsAt = Math.floor(s.endsAt);
        }
      }
      out.slots[i] = { rank: s.rank, heroes: heroes, endsAt: endsAt };
    }
    return out;
  }

  // Герои, доступные с самого начала (без locked: true в data.js).
  function defaultUnlocked() {
    const u = {};
    for (const id of D.HERO_ORDER) {
      if (!D.getHero(id).locked) u[id] = true;
    }
    return u;
  }

  function createDefaultState() {
    const heroes = {};
    for (const id of D.HERO_ORDER) {
      heroes[id] = { level: D.getHero(id).startLevel || 1 };
    }
    return {
      version: D.SAVE_VERSION,
      resources: { gold: D.START_RESOURCES.gold, exp: D.START_RESOURCES.exp },
      heroes: heroes,
      freeUpgradeUsed: false, // бесплатное первое улучшение (D.FREE_UPGRADE) уже получено
      unlocked: defaultUnlocked(), // открытые герои: { id: true }
      features: {}, // открытые функции: { shop: true } (D.FEATURES, награды уровней)
      // level — текущий (ещё не пройденный) уровень кампании;
      // squad — последний выбранный отряд (5 слотов: id героя или null).
      campaign: { level: 1, squad: emptySquad() },
      // tutorial.done — обучение пройдено или пропущено (больше не предлагается).
      tutorial: { done: false },
      // Миссии (вкладка «Бой»): 3 слота, время следующего обновления, число платных обновлений.
      missions: emptyMissions()
    };
  }

  let state = createDefaultState();

  function toInt(value, fallback, min) {
    return Number.isFinite(value) && value >= min ? Math.floor(value) : fallback;
  }

  function notify() {
    listeners.forEach(function (fn) {
      try {
        fn(state);
      } catch (e) {
        console.warn('[state] Ошибка подписчика:', e);
      }
    });
  }

  function subscribe(fn) {
    listeners.add(fn);
    return function () { listeners.delete(fn); };
  }

  function saveState() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('[state] Не удалось сохранить прогресс:', e);
    }
  }

  // Загружает сохранение. Безопасно: при любой ошибке остаётся стартовое состояние.
  function loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || data.version !== D.SAVE_VERSION) return;

      const fresh = createDefaultState();
      const res = data.resources || {};
      fresh.resources.gold = toInt(res.gold, fresh.resources.gold, 0);
      fresh.resources.exp = toInt(res.exp, fresh.resources.exp, 0);

      // Новые герои, добавленные в data.js после сохранения, получают стартовый уровень.
      for (const id of D.HERO_ORDER) {
        const saved = data.heroes && data.heroes[id];
        if (saved) {
          const max = D.getMaxLevel(D.getHero(id));
          const level = toInt(saved.level, fresh.heroes[id].level, 1);
          fresh.heroes[id].level = Math.min(level, max);
        }
      }

      // Кампания (может отсутствовать в старых сохранениях той же версии).
      // Открытые герои. Сохранение без этого поля — стартовый набор.
      const savedUnlocked = data.unlocked || {};
      for (const id of D.HERO_ORDER) {
        if (savedUnlocked[id] === true) fresh.unlocked[id] = true;
      }

      const camp = data.campaign || {};
      fresh.campaign.level = toInt(camp.level, 1, 1);

      // Награды уже пройденных уровней считаются полученными.
      const savedFeatures = data.features || {};
      Object.keys(D.FEATURES).forEach(function (key) {
        if (savedFeatures[key] === true) fresh.features[key] = true;
      });
      D.LEVELS.forEach(function (l) {
        if (l.reward && l.reward.hero && D.getHero(l.reward.hero) && l.id < fresh.campaign.level) {
          fresh.unlocked[l.reward.hero] = true;
        }
        if (l.reward && l.reward.feature && D.FEATURES[l.reward.feature] && l.id < fresh.campaign.level) {
          fresh.features[l.reward.feature] = true;
        }
      });

      fresh.campaign.squad = sanitizeSquad(camp.squad, fresh.unlocked);

      // Бесплатное первое улучшение. В старом сохранении без поля оно считается
      // использованным, если игрок уже прокачал героя или прошёл уровень.
      const fu = D.FREE_UPGRADE;
      fresh.freeUpgradeUsed = typeof data.freeUpgradeUsed === 'boolean'
        ? data.freeUpgradeUsed
        : (fresh.campaign.level > 1 || !!(fu && fresh.heroes[fu.hero] && fresh.heroes[fu.hero].level > 1));

      // Обучение. В сохранении без этого поля оно считается пройденным,
      // если игрок уже прошёл хотя бы один уровень.
      fresh.tutorial.done = data.tutorial
        ? data.tutorial.done === true
        : fresh.campaign.level > 1;

      // Миссии (в старых сохранениях поля нет — список создастся при запуске).
      fresh.missions = sanitizeMissions(data.missions);

      state = fresh;
    } catch (e) {
      console.warn('[state] Сохранение повреждено, начато заново:', e);
      state = createDefaultState();
    }
  }

  function getResources() {
    return state.resources;
  }

  function getHeroLevel(id) {
    const h = state.heroes[id];
    return h ? h.level : 1;
  }

  function canAfford(cost) {
    return state.resources.gold >= cost.gold && state.resources.exp >= cost.exp;
  }

  // Первое улучшение выбранного героя (D.FREE_UPGRADE) бесплатно.
  function isFreeUpgrade(id) {
    return !state.freeUpgradeUsed && !!D.FREE_UPGRADE && D.FREE_UPGRADE.hero === id;
  }

  // Цена улучшения героя с учётом бесплатного первого улучшения: { gold, exp, free? }.
  function getUpgradeCost(id) {
    if (isFreeUpgrade(id)) return { gold: 0, exp: 0, free: true };
    return D.getUpgradeCost(D.getHero(id), getHeroLevel(id));
  }

  // Улучшение героя. Возвращает { ok, reason?, level? }.
  function upgradeHero(id) {
    const hero = D.getHero(id);
    if (!hero) return { ok: false, reason: 'unknown' };

    const level = getHeroLevel(id);
    if (level >= D.getMaxLevel(hero)) return { ok: false, reason: 'max' };

    const cost = getUpgradeCost(id);
    if (!canAfford(cost)) return { ok: false, reason: 'resources' };

    state.resources.gold -= cost.gold;
    state.resources.exp -= cost.exp;
    if (cost.free) state.freeUpgradeUsed = true;
    state.heroes[id].level = level + 1;
    saveState();
    notify();
    return { ok: true, level: level + 1 };
  }

  // ---------- Кампания ----------
  function getCampaignLevel() {
    return state.campaign.level;
  }

  // Победа на уровне n открывает уровень n + 1 (только если n — текущий).
  // Возвращает true, если уровень пройден впервые (тогда выдаётся награда).
  function completeCampaignLevel(n) {
    if (n !== state.campaign.level) return false;
    state.campaign.level = n + 1;
    saveState();
    notify();
    return true;
  }

  // Выдать ресурсы (награда уровня).
  function addResources(gold, exp) {
    state.resources.gold += Math.max(0, Math.floor(gold || 0));
    state.resources.exp += Math.max(0, Math.floor(exp || 0));
    saveState();
    notify();
  }

  function getSquad() {
    return state.campaign.squad.slice();
  }

  function setSquad(squad) {
    state.campaign.squad = sanitizeSquad(squad, state.unlocked);
    saveState();
    notify();
  }

  // ---------- Открытие функций (магазин и т.п., D.FEATURES) ----------
  function isFeatureUnlocked(key) {
    return state.features[key] === true;
  }

  // Открывает функцию. Возвращает true, если она была закрыта.
  function unlockFeature(key) {
    if (!D.FEATURES[key] || isFeatureUnlocked(key)) return false;
    state.features[key] = true;
    saveState();
    notify();
    return true;
  }

  // Закрывает функцию обратно (только для чит-меню).
  function lockFeature(key) {
    if (!D.FEATURES[key] || !isFeatureUnlocked(key)) return false;
    delete state.features[key];
    saveState();
    notify();
    return true;
  }

  // ---------- Открытие героев ----------
  function isHeroUnlocked(id) {
    return state.unlocked[id] === true;
  }

  // Открывает героя. Возвращает true, если он был закрыт.
  function unlockHero(id) {
    if (!D.getHero(id) || isHeroUnlocked(id)) return false;
    state.unlocked[id] = true;
    saveState();
    notify();
    return true;
  }

  // Открытые герои в порядке HERO_ORDER.
  function getUnlockedHeroes() {
    return D.HERO_ORDER.filter(isHeroUnlocked);
  }

  // Потратить деньги и опыт разом (покупка в магазине). Возвращает true, если хватило обоих.
  function spendResources(gold, exp) {
    const g = Math.max(0, Math.floor(gold || 0));
    const e = Math.max(0, Math.floor(exp || 0));
    if (state.resources.gold < g || state.resources.exp < e) return false;
    state.resources.gold -= g;
    state.resources.exp -= e;
    saveState();
    notify();
    return true;
  }

  // Потратить деньги. Возвращает true, если хватило.
  function spendGold(amount) {
    const n = Math.max(0, Math.floor(amount || 0));
    if (state.resources.gold < n) return false;
    state.resources.gold -= n;
    saveState();
    notify();
    return true;
  }

  // ---------- Миссии ----------
  // Копия состояния миссий: { slots, nextRefresh, refreshCount } (менять копию безопасно).
  function getMissions() {
    return JSON.parse(JSON.stringify(state.missions));
  }

  // Заменяет состояние миссий (с проверкой), сохраняет и уведомляет подписчиков.
  function setMissions(m) {
    state.missions = sanitizeMissions(m);
    saveState();
    notify();
  }

  // Герой сейчас на миссии (ещё не вернулся). Вернувшийся герой свободен,
  // даже если награду ещё не забрали.
  function isHeroBusy(id, now) {
    const t = Number.isFinite(now) ? now : Date.now();
    return state.missions.slots.some(function (s) {
      return !!(s && s.heroes && s.endsAt > t && s.heroes.indexOf(id) !== -1);
    });
  }

  // ---------- Обучение ----------
  function isTutorialDone() {
    return state.tutorial.done === true;
  }

  function setTutorialDone(done) {
    state.tutorial.done = done !== false;
    saveState();
  }

  // ---------- Читы (cheats.js) ----------
  // Поставить уровень героя (с обрезкой до 1..максимум).
  function setHeroLevel(id, level) {
    const hero = D.getHero(id);
    if (!hero || !state.heroes[id]) return false;
    state.heroes[id].level = Math.max(1, Math.min(Math.floor(level), D.getMaxLevel(hero)));
    saveState();
    notify();
    return true;
  }

  // Поставить текущий уровень кампании; герои-награды уровней ниже него открываются.
  function setCampaignLevel(n) {
    state.campaign.level = Math.max(1, Math.floor(n));
    D.LEVELS.forEach(function (l) {
      if (l.reward && l.reward.hero && D.getHero(l.reward.hero) && l.id < state.campaign.level) {
        state.unlocked[l.reward.hero] = true;
      }
      if (l.reward && l.reward.feature && D.FEATURES[l.reward.feature] && l.id < state.campaign.level) {
        state.features[l.reward.feature] = true;
      }
    });
    saveState();
    notify();
  }

  function unlockAllHeroes() {
    D.HERO_ORDER.forEach(function (id) { state.unlocked[id] = true; });
    saveState();
    notify();
  }

  // Снова сделать первое улучшение (D.FREE_UPGRADE) бесплатным.
  function resetFreeUpgrade() {
    state.freeUpgradeUsed = false;
    saveState();
    notify();
  }

  // Отладка: выдать ресурсы.
  function addDebugResources() {
    state.resources.gold += D.DEBUG_BONUS.gold;
    state.resources.exp += D.DEBUG_BONUS.exp;
    saveState();
    notify();
  }

  // Отладка: полный сброс прогресса.
  function resetProgress() {
    state = createDefaultState();
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (e) {
      console.warn('[state] Не удалось очистить сохранение:', e);
    }
    saveState();
    notify();
  }

  AB.State = {
    subscribe,
    saveState,
    loadState,
    getResources,
    getHeroLevel,
    canAfford,
    isFreeUpgrade,
    getUpgradeCost,
    upgradeHero,
    getCampaignLevel,
    completeCampaignLevel,
    addResources,
    spendGold,
    spendResources,
    getMissions,
    setMissions,
    isHeroBusy,
    getSquad,
    setSquad,
    isHeroUnlocked,
    unlockHero,
    isFeatureUnlocked,
    unlockFeature,
    lockFeature,
    getUnlockedHeroes,
    isTutorialDone,
    setTutorialDone,
    addDebugResources,
    resetProgress,
    setHeroLevel,
    setCampaignLevel,
    unlockAllHeroes,
    resetFreeUpgrade
  };
})(window.AB = window.AB || {});
