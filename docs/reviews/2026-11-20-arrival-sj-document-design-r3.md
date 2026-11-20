# DESIGN review r3 — arrival-sj-document

Reviewed commit: c0438e062e1cba4aa97547e1153efc074b3c887a
Reviewer: Codex CLI 0.170.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: claude:fable
Target: delta `d9674816e..c0438e062` of `docs/modules/qc/arrival-sj-document/`; previous round `2026-11-20-arrival-sj-document-design-r2.md`

## Reply

Verdict: REVISE  
Summary: [Certain] Temuan putaran 2 tentang status BR9 sudah diperbaiki. Klaim penggantian file belum selalu cocok dengan fingerprint `useQCMutation`.

Findings:
- id: F1
  severity: medium
  rule: FS10
  path: `docs/modules/qc/arrival-sj-document/ui.md:68`
  evidence: Dokumen menyebut file yang diganti mendapat kunci baru. Namun `qc-mutation.ts:28` membedakan `File` hanya lewat nama, ukuran, tipe, dan `lastModified`. Jika file baru punya metadata sama tetapi isi berbeda, fingerprint tetap sama; API lalu menolak retry dengan `IDEMPOTENCY_CONFLICT` karena hash request mencakup isi file (`api.md:27-28`).
  fix: Samakan klaim UI dengan fingerprint aktual, atau rencanakan identifikasi payload yang membedakan isi file.

Coverage: Delta putaran 3, disposisi putaran 2, lima dokumen modul, `qc-mutation.ts`, `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, katalog frontend, checklist review frontend, aturan dokumentasi modul, discovery, testing policy, desain UI, dan laporan OWASP. Business rules dan asumsi pengguna diperlakukan sebagai keputusan tetap.

### Coverage (owasp.md)
- Idempotency: found — F1; fingerprint file tidak mencakup isi file.
- Race conditions: not found — delta tidak mengubah alur konkurensi.
- N+1: not found — delta tidak menambah query atau panggilan API per baris.
- A01 Access control / API1 / API5 / API7: not found — delta tidak mengubah permission, cakupan data, atau URL.
- A02 Misconfiguration / API8: not found — delta tidak mengubah batas request atau konfigurasi.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: not found — delta tidak mengubah autentikasi atau pengelolaan secret.
- A05 Injection: not found — delta tidak menambah jalur input atau render.
- A06 Insecure design / API6: not found — aturan bisnis tidak berubah.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: found — F1 terkait hash idempotensi file.
- A09 Logging and alerting: not found — delta tidak mengubah audit atau logging.
- A10 Exceptional conditions: found — F1 menunjukkan retry file berbeda dapat menghasilkan konflik.
- API3 Object properties: not found — delta tidak mengubah kontrak request.
- API4 Resource consumption: not found — delta tidak mengubah batas unggahan.
- API9 Inventory: not found — delta tidak menambah atau menghapus endpoint.
- API10 Third-party APIs: n/a — tidak ada API pihak ketiga.

Limitations: `RTK.md` tidak ditemukan meski dirujuk oleh `AGENTS.md`. Tidak menjalankan Git, tes, atau gate sesuai instruksi.

## Dispositions

- F1: accepted. `ui.md` now states the real fingerprint (`qc-mutation.ts:28`) and adds a random
  selection id per chosen file, so a file chosen again always makes a new key.

Business rules touched: none.

## Candidate lessons

- F1 is the L205 class again: a claim about code written without reading the cited code. The
  r2 fix cited `qc-mutation.ts` but did not read `normalize`. No new lesson; L205 gains this
  evidence line at the next fold.
