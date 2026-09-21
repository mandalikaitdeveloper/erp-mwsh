# ERP Testing Playbooks

Indeks ini memilih resep verifikasi berdasarkan layer perubahan. Scope TDD
mengikuti [`docs/conventions/testing-policy.md`](../conventions/testing-policy.md);
playbook ini tidak menambah kewajiban component test untuk perubahan presentasi.

## Selection matrix

| Perubahan | Wajib diverifikasi | Playbook/skill |
|---|---|---|
| Shared Zod contract | parse, reject, boundary, dan DTO type | `packages/shared` tests; `backend-schema-dto`, `frontend-schema-dto` |
| Backend service/route | RED → GREEN → REFACTOR, business rules, HTTP status, auth | [API integration](./api-integration.md); `backend-testing` |
| Frontend service/query/hook | request mapping, response/error, query key, mutation/cache, SSR boundary | `frontend-testing`; `frontend-query-hooks` |
| Presentational UI | browser/visual, responsive, focus, state penting | [Browser/UI](./browser-ui.md); `frontend-ui-design` |
| API integration | Hono full flow dengan dependency nyata | [API integration](./api-integration.md) |
| Import/export | header contract, row limits, lock, progress, round-trip | [Import/export/queue](./import-export-queue.md) |
| Queue/worker | enqueue, idempotency, progress, retry, failure recovery | [Import/export/queue](./import-export-queue.md) |

## Evidence minimum

Catat command lengkap, working directory, hasil fresh run atau cache hit,
fixture/dependency yang dipakai, dan risiko yang belum diverifikasi. Untuk UI,
catat route, akun/permission, viewport, state yang diperiksa, dan screenshot
atau alasan browser tidak tersedia. Build yang sukses sendiri tidak membuktikan
visual correctness.

## Command index

```bash
# root workflow and affected checks
bun run check:workflow
bun run gate

# backend (from apps/api)
NODE_ENV=test bun test --serial

# frontend (from apps/web)
bun run check
bun run test:logic
bun run test:ui
```

Jalankan command yang relevan dengan layer; jangan menghapus test atau
menurunkan gate hanya untuk membuat suite hijau.
