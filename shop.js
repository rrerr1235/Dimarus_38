// shop.js — вкладка «Магазин» («Древняя лавка»): список товаров-героев (D.SHOP_HEROES в data.js).
// Герой с locked: true, которого нет в награде уровня, забирается здесь (сейчас — Школьник бесплатно).
// Покупка: проверка ресурсов (S.spendResources), затем S.unlockHero. Купленный герой остаётся в
// списке с кнопкой «Получен». Вкладка закрыта до сундука на 5 уровне (см. main.js, D.FEATURES).
// Экспорт: window.AB.Shop = { init } (подключать после missions.js, перед cheats.js).

(function (AB) {
  'use strict';

  const D = AB.Data;
  const S = AB.State;
  const A = AB.Assets;
  const M = AB.Menu;

  const $ = function (id) { return document.getElementById(id); };

  function isFree(price) {
    return !price.gold && !price.exp;
  }

  function priceText(price) {
    if (isFree(price)) return 'Бесплатно';
    const parts = [];
    if (price.gold) parts.push('💵 ' + price.gold);
    if (price.exp) parts.push('⭐ ' + price.exp);
    return parts.join('  ');
  }

  function buy(item) {
    const hero = D.getHero(item.hero);
    if (!hero || S.isHeroUnlocked(hero.id)) return;
    const price = item.price || { gold: 0, exp: 0 };
    if (!S.spendResources(price.gold || 0, price.exp || 0)) {
      M.showToast('Не хватает ресурсов');
      return;
    }
    S.unlockHero(hero.id);
    M.showToast('Получен герой: ' + hero.name);
  }

  function itemEl(item) {
    const hero = D.getHero(item.hero);
    if (!hero) return null;
    const price = item.price || { gold: 0, exp: 0 };
    const owned = S.isHeroUnlocked(hero.id);
    const stats = D.getStatsAtLevel(hero, S.getHeroLevel(hero.id));
    const res = S.getResources();
    const lack = !owned && (res.gold < (price.gold || 0) || res.exp < (price.exp || 0));

    const d = document.createElement('div');
    d.className = 'shop-item' + (owned ? ' owned' : '');
    d.innerHTML =
      '<div class="shop-thumb"></div>' +
      '<div class="shop-info">' +
      '<div class="shop-name"></div>' +
      '<div class="shop-role"></div>' +
      '<div class="shop-stats"></div>' +
      '<div class="shop-price"></div>' +
      '</div>' +
      '<button class="btn-primary shop-buy" type="button"></button>';

    d.querySelector('.shop-thumb').appendChild(
      A.createSprite(hero.sprites.list || hero.sprites.card, { alt: hero.name, icon: hero.icon, label: hero.id })
    );
    d.querySelector('.shop-name').textContent = hero.name;
    d.querySelector('.shop-role').textContent = hero.role;
    d.querySelector('.shop-stats').textContent = '❤️ ' + stats.hp + '  ⚔️ ' + stats.atk + '  🛡️ ' + stats.def;

    const priceEl = d.querySelector('.shop-price');
    priceEl.textContent = priceText(price);
    priceEl.className = 'shop-price' + (isFree(price) ? ' free' : (lack ? ' lack' : ''));

    const b = d.querySelector('.shop-buy');
    b.textContent = owned ? 'Получен' : (isFree(price) ? 'Получить' : 'Купить');
    b.disabled = owned;
    b.addEventListener('click', function () { buy(item); });
    return d;
  }

  function render() {
    const list = $('shop-list');
    if (!list) return;
    list.innerHTML = '';
    (D.SHOP_HEROES || []).forEach(function (item) {
      const el = itemEl(item);
      if (el) list.appendChild(el);
    });
  }

  function init() {
    S.subscribe(render);
    render();
  }

  AB.Shop = { init };
})(window.AB = window.AB || {});
