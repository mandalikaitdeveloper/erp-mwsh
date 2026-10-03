---
name: frontend-testing
description: Use when membuat, memperbaiki, atau mereview test frontend dengan Vitest untuk schema, service, query, hook, utility, atau perilaku UI yang berisiko. React Testing Library/jsdom tersedia untuk component test bila memang diperlukan. Termasuk pertanyaan soal environment test (mode test, .env.test, VITE_* / import.meta.env di dalam test).
---

# Frontend Testing Skill

This skill enables the generation of high-quality frontend tests using Vitest and React Testing Library (RTL).

## When to Apply This Skill

Apply this skill when the user asks to:
- **Write tests** for a component, hook, or utility.
- **Review existing tests** for completeness or bug detection.
- Improve **test coverage**.
- Use **Vitest** or **React Testing Library** patterns.

## Quick Reference

### Tech Stack

| Tool | Purpose |
|------|---------|
| Vitest | Test runner (Vitest + RTL + jsdom) |
| React Testing Library | Component and Hook testing |
| jsdom | Test environment |
| TypeScript | Type safety |

> Stack: TanStack Start (TanStack Router file-based + TanStack Query + Vite + Bun). Test stack stays Vitest + RTL + jsdom. Alias `@/*` → `./src/*`; feature code lives in `src/features/[module]/`.

### Key Commands

```bash
# Run all tests (from apps/web/ directory) — underlying script is `vitest run`
bun run test

# Separate mandatory CI suites; gate also retains conventions/arch/typecheck
bun run test:logic
bun run test:ui

# Run a specific file
bunx vitest run path/to/file.test.tsx
```

### Test environment file (`apps/web/.env.test`)

**`vitest run` selalu berjalan di `mode: 'test'`, jadi Vite otomatis memuat
`apps/web/.env.test` (override `.env`) bila file itu ada. Tidak perlu flag,
tidak perlu `dotenv`, tidak perlu prefix `NODE_ENV=test`.** Di dalam test,
`import.meta.env.MODE` dan `process.env.NODE_ENV` keduanya bernilai `test`.

Aturan yang berbeda dari backend — jangan disamakan:

| Hal | Perilaku |
|---|---|
| Nama file | `.env.test` saja. `.env.testing` **tidak** di-resolve oleh Vite (mode-nya `test`). Jangan dibuat. |
| Var ber-prefix `VITE_` | masuk ke `import.meta.env` di dalam test |
| Var tanpa prefix (mis. `API_URL`) | **tidak** masuk `process.env` di test — Vite hanya mengekspos `VITE_*` kecuali `envPrefix` diubah |
| Status di repo | `apps/web/.env.test` belum ada (hanya `.env.example`). Default-nya semua `import.meta.env.VITE_*` = `undefined` saat test. |
| Git | `.env.test` di-gitignore (`**/.env.*`). Kalau menambah var wajib, tambahkan barisnya ke `.env.example` sebagai template. |

Konsekuensi praktis: **jangan bikin test yang bergantung pada nilai env nyata.**
Kalau kode yang diuji membaca `import.meta.env.VITE_*`, stub di level test
(`vi.stubEnv('VITE_API_URL', '...')` + `vi.unstubAllEnvs()` di `afterEach`)
alih-alih mengandalkan `.env.test` terisi — test harus lulus di clone bersih dan
di CI (`frontend-ui` / SOP gate) yang tidak punya `.env.test` sama sekali.
Buat `apps/web/.env.test` hanya kalau memang butuh override lokal yang
konsisten; tetap jangan taruh secret di sana (semua `VITE_*` ikut ke bundle).

### File Naming & Placement

- **Test files**: `[filename].test.tsx` or `[filename].test.ts`.
- **Placement**: `apps/web/src/test/` is a global tree that mirrors `apps/web/src/features/` — a file at `features/inventory/rm/rm.service.ts` gets its test at `src/test/inventory/rm/rm.service.test.ts`. This is the canonical path for service, schema, hooks, and data-layer tests. Component UI tests for stock-related features (adjust-dialog, index, table columns) may be co-located in `__tests__/` sibling directories under `features/inventory/{fg,rm}/stock/components/` to stay close to the component source — this is the only exception to the global-tree rule (8 colocated files; everything else lives in `src/test/`). Shared test utilities live alongside the tests that consume them, inside this same tree (e.g. `src/test/arch/` for architecture tests).

## Test Structure Template

```typescript
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MyComponent } from '@/features/forecasts/components/my-component'

// ✅ Mock external dependencies (TanStack Router, API Services)
const navigate = vi.fn()
vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>()
  return {
    ...actual,
    useNavigate: () => navigate,
    useParams: () => ({ id: 'test-id' }),
    useSearch: () => ({}),
  }
})

// ℹ️ Components/hooks that use TanStack Query must render inside a
// QueryClientProvider (test client with retry:false). See references/mocking.md.

describe('MyComponent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should render correctly with props', () => {
    render(<MyComponent title="Test Title" />)
    expect(screen.getByText('Test Title')).toBeInTheDocument()
  })

  it('should handle user interactions', async () => {
    const handleClick = vi.fn()
    render(<MyComponent onClick={handleClick} />)
    
    fireEvent.click(screen.getByRole('button'))
    expect(handleClick).toHaveBeenCalledTimes(1)
  })
})
```

## Testing Workflow

Follow `docs/conventions/testing-policy.md`. CI runs logic via SOP Gate and
existing component tests via the mandatory `frontend-ui` job. The root tooling
partition test proves exhaustive, disjoint coverage, including colocated stock
tests and JSX hook tests. Component TDD being risk-based never permits deleting
existing tests or skipping the UI job.

1. **Analyze**: Identify the inputs (props, context) and outputs (rendered text, called functions) of the component.
2. **Setup**: Mock external services and providers (e.g., TanStack Query providers if testing a component that uses hooks).
3. **Execute**: Use the AAA pattern (Arrange, Act, Assert).
4. **Verify**: Ensure the test passes and covers edge cases (loading, error, empty states).

## TDD scope and test priority

TDD untuk feature/bugfix frontend tidak otomatis mewajibkan test component
UI/UX. Prioritaskan regression test pada kontrak dan perilaku data-layer:

1. shared schema/DTO parsing and validation;
2. service request/response mapping and error handling;
3. query options, cache keys, loader prefetch, and mutation hooks;
4. pure utilities and state transitions.

Component/UI tests dengan RTL bersifat **risk-based**, bukan checklist wajib.
Tambahkan hanya bila bug atau requirement menyangkut perilaku yang terlihat dan
interaktif (misalnya permission gate, submit/error state, keyboard/accessibility,
atau conditional rendering yang kritis). Jangan membuat snapshot atau test
visual sekadar untuk menaikkan coverage; styling/layout pixel-perfect ditangani
oleh review UI dan manual/browser verification.

Untuk perubahan yang hanya menyentuh presentasi tanpa perubahan perilaku,
TDD cukup berupa test pada layer data/logic yang terdampak (atau tidak perlu
menambah test bila tidak ada kontrak yang bisa diregresikan). Catat alasan bila
component test sengaja tidak ditambahkan.

## Browser verification (authenticated modules)

Vitest cannot produce the visual/browser evidence that UI work under
`docs/conventions/frontend-sop-design-rules.md` requires, and it cannot exercise
the real auth guard. For that, drive a real browser with the **`webapp-testing`**
skill (Playwright mechanics) plus this skill's ERP-specific login helper:

- `references/browser-verification.md` — prerequisites, the two-server setup,
  why the app must be driven on `:3001` (SameSite=Strict refresh cookie behind
  the Vite proxy), reaching a module route, and reading `requirePermission`
  redirects correctly.
- `assets/browser-session.py` — `login()` context manager + `shot()` helper.
  Credentials come from `E2E_EMAIL` / `E2E_PASSWORD`; the helper ships none.

This is evidence-gathering, not a test suite. `bun run test:logic` and
`bun run test:ui` stay mandatory; browser runs hit the **dev** database, so
treat any write as destructive and confirm scope first.

### Ask-before-browser gate (required)

Never invoke the `webapp-testing` skill, open a browser, or start/restart the
dev servers automatically while doing frontend testing. First ask exactly:

`Perlu menjalankan verifikasi browser (webapp-testing) untuk scope ini? (yes/no)`

Run browser verification only after an explicit `yes` (a user request that
already explicitly asks for browser/E2E verification counts as that yes). If the
answer is `no`, missing, or ambiguous, skip browser verification and record
`Browser verification: skipped — not requested` in the verification report.
The mandatory Vitest suites (`bun run test:logic`, `bun run test:ui`) still run.

### Plan-before-browser gate (required)

Before starting/restarting servers or opening a browser, read the approved
feature spec, execution plan, and relevant UIT/supporting docs. Write one
complete case matrix and the full Playwright flow first. For each case record:
ID, actor/permission, precondition and exact fixture, read/write scope, actions,
observable UI/API expectations, viewport/accessibility checks, error capture,
and cleanup. Separate read-only checks from mutations; if the needed fixture or
permission is unavailable, mark those cases blocked and ask before creating or
changing data. Do not substitute a smoke check for the planned E2E matrix.

Run the prepared matrix in one server/browser lifecycle. Reuse an open browser
and healthy servers; do not close/relaunch them between cases or after one
timeout. Wait for a bounded readiness signal and the target UI condition; use
`networkidle` only when the app can become idle. On failure, capture the current
URL, visible state, console/page errors, and relevant request status, then stop
and fix the harness or root cause before rerunning only affected cases (or the
whole matrix when shared setup changed). Never claim the E2E matrix passed when
only a subset ran.

**Cache Cleanup Requirement (CRITICAL)**:
Setelah menjalankan verifikasi Playwright dan memastikan semuanya aman (terutama setelah semua issues terselesaikan dengan baik), Anda **wajib** membersihkan cache agar tidak menumpuk dan menghabiskan disk space. Jalankan perintah ini:
```bash
rm -rf apps/web/node_modules/.vite /tmp/erp-browser-evidence /tmp/playwright*
```

## Optional TestSprite verification

TestSprite is an optional external check, never a replacement for Vitest,
React Testing Library, logic verification, or browser evidence.

Before using it, ask exactly:
`Perlu menjalankan TestSprite untuk scope ini? (yes/no)`

Run only after an explicit `yes` and confirmation of the target environment,
account/credentials, route/flow scope, test-data boundaries, and permission for
external execution. Never print or commit credentials. If the answer is `no`,
missing, or ambiguous, skip TestSprite and record
`TestSprite: skipped — not requested` in the verification report.

## Best Practices

- **Avoid Testing Implementation**: Test what the user sees (text, roles) rather than internal state.
- **Use Semantic Queries**: Prefer `getByRole`, `getByLabelText`, and `getByPlaceholderText`.
- **Mock Selectively**: Only mock external systems (API services, TanStack Router). Do not mock sub-components unless they are extremely complex or slow.
- **Pattern Matching**: Use regex/case-insensitive matching for text `expect(screen.getByText(/loading/i)).toBeInTheDocument()`.

Treat this skill as the guide for ensuring frontend code reliability and regressions prevention.
