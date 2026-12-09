# Header Block

## Overview

The Header block provides the main navigation and commerce functionality for the site. It includes responsive navigation with dropdown menus, authentication (sign in/sign out), wishlist access, mini cart with lazy loading, and product search with live results. The block handles both desktop and mobile layouts with hamburger menu support and manages various interactive panels.

## Integration

### Block Configuration

No block configuration is read via `readBlockConfig()`. The header uses metadata tags for fragment paths.

### URL Parameters

No URL parameters are directly read by the header block.

### Local Storage

No localStorage keys are used directly by this block. Authentication and cart state are managed through the event bus (`authenticated` event) and cookies (firstname cookie for display name).

### Events

#### Event Listeners

- `events.on('cart/data', callback)` - Updates cart item counter and preloads mini cart fragment when cart data changes (eager loading enabled)
- `events.on('authenticated', callback, { eager: true })` - Updates auth button state (icon vs "Hi, Name") immediately if auth state is already known, or when it resolves. Handled directly in `header.js`

#### Event Emitters

No events are directly emitted by this block. However, it triggers events indirectly through imported modules:
- Mini cart triggers `publishShoppingCartViewEvent()` when opened
- Search triggers product discovery events through the search dropin

### Metadata

The block reads the following metadata tags:

- `nav` - Path to navigation fragment (default: `/nav`)
- `wishlist` - Path to wishlist page (default: `/wishlist`)
- `mini-cart` - Path to mini cart fragment (default: `/mini-cart`)

## Behavior Patterns

### Page Context Detection

- **Desktop Mode**: Navigation with hover-triggered dropdowns, overlay background for open sections
- **Mobile Mode**: Hamburger menu with click-triggered navigation, full-screen overlay when menu is open
- **Checkout Pages**: Mini cart button is hidden on `/checkout` path

### Navigation Structure

The header creates three main sections from the nav fragment:
1. **Brand Section**: Logo and brand link
2. **Navigation Sections**: Main menu with dropdown support and submenu structure
3. **Tools Section**: Wishlist, mini cart, search, and authentication controls

### User Interaction Flows

#### Navigation
1. **Desktop**: Users hover over navigation items to reveal dropdowns with overlay background
2. **Mobile**: Users tap hamburger menu to open full navigation, tap categories to reveal submenus
3. **Keyboard Navigation**: Full keyboard support with Tab, Enter, Space, and Escape keys
4. **Focus Management**: Automatic focus handling and focus trap when dropdowns are open

#### Wishlist
1. Users click wishlist button to navigate to wishlist page
2. Button is always visible in the tools section

#### Mini Cart
1. **Lazy Loading**: Mini cart fragment loads on first interaction or when cart contains items
2. **Cart Counter**: Displays total quantity badge when items are in cart
3. **Panel Toggle**: Click cart button to open/close mini cart panel
4. **Auto-preload**: If cart data exists, mini cart fragment preloads automatically
5. **Analytics**: Publishes shopping cart view event when opened

#### Search
1. **Lazy Loading**: Search functionality loads on first click
2. **Live Search**: Shows results after typing 3 characters with 4 results displayed
3. **Product Links**: Each result links to product detail page
4. **View All**: Footer button links to full search results page
5. **Form Submit**: Enter key navigates to search results page
6. **Panel Close**: Click outside or Escape key closes search panel

#### Authentication
1. **Sign In Flow**:
   - Auth button DOM and initial state are set up in `header.js` at decoration time — no extra request
   - `renderAuth.js` is fetched lazily only on first panel open (unauthenticated users) or mobile Account link click
   - Desktop: SignIn dropin renders inside the panel on first open
   - Mobile: full AuthCombine modal (sign in / sign up / reset password) opens on Account link click
   - On successful login, page automatically reloads to ensure all components reflect the authenticated state
2. **Sign Out Flow**:
   - Authenticated users see account menu with logout button
   - Logout revokes token asynchronously, then either redirects to a specific page or reloads the current page
   - Special redirects on logout: checkout → cart, customer pages → login, order details → home
   - All other pages simply reload to reflect the logged-out state
3. **User Display**: Button reflects auth state via `events.on('authenticated', ..., { eager: true })` — shows "Hi, {firstname}" when authenticated, SVG icon otherwise. Authenticated users opening the panel incur no additional network request

#### Seller Assisted Buying Banner
1. **Display Conditions**: Banner appears when user is authenticated and `auth_dropin_admin_session` cookie is present
2. **Session Information**: Displays customer name (bold) and website name from store config
3. **Store Config Caching**: Fetches store config from sessionStorage if available, otherwise calls API and caches result
4. **Close Session**: Button revokes customer token and redirects to home page
5. **Event Handling**: Automatically removes banner when authentication state changes or admin session cookie is cleared
6. **Error Handling**: Gracefully handles JSON parse errors and API failures with console warnings

### State Management

#### Panel Loading States
- Panels use `data-loaded`, `data-loading`, and `data-pending-toggle` attributes
- Loading indicator shows via `aria-busy` attribute on buttons
- Pending toggles queue up during loading and execute after completion

#### Responsive Behavior
- Media query breakpoint at 900px switches between desktop and mobile modes
- Window resize resets navigation state and removes active classes
- Overlay visibility managed based on navigation state and viewport size

### Error Handling

- **Fragment Loading**: If nav fragment fails to load, block handles gracefully
- **Metadata Fallbacks**: Uses default paths when metadata is not specified
- **Panel Loading Errors**: Caught in withLoadingState wrapper, sets loading state to false
- **Image Rendering**: Delegates to AEM Assets image rendering with fallback support
- **Search Errors**: Handled by product discovery dropin container
- **Network Failures**: Authentication and cart operations handle network errors through dropins

## Files

- `header.js` - Main block logic, navigation setup, and tool integrations including auth button and panel skeleton
- `header.css` - Styles for navigation, panels, and responsive layouts
- `renderAuth.js` - Lazy auth module: exports `initSignIn` (desktop SignIn dropin) and `openAuthModal` (mobile AuthCombine modal). Only fetched on first user interaction with the auth button
- `renderSellerAssistedBuyingBanner.js` - Banner component for seller assisted buying sessions with session management


## Commerce categories in the navigation

Authors put a list item with the text **Commerce Categories** in a nav submenu (e.g. under
"Catalog"). The header replaces it at runtime with the Adobe Commerce category tree: the top
categories under the configured root (`plugins.picker.rootCategory` in the site config, default
`2`; a single store-root wrapper such as "Legallais - Pilote RFI (DEMO)" is skipped) and their
first-level subcategories, ordered by Commerce position. Empty categories are included.

- Links go to `/search?category=<urlPath>`; the `product-list-page` block lists that category
  when it has no authored `urlPath`, and shows the category name as page title.
- Data (`scripts/commerce-categories.js`): one Catalog Service `categoryTree` request for all
  levels, which honours the B2B company's catalog view (`AC-View-Id`, sent by the
  company-switcher initializer for logged-in company buyers): buyers only see their company's
  categories, guests the public catalog. The menu root's slug is resolved once per session from
  `plugins.picker.rootCategory` (`categories` query, structure only). Guests: tree cached 5
  minutes in `sessionStorage`; logged-in buyers: not cached, and the request waits for the
  company context so the catalog view headers are applied.
- If the request fails, the marker becomes a single "All Categories" link to `/search`.
- Drop-in gap: no product-discovery container renders a category tree, and the `categories`
  search facet hides empty categories (see `migration-work/dropin-mapping.md`).
- Store configuration: no category has "Include in Menu" set today, so the menu does not filter
  on the `show_in_menu` role.

### Catalog views and `AC-Scope-Locale`

With a catalog view, Catalog Service search also requires `AC-Scope-Locale`. Set the site config
key `commerce-catalog-view-locale` (e.g. `"fr-FR"`, the locale of the company catalog views in
Commerce) in `config.json`; `scripts/initializers/company-switcher.js` then sends it, **only**
with `AC-View-Id` (sent without a view, it empties `categoryTree` for guests).

### B2B shared catalogs (customer groups)

Commerce returns the same category tree to every customer group: shared catalogs only filter
products (checked 2026-12-09). For logged-in buyers the menu therefore also hides categories
without any product visible to their group (one aliased `productSearch` count request), and
category pages show "Cette catégorie n’est pas disponible pour votre compte." for them. A
category excluded from a shared catalog while its products stay visible through another
category can't be detected from the storefront (to be solved in Commerce: catalog views, or
Adobe support).
