# CODE review r1 (whole branch) — purchase-payment

- Reviewed commit: `594a474dc2` (diff `dd81b1b4e2..594a474dc2`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca workers), merges by the orchestrator

## Reply — pu5-branch-c1-s1

Verdict: APPROVED

Summary: [Certain] Ketiga migrasi cocok dengan `schema.prisma` dan aturan data PU5; kolom baru nullable dan constraint yang diperbarui tetap menerima baris lama. [Certain] Job memakai queue terdaftar, jadwal ber-ID tetap, lock Redis dengan pelepasan aman di `finally`, dan fan-out notifikasi tidak mengimpor modul dari `src/lib`.

Findings:
- None.

Coverage: Membaca tiga migrasi, bagian relevan `schema.prisma`, queue, helper notifikasi, service dan worker reminder, registrasi `worker.ts`, enum dan skema notifikasi di `@erp/shared`, serta referensi PU5 di docs modul dan plan, termasuk N10. Membaca diff terhadap `dd81b1b4e2`; tidak menjalankan tes. Pemeriksaan `team:whoami` gagal karena `origin/staging` tidak terjangkau.

## Reply — pu5-branch-c1-s2

Verdict: APPROVED  
Summary: **[Certain]** Rute pembayaran, kontrak shared, dan guards kategori sesuai dengan `api.md`. Status termin memakai fungsi shared yang sama; replay unggahan mengembalikan baris pertama dan konflik untuk hash berbeda, termasuk setelah penghapusan.

Findings:
- None.

Coverage: Membaca file fokus backend dan shared yang disebutkan, `docs/modules/purchase/payment/api.md`, registri permission dan gating web terkait, serta diff `dd81b1b4e2..HEAD` pada file rute, service, controller, utilitas, dan status. Tidak menjalankan test sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau.

## Reply — pu5-branch-c1-s3

Verdict: APPROVED  
Summary: [Certain] Antarmuka payment memakai DTO dan enum dari `@erp/shared` melalui service yang memanggil `apiFetch`, sesuai kontrak API yang ditinjau. Gate, pembersihan cache saat pergantian identitas, pemasangan `TermDocumentPanel`, dan pola UI selaras dengan referensi PU5.

Findings:
- None.

Coverage: Route dan route tree; sidebar dan permission scope; auth cross-tab; bell dan notification list; komponen cards, filters, forecast, history, invoices, terms, dan page; payment access, search, labels, queries, service, dan hooks; route serta service API; shared payment schema; UI docs, frontend rules, dan ledger T42–T45. Tidak mengubah berkas dan tidak menjalankan tes.

## Reply — pu5-branch-c1-s4

Verdict: REVISE

Summary: [Certain] PO detail dan dialog pembayaran konsisten menampilkan field invoice, dan key baru dibuat saat dialog dibuka ulang atau payload berubah. Helper upload dipusatkan; schema form tidak menyalin seluruh wire contract, tetapi tidak memakai pola extension yang diwajibkan FD01.

Findings:
- id: pu5-branch-c1-s4-F1
  severity: low
  path: apps/web/src/features/purchase/po/term-document-form.schema.ts:12
  evidence: Schema form mengambil `document_type` dan `title` dari `.shape`, lalu membuat `z.object()` baru. FD01 mensyaratkan schema `*.schema.ts` berisi extension form dari schema `@erp/shared`; komentar menyebut `.extend()` gagal karena schema shared sudah refined.
  fix: Ekspor schema request dasar tanpa refinement dari `@erp/shared`, lalu gunakan `.extend()` untuk field form; pertahankan validasi invoice khusus pada schema form.

- None.

Coverage: File fokus yang diminta, diff terhadap base, schema shared dokumen termin, aturan frontend FD01/FS10, referensi payment dan plan PU5 terkait invoice serta idempotency. Tidak menjalankan tes. Team mode tidak dapat diverifikasi karena `origin/staging` tidak terjangkau.

## Dispositions

- Slices 1, 2, 3: APPROVED, 0 findings (migrations and job; routes, contract, replay; payment screens, gating, cache cleanup, T43 mount).
- Slice 4: one low, accepted: pu5-branch-c1-s4-F1 (FD01), the term-document form schema built a new z.object() from the shared .shape. Fixed in f006c9f720: @erp/shared exports RequestPurchaseOrderTermDocumentBaseSchema (unrefined); the refined request schema is built from it with no behavior change; the web form uses Base.omit({ idempotency_key }).extend(...). Orchestrator rerun: shared purchase tests 591 pass, web logic purchase/po 1057 pass. Lows only, no new round. The worker piped one gate run once (L166) and reran it without a pipe; the final result is the unpiped run.
Whole-branch CODE review APPROVED.
