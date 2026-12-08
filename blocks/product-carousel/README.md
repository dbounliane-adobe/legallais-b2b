# Product Carousel

Horizontal carousel of Commerce products to highlight on a content page (e.g. a trade
operation page such as `/plomberie`). Tiles are the same as on the product list page
(image, price, add to cart, wishlist).

## Content model

Two columns, one setting per row. Every row is optional; keys are case- and accent-insensitive.

| Product Carousel | |
|---|---|
| Produits | SKUs, one per line or comma-separated. Product links (`/products/<url-key>/<sku>`) from the Commerce Picker also work. |
| Règle | One condition per line: `<attribute> = <value>`; several values with `|` (any of them). The attribute can be its code (`lg_demo_trade`) or its label in Commerce (`Métier cible - DEMO`). All lines must match. |
| Nombre | Maximum number of products (default 12, max 48). |

- **Produits only**: the picked products.
- **Règle only**: the products matching the rule (e.g. `Métier cible - DEMO = Plombier`,
  `Opérations commerciales = Hiver`).
- **Both**: the picked products first, then the rule's products (products already picked are
  not repeated).
- No product found: the block hides itself.

Only products visible in the catalog (visibility Catalog and/or Search) for the visitor's
store view and customer group are shown.

## Implementation

Each list is a product-discovery `SearchResults` container rendered in its own scope
(`product-carousel-<n>-selection` / `-rule`), so it never interferes with a product list page
on the same page. Tile slots come from `scripts/product-tiles.js`, shared with
`product-list-page`.

Drop-in gap: attribute labels in rules are mapped to codes with one `attributeMetadata`
request (cached in sessionStorage), only when a rule uses a label. See
`migration-work/dropin-mapping.md`.
