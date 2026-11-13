# Second main merge conflict review

Reviewed commit: 7e0058c9e64331e8c15cc42774b05fae6de725ba
Reviewer: Claude CLI, opus, effort high

Status: diff, kedua lesson, index, dan semua sitasi sudah saya periksa. Saya menemukan dua masalah dokumentasi tingkat low. Ini laporan akhirnya.

## Verdict: **REVISE**

Dua finding low masih terbuka. Tidak ada finding high atau medium.

## Findings

**F1 — low: replace otomatis mengubah line anchor yang bukan ID lesson**
- **Path:** `docs/reviews/2026-11-13-supplier-currency-guard-merge-review.md:33`
- **Bukti [Pasti]:** Baris ini sekarang berisi "The two `#L154-L198` matches in the rm-notes review records are line anchors". Tetapi kedua file rm-notes masih memakai `#L153-L198`:
  - `docs/reviews/2026-11-11-rm-notes-code-branch-r1.md:31`
  - `docs/reviews/2026-11-11-rm-notes-code-be-r1.md:31`
- **Dampak:** Teks ini adalah line anchor ke `discontinue.schema.ts`, bukan ID lesson, jadi L118 tidak mewajibkan perubahannya. Setelah perubahan ini, catatan review menyebut sesuatu yang salah dan bisa dibuktikan salah. Satu Grep `#L154-L198` hanya menemukan baris ini sendiri.
- **Perbaikan:** Kembalikan teks di baris 33 menjadi `#L153-L198`.

**F2 — low: ledger tidak punya baris integrasi untuk merge kedua**
- **Path:** `docs/plans/2026-11-13-supplier-currency-guard.md:218-220`
- **Bukti [Pasti]:** Ledger hanya mencatat merge pertama di baris 218: "c8520192 → c5f9d76d, Merge origin/main 7ccefd1e". Merge `e312c1cf` → `7e0058c9` tidak punya baris. Padahal merge ini menyelesaikan konflik `docs/lessons/README.md` dan mengganti nomor lesson L153 → L154. Baris 218 sekarang menyebut "rename … to L154", tetapi baris itu terikat ke merge pertama. Jadi tidak ada baris yang mencatat rename kedua.
- **Perbaikan:**
  1. Tambahkan satu baris `integration | main merge` untuk `c5f9d76d → 7e0058c9`, yaitu merge origin/main `e312c1cf`.
  2. Isi catatannya: "Preserve main L153 (advisory-lock observer); rename branch rollback lesson to L154."
  3. Sesudah review ini, tambahkan baris `review` dan `verification` dengan cara yang sama seperti baris 219-220.

## Coverage
- `/tmp/supplier-currency-guard/merge2-fix.diff`: saya baca seluruhnya, 265 baris dan 13 file.
- `docs/lessons/README.md:165-184`:
  - Baris L153 (backend, pg_locks) dan L154 (database, rollback) masing-masing muncul satu kali.
  - Teks Rule di kedua baris index sama persis dengan isi file lesson-nya. **[Pasti]**
- `L153-advisory-lock-observer.md`: saya baca seluruhnya. Isinya sama dengan file baru di diff. Di file ini tidak ada ID dari branch ini.
- `L154-validate-migration-rollback-wrapper.md`: saya baca seluruhnya. Hanya judulnya yang berubah, sesuai rename dengan similarity 95%.
- Glob `docs/lessons/L15*`: hanya ada L150-L154, masing-masing satu file. File `L153-validate-*` sudah tidak ada.
- Grep `\bL15[34]\b` di seluruh repo:
  - Semua sitasi supplier-currency-guard memakai L154: komentar test :304, plan :209/:212/:217/:218, security :70, r1-slice1 :124, r1-slice2 :114, r2, r3 :43, r4 :48, merge-review, dan verification :10.
  - Record flaky-advisory-lock dari main tetap memakai L153.
- Grep penanda konflik (`<<<<<<<`, `=======`, `>>>>>>>`): tidak ada di repo.
- Test: diff hanya mengubah komentar di `supplier-material-currency.migration.test.ts:304`. Logika `migrationWithinSavepoint` tidak berubah.
- Pembaruan ID di record review historis (L153 → L154) saya terima sesuai L118. Deskripsi keadaan lama di record itu tidak saya anggap defect.

## Limitations
- Saya tidak menjalankan git, shell, atau test, sesuai instruksi.
- Saya tidak bisa membandingkan langsung dengan `e312c1cf`. Klaim bahwa L153 sama persis dengan versi main dan bahwa main hanya mengubah satu file test diambil dari isi diff dan keterangan prompt. **[Kemungkinan Besar]**
- Bukti verify sebelumnya (API 5377, shared 1306, migration 250 pass/3 skip) tidak saya periksa ulang. Diff ini tidak mengubah source produksi atau SQL migration.

**Finding yang masih terbuka: F1 dan F2, keduanya low.**


## Verification

Typecheck passed. Incoming reject-stock test: 28 pass, 0 fail.
Migration suite: 250 pass, 3 existing skip, 0 fail.
Security and strict parity checks passed.
Prior full backend gate remains valid for unchanged production inputs: API5377 and shared1306 pass.
Only newly incoming test was rerun, consistent with bounded verification.
Lesson collision handled under L118; branch rollback lesson is now L154.

## Author dispositions

F1 accepted: restored #L153-L198 as a line anchor, not a lesson ID.
F2 accepted: second merge integration and verification rows were added after the review.
Corrected the prematurely recorded APPROVED ledger status to REVISE with two low findings.
No source or SQL change. No new lesson: narrow replacements and complete ledger evidence are already required.
