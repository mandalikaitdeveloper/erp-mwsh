# Purchase Order Tracking — plan review 1

Reviewed commit: `2e23c72c9d0e4f7fed7103ad603c64474c07647b`
Reviewer: Claude Code `opus`, effort `high`
Scope: implementation plan and contract lock

Verdict: REVISE

Plan ini sebagian besar siap dibangun, tetapi satu celah akan merusak test suite API begitu ada baris tracking: `resetDatabase()` belum masuk task mana pun. Dua celah lain melemahkan gate contract lock. Path, command test dan urutan contract sebelum BE/FE sudah benar.

## Temuan

**1. High: `apps/api/src/test/setup.ts` tidak tercantum di task mana pun.** Lokasi: `docs/plans/2026-11-18-purchase-order-tracking.md:37` dan `:65`.
- **[Certain]** `data.md:27` menetapkan bahwa foreign key membatasi penghapusan data PO yang dirujuk tracking.
- **[Certain]** `resetDatabase()` menghapus tabel dengan urutan eksplisit, yaitu `purchaseOrderItem.deleteMany()` lalu `purchaseOrder.deleteMany()` (`apps/api/src/test/setup.ts:52-53`).
- **[Likely]** Dampak: setelah test T7/T8 menulis baris production atau shipment, reset berikutnya gagal dengan FK violation. Test file berikutnya dalam run serial ikut gagal, termasuk suite PO dan receipt yang sudah ada.
- Flow §6.3 (`docs/ai-development-flow.md:347`) menempatkan `setup.ts` di grup "Backend data" milik contract lock owner. Track `be` tidak boleh menulis file ini menurut `:66`.
- Fix terkecil:
  - Tambahkan `apps/api/src/test/setup.ts` ke Files T4 dan ke "May write" track contract.
  - Hapus tabel `PurchaseTracking*` (beserta tabel change/history-nya) sebelum `purchaseOrderItem` dan `purchaseOrder`, anak sebelum induk.

**2. Medium: gate contract lock di T4 kurang satu langkah.** Lokasi: `docs/plans/2026-11-18-purchase-order-tracking.md:37`.
- Flow §6.2 step 4 (`docs/ai-development-flow.md:328-329`) mewajibkan `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`. Verification T4 hanya menyebut shared gate dan parity.
- Dampak: perubahan Prisma model, enum atau permission key bisa merusak typecheck caller API/web. Kerusakan itu baru ketahuan setelah fork ke BE/FE, lalu butuh contract SHA baru dan rebase FE (flow `:334-336`).
- Fix terkecil: tambahkan perintah itu ke Verification T4 sebelum commit contract SHA.

**3. Medium: test migration ditulis track `be` (T8), padahal migration milik track contract (T4).** Lokasi: `docs/plans/2026-11-18-purchase-order-tracking.md:41` dan `:66`.
- **[Certain]** Saat T4, "migration suite" hanya menjalankan test migration yang sudah ada. Constraint baru belum terbukti saat contract dikunci: unique PO Item, quantity desimal positif, composite FK untuk PO yang sama, dan FK restrict.
- Dampak: kalau T8 menemukan cacat SQL, BE tidak bisa memperbaikinya karena `apps/api/prisma/` milik contract. Perbaikan butuh putaran ARC, contract SHA baru dan rebase FE. Ini juga bukan test-first untuk migration.
- Fix terkecil: pindahkan `apps/api/src/test/migration/purchase-tracking.test.ts` dan `bun run --cwd apps/api test:migration` ke T4 (RED sebelum SQL, GREEN setelah migrate). T8 cukup menjalankan ulang suite itu.

**4. Low: self-review T10 dan T16 hanya menjalankan typecheck, bukan `gate`.** Lokasi: `docs/plans/2026-11-18-purchase-order-tracking.md:43` dan `:49`.
- Dampak: pelanggaran conventions dan arch (layer direction, A08, R-rules, F-rules) baru tertangkap di `branch-finish`, setelah integrasi.
- Fix: ganti dengan `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` dan `... --cwd apps/web gate` (L067).

**5. Low: T15 tidak mencantumkan ID AC.** Lokasi: `docs/plans/2026-11-18-purchase-order-tracking.md:48`.
- Verification T15 hanya deskriptif. AC form di sisi FE (misalnya AC21–AC24, AC28–AC30, AC32–AC34) tidak terpetakan ke task FE.
- Fix: daftarkan AC yang dicakup T15, supaya white box T21 bisa melacaknya.

**6. Low: field environment per track masih `PENDING` tanpa task yang mengisinya.** Lokasi: `docs/plans/2026-11-18-purchase-order-tracking.md:90`.
- Fix: nyatakan bahwa T6 (hand-off) mengisi DB, Redis index dan port per track sebelum BE/FE mulai.

## Yang sudah dicek dan aman
- **Path dan test runner [Certain]:**
  - `bun test --serial` mengabaikan folder `migration/`, jadi T8 benar memakai `test:migration` terpisah.
  - Path `src/test/purchase/...` dan `.../tracking/` ikut pola yang sudah ada.
  - Pola vitest cocok: `.test.ts` dan `use.*.test.tsx` jalan di `test:logic`, `.test.tsx` lain di `test:ui`.
  - Script `postman:validate` ada. `purchase.route.ts` sudah me-mount sub-router, dan `permission-scopes.ts` ada.
- **Export shared:** export wildcard `./*` di `packages/shared`, jadi `packages/shared/src/index.ts` tidak perlu diubah.
- **Seed permission:** seed RBAC membuat role dengan `permissions: []`, jadi tidak perlu seed key baru.
- **Cakupan rule dan AC:** BR1–BR30 dan AB1–AB7 tercakup oleh gabungan T7–T9. AC1–AC42 tercakup oleh gabungan task BE dan FE.
- **Urutan dan start bundle:**
  - Urutan dependency T3 → T5 → T4 → T6 → (T7 ‖ T12) → T11/T17 → T18 → QA benar.
  - `Execution mode`, Contract SHA, Fork SHA dan Base commit masih `PENDING`, sesuai aturan sebelum start bundle.
  - Baris ledger `self-review SA` dan `self-review ARC` sudah ada.

## Dispositions

| Finding | Decision | Resolution |
| --- | --- | --- |
| 1 | Accept missing cleanup. Reject placement in the lock. | Flow §6.2 prohibits writes under `apps/api/src/` in the lock. §6.3 requires one named owner for the cleanup file. T7 assigns BE as that owner. Run cleanup before the first test inserts tracking data. |
| 2 | Accept | Add both app type checks to T4 before the contract SHA. |
| 3 | Accept evidence gap. Reject placement under the lock. | T4 verifies all new constraints on the isolated database before lock with scratch assertions. T7 commits their regression tests and reruns the migration suite. Flow §6.2 limits lock paths. |
| 4 | Accept | Run the per-app convention, architecture and type gates on the track SHAs. Schedule heavy checks through the orchestrator. The final branch still runs the full verification once. |
| 5 | Accept | List the component and form acceptance criteria in T15. |
| 6 | Accept | Assign slots in O3 before the contract task. Confirm isolation in T6 before the worker hand-off. |

Existing lesson: L144 already covers child-first test setup for new restricted foreign keys. T7 cites the guard.
