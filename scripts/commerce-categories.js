/**
 * Commerce category tree for navigation.
 *
 * Gap (see migration-work/dropin-mapping.md): no product-discovery container renders a
 * category tree, and the search `categories` facet hides empty categories. The tree is
 * loaded with ONE Catalog Service request for all levels and cached for a few minutes in
 * sessionStorage, keyed by the Catalog Service headers (store, catalog view, customer group).
 */
import { getConfigValue } from '@dropins/tools/lib/aem/configs.js';
import { CS_FETCH_GRAPHQL, rootLink } from './commerce.js';

/** Page that lists a category's products when given `?category=<urlPath>`. */
export const CATEGORY_PAGE_PATH = '/search';
export const CATEGORY_URL_PARAM = 'category';

const CACHE_PREFIX = 'commerce-category-tree';
const CACHE_TTL_MS = 5 * 60 * 1000;
// root (level 1), store root wrapper, top categories, their subcategories
const TREE_DEPTH = 3;

const CATEGORY_TREE_QUERY = `
  query CATEGORY_TREE($ids: [String!], $depth: Int!) {
    categories(ids: $ids, subtree: { startLevel: 1, depth: $depth }) {
      id
      name
      urlPath
      level
      parentId
      position
      roles
    }
  }
`;

let treePromise;

function cacheKey(rootId) {
  const { endpoint, fetchGraphQlHeaders } = CS_FETCH_GRAPHQL.getConfig();
  const headers = Object.entries(fetchGraphQlHeaders || {})
    .map(([k, v]) => [k.toLowerCase(), v])
    .sort(([a], [b]) => a.localeCompare(b));
  return `${CACHE_PREFIX}:${rootId}:${endpoint}:${JSON.stringify(headers)}`;
}

function readCache(key) {
  try {
    const cached = JSON.parse(sessionStorage.getItem(key));
    if (cached && Date.now() - cached.time < CACHE_TTL_MS) return cached.categories;
  } catch (e) {
    // ignore unavailable or corrupted storage
  }
  return null;
}

function writeCache(key, categories) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), categories }));
  } catch (e) {
    // ignore quota / private mode errors
  }
}

const isActive = (category) => !category.roles || category.roles.includes('active');
const byPosition = (a, b) => (a.position ?? 0) - (b.position ?? 0)
  || a.name.localeCompare(b.name);

/**
 * Builds the menu tree: top categories (children of the configured root, skipping a single
 * store-root wrapper such as "Legallais - Pilote RFI (DEMO)") with their subcategories.
 */
function buildTree(categories, rootId) {
  const nodes = new Map(categories.filter(isActive).map((c) => [c.id, { ...c, children: [] }]));
  nodes.forEach((node) => nodes.get(node.parentId)?.children.push(node));
  nodes.forEach((node) => node.children.sort(byPosition));

  let top = nodes.get(rootId)?.children || [];
  while (top.length === 1 && top[0].children.length) top = top[0].children;

  return top.map(({
    id, name, urlPath, children,
  }) => ({
    id,
    name,
    urlPath,
    children: children.map((child) => ({ id: child.id, name: child.name, urlPath: child.urlPath })),
  }));
}

async function fetchCategories(rootId) {
  const key = cacheKey(rootId);
  const cached = readCache(key);
  if (cached) return cached;

  const { data, errors } = await CS_FETCH_GRAPHQL.fetchGraphQl(CATEGORY_TREE_QUERY, {
    method: 'GET',
    variables: { ids: [rootId], depth: TREE_DEPTH },
  });
  if (errors?.length || !data?.categories) {
    throw new Error(errors?.[0]?.message || 'No categories returned');
  }
  writeCache(key, data.categories);
  return data.categories;
}

/**
 * Returns the menu category tree (cached, one request per session window).
 * @returns {Promise<Array<{id, name, urlPath, children: Array<{id, name, urlPath}>}>>}
 */
export function getCategoryTree() {
  if (!treePromise) {
    const rootId = String(getConfigValue('plugins.picker.rootCategory') || '2');
    treePromise = fetchCategories(rootId)
      .then((categories) => buildTree(categories, rootId))
      .catch((e) => {
        treePromise = undefined;
        throw e;
      });
  }
  return treePromise;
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
