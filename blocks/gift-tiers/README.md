# Gift Tiers

Shows the shopper's progress toward the tiers of a gift operation ("dès 500 € HT, une lampe
frontale offerte ; dès 1 000 € HT, un coffret d'embouts"): a message ("Plus que 180 € HT pour
recevoir : …"), a progress bar and the list of tiers (reached / next). It updates live with the
cart.

## Content model

One row per tier, in any order; an optional setting row.

| Gift Tiers | |
|---|---|
| 500 | Une lampe frontale LED offerte (text, an image may be added) |
| 1000 | Un coffret de 32 embouts offert |
| Montant | `HT` (default: cart subtotal excl. tax), `TTC`, or `HT après remise` |

Amounts are in the store currency, written as plain numbers (`500`, `1 000`, `1000,50`).

## Commerce setup (required)

The block only shows progress; the gift itself is granted by Adobe Commerce. Create one cart
price rule per tier (Marketing > Cart Price Rules): condition "Subtotal (Excl. Tax) equals or
greater than <threshold>" (plus the operation's products, customer groups and dates), action
"free gift" with the gift product. Keep the thresholds in the block identical to the rules:
Commerce does not expose rule conditions to the storefront, so the block can't read them.

When a rule applies, Commerce flags the cart (`has_available_free_gifts`); the cart drop-in's
`FreeGiftSelection` container lets the shopper choose the gift. It is not yet placed on the
cart page.

## Implementation

Reads the cart from the cart drop-in's `cart/data` event (`subtotal.excludingTax`,
`includingTax` or `includingDiscountOnly`). Drop-in gap: no cart container renders tier progress
(see `migration-work/dropin-mapping.md`).
