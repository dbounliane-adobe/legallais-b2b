# Plan: Restyle the B2B storefront with the Legallais look and feel

## Goal
Give the existing Adobe Commerce B2B storefront the visual identity of **legallais.com**: colors, typography, spacing, buttons, header, footer, blocks and commerce drop-ins. All existing logic stays as it is: block JavaScript, drop-in integrations, commerce connections, page structure and content.

## Decisions
- **Design references:** the Legallais home page (https://www.legallais.com/), one representative product listing page (PLP) and one product detail page (PDP). I'll pick the PLP and PDP URLs from the live site's navigation.
- **Scope:** global design tokens, fonts, buttons, header and footer appearance, CSS for existing blocks, and the drop-in design tokens and overrides.
- **What stays the same:** all `.js` files, including the vendored core script. Commerce configuration, drop-in packages, page content and markup are also unchanged. No content is imported or regenerated.
- **Remote surfaces:** nothing is uploaded to Document Authoring, previewed or published. Every change is local. Committing or pushing happens only if you ask for it.

## Approach
1. **Capture the source design.** Open the three Legallais reference pages on desktop and mobile. Pull the computed styles for:
   - brand and neutral colors
   - font families, sizes and weights for headings and body text
   - link styles
   - button styles, including primary, secondary and hover/focus states
   - form fields
   - border radius and shadows
   - container widths and spacing
   - the look of the header and footer (logo area, nav bar, search, account/cart icons, footer columns, background colors)
2. **Map the tokens.** Map the Legallais values onto the template's existing tokens: the drop-in `--color-*`, `--type-*`, `--spacing-*` and `--shape-*` variables in the global stylesheet. Drop-ins and blocks then inherit the new look without any logic changes.
3. **Fonts.** Add the Legallais web fonts, or the closest freely licensed match if theirs are proprietary. Use them through the existing font-loading setup, with size-adjusted fallback fonts to avoid layout shift.
4. **Header and footer.** Restyle the existing header and footer blocks with CSS only, so they match Legallais at desktop and mobile breakpoints. The mega-menu, search, mini-cart, account and company-switcher behavior is kept as is.
5. **Blocks and drop-ins.** Change the CSS of the existing content and commerce blocks (hero, cards, columns, product list page, product details, cart, checkout, account and the other B2B blocks). Keep each block's styles inside that block. Override drop-in styles only where the tokens alone don't give a match.
6. **Check the result.** Compare the local preview with the Legallais reference pages for the home page, PLP, PDP, cart and an account page, on desktop and mobile. Fix any differences that stand out. Run the CSS and JS linters.

## Checklist
- [ ] Choose the reference PLP and PDP URLs on legallais.com
- [ ] Extract the design tokens (colors, typography, spacing, radius, shadows, buttons, form fields) from the home page, PLP and PDP on desktop and mobile
- [ ] Map the extracted values onto the global and drop-in design tokens in the global stylesheet
- [ ] Add the Legallais fonts, or close matches, with size-adjusted fallbacks
- [ ] Restyle the global elements: body, headings, links, buttons, inputs and section spacing
- [ ] Restyle the header with CSS only: logo, nav, search, cart and account, desktop and mobile
- [ ] Restyle the footer with CSS only: columns, links, background, bottom bar
- [ ] Update the CSS of the content blocks: hero, cards, columns and the others in use
- [ ] Update the commerce and B2B block styling: PLP, PDP, cart, checkout, account, quotes, requisition lists, quick order, and the others in use
- [ ] Confirm that no JavaScript, drop-in configuration or content files were changed
- [ ] Compare the preview with Legallais for the home page, PLP, PDP, cart and account on desktop and mobile, and fix the differences
- [ ] Run the CSS and JS lint and fix any problems
- [ ] Summarize the changes. All of them are local only: nothing is uploaded, previewed, published or pushed

## Notes
- I can only start this work once you switch to **Execute mode**.
- If Legallais uses proprietary fonts that can't be self-hosted, I'll pick the closest freely licensed match and tell you which one.
- Logo and brand image files are used only where the header or footer already has a place for them. No new content is created.
