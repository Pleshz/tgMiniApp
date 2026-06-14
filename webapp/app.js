"use strict";

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
const inTelegram = !!(tg && tg.platform && tg.platform !== "unknown");
const app = document.getElementById("app");

// Промокоды (код в ВЕРХНЕМ регистре): { "КОД": { percent: N } }
const PROMO_CODES = {
  START: { percent: 5 },
};

// Скидка от суммы заказа: сумма строго больше min → percent (источник для расчёта и подсказки)
const DISCOUNT_TIERS = [
  { min: 800, percent: 3 },
  { min: 1500, percent: 5 },
  { min: 5000, percent: 7 },
];

// Ссылка для связи (твой Telegram).
const CONTACT_URL = "https://t.me/pleshd";

let data = null;
const cart = new Map();      // id -> { id, price, label, disciplineFull }
let appliedPromo = null;     // { code, percent } или null
const stack = [];            // стек экранов (замыкания) для кнопки "Назад"

// --- утилиты ---------------------------------------------------------------

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function alertMsg(message) {
  if (inTelegram && tg.showAlert) tg.showAlert(message);
  else alert(message);
}

function openContact() {
  if (inTelegram && tg.openTelegramLink) tg.openTelegramLink(CONTACT_URL);
  else window.open(CONTACT_URL, "_blank");
}

// Склонение существительного: plural(3, "позиция", "позиции", "позиций")
function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

// Главная строка позиции: практика — по номеру, продукт — по имени
function itemMainLine(p) {
  return p.number ? `Практическая работа №${p.number}` : p.name || "";
}

// Полное название для корзины/заявки (с темой, если есть)
function itemLabel(p) {
  const main = itemMainLine(p);
  return main + (p.title ? ` — ${p.title}` : "");
}

function totals() {
  let subtotal = 0;
  cart.forEach((it) => (subtotal += it.price));
  const count = cart.size;
  // Скидка от суммы заказа (последний подходящий тир — самый выгодный)
  let discountPercent = 0;
  for (const tier of DISCOUNT_TIERS) {
    if (subtotal > tier.min) discountPercent = tier.percent;
  }
  const discount = Math.round((subtotal * discountPercent) / 100);
  const afterDiscount = subtotal - discount;
  const promoPercent = appliedPromo ? appliedPromo.percent : 0;
  const promoDisc = Math.round((afterDiscount * promoPercent) / 100);
  const total = afterDiscount - promoDisc;
  return { subtotal, count, discountPercent, discount, promoPercent, promoDisc, total };
}

// Ближайший ещё не достигнутый тир скидки (для подсказки), либо null
function nextDiscountTier(subtotal) {
  return DISCOUNT_TIERS.find((t) => subtotal <= t.min) || null;
}

// --- навигация -------------------------------------------------------------

function navigate(renderFn) {
  stack.push(renderFn);
  updateChrome();
  renderFn();
}

function goBack() {
  if (stack.length > 1) {
    stack.pop();
    updateChrome();
    stack[stack.length - 1]();
  } else if (tg) {
    tg.close();
  }
}

function updateChrome() {
  if (!tg) return;
  if (stack.length > 1) tg.BackButton.show();
  else tg.BackButton.hide();
}

function topBarHtml() {
  if (inTelegram || stack.length <= 1) return "";
  return `<button class="back" id="back-btn">← Назад</button>`;
}

function cartBarHtml() {
  if (cart.size === 0) return "";
  const { total } = totals();
  return `<button class="cartbar" id="cartbar">
    <span>🛒 Корзина · ${cart.size}</span>
    <span>${total} ₽</span>
  </button>`;
}

function setScreen(html, withCartBar) {
  app.innerHTML = topBarHtml() + html + (withCartBar ? cartBarHtml() : "");
  const back = document.getElementById("back-btn");
  if (back) back.onclick = goBack;
  const bar = document.getElementById("cartbar");
  if (bar) bar.onclick = () => navigate(renderCart);
}

// --- экраны ----------------------------------------------------------------

function renderDisciplines() {
  const items = data.disciplines
    .map((d) => {
      const n = d.practices.length;
      return `
      <button class="card" data-id="${d.id}">
        <div class="card__code">${escapeHtml(d.code)}</div>
        <div class="card__title">${escapeHtml(d.title)}</div>
        <div class="card__meta">${n} ${plural(n, "позиция", "позиции", "позиций")}</div>
      </button>`;
    })
    .join("");

  setScreen(
    `<header class="head"><h1>Дисциплины</h1></header>
     <div class="list">${items}</div>
     <div class="contact" id="contact-link">Есть вопросы? Пишите! 💬</div>`,
    true
  );

  app.querySelectorAll(".card").forEach((el) => {
    el.onclick = () => {
      const disc = data.disciplines.find((x) => x.id === el.dataset.id);
      navigate(() => renderPractices(disc));
    };
  });
  const contact = document.getElementById("contact-link");
  if (contact) contact.onclick = openContact;
}

function renderPractices(disc) {
  const items = disc.practices
    .map((p) => {
      const inCart = cart.has(p.id);
      return `
      <div class="card card--practice ${inCart ? "card--in" : ""}" data-id="${p.id}">
        <div class="card__main">
          <div class="card__title">${escapeHtml(itemMainLine(p))}</div>
          ${p.title ? `<div class="card__sub">${escapeHtml(p.title)}</div>` : ""}
          <div class="card__meta">${p.price} ₽</div>
        </div>
        <div class="card__add">${inCart ? "✓" : "+"}</div>
      </div>`;
    })
    .join("");

  setScreen(
    `<header class="head">
       <div class="head__code">${escapeHtml(disc.code)}</div>
       <h1>${escapeHtml(disc.title)}</h1>
     </header>
     <div class="list">${items}</div>`,
    true
  );

  app.querySelectorAll(".card").forEach((el) => {
    el.onclick = () => {
      const p = disc.practices.find((x) => x.id === el.dataset.id);
      toggleCart(disc, p);
      renderPractices(disc); // перерисовываем экран на месте
    };
  });
}

function renderCart() {
  if (cart.size === 0) {
    setScreen(
      `<header class="head"><h1>Корзина</h1></header>
       <p class="empty">Корзина пуста.<br>Добавь работы из каталога.</p>`,
      false
    );
    return;
  }

  const t = totals();
  const list = [...cart.values()]
    .map(
      (it) => `
      <div class="cart-item">
        <div class="cart-item__title">${escapeHtml(it.label)}</div>
        <div class="cart-item__right">
          <span class="cart-item__price">${it.price} ₽</span>
          <button class="cart-item__rm" data-id="${it.id}">✕</button>
        </div>
      </div>`
    )
    .join("");

  const discountLine = t.discountPercent
    ? `<div class="sum-row"><span>Скидка (${t.discountPercent}%)</span><span>−${t.discount} ₽</span></div>`
    : "";
  const promoLine =
    appliedPromo && t.promoDisc
      ? `<div class="sum-row"><span>Промокод ${escapeHtml(appliedPromo.code)} (${t.promoPercent}%)</span><span>−${t.promoDisc} ₽</span></div>`
      : "";

  const nt = nextDiscountTier(t.subtotal);
  let nudgeHtml = "";
  if (nt) {
    const needed = nt.min - t.subtotal + 1;
    const tail = t.discountPercent ? `скидка вырастет до ${nt.percent}%` : `появится скидка ${nt.percent}%`;
    nudgeHtml = `<div class="nudge">Добавьте ещё <b>${needed} ₽</b> — и ${tail}.</div>`;
  } else if (t.discountPercent) {
    nudgeHtml = `<div class="nudge">Действует максимальная скидка — ${t.discountPercent}%. 🎉</div>`;
  }
  const tierHint = `<p class="hint">Как считается скидка: ${DISCOUNT_TIERS.map(
    (d) => `более ${d.min} ₽ — ${d.percent}%`
  ).join(", ")}. Скидка считается от суммы заказа; промокод добавляет скидку поверх неё.</p>`;

  setScreen(
    `<header class="head"><h1>Корзина</h1></header>
     <div class="cart-list">${list}</div>

     <div class="promo">
       <input type="text" id="promo-input" placeholder="Промокод" value="" />
       <button type="button" id="promo-apply" class="btn-secondary">Применить</button>
     </div>
     <div id="promo-msg" class="promo-msg"></div>

     <div class="summary">
       <div class="sum-row"><span>Позиций</span><span>${t.count}</span></div>
       <div class="sum-row"><span>Сумма</span><span>${t.subtotal} ₽</span></div>
       ${discountLine}
       ${promoLine}
       <div class="sum-row sum-row--total"><span>Итого</span><span>${t.total} ₽</span></div>
     </div>

     ${nudgeHtml}

     <button type="button" id="checkout" class="btn-primary">Оформить заявку</button>

     ${tierHint}`,
    false
  );

  app.querySelectorAll(".cart-item__rm").forEach((b) => {
    b.onclick = () => {
      cart.delete(b.dataset.id);
      renderCart();
    };
  });
  document.getElementById("promo-apply").onclick = applyPromo;
  document.getElementById("checkout").onclick = submitOrder;
}

// --- действия --------------------------------------------------------------

function toggleCart(disc, p) {
  if (cart.has(p.id)) {
    cart.delete(p.id);
    return;
  }
  // Проверка несовместимых позиций (например, «Полная разработка» vs отдельные продукты)
  if (p.excludes) {
    const conflictId = p.excludes.find((id) => cart.has(id));
    if (conflictId) {
      const conflict = cart.get(conflictId);
      alertMsg(
        `Нельзя выбрать вместе с «${conflict.label}». ` +
          `Убери эту позицию из корзины, чтобы выбрать другой вариант.`
      );
      return;
    }
  }
  cart.set(p.id, {
    id: p.id,
    price: p.price,
    label: itemLabel(p),
    disciplineFull: `${disc.code} ${disc.title}`,
  });
}

function applyPromo() {
  const input = document.getElementById("promo-input");
  const msg = document.getElementById("promo-msg");
  const code = input.value.trim().toUpperCase();

  if (!code) {
    appliedPromo = null;
    renderCart();
    return;
  }
  const found = PROMO_CODES[code];
  if (found) {
    appliedPromo = { code, percent: found.percent };
    renderCart();
  } else {
    msg.textContent = "Промокод не найден 😕";
    msg.className = "promo-msg promo-msg--err";
  }
}

function submitOrder() {
  if (cart.size === 0) return;
  const t = totals();
  const order = {
    items: [...cart.values()].map((it) => ({
      discipline: it.disciplineFull,
      practice: it.label,
      price: it.price,
    })),
    count: t.count,
    subtotal: t.subtotal,
    discountPercent: t.discountPercent,
    promo: appliedPromo ? appliedPromo.code : null,
    total: t.total,
  };

  if (inTelegram) {
    tg.sendData(JSON.stringify(order)); // Telegram сам закроет Mini App
  } else {
    alert("Превью вне Telegram. Заявка:\n" + JSON.stringify(order, null, 2));
  }
}

// --- старт -----------------------------------------------------------------

function init() {
  if (tg) {
    tg.ready();
    tg.expand();
    tg.BackButton.onClick(goBack);
  }

  fetch("data.json")
    .then((r) => r.json())
    .then((d) => {
      data = d;
      navigate(renderDisciplines);
    })
    .catch(() => {
      app.innerHTML = '<p class="error">Не удалось загрузить каталог.</p>';
    });
}

init();
