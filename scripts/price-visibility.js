/**
 * Price visibility for guests (display only).
 *
 * Non-logged-in visitors must not see prices. Adobe Commerce is configured to hide them
 * (category permissions), but Catalog Service still returns prices to the NOT LOGGED IN group
 * (checked 2026-12-08, support ticket pending). Until it does, the storefront hides prices and
 * add-to-cart for guests and shows "Prix pro : connectez-vous" instead.
 *
 * This is NOT access control: the prices remain readable in the public Catalog Service API.
 *
 * The <html> element carries `commerce-guest` or `commerce-authenticated`; styles.css hides the
 * drop-in price components and purchase buttons for guests. Blocks add the login prompt with
 * createLoginPrompt() and can react with onGuestChange().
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

/** "Prix pro : connectez-vous" link to the login page (shown to guests only, via CSS). */
export function createLoginPrompt() {
  const link = document.createElement('a');
  link.className = 'price-login-prompt';
  link.href = rootLink(CUSTOMER_LOGIN_PATH);
  link.textContent = 'Prix pro : connectez-vous';
  return link;
}
