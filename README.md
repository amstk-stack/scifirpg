# Sci-Fi RPG Character Sheet

A cyberpunk-themed D&D character sheet web application built with React. Originally converted from an Excel spreadsheet, it features a dark terminal aesthetic with neon green accents and scanline overlays.

## Features

- **Attribute System** — Core attributes with cross-attribute penalties (additive modifiers)
- **Derived Stats** — Endurance, Dodge, and Soak calculated automatically
- **Skill System** — Three general skill formula variants plus specialized skills derived from generals
- **Suit Class Progression** — Level thresholds at 5 / 10 / 15 / 25 / 40 / 65
- **XP Tracking** — Attributes below 10 add XP cost; above 10 subtract (matches original Excel logic)
- **Inventory & Currency** — Item value fields with currency selectors
- **Mod Attachment System** — Removable and permanent mods with inline destruction confirmation
- **Character Bio** — Biographical info section
- **Multi-User Support** — Landing page ("Personnel Database"), persistent storage, and a DM panel
- **DM Panel** — Custom skill categories and read-only character viewing
- **Mobile-Friendly** — Toggle for reorganized mobile layout

## Files

- `ScifiDND_Character_Sheet.jsx` — Latest version of the character sheet
- `ScifiDND_Character_Sheet_v1.jsx` — Previous version for reference

## Tech Stack

- React (with `React.memo`, `useRef`, `useState`)
- `window.storage` for persistent character data
- Cyberpunk terminal aesthetic (CSS-in-JS, inline styles)

## Usage

Drop the JSX into a React project or single-file React setup. The app manages its own state and storage — no backend required.
