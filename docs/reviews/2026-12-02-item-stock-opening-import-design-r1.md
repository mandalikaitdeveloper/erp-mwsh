# DESIGN review r1 — item stock opening import (S7d)

Reviewed SHA: 075083c24 · Reviewer: codex:gpt-6-luna, effort high (Orca worker, dispatch ctx_c443dd6c56e6, detached review worktree, `git status` clean before and after)
Stage: DESIGN · Round: 1 · Author: claude:sonnet (docs worker; SA and ARC)

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Saya meninjau perubahan desain S7d pada SHA yang ditugaskan dan menemukan hash idempotensi tidak mencakup kuantitas yang diposting. Hash konstan per import memungkinkan replay dengan jumlah berbeda lolos pemeriksaan ledger bila key baris sama.

Findings:
- id: F1
  severity: high
  rule: S11 / L226
  path: docs/modules/warehouse/item-stock/data.md:107
  evidence: Dokumen menetapkan semua baris import memakai SHA-256 dari ["item-stock-import", import_id, item_type, warehouse_id], tanpa QTY. `postItemStockEntries` membandingkan hanya `request_hash` pada key tersimpan (`apps/api/src/lib/item-stock-ledger.ts:228`), sedangkan kuantitas gerakan disimpan terpisah (`:358`). Jika retry atau cacat worker menyajikan QTY berbeda untuk item yang sama dan import ID sama, key cocok dan hash identik; ledger menerima replay sebagai idempoten, walau isi permintaan berubah. `flow.md:228` menyatakan preview immutability, tetapi Redis TTL dapat diperbarui dan kontrak tidak mengikat konten yang diposting ke hash.
  fix: Sertakan konten baris immutable (minimal item id dan QTY normalisasi) pada hash yang dipersistenkan dan konsistenkan dengan keterbatasan satu request_hash per ledger call, atau tetapkan serta validasi fingerprint import immutable sebelum setiap attempt.

Coverage: HEAD dan diff desain d178e31a6..075083c24; instruksi AGENTS.md, CLAUDE.md, product-context; S7d diff dan flow/data/API/README sections yang memuat keputusan import; live model dan ADR 0023 untuk waktu posting serta lock context; ledger untuk validasi hash dan penyimpanan qty. Tidak menjalankan tes atau gate.
Limitations: Belum memeriksa seluruh lima dokumen target dan semua rule catalogs/sumber implementasi yang disebutkan; review dibatasi pada temuan hash berisiko tinggi dari pembacaan terarah.

## Dispositions (orchestrator)

- F1 — accepted. `item-stock-ledger.ts:226-229` compares only `request_hash` for a stored key, so a hash with no row content cannot detect a changed QTY. Fix (ARC): the import `request_hash` binds a content fingerprint of the preview (JSON tuples of item_id and normalized QTY of every valid row, sorted by item_id, L267), computed at the preview and stored with it; the worker recomputes it from the stored preview before each attempt, and its own key lookup (Chunk step c) counts a row as posted only when the stored hash matches, else `IDEMPOTENCY_CONFLICT` (unrecoverable). BR44, AB17 unchanged.
- Coverage: the reviewer read only part of the target (Limitations). Round 2 is therefore a full review of the whole target on the new SHA, not a delta round.
