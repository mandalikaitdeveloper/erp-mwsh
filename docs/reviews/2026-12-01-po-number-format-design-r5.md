# DESIGN review r5 — po-number-format

- Reviewed commit: `7d102abe7` (delta `c0aea5d81..7d102abe7`)
- Stage: DESIGN, round 5 (the review cap of the roster; previous: [r4](2026-12-01-po-number-format-design-r4.md))
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 (`worker-start`, detached review worktree `po-number-format-review`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code, `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_0219c26b8de0`, dispatch `ctx_7f0936502b6f`, message `msg_262daa779983`
- `git status --short` in the feature worktree and in the review worktree: empty before and after the review

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] URL AC71 memilih tab Draf & WO dan menyaring PO bernomor pada contoh. Pemulihan izin klien dan prasyarat replay submit juga perlu diperbaiki.

Findings:
- id: R5-F1
  severity: medium
  rule: A4
  path: docs/modules/purchase/po-number-format/README.md:367
  evidence: URL AC71 hanya menetapkan sort_by dan sort_order. Tanpa scope atau status, apps/web/src/features/purchase/po/po-list-tabs.ts:21–39 memilih Draf & WO dan mengirim status=DRAFT. Empat PO ORDERED yang memakai nomor contoh tidak masuk hasil. Service test sendiri tidak memeriksa pemetaan URL ini.
  fix: Gunakan /purchase/po?scope=all&sort_by=po_number&sort_order=asc dengan aktor yang bisa membaca ketiga kategori. Verifikasi pemetaan URL bersama urutan dari layanan.

- id: R5-F2
  severity: medium
  rule: FS12, FQ08
  path: docs/modules/purchase/po-number-format/flow.md:148
  evidence: Cabang baru untuk penolakan izin klien hanya me-refetch detail. Guard membaca currentUserAtom.permissions (apps/web/src/features/purchase/po/po-capability-guard.tsx:128–137). Refetch PO melalui use.po.ts:212–217 tidak memperbarui akun. Jika akses dipulihkan di server untuk aktor yang sama, GET bisa kembali 200 tetapi penjagaan klien tetap menolak berdasarkan snapshot lama.
  fix: Pada penolakan klien, spesifikasikan penyegaran izin sesi untuk identitas yang sama sebelum membuka kembali detail. Perluas AC73 dengan pemulihan akses dan pemeriksaan bahwa slot yang sama tetap tersedia.

- id: R5-F3
  severity: medium
  rule: S11, S14
  path: docs/modules/purchase/po-number-format/api.md:13
  evidence: Sel Permission menyatakan publish diperlukan setiap kali approval off. apps/api/src/modules/application/purchase/po/approval/approval.service.ts:131–147 mengecek order, mengembalikan replay, lalu mengecek publish untuk percobaan baru. Jika aktor yang sama masih punya order setelah kehilangan publish, replay yang cocok tetap mengembalikan respons tersimpan.
  fix: Nyatakan bahwa order diperiksa sebelum replay. Masukkan publish saat approval off ke dalam prasyarat percobaan baru.

- id: R5-F4
  severity: low
  rule: FS12
  path: docs/modules/purchase/po-number-format/flow.md:166
  evidence: Baris Approve menyebut existing completeness flow untuk PO_INCOMPLETE. apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx:64–67 hanya menampilkan pesan error umum. Checklist dan pemrosesan details.missing ada di submit-dialog.tsx:91–97.
  fix: Tetapkan respons UI approve secara eksplisit. Pertahankan pemulihan checklist yang ada pada submit.

- id: R5-F5
  severity: low
  rule: D13, T07
  path: docs/modules/purchase/po-number-format/data.md:128
  evidence: Menonaktifkan delete guard cukup untuk fixture CI kosong. Backfill lama memasukkan kembali semua PO bernomor (apps/api/prisma/migrations/20261125050202_purchase_order_numbers/migration.sql:36–41). Pada basis uji yang memuat dua PO legacy POL20260930005-A dan POL20260930005-B, series guard yang masih aktif menolak baris kedua dengan 23505. Kedua nomor adalah data yang sah untuk dipertahankan menurut data.md:63.
  fix: Jalankan backfill lama pada database uji terisolasi sebelum pemasangan guard, atau batasi pengulangan backfill dalam tes ke baris fixture.

- id: R5-F6
  severity: low
  rule: BR3, BR5, T08
  path: docs/modules/purchase/po-number-format/README.md:353
  evidence: Given pada AC57 dan AC58 tidak menetapkan tanggal PO, kondisi counter awal, atau kebebasan 001. Dengan tanggal yang benar tetapi 001 sudah diklaim manual, BR5 memberi 002 dari counter 0. Persyaratan bahwa counter naik satu juga gagal pada fixture itu.
  fix: Gunakan tanggal dan seri fixture AC1 serta AC5. Tetapkan counter awal 0 atau baris belum ada, serta pastikan 001 bebas pada kedua seri.

- id: R5-F7
  severity: low
  rule: "-"
  path: docs/modules/purchase/po-number-format/flow.md:154
  evidence: Paragraf baru pada baris 150–153 mengakhiri tabel Recovery. Cabang penolakan kiriman pertama sekarang tampil sebagai teks berpipa di luar tabel.
  fix: Letakkan baris penolakan kiriman pertama sebelum paragraf tentang capability check.

Round 4 check:
R4-F1: fixed — langkah 5 mengganti fungsi equivalent_check dan langkah 6 memasang kedua guard.
R4-F2: fixed — transaksi tes menonaktifkan delete guard sebelum DELETE dan rollback memulihkannya. R5-F5 mencatat benturan terpisah pada INSERT backfill.
R4-F3: fixed — amend mengunci RM saat pindah bulan untuk source selain MANUAL. Approve memvalidasi tanggal setelah mencatat keputusan dan sebelum alokasi.
R4-F4: fixed — tiga kode eksklusif ditambahkan untuk approve dan submit, serta pemulihan checklist submit dipertahankan. R5-F4 mencatat rujukan UI approve.
R4-F5: fixed — cabang loading dan penolakan klien mempertahankan halaman, tombol tidak mensyaratkan read, dan AC73 menguji penjagaan klien. R5-F2 mencatat bahwa aksi retry belum menyegarkan izin klien.
R4-F6: fixed — alasan blokir menggantikan ajakan Kirim Ulang dan footer hanya menampilkan Tutup.
R4-F7: fixed — kedua AC mengukur kenaikan counter, registry, dan log pada route, lalu menegaskan replay tidak mengulang efek. Rujukan paralel dan per aktor tersedia. R5-F6 mencatat batasan fixture.
R4-F8: fixed — AC74 menguji dua nilai manual yang menutup 998 dan 999, dengan 409 serta counter tetap 997.
R4-F9: not fixed — teks sudah memakai URL dan tidak menjanjikan aksi header, tetapi belum memilih tab yang memuat empat PO bernomor.
R4-F10: fixed — AB12 dan AB13 memakai alias retired yang valid. Kedua teks mewakili nilai 001 pada POL:20261201.
R4-F11: not fixed — status dan larangan aktor approve sudah dibatasi ke percobaan baru. Syarat publish pada submit masih ditulis berlaku terhadap replay.

Coverage: Delta c0aea5d81..7d102abe7 pada README.md, api.md, data.md, flow.md, dan ui.md, beserta semua disposisi ronde 4. Saya memeriksa konsumen endpoint, sumber data layar, matriks izin, kolom Screen pada AC yang berubah, S11, D12–D14, dan D09. Dengan fixture seri kosong, AC57 dan AC58 menghasilkan POI20261203001 dan POL20261204001. Untuk empat baris yang terlihat, urutan AC71 adalah FOM03122026-027, POI20261203001, POL20261203001, lalu POL20261204001. AC74 tidak punya kandidat di atas 997. AB12 berbenturan pada teks yang sama, sedangkan AB13 menambah alias dengan nilai seri yang sama untuk pemilik yang sama. Alokasi memakai satu kueri pencarian nilai dan detail memakai supplier yang sudah dimuat.
Limitations: Review baca-saja pada delta dan bagian sumber terkait. Perilaku runtime SQL dan UI belum dibuktikan karena tes dan gate berada di luar tugas.
```

## Dispositions (author, `claude:claude-opus-5-5`)

The round at the cap returned REVISE. Every accepted finding is fixed, so one fix-only round r6
follows (`orchestrator/references/review-loop.md` step 7). A high or medium finding in r6 goes to the user.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| R5-F1 | medium | Accepted | Confirmed: a URL without `scope` or `status` opens "Draf & WO" (`po-list-tabs.ts:21-29`, `:33-35`). Fix: AC71 opens `/purchase/po?scope=all&sort_by=po_number&sort_order=asc` with a viewer of all three categories, and checks the URL mapping (web logic test) and the order (service test) |
| R5-F2 | medium | Partly accepted | Accepted: the docs now state what the client denial branch does after "Periksa Akses". Rejected: a refresh of the session permissions inside this change. Evidence: a `/me` refetch replaces only `features` (`apps/web/src/features/auth/auth.store.ts:96-107`); ADR 0015 §8 lists a page reload as an end of the attempt; the tracking pilot also maps "Periksa Akses" to a detail refetch (`tracking-detail.tsx:227-231`); after a reload, a new send of an old version gets 409 stale, so nothing is saved twice. A permission refresh is an auth change (`frontend-auth`) outside this scope. Fix: `flow.md` and `ui.md` give the notice "Akses Anda berubah. Muat ulang halaman untuk melihat PO ini." with "Muat Ulang Halaman"; AC73 covers it |
| R5-F3 | medium | Accepted | Confirmed: `order` before the replay, `publish` after it (`approval.service.ts:131-147`). Fix: `api.md` puts `publish` under the new-attempt preconditions |
| R5-F4 | low | Accepted | Confirmed: the approve dialog has no checklist (`approve-dialog.tsx:64-67`); the submit dialog has one (`submit-dialog.tsx:91-97`). Fix: `flow.md` names the UI of `PO_INCOMPLETE` per dialog |
| R5-F5 | low | Accepted | Fix: the migration test disables the delete guard and the series guard inside its rolled-back transaction, so the re-run backfill also passes with legacy pairs (`data.md` → Reference check) |
| R5-F6 | low | Accepted | Fix: AC57 and AC58 fix the PO date, an absent sequence row, and a free value `001` |
| R5-F7 | low | Accepted | Fix: the first-send row is back inside the recovery table of `flow.md` |

Candidate lessons: none new. R5-F1 is the rule of L170 (read the code path a URL example relies on).
