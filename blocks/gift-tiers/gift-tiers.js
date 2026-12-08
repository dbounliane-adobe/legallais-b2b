// Drop-in Tools
import { events } from '@dropins/tools/event-bus.js';
import { getConfigValue } from '@dropins/tools/lib/aem/configs.js';

import { rootLink, CUSTOMER_LOGIN_PATH } from '../../scripts/commerce.js';

// Initializers
import '../../scripts/initializers/cart.js';

/*
 * Gift tiers: progress of the shopper's cart toward the tiers of a gift operation
 * ("150 € HT achetés = une lampe offerte, 300 € = un coffret").
 *
 * Content model (one row per tier, any order):
 *   | <threshold> | <gift>  (text, may include an image) |
 * Optional setting row:
 *   | Montant | HT (default) | TTC | HT après remise |
 *
 * Thresholds must match the cart price rules configured in Adobe Commerce (one rule per tier,
 * action "free gift"): Commerce does not expose rule conditions, so the block can't read them.
 * The cart amount comes from the cart drop-in's `cart/data` event.
 */

const AMOUNT_KEYS = ['montant', 'amount', 'base'];

const normalize = (text) => (text || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/\s+/g, ' ')
  .trim();

/** "150", "150 €", "1 500,50" -> 150 / 1500.5 */
function parseAmount(text) {
  const cleaned = (text || '').replace(/[^\d,.]/g, '');
  if (!cleaned) return NaN;
  const decimal = cleaned.includes(',') && !/\.\d{1,2}$/.test(cleaned)
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned.replace(/,/g, '');
  return parseFloat(decimal);
}

function readBlock(block) {
  const tiers = [];
  let base = 'excludingTax';
  [...block.children].forEach((row) => {
    const [first, second] = row.children;
    if (!first || !second) return;
    const key = normalize(first.textContent);
    if (AMOUNT_KEYS.includes(key)) {
      const value = normalize(second.textContent);
      if (value.includes('ttc')) base = 'includingTax';
      else if (value.includes('remise') || value.includes('discount')) base = 'includingDiscountOnly';
      return;
    }
    const threshold = parseAmount(first.textContent);
    if (!(threshold > 0)) return;
    tiers.push({ threshold, gift: second, label: second.textContent.replace(/\s+/g, ' ').trim() });
  });
  tiers.sort((a, b) => a.threshold - b.threshold);
  return { tiers, base };
}

function formatPrice(value, currency) {
  const locale = document.documentElement.lang || 'fr';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
    }).format(value);
  } catch (e) {
    return `${value} ${currency}`;
  }
}

const giftText = (tier) => tier.label;

export default function decorate(block) {
  const { tiers, base } = readBlock(block);
  block.textContent = '';
  if (!tiers.length) {
    block.classList.add('gift-tiers--empty');
    return;
  }

  const suffix = base === 'includingTax' ? 'TTC' : 'HT';
  const max = tiers[tiers.length - 1].threshold;

  const message = document.createElement('p');
  message.className = 'gift-tiers-message';
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');

  const bar = document.createElement('div');
  bar.className = 'gift-tiers-bar';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(max));
  const fill = document.createElement('div');
  fill.className = 'gift-tiers-fill';
  bar.append(fill);

  const list = document.createElement('ol');
  list.className = 'gift-tiers-list';
  const items = tiers.map((tier) => {
    const position = Math.round((tier.threshold / max) * 1000) / 10;
    const marker = document.createElement('span');
    marker.className = 'gift-tiers-marker';
    marker.style.left = `${position}%`;
    bar.append(marker);

    const li = document.createElement('li');
    li.className = 'gift-tiers-tier';
    const amount = document.createElement('span');
    amount.className = 'gift-tiers-threshold';
    const gift = document.createElement('div');
    gift.className = 'gift-tiers-gift';
    gift.append(...tier.gift.childNodes);
    li.append(amount, gift);
    list.append(li);
    return {
      tier, li, amount, marker,
    };
  });

  // Guests don't see prices (scripts/price-visibility.js): invite them to log in instead
  const login = document.createElement('p');
  login.className = 'gift-tiers-login';
  const loginLink = document.createElement('a');
  loginLink.href = rootLink(CUSTOMER_LOGIN_PATH);
  loginLink.textContent = 'Connectez-vous';
  login.append(loginLink, ' pour suivre votre progression et profiter de l\'opération cadeau.');

  block.append(login, message, bar, list);

  const render = (cart) => {
    const price = cart?.subtotal?.[base] || cart?.subtotal?.excludingTax;
    const total = price?.value || 0;
    const currency = price?.currency || getConfigValue('analytics.base-currency-code') || 'EUR';
    const reached = tiers.filter((t) => total >= t.threshold);
    const next = tiers.find((t) => total < t.threshold);

    items.forEach(({
      tier, li, amount, marker,
    }) => {
      const done = total >= tier.threshold;
      li.classList.toggle('is-reached', done);
      li.classList.toggle('is-next', tier === next);
      marker.classList.toggle('is-reached', done);
      amount.textContent = `${formatPrice(tier.threshold, currency)} ${suffix}`;
    });

    fill.style.width = `${Math.min(100, (total / max) * 100)}%`;
    bar.setAttribute('aria-valuenow', String(Math.min(total, max)));
    bar.setAttribute('aria-valuetext', `${formatPrice(total, currency)} ${suffix}`);

    if (!next) {
      message.textContent = `Bravo ! Votre commande donne droit à : ${giftText(reached[reached.length - 1])}.`;
    } else {
      const missing = formatPrice(Math.ceil((next.threshold - total) * 100) / 100, currency);
      const prefix = reached.length
        ? `Palier atteint : ${giftText(reached[reached.length - 1])}. `
        : '';
      message.textContent = `${prefix}Plus que ${missing} ${suffix} pour recevoir : ${giftText(next)}.`;
    }
    block.classList.toggle('gift-tiers--complete', !next);
  };

  render(events.lastPayload('cart/data'));
  events.on('cart/data', render, { eager: true });
}
