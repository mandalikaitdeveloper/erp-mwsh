# PLAN review r3 (closing round, fix diff only) — open issues batch

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `f9a2849d`. Scope: `/tmp/open-issues-batch/review-plan-r3.diff`.

Verdict: REVISE
Summary: **[Certain]** F1 dan F3 tertutup. F2 tetap terbuka: `@default(now())` memakai default database pada PostgreSQL, bukan nilai yang Prisma isi di client. Bukti probe yang dicatat belum membuktikan nilai default aman terhadap zona waktu sesi.

Findings:
- id: F2
  severity: medium
  rule: T03, T04
  path: docs/plans/2026-10-24-open-issues-batch.md:87
  evidence: `schema.prisma:196` menetapkan `Account.created_at @default(now())`; migration `20260616071752_add_division_model/migration.sql:27` menetapkan kolom sebagai `TIMESTAMP(3) ... DEFAULT CURRENT_TIMESTAMP`. Prisma mendokumentasikan `now()` untuk relational database sebagai default di tingkat database. Maka klaim “Prisma fills `@default(now())` in the client” salah. Probe `issuanceChannel.create` tidak menutup temuan ini: migration/default dan model yang diuji berbeda, dan catatan probe tidak menunjukkan zona sesi pada koneksi yang menjalankan INSERT. [Dokumentasi Prisma](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/models), [referensi `now()`](https://www.prisma.io/docs/orm/reference/prisma-schema-reference#now)
  fix: Hapus klaim client-side. Verifikasi `Account` dan default Prisma pada koneksi dengan zona `Asia/Jakarta`, atau pertahankan pemeriksaan zona produksi sebagai blocker.

Coverage: Review r2, seluruh diff r3, bagian tugas, catatan, dan ownership yang disentuh; `schema.prisma:196`; migration default tabel accounts. **[Certain]** F1 diperbaiki lewat T7 dan ownership BE. F3 diperbaiki lewat urutan race test di N2.
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak memverifikasi probe lewat database; hanya menilai bukti yang dicatat.

## Dispositions

- F2: partly accepted. Accepted: the column default is `DEFAULT CURRENT_TIMESTAMP` and it is wrong on a non-UTC session; the claim wording in N3 was imprecise. Rejected: Prisma writes do not use that default. Probe 2026-10-24, `flamboyan_test`, session `Asia/Jakarta`, one rolled-back transaction, UTC before `04:50:45.151Z`: `issuanceChannel.create` without `created_at` → `2026-10-24 04:50:45.289` (UTC); raw `INSERT` without `created_at` → `2026-10-24 11:50:45.272` (+7 h). Prisma sends the `now()` value from the client. Exposure is only a raw `INSERT` that omits the column; the scan of every `INSERT INTO` column list found none. N3 rewritten in 9e61d179. The review cap is reached; the user decides.
