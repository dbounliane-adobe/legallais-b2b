/**
 * Commerce category tree for navigation, filtered by the shopper's catalog access.
 *
 * A B2B company's access is its catalog view: for an authenticated company buyer, the
 * company-switcher initializer sends `AC-View-Id` (+ access token) on every Catalog Service
 * request. `categoryTree` honours that view (only the view's categories come back), whereas
 * `categories(ids)` ignores it (checked 2026-12-09) — so the menu tree uses `categoryTree`.
 *
 * Requests:
 * - once per session: the menu root's slug (`categories(ids)`, structure only, view-agnostic,
 *   because the configured root `plugins.picker.rootCategory` is an id and `categoryTree` takes
 *   slugs);
 * - per page view: one `categoryTree` request for all menu levels. Guests: cached 5 min in
 *   sessionStorage. Logged-in buyers: not cached (the catalog view headers are applied
 *   asynchronously, so a cache key computed up front could mix two catalogs).
 *
 * Gap (see migration-work/dropin-mapping.md): no product-discovery container renders a category
 * tree, and the search `categories` facet hides empty categories.
 */
import { getCookie } from '@dropins/tools/lib.js';
import { getConfigValue } from '@dropins/tools/lib/aem/configs.js';
import { CS_FETCH_GRAPHQL, rootLink } from './commerce.js';

/** Page that lists a category's products when given `?category=<urlPath>`. */
export const CATEGORY_PAGE_PATH = '/search';
export const CATEGORY_URL_PARAM = 'category';

const TREE_CACHE_PREFIX = 'commerce-category-tree';
const ROOT_CACHE_PREFIX = 'commerce-category-root';
const CACHE_TTL_MS = 5 * 60 * 1000;
const ROOT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const ROOT_QUERY = `
  query CATEGORY_MENU_ROOT($ids: [String!]) {
    categories(ids: $ids, subtree: { startLevel: 1, depth: 3 }) {
      id
      urlPath
      parentId
      position
    }
  }
`;

const TREE_QUERY = `
  query CATEGORY_MENU_TREE($slugs: [String!], $depth: Int) {
    categoryTree(slugs: $slugs, depth: $depth) {
      slug
      name
      parentSlug
      childrenSlugs
    }
  }
`;

let treePromise;

const isLoggedIn = () => Boolean(getCookie('auth_dropin_user_token'));

function endpointBase() {
  const { endpoint } = CS_FETCH_GRAPHQL.getConfig();
  try {
    const url = new URL(endpoint);
    return `${url.origin}${url.pathname}`;
  } catch (e) {
    return String(endpoint);
  }
}

function readCache(key, ttl) {
  try {
    const cached = JSON.parse(sessionStorage.getItem(key));
    if (cached && Date.now() - cached.time < ttl) return cached.value;
  } catch (e) {
    // ignore unavailable or corrupted storage
  }
  return null;
}

function writeCache(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), value }));
  } catch (e) {
    // ignore quota / private mode errors
  }
}

async function query(gql, variables) {
  const { data, errors } = await CS_FETCH_GRAPHQL.fetchGraphQl(gql, { method: 'GET', variables });
  if (errors?.length) throw new Error(errors[0].message);
  return data;
}

/**
 * Finds where the menu starts below the configured root: skips an empty-slug root
 * (e.g. "Default Category") and a single store-root wrapper (e.g. "Legallais - Pilote RFI").
 * @returns {Promise<{ parentSlug?: string, topSlugs?: string[] }>}
 *   parentSlug: the menu lists its children; topSlugs: the menu lists these categories.
 */
async function resolveMenuRoot(rootId) {
  const key = `${ROOT_CACHE_PREFIX}:${rootId}:${endpointBase()}`;
  const cached = readCache(key, ROOT_CACHE_TTL_MS);
  if (cached) return cached;

  const data = await query(ROOT_QUERY, { ids: [rootId] });
  const categories = data?.categories || [];
  const childrenOf = (id) => categories
    .filter((c) => c.parentId === id)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

  let node = categories.find((c) => c.id === rootId);
  let result = { topSlugs: [] };
  while (node) {
    const kids = childrenOf(node.id);
    const wrapper = kids.length === 1 && (!node.urlPath || childrenOf(kids[0].id).length);
    if (wrapper) {
      [node] = kids;
    } else {
      result = node.urlPath
        ? { parentSlug: node.urlPath }
        : { topSlugs: kids.map((k) => k.urlPath).filter(Boolean) };
      break;
    }
  }
  writeCache(key, result);
  return result;
}

/** Orders slugs like `order` (Commerce position order) and keeps only returned categories. */
const pick = (order, bySlug) => (order || []).map((slug) => bySlug.get(slug)).filter(Boolean);

async function fetchTree(rootId) {
  const root = await resolveMenuRoot(rootId);
  const slugs = root.parentSlug ? [root.parentSlug] : root.topSlugs;
  if (!slugs.length) return [];

  const data = await query(TREE_QUERY, { slugs, depth: root.parentSlug ? 3 : 2 });
  const bySlug = new Map((data?.categoryTree || []).map((c) => [c.slug, c]));
  // the view may exclude the menu root itself: then the shopper has no category to browse
  const top = root.parentSlug ? pick(bySlug.get(root.parentSlug)?.childrenSlugs, bySlug)
    : pick(slugs, bySlug);

  return top.map((category) => ({
    id: category.slug,
    name: category.name,
    urlPath: category.slug,
    children: pick(category.childrenSlugs, bySlug)
      .map((child) => ({ id: child.slug, name: child.name, urlPath: child.slug })),
  }));
}

/** Guest cache key: Catalog Service headers (store, customer group) + endpoint. */
function guestCacheKey(rootId) {
  const { fetchGraphQlHeaders } = CS_FETCH_GRAPHQL.getConfig();
  const headers = Object.entries(fetchGraphQlHeaders || {})
    .map(([k, v]) => [k.toLowerCase(), v])
    .sort(([a], [b]) => a.localeCompare(b));
  return `${TREE_CACHE_PREFIX}:${rootId}:${endpointBase()}:${JSON.stringify(headers)}`;
}

// Same visibility as the category page's product search (product-list-page)
const LISTED_VISIBILITY = ['Search', 'Catalog, Search'];

/**
 * Number of products the shopper can see in each category (customer group / shared catalog
 * applied by Catalog Service), with ONE request: one aliased productSearch per category.
 * @param {string[]} slugs category url paths
 * @returns {Promise<Map<string, number>>}
 */
async function countVisibleProducts(slugs) {
  if (!slugs.length) return new Map();
  const params = slugs.map((_, i) => `$c${i}: String!`).join(', ');
  const fields = slugs.map((_, i) => `c${i}: productSearch(phrase: "", page_size: 1, filter: [`
    + `{ attribute: "categoryPath", eq: $c${i} }, `
    + `{ attribute: "visibility", in: ${JSON.stringify(LISTED_VISIBILITY)} }]) { total_count }`).join('\n');
  const variables = Object.fromEntries(slugs.map((slug, i) => [`c${i}`, slug]));
  const data = await query(`query CATEGORY_MENU_COUNTS(${params}) {\n${fields}\n}`, variables);
  return new Map(slugs.map((slug, i) => [slug, data?.[`c${i}`]?.total_count ?? 0]));
}

/**
 * Buyers: hide categories without any product visible to them. Commerce returns the same
 * category tree to every customer group (shared catalogs only filter products, checked
 * 2026-12-09), so a category whose products are all outside the buyer's shared catalog would
 * otherwise show. A category excluded from the shared catalog while its products stay visible
 * through another category can't be detected (Commerce limitation).
 */
async function withoutEmptyCategories(tree) {
  try {
    const slugs = tree.flatMap((c) => [c.urlPath, ...c.children.map((child) => child.urlPath)]);
    const counts = await countVisibleProducts(slugs);
    return tree
      .filter((c) => counts.get(c.urlPath) > 0)
      .map((c) => ({
        ...c,
        children: c.children.filter((child) => counts.get(child.urlPath) > 0),
      }));
  } catch (e) {
    console.warn('Category product counts failed, full menu kept:', e);
    return tree;
  }
}

async function loadTree(rootId) {
  if (!isLoggedIn()) {
    const key = guestCacheKey(rootId);
    const cached = readCache(key, CACHE_TTL_MS);
    if (cached) return cached;
    const tree = await fetchTree(rootId);
    writeCache(key, tree);
    return tree;
  }
  // Buyers: wait until the company's catalog view headers are applied (same initializer
  // the header loads for the company switcher), so the tree is the company's catalog.
  if (getConfigValue('commerce-companies-enabled') === true) {
    await import('./initializers/company-switcher.js');
  }
  return withoutEmptyCategories(await fetchTree(rootId));
}

/**
 * Returns the menu category tree for the current shopper (catalog-view aware).
 * @returns {Promise<Array<{id, name, urlPath, children: Array<{id, name, urlPath}>}>>}
 */
export function getCategoryTree() {
  if (!treePromise) {
    const rootId = String(getConfigValue('plugins.picker.rootCategory') || '2');
    treePromise = loadTree(rootId).catch((e) => {
      treePromise = undefined;
      throw e;
    });
  }
  return treePromise;
}

const ACCESS_QUERY = `
  query CATEGORY_ACCESS($slugs: [String!], $slug: String!) {
    categoryTree(slugs: $slugs, depth: 1) {
      slug
    }
    products: productSearch(phrase: "", page_size: 1, filter: [
      { attribute: "categoryPath", eq: $slug },
      { attribute: "visibility", in: ["Search", "Catalog, Search"] }
    ]) {
      total_count
    }
  }
`;

/**
 * Whether the shopper's catalog may list this category (logged-in buyers): the category is in
 * their catalog view (`categoryTree`, when the company has one) AND has at least one product
 * visible to their customer group (shared catalog). Any depth. Guests: always true.
 * On a failed check the page stays available (display rule, not access control).
 * @param {string} urlPath category url path, e.g. "legallais-pilote-rfi-demo/plomberie-promo"
 * @returns {Promise<boolean>}
 */
export async function isCategoryAccessible(urlPath) {
  if (!urlPath || !isLoggedIn()) return true;
  try {
    if (getConfigValue('commerce-companies-enabled') === true) {
      await import('./initializers/company-switcher.js');
    }
    const data = await query(ACCESS_QUERY, { slugs: [urlPath], slug: urlPath });
    const inCatalogView = (data?.categoryTree || []).some((c) => c.slug === urlPath);
    // same rule as the menu: no product visible to the buyer's group = not available
    return inCatalogView && (data?.products?.total_count ?? 0) > 0;
  } catch (e) {
    console.warn('Category access check failed, page kept available:', e);
    return true;
  }
}

/** Link to the generic category page for a category urlPath. */
export function getCategoryLink(urlPath) {
  const params = new URLSearchParams({ [CATEGORY_URL_PARAM]: urlPath });
  return `${rootLink(CATEGORY_PAGE_PATH)}?${params.toString()}`;
}

/** Finds a category (top level or subcategory) of the menu tree by urlPath. */
export async function findCategory(urlPath) {
  const tree = await getCategoryTree();
  return tree.flatMap((c) => [c, ...c.children]).find((c) => c.urlPath === urlPath) || null;
}
