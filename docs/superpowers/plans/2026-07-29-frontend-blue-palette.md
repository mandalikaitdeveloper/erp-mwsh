# Frontend Blue Palette Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate every frontend screen to the approved blue palette and Poppins-only typography while preserving semantic status colors and neutral print output.

**Architecture:** `apps/web/src/styles.css` owns all screen color values through semantic Tailwind tokens. Shared primitives consume those tokens, feature code uses semantic utilities rather than named Tailwind palettes, and an architecture test prevents regressions. Print renderers remain an explicit grayscale boundary.

**Tech Stack:** Bun, React 19, TanStack Start, Tailwind CSS 4, shadcn/Radix, Vitest.

---

### Task 1: Lock the palette contract

**Files:**
- Create: `apps/web/src/test/arch/palette.arch.test.ts`

- [ ] Assert the five approved colors, Poppins-only font roles, no Gold identity, and no named Tailwind palettes in screen UI.
- [ ] Run `bun run test src/test/arch/palette.arch.test.ts` and confirm it fails against the legacy theme.

### Task 2: Replace the global theme and shared primitives

**Files:**
- Modify: `apps/web/src/styles.css`
- Modify: `apps/web/src/app/__root.tsx`
- Modify: `apps/web/src/components/layout/*.tsx`
- Modify: `apps/web/src/components/ui/**/*.tsx`

- [ ] Map `#19293B`, `#253E51`, `#416E8B`, `#6F9FBC`, and `#CBDAE6` to semantic tokens.
- [ ] Map `font-mono` to Poppins and remove Geist Mono imports.
- [ ] Replace Gold and named-color variants with semantic token variants.

### Task 3: Migrate feature screens

**Files:**
- Modify: `apps/web/src/app/**/*.tsx`
- Modify: `apps/web/src/features/**/*.tsx`

- [ ] Replace neutral named colors with foreground, muted, card, and border tokens.
- [ ] Replace action/status families with success, warning, info, destructive, and primary tokens.
- [ ] Preserve `components/ui/print-report.tsx` and `lib/utils/print-report.ts` grayscale colors.

### Task 4: Update the UI design skill

**Files:**
- Modify: `.agents/skills/frontend-ui-design/SKILL.md`

- [ ] Replace Gold/Zinc guidance with the approved blue palette and Poppins-only rule.
- [ ] Remove stale source references, duplicate sections, literal sidebar colors, and contradictory token guidance.
- [ ] Verify retrieval scenarios produce semantic-token UI without legacy palette names.

### Task 5: Verify

- [ ] Run `bun run test src/test/arch/palette.arch.test.ts`.
- [ ] Run `bun run check`.
- [ ] Run `bun run test`.
- [ ] Run `bun run build`.
- [ ] Scan for legacy Gold, Geist Mono, named color utilities, and screen literals.
