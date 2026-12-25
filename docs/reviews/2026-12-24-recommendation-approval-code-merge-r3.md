# CODE review r3 — Recommendation approval, merge phase (combined review)

- Reviewed commit: ccef07d05e (delta 1fe3f666fc..ccef07d05e)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: APPROVED (1 low)
- Round: 3
- Review checkout: detached scratch checkout at ccef07d05e; `git status --short` empty before and after

## Slice S

Verdict: APPROVED
Summary: [Certain] Kedua temuan Round 2 sudah diperbaiki. Tersisa satu temuan low pada dokumentasi nilai `null`.

Findings:
- id: R3-F1
  severity: low
  rule: G14
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.revise.shared.ts:69
  evidence: Komentar baru menyatakan baris lama tanpa item atau satuan mendapat `null`. Ekspresi SQL di baris 71 tetap mengembalikan `"KG"` ketika `unit_id` bernilai `null` dan `rm_uom_snapshot` berisi `"KG"`. `docs/modules/forecast/recommendation-approval/api.md:189` memuat deskripsi yang sama.
  fix: Selaraskan komentar, dokumentasi API, dan komentar skema bersama. Jelaskan bahwa setiap field bernilai `null` jika snapshot kosong dan nilai master terkait tidak tersedia.

Round 2 status:
- R2-F1: fixed. `recommendation.read.shared.ts:161` dan `recommendation.revise.shared.ts:71` mendahulukan snapshot SKU dan satuan. Tes baru di `recommendation.unit.routes.test.ts:427` dan `recommendation.revise.routes.test.ts:190` mencakup snapshot yang berbeda dari master serta fallback.
- R2-F2: fixed. `candidates-list.tsx:245` menampilkan jumlah hasil filter dan jumlah kandidat awal. `candidates-list.test.tsx:249` memeriksa teks `2 dari 3 kandidat`, jumlah yang masuk subtotal, dan perilaku setelah reset.

Coverage: Seluruh delta Round 3 pada enam berkas, kedua pembacaan penghambat PO, kontrak respons terkait, serta keterangan subtotal dan tesnya.
Limitations: Tinjauan statis atas delta yang diberikan untuk `ccef07d05e`. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

Decision "Lewati ronde low-only" (2026-12-25) applies. R3-F1 (low): accepted; the code comments, the shared schema comment, and api.md say that a field is null
only when its snapshot is empty and the master value is missing. The merge phase combined review is closed (APPROVED).
