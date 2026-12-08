# Spacestar design system

Direction: **a starship cockpit at night.** The look is dark and calm, with information laid out in cold cyan light and amber reserved for anything that wants your attention. It's built for a realistic space game, so the UI should feel like part of the ship rather than a website laid over it.

This direction comes from the existing in-game UI. It was not compared against reference sites, because the UXKIN library wasn't connected.

## Color

Dark only. Space is the background, so there is no light mode.

| Token | Value | Role |
|---|---|---|
| `--space` | `#03060c` | Page background: deep space |
| `--bg-solid` | `#0b1422` | Solid surfaces: sections, footers |
| `--bg` | `rgba(9,16,28,.78)` | Panels laid over 3D or imagery |
| `--bg-hi` | `rgba(22,38,62,.9)` | Hovered or selected surface |
| `--line` | `rgba(120,190,255,.18)` | Borders and dividers |
| `--line-hi` | `rgba(120,200,255,.5)` | Strong borders, focus outlines on dark |
| `--text` | `#e2ecf8` | Body text (16.9:1 on `--space`) |
| `--muted` | `#8397b0` | Secondary text and labels (6.4:1) |
| `--accent` | `#5cc8ff` | **Primary.** Links, active states, key data, progress |
| `--accent-2` | `#ffb347` | **Single accent.** Prices, rewards, alerts that need attention |
| `--action` | `#1f6fae` → `#2a83c6` | Primary button fill (white text 5.2:1) |
| `--ok` | `#5ee6a0` | Success, docking, "active" |
| `--danger` | `#ff5d6c` | Errors, hostiles, destructive actions |
| `--crystal` | `#7fe8ff` | Crystals (in-game currency) only |

Rarity colors are game data, not UI colors. Use them only on ship or part cards: Common `#b9c2ce`, Uncommon `#5fd38a`, Rare `#4fa3ff`, Epic `#b77bff`, Legendary `#ffc247`, Mythic `#ff4d6d`.

Rules:
- Cyan is for information and amber is for attention. Never use both as decoration on the same element.
- No gradients on text. The single exception is the wordmark, which gets a vertical white-to-cyan fill in the game's title screen.
- No purple-to-blue brand gradients.

## Typography

| Family | Use |
|---|---|
| **Orbitron** 600/700 | Display: wordmark, section headings, HUD labels. Always uppercase, tracked +0.06–0.16em |
| **Rajdhani** 500/600/700 | Everything else: body, buttons, UI |

Scale (rem at 16px):

| Step | Size / line height | Use |
|---|---|---|
| `display` | clamp(2.8rem, 7vw, 5.5rem) / 1.0 | Hero wordmark |
| `h2` | clamp(1.7rem, 3.4vw, 2.6rem) / 1.1 | Section headings |
| `h3` | 1.35rem / 1.2 | Card titles |
| `lead` | 1.3rem / 1.5 | Hero and section intros |
| `body` | 1.125rem / 1.6 | Paragraphs. Rajdhani runs small, so body is 18px |
| `small` | 0.95rem / 1.45 | Captions, notes |
| `label` | 0.75rem / 1.2, 700, uppercase, +0.16em | Kickers, tags, stat labels |

Measure: at most 62ch for paragraphs.

## Spacing

The base unit is 4px. Scale: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128.
- Section padding: 96px vertical on desktop, 64px on phones.
- Content width: 1160px max, with a 24px gutter (16px on phones).
- Gap between related items: 16–24px. Gap between groups: 48px.

## Shape and depth

- **Chamfered corners, not rounded.** Panels and cards cut the top-left and bottom-right corners: 10px for panels, 7px for buttons, 16px for large frames. Pills (fully rounded) are only used for tags.
- Each panel's top edge carries a short cyan "status light" bar, 34×2px with a glow.
- There are no drop shadows. Depth comes from glow (`0 0 12px` in the accent color) and blur behind panels laid over 3D. Use backdrop blur only on panels that sit over a live scene, not on every card.

## Components

- **Primary button**: `--action` fill, white text, uppercase Rajdhani 700, chamfered. Hover is lighter. Focus shows a 2px `--accent` outline with a 3px offset. Disabled is 40% opacity.
- **Secondary button**: transparent fill with a `--line-hi` border and `--text` text. Hover uses a `--bg-hi` fill.
- **Quiet link**: `--accent` text that gets an underline on hover and focus.
- **Card**: `--bg-solid` fill with a `--line` border, chamfered corners and the status-light bar. Ship and part cards use the rarity color for the bar.
- **Navigation**: a thin top bar with the wordmark on the left, anchor links and one primary button. It turns into a menu button below 760px.
- **Footer**: `--bg-solid` fill, muted text, a single row of links.
- **Inputs**: dark fill with a `--line` border. Focus turns the border `--accent` and adds a 2px glow.

## Imagery and icons

- Icons: the game's own inline SVG set (`src/icons.js`): 24px, 1.8px stroke, round caps. No emoji as icons.
- Imagery: real renders from the game (the starbase, ships and planet), captured from the live 3D scene. No stock art and no illustrations of things the game doesn't have.
- Motion: slow and physical (drift, parallax, warp streaks). Respect `prefers-reduced-motion`: no autoplaying motion, and the sound stays off until the player switches it on.
