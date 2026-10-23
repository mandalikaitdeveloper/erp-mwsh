# 0004 Brand per deployment

## Context

ERP has no built-in brand (`docs/product-context.md` → Product Identity). One repo serves
several deployments, for example Mandalika and Flamboyan. Each deployment has its own
installation and its own database, and shows one brand. Before this record, the web app
hard-coded "Mandalika" in the shell and "ERP SYSTEM" in every print header.

## Decision

- The web app reads the brand from build-time env vars: `VITE_BRAND_NAME` and
  `VITE_BRAND_INITIAL` (`apps/web/.env.example`).
- One module owns the brand: `apps/web/src/lib/brand.ts`. It trims the values, falls back to
  the neutral name `ERP`, and derives the initial from the name when the initial is empty.
- Every brand string comes from `brand`: the tab title, the page title default, the sidebar,
  the topbar, the login page, the dashboard subtitle, and the print headers.
- Print builders escape the brand name like every other interpolated value (FS03).
- No React context: the value is static per build, and print helpers run outside React.

```mermaid
flowchart LR
    env[".env<br/>VITE_BRAND_NAME<br/>VITE_BRAND_INITIAL"] -->|vite build| brand["src/lib/brand.ts<br/>resolveBrand → brand"]
    brand --> shell["Shell<br/>__root title, page-title,<br/>sidebar, topbar"]
    brand --> auth["Login page"]
    brand --> dash["Dashboard subtitle"]
    brand --> print["Print headers<br/>print-report.ts, PrintReport,<br/>po-print, candidates-print,<br/>forecast-print"]
```

## Consequences

- A brand change needs a new build and deploy of `apps/web`. No admin screen changes it.
- The brand is public client configuration (FS05). It holds no secret.
- Several brands in one database are out of scope. That is the open decision on organization
  or tenant isolation in `AGENTS.md`.
- The localStorage key `flamboyan.sidebar.collapsed` keeps its name. A rename would reset each
  user's sidebar state. It is not visible to users.

## Revisit when

- A brand must change without a rebuild: move the source of `brand` to an API read. Callers
  stay the same.
- The logo and the favicon join the brand (next plan).
- Print documents need company details (address, tax ID).
