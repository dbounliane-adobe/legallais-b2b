/**
 * Product tile slots shared by every product grid built on the product-discovery
 * SearchResults container (product list page, product carousel), so all grids get
 * the same tiles: linked image (AEM Assets aware), add to cart, wishlist toggle and,
 * when a loader is given, the requisition list selector.
 */
import { Button, Icon, provider as UI } from '@dropins/tools/components.js';
import { tryRenderAemAssetsImage } from '@dropins/tools/lib/aem/assets.js';
import * as cartApi from '@dropins/storefront-cart/api.js';
import { WishlistToggle } from '@dropins/storefront-wishlist/containers/WishlistToggle.js';
import { render as wishlistRender } from '@dropins/storefront-wishlist/render.js';
import { getProductLink } from './commerce.js';
import { createLoginPrompt } from './price-visibility.js';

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
 * Builds the ProductPrice, ProductImage and ProductActions slots of SearchResults.
 * @param {object} options
 * @param {object} options.labels placeholders (fetchPlaceholders())
 * @param {() => Promise<{ initializeRequisitionList: Function }>} [options.loadRequisitionList]
 *   lazy loader of the requisition list module; omitted = no requisition list button
 * @param {(ctx: object, anchor: HTMLAnchorElement) => void} [options.onImage]
 *   called with the slot context and the image link (e.g. to mark the tile)
 * @returns {{ ProductImage: Function, ProductActions: Function }}
 */
export default function createProductTileSlots({ labels, loadRequisitionList, onImage } = {}) {
  return {
    // Guests see "Prix pro : connectez-vous" instead of the price (native price kept, hidden by
    // CSS for guests only; see scripts/price-visibility.js)
    ProductPrice: (ctx) => {
      ctx.appendChild(createLoginPrompt());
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

      // replaceWith: the actions area is fully project-owned (add to cart, wishlist,
      // requisition list); the drop-in renders no default actions to keep.
      ctx.replaceWith(actionsWrapper);
    },
  };
}
