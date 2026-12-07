# Review CODE merge r2 — item master data guards

Reviewed commit: `735daa0c2` (delta `0ee98ff20..735daa0c2`) · Reviewer: Codex CLI `codex exec -s read-only`, gpt-6-luna, effort medium

```text
Verdict: REVISE
Summary: [Certain] F1 diperbaiki: error pemuatan tetap terlihat saat belum ada baris lama. F2 belum diperbaiki; percobaan ulang yang gagal menghapus pemberitahuan, sehingga tes baru tidak akan lolos.

Findings:
- id: F2
  severity: medium
  rule: DS-M07
  path: apps/web/src/features/master/unit/components/index.tsx:29
  evidence: `refetch()` mengembalikan objek hasil query, termasuk saat gagal. Karena objek itu truthy, `if (await refetch())` memanggil `setSavedStale(false)` setelah “Muat Ulang” gagal. Pemberitahuan hilang; tes baru di `unit-refresh-notice.test.tsx` mengharapkan pemberitahuan tetap ada.
  fix: Hapus pemberitahuan hanya jika hasil `refetch()` menunjukkan query berhasil; pertahankan `savedStale` saat hasilnya error.

Coverage: Memeriksa diff putaran kedua, implementasi `UnitList`, tes AC12 dan tes baru F1/F2, serta aturan frontend terkait error dan status hasil simpan.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi.```

## Dispositions

- F2 (medium): accepted. Sent to the fe worker with QA Q4 (live BB13 and BB14 regression). Cap 2 reached: one scope-limited round 3 on the fix diff.
- Update: F2 rejected after a check of the code. `apps/web/src/features/master/unit/use.unit.ts:41-42` returns `(await list.refetch()).isSuccess`, a boolean; `components/index.tsx:48` takes `refetch` from `useInventoryUnitQuery`, which spreads `useInventoryUnit` (`use.unit.ts:212-214`). A failed reload returns false, so the notice stays. The fe worker added a logic test that pins true on success and false on failure (`a8b80dee7`).
