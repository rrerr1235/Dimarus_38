// missions.js — миссии на вкладке «Бой»: герои уходят на реальное время и приносят награду.
// В списке 3 миссии (ранги B / A / S / SSS, см. D.MISSIONS в data.js). Список обновляется
// сам каждые 4 часа и вручную за деньги (100, 200, 300 ...). Миссии в пути и с готовой
// наградой при обновлении не заменяются; забранная миссия освобождает слот до обновления.
// Время — реальное (Date.now), оно идёт и пока игра закрыта.
// Экспорт: window.AB.Missions (подключать после campaign.js).

(function (AB) {
  'use strict';

  const D = AB.Data;
  const S = AB.State;
  const A = AB.Assets;
  const M = AB.Menu;

  const $ = function (id) { return document.getElementById(id); };

  let view = 'closed';  // 'closed' | 'list' | 'pick'
  let pickIdx = -1;     // слот списка, для которого выбираем героев
  let pickRank = null;  // ранг миссии в этом слоте (чтобы заметить обновление списка)
  let chosen = [];      // выбранные герои по требованиям миссии (id или null)
  let chosenSlot = 0;   // выделенное требование

  // ---------- Форматирование ----------
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  // Обратный отсчёт: «12:05» или «1:02:05».
  function fmtClock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0 ? h + ':' + pad2(m) + ':' + pad2(s) : m + ':' + pad2(s);
  }

  function fmtDuration(min) {
    if (min < 60) return min + ' мин';
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? h + ' ч ' + m + ' мин' : h + ' ч';
  }

  function rewardText(r) {
    const parts = [];
    if (r.gold) parts.push('💵 ' + r.gold);
    if (r.exp) parts.push('⭐ ' + r.exp);
    return parts.join('  ');
  }

  function slotReqText(req) {
    const p = [];
    if (req.role) p.push(req.role);
    if (req.minHp) p.push('❤️ ' + req.minHp + '+');
    if (req.minLevel) p.push('ур. ' + req.minLevel + '+');
    return p.join(', ') || 'Любой герой';
  }

  function reqText(mission) {
    if (mission.distinctRoles) {
      return mission.slots.length + ' героя разных классов, каждый: ' + slotReqText(mission.slots[0]);
    }
    return mission.slots.map(slotReqText).join(' + ');
  }

  function heroNames(ids) {
    return ids.map(function (id) { return D.getHero(id).name; }).join(', ');
  }

  // Состояние слота списка: empty | new | running | ready.
  function slotStatus(slot, now) {
    if (!slot) return 'empty';
    if (!slot.heroes) return 'new';
    return slot.endsAt > now ? 'running' : 'ready';
  }

  // ---------- Обновление списка ----------
  // Заменяет все миссии, которые ещё не отправлены (и пустые слоты).
  // auto = true — плановое обновление (сбрасывает счётчик платных и ставит таймер).
  function refreshList(auto) {
    const m = S.getMissions();
    const now = Date.now();
    for (let i = 0; i < D.MISSION_SLOTS; i++) {
      if (!m.slots[i] || !m.slots[i].heroes) {
        m.slots[i] = { rank: D.rollMissionRank(), heroes: null, endsAt: null };
      }
    }
    if (auto) {
      m.nextRefresh = now + D.MISSION_REFRESH_INTERVAL_MS;
      m.refreshCount = 0;
    } else {
      m.refreshCount += 1;
    }
    S.setMissions(m);
  }

  // Плановое обновление, если время пришло. Возвращает true, если список обновился.
  function checkAutoRefresh() {
    const m = S.getMissions();
    if (Date.now() < m.nextRefresh) return false;
    const first = m.nextRefresh === 0;
    refreshList(true);
    if (!first && view !== 'closed') M.showToast('Список миссий обновился');
    return true;
  }

  function paidRefresh() {
    const m = S.getMissions();
    const replaceable = m.slots.filter(function (s) { return !s || !s.heroes; }).length;
    if (!replaceable) {
      M.showToast('Все миссии уже в работе');
      return;
    }
    const cost = D.getMissionRefreshCost(m.refreshCount);
    if (!S.spendGold(cost)) {
      M.showToast('Не хватает денег: нужно 💵 ' + cost);
      return;
    }
    refreshList(false);
  }

  // ---------- Значок на вкладке «Бой» ----------
  function updateBadge() {
    const badge = $('missions-badge');
    const sub = $('missions-sub');
    if (!badge || !sub) return;
    const m = S.getMissions();
    const now = Date.now();
    let ready = 0;
    let running = 0;
    m.slots.forEach(function (s) {
      const st = slotStatus(s, now);
      if (st === 'ready') ready++;
      else if (st === 'running') running++;
    });
    badge.hidden = ready === 0;
    badge.textContent = ready;
    if (ready) sub.textContent = 'Готово к сбору: ' + ready;
    else if (running) sub.textContent = 'В пути: ' + running;
    else sub.textContent = 'Отправляй героев за наградой';
  }

  // ---------- Экран списка ----------
  function cardEl(slot, i, now) {
    const st = slotStatus(slot, now);
    const d = document.createElement('div');

    if (st === 'empty') {
      d.className = 'msn-card msn-empty';
      d.innerHTML = '<div class="msn-empty-text">Место свободно · новая миссия появится при обновлении списка</div>';
      return d;
    }

    const mission = D.getMission(slot.rank);
    d.className = 'msn-card rank-' + slot.rank.toLowerCase() + ' status-' + st;
    d.innerHTML =
      '<div class="msn-rank"></div>' +
      '<div class="msn-info">' +
      '<div class="msn-name"></div>' +
      '<div class="msn-req"></div>' +
      '<div class="msn-meta"></div>' +
      '<div class="msn-who"></div>' +
      '</div>' +
      '<div class="msn-action"></div>';

    d.querySelector('.msn-rank').textContent = slot.rank;
    d.querySelector('.msn-name').textContent = slot.rank + '-ранг';
    d.querySelector('.msn-req').textContent = 'Нужно: ' + reqText(mission);
    d.querySelector('.msn-meta').textContent = '⏱ ' + fmtDuration(mission.durationMin) + '   ' + rewardText(mission.reward);

    const who = d.querySelector('.msn-who');
    if (slot.heroes) who.textContent = 'Герои: ' + heroNames(slot.heroes);
    else who.style.display = 'none';

    const action = d.querySelector('.msn-action');
    if (st === 'new') {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'msn-btn';
      b.textContent = 'Отправить';
      b.addEventListener('click', function () { openPick(i); });
      action.appendChild(b);
    } else if (st === 'running') {
      action.innerHTML = '<div class="msn-away">В пути</div><div class="msn-clock" data-end="' + slot.endsAt + '"></div>';
      action.querySelector('.msn-clock').textContent = fmtClock(slot.endsAt - now);
    } else {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'msn-btn msn-btn-collect';
      b.textContent = 'Забрать';
      b.addEventListener('click', function () { collect(i); });
      action.appendChild(b);
    }
    return d;
  }

  function renderList() {
    const root = $('missions-screen');
    const m = S.getMissions();
    const now = Date.now();
    const cost = D.getMissionRefreshCost(m.refreshCount);

    root.innerHTML =
      '<div class="msn-top">' +
      '<button id="msn-back" class="btn-back" type="button">← Назад</button>' +
      '<div class="msn-title">Миссии</div>' +
      '</div>' +
      '<div class="msn-timer">Список обновится через <b id="msn-refresh-left"></b></div>' +
      '<div id="msn-list" class="msn-list"></div>' +
      '<button id="msn-refresh" class="btn-primary msn-refresh" type="button"></button>';

    $('msn-refresh-left').textContent = fmtClock(m.nextRefresh - now);
    $('msn-refresh').textContent = '🔄 Обновить · 💵 ' + cost;

    const list = $('msn-list');
    m.slots.forEach(function (slot, i) { list.appendChild(cardEl(slot, i, now)); });

    $('msn-back').addEventListener('click', closeScreen);
    $('msn-refresh').addEventListener('click', paidRefresh);
  }

  // Забрать награду готовой миссии.
  function collect(i) {
    const m = S.getMissions();
    const slot = m.slots[i];
    if (slotStatus(slot, Date.now()) !== 'ready') return;
    const reward = D.getMission(slot.rank).reward;
    m.slots[i] = null; // сначала освобождаем слот, чтобы награду нельзя было забрать дважды
    S.setMissions(m);
    S.addResources(reward.gold, reward.exp);
    M.showToast('Награда: +' + rewardText(reward).replace(/  /g, ' +'));
  }

  // ---------- Экран выбора героев ----------
  function pickMission() {
    const slot = S.getMissions().slots[pickIdx];
    if (!slot || slot.heroes || slot.rank !== pickRank) return null;
    return D.getMission(slot.rank);
  }

  // Почему герой не может занять требование si (null — может).
  function heroProblem(id, si, mission) {
    const hero = D.getHero(id);
    if (S.isHeroBusy(id)) return 'На миссии';
    const p = D.missionSlotProblem(hero, S.getHeroLevel(id), mission.slots[si]);
    if (p) return p;
    if (mission.distinctRoles) {
      for (let j = 0; j < chosen.length; j++) {
        if (j !== si && chosen[j] && D.getHero(chosen[j]).role === hero.role) return 'Класс уже выбран';
      }
    }
    return null;
  }

  // Требование, в которое попадёт следующий выбранный герой.
  function targetSlot() {
    if (chosen[chosenSlot] === null) return chosenSlot;
    const free = chosen.indexOf(null);
    return free === -1 ? chosenSlot : free;
  }

  function openPick(i) {
    const slot = S.getMissions().slots[i];
    if (!slot || slot.heroes) return;
    const mission = D.getMission(slot.rank);
    pickIdx = i;
    pickRank = slot.rank;
    chosen = mission.slots.map(function () { return null; });
    chosenSlot = 0;
    view = 'pick';
    renderPick();
    $('missions-screen').scrollTop = 0;
  }

  function backToList() {
    view = 'list';
    renderList();
  }

  function onPickHero(id) {
    const mission = pickMission();
    if (!mission) { backToList(); return; }

    const at = chosen.indexOf(id);
    if (at !== -1) {
      chosen[at] = null; // тап по выбранному герою убирает его
      chosenSlot = at;
      renderPick();
      return;
    }

    const free = chosen.indexOf(null);
    if (free === -1) {
      M.showToast('Все места заняты — нажми на героя, чтобы убрать');
      return;
    }
    const si = chosen[chosenSlot] === null ? chosenSlot : free;
    const why = heroProblem(id, si, mission);
    if (why) {
      M.showToast(D.getHero(id).name + ': ' + why);
      return;
    }
    chosen[si] = id;
    const next = chosen.indexOf(null);
    chosenSlot = next === -1 ? si : next;
    renderPick();
  }

  function requirementSlotEl(mission, si) {
    const id = chosen[si];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'msn-slot' + (id ? ' filled' : '') + (chosenSlot === si ? ' selected' : '');

    const box = document.createElement('div');
    box.className = 'squad-slot-thumb';
    if (id) {
      const hero = D.getHero(id);
      box.appendChild(A.createSprite(hero.sprites.battle || hero.sprites.list || hero.sprites.card, {
        alt: hero.name, icon: hero.icon, label: hero.id, mirror: !!hero.mirrorBattle
      }));
    } else {
      box.innerHTML = '<span class="squad-slot-plus">+</span>';
    }
    const cap = document.createElement('div');
    cap.className = 'msn-slot-req';
    cap.textContent = slotReqText(mission.slots[si]);

    b.appendChild(box);
    b.appendChild(cap);
    b.addEventListener('click', function () {
      chosenSlot = si;
      renderPick();
    });
    return b;
  }

  function heroChipEl(id, mission) {
    const hero = D.getHero(id);
    const level = S.getHeroLevel(id);
    const isChosen = chosen.indexOf(id) !== -1;
    const why = isChosen ? null : heroProblem(id, targetSlot(), mission);

    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'squad-hero msn-chip' + (isChosen ? ' chosen' : '') + (why ? ' disabled' : '');
    b.innerHTML =
      '<div class="squad-hero-thumb"></div>' +
      '<div class="squad-hero-name"></div>' +
      '<div class="squad-hero-lvl"></div>' +
      '<div class="msn-chip-note"></div>';
    b.querySelector('.squad-hero-thumb').appendChild(
      A.createSprite(hero.sprites.list || hero.sprites.card, { alt: hero.name, icon: hero.icon, label: hero.id })
    );
    b.querySelector('.squad-hero-name').textContent = hero.name;
    b.querySelector('.squad-hero-lvl').textContent =
      'Ур. ' + level + ' · ❤️ ' + D.getStatsAtLevel(hero, level).hp;

    const note = b.querySelector('.msn-chip-note');
    if (isChosen) note.textContent = 'Выбран';
    else if (why) note.textContent = why;
    else note.style.display = 'none';

    b.addEventListener('click', function () { onPickHero(id); });
    return b;
  }

  function renderPick() {
    const root = $('missions-screen');
    const mission = pickMission();
    if (!mission) {
      M.showToast('Список миссий обновился');
      backToList();
      return;
    }
    const ready = chosen.every(Boolean);

    root.innerHTML =
      '<div class="msn-top">' +
      '<button id="msn-back" class="btn-back" type="button">← Назад</button>' +
      '<div class="msn-title"></div>' +
      '</div>' +
      '<div class="msn-brief"></div>' +
      '<div class="squad-sub">Кого отправить</div>' +
      '<div id="msn-slots" class="msn-slots"></div>' +
      '<div class="squad-sub">Герои</div>' +
      '<div id="msn-heroes" class="msn-heroes"></div>' +
      '<button id="msn-send" class="btn-primary msn-send" type="button"' + (ready ? '' : ' disabled') + '>Отправить</button>';

    root.querySelector('.msn-title').textContent = pickRank + '-ранг · отправка';
    root.querySelector('.msn-brief').textContent =
      '⏱ ' + fmtDuration(mission.durationMin) + '   ' + rewardText(mission.reward) +
      '\nНужно: ' + reqText(mission);

    const slotsEl = $('msn-slots');
    mission.slots.forEach(function (_, si) { slotsEl.appendChild(requirementSlotEl(mission, si)); });

    const heroes = $('msn-heroes');
    S.getUnlockedHeroes().forEach(function (id) { heroes.appendChild(heroChipEl(id, mission)); });

    $('msn-back').addEventListener('click', backToList);
    $('msn-send').addEventListener('click', sendMission);
  }

  function sendMission() {
    const m = S.getMissions();
    const slot = m.slots[pickIdx];
    if (!slot || slot.heroes || slot.rank !== pickRank) {
      M.showToast('Список миссий обновился');
      backToList();
      return;
    }
    const mission = D.getMission(slot.rank);
    if (!chosen.every(Boolean)) {
      M.showToast('Выбери всех героев');
      return;
    }
    for (let si = 0; si < chosen.length; si++) {
      const why = heroProblem(chosen[si], si, mission);
      if (why) {
        M.showToast(D.getHero(chosen[si]).name + ': ' + why);
        renderPick();
        return;
      }
    }

    slot.heroes = chosen.slice();
    slot.endsAt = Date.now() + mission.durationMin * 60 * 1000;
    view = 'list'; // до setMissions, чтобы подписчик не принял экран выбора за устаревший
    S.setMissions(m);
    renderList();
    M.showToast('Отправлены на ' + fmtDuration(mission.durationMin));
  }

  // ---------- Открытие / закрытие ----------
  function openScreen() {
    if (view !== 'closed') return;
    checkAutoRefresh();
    view = 'list';
    const root = $('missions-screen');
    root.classList.add('open');
    root.setAttribute('aria-hidden', 'false');
    renderList();
    root.scrollTop = 0;
  }

  function closeScreen() {
    const root = $('missions-screen');
    view = 'closed';
    if (!root) return;
    root.classList.remove('open');
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
  }

  // ---------- Таймер ----------
  // Раз в секунду: плановое обновление списка, значок, обратные отсчёты.
  // Экран списка перерисовывается только когда миссия вернулась (меняется кнопка).
  function tick() {
    if (checkAutoRefresh()) {
      updateBadge();
      return;
    }
    updateBadge();
    if (view !== 'list') return;

    const root = $('missions-screen');
    const now = Date.now();
    let changed = false;

    root.querySelectorAll('[data-end]').forEach(function (el) {
      const left = Number(el.dataset.end) - now;
      if (left <= 0) changed = true;
      else el.textContent = fmtClock(left);
    });

    const leftEl = $('msn-refresh-left');
    if (leftEl) leftEl.textContent = fmtClock(S.getMissions().nextRefresh - now);

    if (changed) renderList();
  }

  function onState() {
    updateBadge();
    if (view === 'list') renderList();
    // Новое состояние без списка (например, после сброса прогресса) — создать список.
    if (S.getMissions().nextRefresh === 0) setTimeout(tick, 0);
  }

  function init() {
    $('btn-missions').addEventListener('click', openScreen);
    S.subscribe(onState);
    checkAutoRefresh();
    updateBadge();
    setInterval(tick, 1000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) tick();
    });
  }

  AB.Missions = { init, closeScreen };
})(window.AB = window.AB || {});
