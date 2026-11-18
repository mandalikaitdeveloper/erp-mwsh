# Purchase Order Tracking — design review 2

Reviewed commit: `e72ffaca364ae417965f09229199e20ecd1196a5`
Reviewer: Claude Code `opus`, effort `high`
Scope: delta after round 1

Verdict: APPROVED

**Bukti:** Semua 14 temuan r1 yang diterima sudah diperbaiki di delta. Delta tidak menambah cacat di atas level low. **[Certain]**

| Temuan | Perbaikan di delta |
| --- | --- |
| M1 | `flow.md:36-41` sekarang menetapkan urutan langkah: grant, lalu lock PO, lalu category scope, lalu cari command key (PO + effective actor) dan bandingkan hash. Baru setelah itu cek status, revision, dan qty. Replay mewajibkan grant saat ini dan tidak menulis apa pun. |
| M2 | `data.md:101`: PO aktif tanpa shipment menampilkan shipped 0 dan remaining sama dengan net ordered. PO history tanpa shipment menampilkan unavailable. |
| M3 | `data.md:105`: overdue memakai hari kalender Asia/Jakarta. Helper `jakartaDay` memang ada di `purchase/internal/purchase-order.shared.ts:749`. |
| M4 | `data.md:106`: follow-up hanya untuk PO aktif. Tab History menampilkan fakta dan selisih saja. |
| M5 | `api.md:7-16` punya kolom Errors. `api.md:26-36` punya tabel query untuk tab, category, status (status yang tidak cocok dengan tab → 400), search ≤100, page/take untuk ketiga list, dan urutan desc + ID tie-break. Perpindahan tab ada di `ui.md:24`. |
| L1 | `api.md:21-22` menyebut `supplierCategoryWhere` dan `derivePurchaseOrderCategory`. PO di luar scope → 404. |
| L2 | `data.md:86`: net ordered = ordered − cancelled. |
| L3 | `ui.md:161` sekarang sama dengan `flow.md:20`. |
| L4 | `flow.md:10-16`: transisi diberi label perubahan status coverage (receipt, reversal, amendment, cancellation). |
| L5 | `data.md:90`: satu row per command, key per PO + actor, hash berisi action + target + body. |
| L6 | Read PO draft/pending → 404 (`api.md:22`). Write yang ditolak lifecycle → 409 (`api.md:42`). |
| L7 | `flow.md:39` menaikkan tracking revision. Lihat temuan L-c soal wording. |
| L8 | `README.md:9`. |
| L9 | `README.md:212` sekarang mengutip D03. D03 di `rules.md:109` memang aturan transaksi. |

## Temuan (low saja, tidak memblok)

- **L-a — low — `ui.md:24` vs `ui.md:31`.** Teks bilang "Show `Perlu Tindak Lanjut` on Aktif", tapi satu-satunya wireframe menampilkan kolom itu tanpa membedakan tab.
  - **Dampak:** FE bisa menampilkan kolom kosong di Riwayat, atau malah menyembunyikannya. Bisa beda tafsir.
  - **Fix:** tambah kalimat "Hide the column on Riwayat", atau beri catatan di wireframe.
- **L-b — low — `ui.md:44` vs `data.md:101`.** `ui.md` masih memakai istilah "old POs with no tracking data". `data.md` sekarang memakai "history PO without a shipment record".
  - **Dampak:** PO history yang punya row production tapi tidak punya shipment jadi ambigu. Pesan `Riwayat tracking belum tersedia` muncul atau tidak?
  - **Fix:** samakan istilah ke "history PO without a shipment record". Atau tentukan bahwa pesan itu hanya muncul kalau tidak ada tracking row sama sekali.
- **L-c — low — `flow.md:39`.** "Keep `purchase_orders.version` for PO-owned changes" bisa dibaca "tetap naikkan version".
  - **Dampak:** perbaikan L7 bisa salah tafsir. PO amend/cancel lalu kena stale conflict palsu.
  - **Fix:** ganti kalimatnya jadi "Leave `purchase_orders.version` unchanged."

Tidak ada temuan high di luar delta.

## Dispositions

The reviewed design is approved. The plan records explicit verification for the three low observations:

- L-a: hide the follow-up column on History.
- L-b: show shipment unavailability in the shipment region. Keep recorded production visible.
- L-c: tracking writes leave `purchase_orders.version` unchanged.

No design change is required before planning.
