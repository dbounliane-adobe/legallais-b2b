/**
 * Product tile slots shared by every product grid built on the product-discovery
 * SearchResults container (product list page, product carousel), so all grids get
 * the same tiles: linked image (AEM Assets aware), add to cart, wishlist toggle and,
 * when a loader is given, the requisition list selector.
 *
 * Legallais tile: PROMO ribbon, brand tag and "Réf" above the name, "Prix promo" on promo
 * products, "Tarifs réservés aux professionnels" + "Se connecter" for guests on the others,
 * and the stock status. Native drop-in nodes are kept (prependChild / appendChild).
 */
import { Button, Icon, provider as UI } from '@dropins/tools/components.js';
import { tryRenderAemAssetsImage } from '@dropins/tools/lib/aem/assets.js';
import * as cartApi from '@dropins/storefront-cart/api.js';
import { WishlistToggle } from '@dropins/storefront-wishlist/containers/WishlistToggle.js';
import { render as wishlistRender } from '@dropins/storefront-wishlist/render.js';
import { getProductLink } from './commerce.js';
import {
  createLoginButton,
  createProNotice,
  isPromoProduct,
} from './price-visibility.js';

// Commerce attributes used on the tile (first non-empty wins)
const BRAND_ATTRIBUTES = ['lg_demo_brand', 'brand', 'manufacturer'];
const REFERENCE_ATTRIBUTES = ['lg_demo_public_product_id', 'lg_demo_legallais_reference'];

function attributeValue(product, names) {
  const attributes = product.attributes || [];
  const found = names
    .map((name) => attributes.find((attr) => attr.name === name)?.value)
    .find((value) => (Array.isArray(value) ? value.length : value));
  return Array.isArray(found) ? found.join(', ') : found;
}

function createMeta(product) {
  const meta = document.createElement('div');
  meta.className = 'product-tile-meta';
  const brand = attributeValue(product, BRAND_ATTRIBUTES);
  if (brand) {
    const tag = document.createElement('span');
    tag.className = 'product-tile-brand';
    tag.textContent = brand;
    meta.append(tag);
  }
  const reference = document.createElement('span');
  reference.className = 'product-tile-reference';
  reference.textContent = `Réf ${attributeValue(product, REFERENCE_ATTRIBUTES) || product.sku}`;
  meta.append(reference);
  return meta;
}

function createStock(product) {
  const stock = document.createElement('p');
  stock.className = `product-tile-stock ${product.inStock ? 'is-in-stock' : 'is-out-of-stock'}`;
  stock.textContent = product.inStock ? 'En stock' : 'Indisponible';
  return stock;
}

const requiresPdpConfiguration = (product) => product.typename === 'ComplexProductView'
  || product.attributes?.some((attr) => attr.name === 'ac_giftcard');

function getAddToCartButton(product, labels) {
  const productName = product.name || product.sku;
  const addToCartLabel = `${labels.Global?.AddProductToCart} ${productName}`;
  const button = document.createElement('div');

  if (requiresPdpConfiguration(product)) {
    UI.render(Button, {
      'aria-label': addToCartLabel,
      children: labels.Global?.AddProductToCart,
      icon: Icon({ source: 'Cart' }),
      href: getProductLink(product.urlKey, product.sku),
      variant: 'primary',
    })(button);
    return button;
  }

  UI.render(Button, {
    'aria-label': addToCartLabel,
    children: labels.Global?.AddProductToCart,
    icon: Icon({ source: 'Cart' }),
    onClick: () => cartApi.addProductsToCart([{
      sku: product.sku,
      quantity: 1,
    }]),
    variant: 'primary',
    disabled: !product.inStock,
  })(button);
  return button;
}

/**
 * Builds the ProductName, ProductPrice, ProductImage and ProductActions slots of SearchResults.
 * @param {object} options
 * @param {object} options.labels placeholders (fetchPlaceholders())
 * @param {() => Promise<{ initializeRequisitionList: Function }>} [options.loadRequisitionList]
 *   lazy loader of the requisition list module; omitted = no requisition list button
 * @param {(ctx: object, anchor: HTMLAnchorElement) => void} [options.onImage]
 *   called with the slot context and the image link (e.g. to mark the tile)
 * @returns {{ ProductName: Function, ProductPrice: Function, ProductImage: Function,
 *   ProductActions: Function }}
 */
export default function createProductTileSlots({ labels, loadRequisitionList, onImage } = {}) {
  return {
    // Brand tag and reference above the product name
    ProductName: (ctx) => {
      ctx.prependChild(createMeta(ctx.product));
    },
    // Promo products: "Prix promo" (price visible to everyone). Others: the native price stays,
    // hidden by CSS for guests, who see "Tarifs réservés aux professionnels" instead.
    ProductPrice: (ctx) => {
      if (isPromoProduct(ctx.product)) {
        const label = document.createElement('span');
        label.className = 'product-tile-promo-label';
        label.textContent = 'Prix promo';
        ctx.prependChild(label);
      } else {
        ctx.appendChild(createProNotice());
      }
    },
    ProductImage: (ctx) => {
      const { product, defaultImageProps } = ctx;
      const anchorWrapper = document.createElement('a');
      anchorWrapper.href = getProductLink(product.urlKey, product.sku);
      anchorWrapper.setAttribute('aria-label', product.name || product.sku);
      if (onImage) onImage(ctx, anchorWrapper);

      tryRenderAemAssetsImage(ctx, {
        alias: product.sku,
        imageProps: defaultImageProps,
        wrapper: anchorWrapper,
        params: {
          width: defaultImageProps.width,
          height: defaultImageProps.height,
        },
      });

      // PROMO ribbon, added after the image render (which replaces the link's content)
      if (isPromoProduct(product)) {
        const ribbon = document.createElement('span');
        ribbon.className = 'product-tile-ribbon';
        ribbon.textContent = 'Promo';
        ctx.appendChild(ribbon);
      }
    },
    ProductActions: async (ctx) => {
      const actionsWrapper = document.createElement('div');
      actionsWrapper.className = 'product-discovery-product-actions';

      const addToCartBtn = getAddToCartButton(ctx.product, labels);
      addToCartBtn.className = 'product-discovery-product-actions__add-to-cart';

      const $wishlistToggle = document.createElement('div');
      $wishlistToggle.classList.add('product-discovery-product-actions__wishlist-toggle');
      wishlistRender.render(WishlistToggle, {
        product: ctx.product,
        variant: 'tertiary',
      })($wishlistToggle);

      actionsWrapper.appendChild(addToCartBtn);
      actionsWrapper.appendChild($wishlistToggle);

      if (loadRequisitionList) {
        try {
          const { initializeRequisitionList } = await loadRequisitionList();
          const $reqListContainer = await initializeRequisitionList({
            product: ctx.product,
            labels,
          });
          actionsWrapper.appendChild($reqListContainer);
        } catch (error) {
          console.warn('Requisition list module not available:', error);
        }
      }

      // Guests, non-promo products: "Se connecter" instead of add to cart (CSS)
      if (!isPromoProduct(ctx.product)) actionsWrapper.appendChild(createLoginButton());

      const footer = document.createElement('div');
      footer.className = 'product-tile-footer';
      footer.append(actionsWrapper, createStock(ctx.product));

      // replaceWith: the actions area is fully project-owned (add to cart, wishlist,
      // requisition list, login button, stock); the drop-in renders no default actions to keep.
      ctx.replaceWith(footer);
    },
  };
}
