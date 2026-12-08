// Product Discovery Dropins
import SearchResults from '@dropins/storefront-product-discovery/containers/SearchResults.js';
import { render as provider } from '@dropins/storefront-product-discovery/render.js';
import { search } from '@dropins/storefront-product-discovery/api.js';
// AEM
import { CS_FETCH_GRAPHQL, fetchPlaceholders, getProductLink } from '../../scripts/commerce.js';
import createProductTileSlots from '../../scripts/product-tiles.js';

// Initializers
import '../../scripts/initializers/search.js';
import '../../scripts/initializers/wishlist.js';

/*
 * Product carousel: products to highlight on a content page (e.g. a trade operation page).
 *
 * Content model (two columns, one setting per row, every row optional):
 *   | Produits | SKUs, one per line or comma-separated (Commerce Picker links work too) |
 *   | Règle    | one condition per line: "<attribute> = <value>[ | <value>]",               |
 *   |          | attribute code or label, e.g. "Métier cible - DEMO = Plombier"             |
 *   | Nombre   | maximum number of products (default 12)                                    |
 * Produits and Règle together: the picked products first, then the rule's products.
 * Each list is a product-discovery SearchResults in its own scope, with the same tiles as
 * the product list page (scripts/product-tiles.js).
 */

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 48;
const VISIBLE = { attribute: 'visibility', in: ['Catalog', 'Search', 'Catalog, Search'] };
const ATTRIBUTES_CACHE_KEY = 'product-carousel-attributes';
let instanceCount = 0;

const normalize = (text) => (text || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/\s+/g, ' ')
  .trim();

const SETTINGS = {
  products: ['produits', 'produit', 'products', 'product', 'skus', 'sku', 'selection'],
  rule: ['regle', 'regles', 'rule', 'rules', 'mise en avant'],
  limit: ['nombre', 'nombre max', 'max', 'limite', 'limit'],
};

/** Reads the two-column rows into { products, rule, limit } cells (authors may omit any). */
function readSettings(block) {
  const settings = {};
  [...block.children].forEach((row) => {
    const [keyCell, valueCell] = row.children;
    if (!keyCell || !valueCell) return;
    const key = normalize(keyCell.textContent);
    const name = Object.keys(SETTINGS).find((k) => SETTINGS[k].includes(key));
    if (name) settings[name] = valueCell;
  });
  return settings;
}

/** Text lines of a cell: its paragraphs / list items, or its text split on line breaks. */
function cellLines(cell) {
  const nodes = [...cell.querySelectorAll('p, li')].filter((n) => !n.querySelector('p, li'));
  const lines = nodes.length ? nodes.map((n) => n.textContent) : cell.textContent.split(/\n/);
  return lines.map((line) => line.trim()).filter(Boolean);
}

/** SKUs from product links (/products/<url-key>/<sku>) and from plain text. */
function parseSkus(cell) {
  if (!cell) return [];
  const skus = [];
  cell.querySelectorAll('a[href]').forEach((a) => {
    const match = new URL(a.href, window.location.href).pathname.match(/\/products\/[^/]+\/([^/]+)\/?$/);
    if (match) skus.push(decodeURIComponent(match[1]).toUpperCase());
  });
  const text = cell.cloneNode(true);
  text.querySelectorAll('a[href*="/products/"]').forEach((a) => a.remove());
  cellLines(text).forEach((line) => {
    line.split(/[\s,;]+/).filter((sku) => /^[\w.-]+$/.test(sku)).forEach((sku) => skus.push(sku));
  });
  return [...new Set(skus)];
}

/** Conditions "<attribute> = <value> | <value>" (":" also accepted). */
function parseRule(cell) {
  if (!cell) return [];
  return cellLines(cell).map((line) => {
    const match = line.match(/^(.+?)\s*[=:]\s*(.+)$/);
    if (!match) return null;
    const values = match[2].split(/\s*[|,]\s*/).map((v) => v.trim()).filter(Boolean);
    return values.length ? { attribute: match[1].trim(), values } : null;
  }).filter(Boolean);
}

/**
 * Gap (see migration-work/dropin-mapping.md): authors may write attribute labels.
 * Maps labels and codes to codes with one cached attributeMetadata request, only when needed.
 */
async function resolveAttributeCodes(conditions) {
  if (conditions.every(({ attribute }) => /^[a-z0-9_]+$/.test(attribute))) return conditions;
  let attributes;
  try {
    attributes = JSON.parse(sessionStorage.getItem(ATTRIBUTES_CACHE_KEY));
  } catch (e) {
    attributes = null;
  }
  if (!attributes) {
    const { data } = await CS_FETCH_GRAPHQL.fetchGraphQl(
      'query PRODUCT_CAROUSEL_ATTRIBUTES { attributeMetadata { filterableInSearch { attribute label } } }',
      { method: 'GET' },
    );
    attributes = data?.attributeMetadata?.filterableInSearch || [];
    try {
      sessionStorage.setItem(ATTRIBUTES_CACHE_KEY, JSON.stringify(attributes));
    } catch (e) {
      // storage unavailable: resolved again on the next page
    }
  }
  const byName = new Map();
  attributes.forEach(({ attribute, label }) => {
    byName.set(normalize(attribute), attribute);
    if (label) byName.set(normalize(label), attribute);
  });
  return conditions.map((condition) => ({
    ...condition,
    attribute: byName.get(normalize(condition.attribute)) || condition.attribute,
  }));
}

function scrollByTile(track, direction) {
  const tile = track.querySelector('.dropin-product-item-card');
  const step = tile ? tile.getBoundingClientRect().width + 16 : track.clientWidth * 0.8;
  track.scrollBy({ left: direction * step, behavior: 'smooth' });
}

function updateNav(track, nav, prev, next) {
  const max = track.scrollWidth - track.clientWidth - 1;
  nav.hidden = max <= 0; // everything visible: no arrows
  prev.disabled = track.scrollLeft <= 0;
  next.disabled = track.scrollLeft >= max;
}

export default async function decorate(block) {
  const settings = readSettings(block);
  const skus = parseSkus(settings.products);
  const conditions = parseRule(settings.rule);
  const requested = parseInt(settings.limit?.textContent, 10);
  const limit = Math.min(MAX_LIMIT, requested > 0 ? requested : DEFAULT_LIMIT);

  instanceCount += 1;
  const scope = `product-carousel-${instanceCount}`;

  block.textContent = '';
  const track = document.createElement('div');
  track.className = 'product-carousel-track';
  track.setAttribute('tabindex', '0');
  block.append(track);

  if (!skus.length && !conditions.length) {
    block.classList.add('product-carousel--empty');
    return;
  }

  const labels = await fetchPlaceholders();
  const lists = [];
  if (skus.length) {
    lists.push({
      scope: `${scope}-selection`,
      filter: [{ attribute: 'sku', in: skus.slice(0, limit) }, VISIBLE],
    });
  }
  if (conditions.length) {
    const resolved = await resolveAttributeCodes(conditions);
    lists.push({
      scope: `${scope}-rule`,
      filter: [...resolved.map(({ attribute, values }) => (values.length > 1
        ? { attribute, in: values }
        : { attribute, eq: values[0] })), VISIBLE],
      // picked products already shown first: hide them in the rule's list
      exclude: new Set(skus.map((sku) => sku.toUpperCase())),
    });
  }

  const results = await Promise.all(lists.map(async (list) => {
    const container = document.createElement('div');
    container.className = 'product-carousel-list';
    track.append(container);
    const result = await search({
      phrase: '',
      currentPage: 1,
      pageSize: limit,
      filter: list.filter,
    }, { scope: list.scope }).catch((e) => {
      console.error('Product carousel: search failed', e);
      return null;
    });
    await provider.render(SearchResults, {
      scope: list.scope,
      skeletonCount: Math.min(limit, 4),
      routeProduct: (product) => getProductLink(product.urlKey, product.sku),
      slots: createProductTileSlots({
        labels,
        onImage: list.exclude?.size
          ? ({ product }, anchor) => {
            if (list.exclude.has(product.sku.toUpperCase())) anchor.classList.add('product-carousel-duplicate');
          }
          : undefined,
      }),
    })(container);
    return result?.totalCount || 0;
  }));

  if (!results.some((count) => count > 0)) {
    block.classList.add('product-carousel--empty');
    return;
  }

  const nav = document.createElement('div');
  nav.className = 'product-carousel-nav';
  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'product-carousel-prev';
  prev.setAttribute('aria-label', labels.Global?.PreviousProducts || 'Produits précédents');
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'product-carousel-next';
  next.setAttribute('aria-label', labels.Global?.NextProducts || 'Produits suivants');
  nav.append(prev, next);
  block.append(nav);

  prev.addEventListener('click', () => scrollByTile(track, -1));
  next.addEventListener('click', () => scrollByTile(track, 1));
  const refresh = () => updateNav(track, nav, prev, next);
  track.addEventListener('scroll', refresh, { passive: true });
  window.addEventListener('resize', refresh, { passive: true });
  new ResizeObserver(refresh).observe(track);
  refresh();
}
