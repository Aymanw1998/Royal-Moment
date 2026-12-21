# ROYAL MOMENT – UI design rules (owner's design update, 2026-12-21)

Binding for every page, now and in every later stage. Design only: no change to
APIs, MongoDB data, business logic or the logo.

## Style
Luxurious, modern, minimal, calm and professional; matches the gold logo.
No green. No visual clutter. No showy animation. No strong colours that hurt
reading. Comfortable spacing. One look on every page. Daily-work comfort first.

## Background
The owner's picture (`apps/system/src/images/background.jpg`, made by
`tools/make-background.js`) covers the whole screen behind everything: scaled
to fit, never repeated or stretched, never under the logo. Content sits on
white cards so the picture never hurts reading. The original logo is shown on
its own in the menu (and in the top bar on narrow screens).

## Palette (CSS variables in `styles/tokens.css`, set per user by `appearance/appearance.js`)
| Use | Value | Variable |
|---|---|---|
| Background | #FAF6EF | --color-background |
| Cards | #FFFFFF | --color-surface |
| Main text | #302820 | --color-text-primary |
| Secondary text | #756B60 | --color-text-secondary |
| Gold: main buttons, icons, fine frames | #D5B36D | --color-gold, --color-primary-500 |
| Dark gold: highlights | #96702F | --color-gold-dark |
| Borders | #E6D9C5 | --color-border |
| Hover | #F3E8D5 | --color-hover |

Never light gold for important text: text is dark; gold is for buttons, frames
and highlights. "Saved / active" is dark gold, not green; delete is a soft clear red.

## Type: Heebo everywhere (bundled, weights 400/500/600/700), line height 1.6
| Text | Size / weight | Variable |
|---|---|---|
| Main heading (h1) | 28 / 700 | --fs-h1 |
| Secondary heading (h2) | 22 / 600 | --fs-h2 |
| Card heading (h3) | 18 / 600 | --fs-h3 |
| Navigation | 16 / 500 | --fs-nav |
| Regular text | 16 / 400 | --fs-base |
| Tables | 15 / 400 | --fs-table |
| Buttons | 15 / 600 | --fs-button |
| Input fields | 16 / 400 | --fs-input |
| Prices and totals | 18 / 600 | --fs-price, class `price` |
| Secondary information | 14 / 400 | --fs-small, class `secondary-text` |

## Building blocks (one place each; components compose them)
- **Cards:** white, radius 12–16 (--radius-card 14), thin beige border, minimal shadow, padding 20–24 (--padding-card). Class `card`.
- **Buttons** (`index.css`: `btn`, `btn-primary`, `btn-secondary`, `btn-danger`, `btn-sm`; CSS modules use `composes: btn btn-primary from global`):
  - Main: soft gold, dark text, radius 10, gentle hover.
  - Secondary: white, fine gold frame, dark text.
  - Delete: soft clear red.
- **Tables:**
  - White, column headers in light cream, fine separators, comfortable row height, row highlight on hover.
  - Prices in ₪.
  - No heavy frames; RTL alignment.
  - On phones (≤700px) each row becomes a card with a label beside each value: no sideways scrolling.
- **Forms:** large fields, the label above each field, thin beige frames, white fields, gold frame on focus, clear error messages, even spacing.
- **Navigation:** white, the original logo, minimal gold icons, dark text, the current page in soft gold. Never a dark or green background.
- **Calendar (stage 3):** clear and easy to read, days separated, events laid out in order, right to left.
- **RTL and screens:** Hebrew, right to left, text aligned right. Works on computer, tablet and phone, with no unneeded sideways scrolling. Tables, forms and buttons fit small screens.

## Applies to
Home page, monthly calendar, order list, new/view/edit order, order history,
dish catalogue, table catalogue, confirm and delete dialogs, forms and order documents.
