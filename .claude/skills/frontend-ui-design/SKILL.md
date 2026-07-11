---
name: frontend-ui-design
description: Use when building or modifying UI in the TanStack Start app — new visual components, route layouts, dialogs, tables, forms, badges, KPI cards, or any styling that must match the ERP Mandalika Gold/Zinc design system.
---

# ERP Mandalika — Frontend UI Design System

Premium aesthetics (Gold + Deep Zinc), modular Shadcn components, high information density. Source of truth: `docs/UI_DESIGN_GUIDE.md` + live patterns in `app/src/features/**`.

## 1. Color Tokens

Use CSS variable tokens — **never hardcode hex** in components.

| Token / Class | Hex ref | Use for |
|---|---|---|
| `bg-primary` | `#D4AF37` Gold | CTA, active state |
| `bg-primary/10` | — | Soft highlight container |
| `bg-sidebar` | `#18181B` Zinc | Sidebar bg |
| `bg-background` | `#F8FAFC` | Main app bg |
| `text-foreground` | `#0F172A` | Headings + body |
| `text-muted-foreground` | `#334155` | Labels, secondary text |

**Semantic accents:**

| Action/status | Family | Example |
|---|---|---|
| Success/save | `emerald` | `bg-emerald-600 hover:bg-emerald-700` |
| Edit/info | `blue` | `text-blue-600 hover:bg-blue-50 border-blue-200` |
| Delete/overdue | `red` | `text-red-600 hover:bg-red-50 border-red-200` |
| Warning/pending | `amber` | `bg-amber-50 border-amber-200 text-amber-700` |
| Trash mode | `rose` | `bg-rose-50 hover:bg-rose-100 text-rose-600` |
| Neutral/draft | `slate` | `text-slate-500 bg-slate-50 border-slate-200` |

## 2. Typography

Fonts: `Poppins` (sans), `Geist Mono` (mono) — loaded via `@fontsource` in `__root.tsx`, mapped to `--font-sans`/`--font-mono` in `styles.css`.

| Use case | Class |
|---|---|
| Section heading | `text-2xl font-bold tracking-tight` |
| Dialog/form heading | `text-base font-bold text-slate-800` |
| Table cell main | `text-sm font-bold text-slate-800` |
| Form label (uppercase) | `uppercase text-[10px] font-extrabold text-muted-foreground` |
| KPI label | `text-[10px] font-black uppercase tracking-widest text-{color}-700` |
| Status badge | `text-[9px] font-black uppercase tracking-widest` |
| Table header | `text-[9px] uppercase` |
| Mono number | `font-mono font-bold text-sm` |

Heading gradient: `bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent`

## 3. Component Patterns

All primitives from `@/components/ui/*` (Shadcn). Forms **must** use `<Form methods={form}>` from `@/components/ui/form/main.tsx`.

**Status badge:**
```tsx
<span className={cn(
  "rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest",
  status === "PAID" && "bg-emerald-50 text-emerald-700 border-emerald-200",
  status === "OVERDUE" && "bg-red-50 text-red-700 border-red-200",
  status === "PENDING" && "bg-amber-50 text-amber-700 border-amber-200",
)}>{status}</span>
```

**Dialog header:** icon container `p-2.5 bg-{accent}/10 rounded-md`, title `text-base font-bold text-slate-800`.

**KPI card:** icon container `p-2 bg-{color}-100 rounded-md`, label `text-[10px] font-black uppercase tracking-widest text-{color}-700`, value `text-2xl font-bold`.

**Row action button:** `h-7 text-[10px] py-0 px-2 font-bold text-blue-600 hover:bg-blue-50 border-blue-200`

**Filter row container:** `flex flex-col md:flex-row gap-4 justify-between items-center bg-slate-50/50 p-4 rounded-md border border-slate-100`

## 4. Implementation Rules

1. **Tailwind only** — no `.module.css`, no `style={{...}}`
2. **Shadcn first** — check `@/components/ui/` before creating new components
3. **Token over hex** — `bg-primary`, `text-foreground`, `border-border`
4. **Density** — `text-sm` default, compact padding (`p-3`/`p-4`)
5. **Semantic accent consistent** — emerald=save, red=delete, blue=edit, amber=warning, rose=trash, slate=neutral
6. **Mono for numbers/codes** — currency, AP/AR, SKU; body text stays sans
7. **Full-width main content** — no `max-w-*` + `mx-auto` on page containers; `<main>` owns padding
8. **Mobile-first** — write base for mobile, add `sm:→md:→lg:→xl:` breakpoints up. Sidebar: desktop=`hidden lg:block`, mobile=Sheet drawer at `lg` breakpoint

## 5. Quick Reference — Common Class Mistakes

| What you want | Exact class |
|---|---|
| Form label uppercase | `uppercase text-[10px] font-extrabold text-muted-foreground` |
| Status pill | `rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest` |
| Icon container (dialog) | `p-2.5 bg-{accent}/10 rounded-md` |
| Gold heading gradient | `bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent` |
| Save button (emerald) | `rounded-md font-bold px-8 bg-emerald-600 hover:bg-emerald-700` |
| Card | `border border-border rounded-md` — no shadow |

## Cross-references

- `frontend-dev-flow` — component wiring, directory structure
- `frontend-query-hooks` — data layer
- `frontend-code-review` — review checklist
