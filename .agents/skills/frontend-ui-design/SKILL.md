---
name: frontend-ui-design
description: Use when building or modifying visual UI in ERP Flamboyan under apps/web/src/features or apps/web/src/app, including pages, dialogs, tables, forms, badges, KPI cards, shell layout, responsive styling, and print reports.
---

# ERP Flamboyan Frontend UI Design

Canonical visual language for the TanStack Start frontend. `apps/web/src/styles.css` is the only source of screen color values.

## Principles

- Operational blue visual identity with compact, information-dense layouts.
- Light-only UI. Do not add theme toggles, `.dark`, or `next-themes`.
- Mobile-first and full-width. Main page content must not use `max-w-* mx-auto`.
- Flat components with clear borders. Avoid decorative elevation.
- Use shadcn primitives from `@/components/ui` before creating custom primitives.

## Approved Palette

Never hardcode these values in components. Consume semantic utilities backed by `styles.css`.

| Source color | Semantic role |
| --- | --- |
| `#19293B` | Foreground and sidebar |
| `#253E51` | Strong emphasis |
| `#416E8B` | Primary action and information |
| `#6F9FBC` | Focus and active accent |
| `#CBDAE6` | Border, secondary, and subtle surface |

Use these screen tokens:

| Purpose | Utilities |
| --- | --- |
| Canvas/card | `bg-background`, `bg-card`, `text-card-foreground` |
| Text hierarchy | `text-foreground`, `text-muted-foreground` |
| Borders/inputs | `border-border`, `border-input`, `ring-ring` |
| Primary/action | `bg-primary`, `text-primary`, `text-primary-foreground` |
| Subtle surface | `bg-muted`, `bg-secondary`, `bg-accent` |
| Success | `bg-success`, `text-success`, `border-success/25`, `text-success-foreground` |
| Warning | `bg-warning`, `text-warning`, `border-warning/25`, `text-warning-foreground` |
| Information | `bg-info`, `text-info`, `border-info/25`, `text-info-foreground` |
| Danger | `bg-destructive`, `text-destructive`, `border-destructive/25`, `text-destructive-foreground` |

Rules:

1. No named Tailwind palettes such as `slate-*`, `blue-*`, `emerald-*`, `amber-*`, or `red-*` in screen UI.
2. No literal hex, RGB, or RGBA values in components.
3. Do not reintroduce `gold`, `gold-soft`, or Gold/Zinc identity names.
4. Status meaning takes priority over brand color. Success remains green, warning amber, and danger red through semantic tokens.
5. Print/PDF is the explicit exception: neutral grayscale is required for printer and grayscale legibility.

## Typography

Poppins is the only font family. Both `font-sans` and legacy `font-mono` call sites resolve to Poppins.

| Use | Classes |
| --- | --- |
| Page heading | `text-2xl font-bold tracking-tight` |
| Dialog heading | `text-base font-bold text-foreground` |
| Main table cell | `text-sm font-bold text-foreground` |
| Secondary text | `text-sm text-muted-foreground` |
| Form label | `text-[10px] font-extrabold uppercase text-muted-foreground` |
| KPI label | `text-[10px] font-black uppercase tracking-widest` |
| Status badge | `text-[9px] font-black uppercase tracking-widest` |
| Table header | `text-[9px] uppercase` |
| Code/number | `font-mono tabular-nums` |

`font-mono` means tabular Poppins, not a separate monospace typeface.

## Shape And Density

- Cards and panels: `rounded-md border border-border`, `p-4` to `p-6`.
- Inputs and buttons: shadcn default `rounded-md`; filters use `h-9 text-xs`.
- Icon buttons: `size-8 rounded-md`.
- Status pills: `rounded-full px-2 py-0.5`.
- Main content: `flex w-full flex-col gap-5` or `gap-6`.
- Shadows: use `shadow-card` or `shadow-elevated` only where hierarchy requires it. Never hardcode shadow colors.

## Canonical Components

### Sidebar

- Container: `bg-sidebar text-sidebar-foreground`.
- Idle item: `text-sidebar-foreground/65 hover:bg-sidebar-foreground/[0.04]`.
- Active item: `bg-sidebar-accent/15 text-sidebar-accent shadow-[inset_2px_0_0_var(--sidebar-accent)]`.
- Mobile: render the same sidebar inside shadcn `Sheet`; desktop starts at `lg`.

### Card And KPI

- Use shadcn `<Card>` with semantic border and surface tokens.
- KPI icon surface: `bg-primary/10 text-primary ring-primary/20` or a semantic status equivalent.
- KPI value: `text-2xl font-bold tabular-nums text-foreground`.
- KPI hint: `text-[10px] text-muted-foreground`.

### Data Table

- Use `<DataTable>` from `@/components/ui/table`.
- Every header and body cell must have row and column borders.
- Header: sticky `bg-muted`, `text-[9px] uppercase text-muted-foreground`.
- Main cell: `text-sm font-bold text-foreground`.
- Metadata: `text-[9px] text-muted-foreground`.
- Sortable columns use `<SortableHeader>`.

### Status Badge

```tsx
<span className={cn(
    "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
    status === "PAID" && "border-success/25 bg-success/10 text-success",
    status === "OVERDUE" && "border-destructive/25 bg-destructive/10 text-destructive",
    status === "PENDING" && "border-warning/25 bg-warning/10 text-warning",
    status === "DRAFT" && "border-border bg-muted text-muted-foreground",
)}>
    {status}
</span>
```

### Dialog And Form

```tsx
<DialogHeader className="flex flex-row items-center gap-3">
    <div className="rounded-md bg-primary/10 p-2.5">
        <Icon className="size-5 text-primary" />
    </div>
    <div>
        <DialogTitle className="text-base font-bold text-foreground">Tambah Data</DialogTitle>
        <p className="text-[11px] text-muted-foreground">Lengkapi informasi berikut</p>
    </div>
</DialogHeader>
```

- Forms must use `<Form methods={form}>` from `@/components/ui/form/main.tsx`.
- Labels use `text-[10px] font-extrabold uppercase text-muted-foreground`.
- Submit uses the default `<Button>` or a semantic `success` variant.
- Errors use `text-destructive` and `border-destructive`.

Canonical action classes:

- Primary CTA: `bg-primary text-primary-foreground hover:bg-primary/90`.
- Save: `bg-success text-success-foreground hover:bg-success/90`.
- Edit/info: `border border-info/25 text-info hover:bg-info/10`.
- Delete: `bg-destructive text-destructive-foreground hover:bg-destructive/90`.

### Filter Row

- Container: `flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between`.
- Search/select surfaces: `bg-card`.
- Left side contains search and filters; right side contains bulk actions and create action.
- Reset button appears only when filters are active.

## App Shell And Responsive Layout

- Shell: `flex h-screen w-full overflow-hidden bg-background`.
- Desktop sidebar: `hidden w-64 shrink-0 lg:block`.
- Mobile sidebar: shadcn `Sheet` with `SheetTitle` set to `sr-only`.
- Main: `flex-1 overflow-auto p-4 md:p-6`.
- Page root: `flex w-full flex-col gap-5`; never constrain it with `max-w-* mx-auto`.
- Start with mobile styles, then add `sm`, `md`, `lg`, and `xl` overrides.
- Hide nonessential topbar elements on small screens.

## Print And PDF Exception

Print output remains neutral grayscale and may use literal black, white, and slate values. This exception applies only to:

- `apps/web/src/components/ui/print-report.tsx`
- `apps/web/src/lib/utils/print-report.ts`
- `@media print` rules

Print tables require strong borders, repeating headers, A4 landscape layout, zebra rows, and a three-column signature block. Do not apply screen palette colors to print output.

## Implementation Checklist

- [ ] Poppins is used for all typography.
- [ ] Screen colors use semantic tokens only.
- [ ] No Gold/Zinc identity or named Tailwind palette classes.
- [ ] Shadcn primitives are reused.
- [ ] Tables have borders on every row and column.
- [ ] Layout is full-width and mobile-first.
- [ ] Components remain under 400 lines; use `component-refactoring` when needed.
- [ ] Print output remains neutral grayscale.
- [ ] Run `bun run test src/test/arch/palette.arch.test.ts` and `bun run check` from `apps/web`.

## Cross-References

- Data wiring and route structure: `frontend-dev-flow`.
- Query and mutation behavior: `frontend-query-hooks` and `frontend-service`.
- Complex component extraction: `component-refactoring`.
- Quality review: `frontend-code-review`.
