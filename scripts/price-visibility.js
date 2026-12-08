/**
 * Price visibility for guests (display only).
 *
 * Legallais rule: non-logged-in visitors only see promotional prices. Products on promotion
 * (final price below the regular price in Commerce: special price or catalog price rule) keep
 * their price and add to cart for everyone; for the others, guests see
 * "Tarifs réservés aux professionnels" and a "Se connecter" button. Adobe Commerce is configured
 * to hide prices (category permissions), but Catalog Service still returns them to the NOT LOGGED
 * IN group (checked 2026-12-08, support ticket pending), so the storefront enforces the display.
 *
 * This is NOT access control: the prices remain readable in the public Catalog Service API.
 *
 * The <html> element carries `commerce-guest` or `commerce-authenticated`; styles.css hides the
 * drop-in price components and purchase buttons for guests, except on promo tiles (marked by
 * `.product-tile-promo-label`) and promo product pages (`.product-details--promo`). Blocks add
 * the notice and button with createProNotice() / createLoginButton().
 */
import { events } from '@dropins/tools/event-bus.js';
import { getCookie } from '@dropins/tools/lib.js';
import { rootLink, CUSTOMER_LOGIN_PATH } from './commerce.js';

const GUEST_CLASS = 'commerce-guest';
const AUTHENTICATED_CLASS = 'commerce-authenticated';
const listeners = new Set();
let initialized = false;

export const isGuest = () => document.documentElement.classList.contains(GUEST_CLASS);

function apply(guest) {
  const root = document.documentElement;
  const changed = root.classList.contains(GUEST_CLASS) !== guest || !initialized;
  root.classList.toggle(GUEST_CLASS, guest);
  root.classList.toggle(AUTHENTICATED_CLASS, !guest);
  if (changed) listeners.forEach((listener) => listener(guest));
}

/**
 * Sets the guest state from the auth cookie right away (no price flash), then follows the
 * drop-ins' `authenticated` event.
 */
export function initPriceVisibility() {
  if (initialized) return;
  apply(!getCookie('auth_dropin_user_token'));
  initialized = true;
  events.on('authenticated', (authenticated) => apply(!authenticated), { eager: true });
}

/** Calls `listener(isGuest)` now and on every change. */
export function onGuestChange(listener) {
  listeners.add(listener);
  listener(isGuest());
  return () => listeners.delete(listener);
}

const amountOf = (price) => price?.amount?.value ?? price?.amount ?? price?.minimumAmount;

/** Product-discovery product (tiles): promo when a final price is below its regular price. */
export function isPromoProduct(product) {
  const prices = product?.price
    ? [product.price]
    : [product?.priceRange?.minimum, product?.priceRange?.maximum];
  return prices.some((p) => p && amountOf(p.final) < amountOf(p.regular));
}

/** Product details (pdp/data payload): promo when the final price is below the regular one. */
export function isPromoPdpProduct(data) {
  const { regular, final } = data?.prices || {};
  if (!regular || !final) return false;
  const finalAmount = final.amount ?? final.minimumAmount;
  const regularAmount = regular.amount ?? regular.minimumAmount;
  return finalAmount < regularAmount
    || (final.maximumAmount != null && final.maximumAmount < regular.maximumAmount);
}

/** "Tarifs réservés aux professionnels" (shown to guests only, via CSS). */
export function createProNotice() {
  const notice = document.createElement('p');
  notice.className = 'pro-price-notice';
  notice.textContent = 'Tarifs réservés aux professionnels';
  return notice;
}

/** Yellow "Se connecter" button to the login page (shown to guests only, via CSS). */
export function createLoginButton() {
  const link = document.createElement('a');
  link.className = 'pro-login-button';
  link.href = rootLink(CUSTOMER_LOGIN_PATH);
  link.textContent = 'Se connecter';
  return link;
}
