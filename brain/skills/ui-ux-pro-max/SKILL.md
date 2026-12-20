# Social Imperialism — UI/UX Pro Max Design Intelligence Skill

**Skill Path:** `.agents/skills/si-ui-ux-pro-max/SKILL.md`  
**Scope:** All Web SaaS (`apps/web`), Desktop, and Mobile interfaces across Social Imperialism (`socialimperialism.com`).  
**Updated:** December 2026

## Core Design Quality Mandate
Every screen, modal, form, navigation element, KPI card, and chart in Social Imperialism must satisfy the 10-tier UI/UX Pro Max quality hierarchy:

1. **Accessibility (CRITICAL):** >= 4.5:1 dark-mode & light-mode text contrast, visible 2-3px `focus-visible` rings, Skip-to-Main keyboard link (`#main-content`), `aria-label` on all icon-only controls, `aria-hidden="true"` on decorative icons, full `@media (prefers-reduced-motion: reduce)` support, and `scroll-margin-top` so sticky headers never obscure keyboard focus.
2. **Touch & Interaction (CRITICAL):** `touch-action: manipulation` (no 300ms mobile delay), >= 44px mobile touch targets, `cursor: pointer`, clear `disabled` styling (`opacity: 0.45`, `cursor: not-allowed`), and non-shifting active press feedback.
3. **Performance (HIGH):** `aspect-ratio` / explicit dimensions to keep CLS < 0.1, `transform`/`opacity`-only animations, lazy loading below fold.
4. **Style & Vector Icon Discipline (HIGH):** Consistent dark cyber-editorial tokens (`--bg`, `--panel`, `--text`, `--muted`, `--accent`), crisp vector SVG icons (never raw emojis as structural UI controls), one clear primary CTA per view.
5. **Layout & Responsive (HIGH):** `min-height: 100dvh` (`dvh` mobile-safe viewport), zero horizontal scroll at 375px, zoom-enabled viewport metadata, adaptive mobile/tablet/desktop grids.
6. **Typography & Color (MEDIUM):** Minimum 16px input font-size on mobile (prevents iOS auto-zoom), `line-height: 1.5`, `text-wrap: balance` on headings, `font-variant-numeric: tabular-nums` on all metrics/prices/tables, `overflow-wrap: anywhere` on URLs/IDs, WCAG AA accessible muted text (`#98b2d6` / >= 5.5:1 on dark panels).
7. **Animation (MEDIUM):** Shared duration/easing tokens, meaningful state transitions, full reduced-motion compliance.
8. **Forms & Feedback (MEDIUM):** Visible labels, `role="alert"` / `aria-live="polite"` error & status regions, `autocomplete` & paste-friendly auth fields, retry actions on errors.
9. **Navigation Patterns (HIGH):** Consistent collapsible sidebar + breadcrumbs, clear `aria-current="page"`, Escape-key modal dismissal, visually separated Sign Out / destructive controls.
10. **Charts & Data (LOW):** Accessible Chart ↔ Table view toggle, `aria-sort` on sortable table columns, keyboard-accessible tooltips, locale-aware number/currency formatting.
