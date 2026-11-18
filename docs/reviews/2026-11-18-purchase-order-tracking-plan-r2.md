# Purchase Order Tracking — plan review 2

Reviewed commit: `46bc81c103c43156eb9689e7fbd2fa497426cb33`
Reviewer: Claude Code `opus`, effort `high`
Scope: delta after round 1

Verdict: APPROVED

**Rejection check (temuan 1 dan 3, penempatan di lock): valid [Certain].**
- `docs/ai-development-flow.md:321` menyatakan: "The lock writes nothing under `apps/api/src/`".
- `:340-341` menyatakan file single-writer cukup punya satu owner yang disebut plan. Label "(contract lock owner)" di `:347` hanya menempel pada `schema.prisma` dan `migrations/`, bukan pada `setup.ts`.
- BE sebagai owner `setup.ts` di T7 dan di baris ownership `:66` sesuai flow. Rekomendasi saya di r1 (taruh di T4) yang salah.

**Temuan yang diterima, dicek terhadap delta:**
1. **High, cleanup `setup.ts`: tertutup.**
   - T7 (`plan:40`) sekarang mencantumkan `apps/api/src/test/setup.ts` dan L144. Cleanup jalan sebelum test mana pun menulis baris tracking.
   - N1 (`plan:58`) memberi urutan hapus anak dulu: change rows dan allocation, lalu tracking parent, lalu production dan shipment, lalu PO Item dan PO. Urutan ini cocok dengan relasi di `data.md:11-25` (Production, ShipmentItem, Change ke PO/PO Item).
   - T7 adalah task BE pertama, jadi tidak ada task API lebih awal yang bisa menulis baris tracking.
2. **Medium, typecheck di lock: tertutup.** T4 (`plan:37`) sekarang menjalankan `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`, sesuai flow `:328-329`.
3. **Medium, bukti migration: tertutup.**
   - T4 membuktikan constraint (unique, quantity positif, composite same-PO, restrict) dengan scratch assertion sebelum dan sesudah migrate, dan outputnya disimpan untuk lock.
   - Test regresi yang di-commit pindah ke T7, bersama `test:migration`.
   - T8 (`plan:41`) tidak lagi memegang file migration test dan hanya menjalankan ulang suite-nya.
4. **Low, gate di self-review: tertutup.** T10 (`plan:43`) dan T16 (`plan:49`) sekarang memakai `NODE_OPTIONS=--max-old-space-size=8192 … gate`.
5. **Low, AC di T15: tertutup.** `plan:48` mencantumkan AC3–AC6, AC10–AC14, AC19, AC21–AC25, AC28–AC34, AC37–AC38 dan AC40–AC42.
6. **Low, env per track: tertutup.** `plan:90` memberi tugas ke O3, dan T6 (`plan:39`) mengonfirmasi slot sebelum hand-off.

**Sisa temuan (low saja):**
- **Low, `plan:58` (N1).** Lokasi scratch assertion T4 dan output yang "disimpan untuk lock" tidak disebut.
  - Dampak: executor bisa menaruh file probe di bawah `apps/` atau `docs/`, yang melanggar AGENTS.md aturan 8.
  - Fix terkecil: tambahkan "under `/tmp/purchase-tracking/`".
- **Low, `plan:40` (T7, kolom Rule IDs).** `L144` adalah ID lesson, bukan rule ID.
  - Dampak: hanya kosmetik, traceability tetap jelas.
  - Fix terkecil: pindahkan ke Verification, misalnya "per L144", atau biarkan.

Tidak ada temuan high di luar delta. Saya hanya membaca delta, file review r1 dan flow `:295-359`, tidak membaca ulang seluruh plan.

## Dispositions

The plan is approved. Use `/tmp/purchase-tracking/` for the scratch migration assertions and outputs. L144 remains a traceability reference to the existing test cleanup lesson. These low findings require no plan changes before the start bundle.
