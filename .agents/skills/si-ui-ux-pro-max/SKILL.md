---
name: si-ui-ux-pro-max
description: "Social Imperialism UI/UX Pro Max Design Intelligence for web, mobile, and desktop. Use when designing, building, reviewing, auditing, or polishing interfaces, including pages, components, design systems, accessibility, touch/interaction, responsive layout, typography, dark-mode contrast, charts, and Next.js/React UI implementation. Includes searchable local design intelligence (80 styles, 194 product palettes, 74 font pairings, 141 UX guidelines, 105 icon patterns, 20 motion presets, 25 chart types, 23 stacks)."
---

# Social Imperialism — UI/UX Pro Max Design Intelligence

Self-contained local UI/UX design intelligence for Social Imperialism (`socialimperialism.com`, Next.js Web SaaS, Desktop, and Mobile). Runs 100% locally with zero external repository connections.

## When to Apply
Apply this skill whenever designing, building, refactoring, or auditing:
- Pages, shells, navigation, modals, drawers, cards, forms, and tables
- Color contrast (especially dark cyber-editorial surfaces), typography, and spacing scales
- Accessibility (WCAG 2.2 AA/AAA focus, keyboard navigation, ARIA, screen reader semantics, reduced motion)
- Touch targets, pointer responsiveness, loading/empty/error feedback, and micro-interactions
- Data visualization, KPI cards, charts, and sortable tables

## Rule Categories by Priority (1 → 10)

| Priority | Category | Impact | Domain | Must-Have Checks | Anti-Patterns to Eliminate |
|----------|----------|--------|--------|------------------|----------------------------|
| 1 | Accessibility | CRITICAL | `ux` | Contrast >= 4.5:1 (normal text), visible 2-3px `focus-visible` rings, Skip-to-Main link, `aria-label` on icon-only controls, `aria-hidden="true"` on decorative icons, `prefers-reduced-motion` | Removing focus outlines, unlabeled icon buttons, low-contrast muted grays, sticky chrome obscuring focused controls |
| 2 | Touch & Interaction | CRITICAL | `ux` | `touch-action: manipulation`, >= 44px mobile touch targets, >= 8px gap, `cursor: pointer`, clear loading/disabled states, press feedback without layout shift | Hover-only primary actions, instant jarring 0ms state changes, layout-shifting hover transforms |
| 3 | Performance | HIGH | `ux` | Image dimensions / `aspect-ratio` (CLS < 0.1), lazy loading below fold, skeleton/progressive loading, transform/opacity-only animations | Animating width/height/top/left, layout thrashing |
| 4 | Style Selection | HIGH | `style`, `product` | Cohesive dark cyber-editorial design system, **SVG vector icons (no emoji as structural UI icons)**, consistent stroke width & icon sizing, single clear primary CTA per view | Raw emojis (`📊🎨🚀⚙️`) used as structural UI buttons/tabs, mixing flat & skeuomorphic styles, arbitrary hardcoded hex values |
| 5 | Layout & Responsive | HIGH | `ux` | Mobile-first breakpoints (375 / 768 / 1024 / 1440), `min-h-dvh` instead of `100vh`, zero horizontal scroll, `viewport` allows zoom, `scroll-margin-top` for sticky offsets | Horizontal overflow on 375px mobile, fixed pixel container widths, disabling pinch-zoom |
| 6 | Typography & Color | MEDIUM | `typography`, `color` | Readable 16px mobile inputs (no iOS zoom), `line-height: 1.5`, `text-wrap: balance` on headings, `font-variant-numeric: tabular-nums` on KPIs/prices/tables, `overflow-wrap: anywhere` on URLs/IDs | Sub-12px body text, gray-on-gray text < 4.5:1, raw hex instead of semantic tokens |
| 7 | Animation | MEDIUM | `ux`, `gsap` | Context-aware shared motion tokens, `prefers-reduced-motion: reduce` disables non-essential motion, exit faster than enter, interruptible & non-blocking | One timing copied everywhere, decorative motion ignoring reduced-motion |
| 8 | Forms & Feedback | MEDIUM | `ux` | Visible labels (not placeholder-only), `role="alert"` / `aria-live="polite"` status/error regions, clear recovery/retry paths, allow paste & password managers, `autocomplete` attributes | Placeholder-only inputs, blocking paste, disappearing errors, silent failures |
| 9 | Navigation Patterns | HIGH | `ux` | Consistent sidebar + breadcrumbs, visible active state (`aria-current="page"`), predictable Escape/close in modals, clear separation of destructive actions (Sign Out) | Overloaded headers, broken back behavior, unlabeled nav icons |
| 10 | Charts & Data | LOW | `chart` | Accessible table alternative (`Chart ↔ Table`), `aria-sort` on sortable columns, keyboard-reachable tooltips, locale-aware currency/number formatting, empty/error states | Relying on color alone, blank charts on empty/error states |

## Local Search CLI (Zero External Dependencies)

Run focused queries against the bundled datasets in `.agents/skills/si-ui-ux-pro-max/`:

```bash
python .agents/skills/si-ui-ux-pro-max/scripts/search.py "<query>" --domain <domain>
python .agents/skills/si-ui-ux-pro-max/scripts/search.py "saas analytics dark dashboard" --design-system --density 8 -p "Social Imperialism"
python .agents/skills/si-ui-ux-pro-max/scripts/search.py "<keyword>" --stack nextjs
```

## Bundled References
- Full 141-rule Quick Reference: `.agents/skills/si-ui-ux-pro-max/references/quick-reference.md`
- Professional UI & Pre-Delivery Checklist: `.agents/skills/si-ui-ux-pro-max/references/pro-rules.md`
- Searchable CSV Datasets: `.agents/skills/si-ui-ux-pro-max/data/`
