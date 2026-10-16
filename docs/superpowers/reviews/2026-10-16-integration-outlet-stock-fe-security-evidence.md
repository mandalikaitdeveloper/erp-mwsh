# Integration outlet stock — frontend security evidence

Scope: apps/web — `src/features/integration-client/integration-client.labels.ts`, `src/features/integration-client/integration-docs.openapi.ts`, `src/features/integration-client/integration-docs.content.ts`, `src/features/integration-client/integration-docs.samples.ts`, `src/features/integration-client/components/integration-docs.tsx`, `src/features/integration-client/components/integration-docs.parts.tsx`, and `src/test/integration-client/integration-docs.test.ts`.

Skill: frontend-security-review (checklist §1–§7), branch `feature/outlet-stock-integration`, diff `787097ed..d4e90701` (`apps/web`).

## Review

| Area | Check | Result |
|---|---|---|
| §1 Authorization | Tidak ada route baru dan tidak ada kontrol mutasi baru. Route halaman dokumentasi (`/integration-client/$code`) tetap dilindungi `requirePermission(…, "system:integration:read")`. `TAG_SCOPE` memetakan tag `"outlet-stock"` ke `"integration:outlet-stock:read"` untuk menampilkan badge status izin di UI; otorisasi aktual ditegakkan backend via `requireScope("integration:outlet-stock:read")`. | Pass |
| §2 Token & credential storage | Tidak ada penggunaan `localStorage`, `sessionStorage`, atau `document.cookie` di seluruh diff `apps/web`. Contoh `curl` di `integration-docs.tsx` dan `integration-docs.samples.ts` membaca `$ERP_API_KEY` dari environment variable, tidak pernah menulis atau menampilkan key asli (`erp_<prefix>_<secret>` adalah format placeholder). | Pass |
| §3 Redirect safety | Tidak ada panggilan `navigate()`, `window.location.assign()`, atau `<a href>` yang berasal dari query string atau input user. Fungsi `downloadOpenApi` yang sudah ada tidak berubah dan hanya membuat Blob URL dari file statis `openapi.v1.json`. | Pass |
| §4 Rendering untrusted content | Tidak ada `dangerouslySetInnerHTML`. Semua field dari `openapi.v1.json` (`param.name`, `param.in`, `field.name`, `field.type`, `field.description`) dan teks dari `integration-docs.content.ts` dirender sebagai teks JSX React biasa yang di-escape otomatis. `OperationSchema` memvalidasi `in` dengan `z.enum(["query", "path"])`. | Pass |
| §5 Client-trust boundary | Perubahan hanya mencakup tampilan dokumentasi OpenAPI dan label scope. Tidak ada form baru, dan tidak ada validasi client yang menggantikan validasi backend. | Pass |
| §6 Auth error contract | Tidak ada pemanggilan API baru, query baru, atau perubahan pada `apiFetch` / `requestWithAuth`. | Pass |
| §7 Env / build-time secrets | Tidak ada variabel `VITE_*` baru atau akses `import.meta.env` di diff `apps/web`. Test `integration-docs.test.ts` memastikan semua contoh kode bebas dari `VITE_`, `NEXT_PUBLIC_`, dan `import.meta.env`. | Pass |

Findings:
- No findings. Semua pemeriksaan checklist §1–§7 dan pemeriksaan spesifik (`$ERP_API_KEY` tanpa key asli, tidak ada `VITE_*` baru, tidak ada HTML mentah dari OpenAPI) lulus tanpa temuan.

Remediation: Tidak diperlukan (0 temuan).

Re-review: `cd apps/web && bun run gate` lulus (conventions 0 error/0 warn, arch 4 file / 9 test lulus, typecheck exit 0, logic tests 195 file / 1311 test lulus).

Status: PASS

## Code review (Task 11 Step 3)

Skill: `frontend-code-review`, `frontend-type-safety`, diff `787097ed..HEAD -- apps/web`.

| Area | Check | Result |
|---|---|---|
| Mandatory SOP gate | `F001`, `F003` (253 and 158 lines ≤ 400), `F005`, `F006`, `F007`, `FS1`, `FL1–FL3`, `FN1` pass. `F002` and `F004` are N/A (no mutations in diff). | Pass |
| Project patterns & layer direction | `components/integration-docs.tsx` and `components/integration-docs.parts.tsx` import from `integration-docs.openapi.ts`, `integration-docs.content.ts`, `integration-docs.samples.ts`, and `integration-client.labels.ts`. Lower layers do not import components. | Pass |
| Styling & UI (`docs/DESIGN.md`) | Components use shadcn primitives (`Card`, `Button`, `Tabs`, `Table`, `Collapsible`) and semantic tokens (`border-info/25 bg-info/10 text-info`). No native browser controls or named palettes exist. | Pass |
| Code hygiene & testing | Strict TypeScript types pass `bun run typecheck`. Vitest logic suite (`integration-docs.test.ts`, 9 tests) covers parser, code samples, and copy parity. | Pass |

Findings:
- No findings.

Fixes applied: None required.
