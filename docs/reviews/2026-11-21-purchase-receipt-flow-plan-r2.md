# Purchase Receipt Flow — PLAN review r2

- Reviewed commit: `882f375c1`; last reviewed `a920943c3`; delta only
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] T1 masih memasukkan berkas di `apps/api/src/` meski melarangnya dan melanggar batas contract lock. T4 dan T6 juga belum menyebut seluruh pemeriksaan T08.

Round 1 findings: P1-F1: not fixed — T1 melarang berkas di `apps/api/src/`, tetapi tetap menugaskan `apps/api/src/test/migration/purchase-receipt-flow.test.ts`. P1-F2: fixed — T14 mencantumkan jalur form yang benar dan pemanggil field; T13 mencakup pemanggil QC yang dapat menerima tujuan null. P1-F3: fixed — T7 menunjuk `apps/api/src/modules/integration/purchase-order/` dan menguji tujuan null untuk PO baru. P1-F4: fixed — T4 dan T6 mencantumkan replay, konflik payload 409, dan panggilan paralel. P1-F5: fixed — T4–T6 menyebut race dan invariant untuk kedatangan, receive, count, koreksi, dan tindak lanjut. P1-F6: fixed — T1 menyatakan tes schema shared berjalan red lalu green. P1-F7: fixed — T17 mencantumkan `bun run --cwd apps/api postman:validate`.

Findings:
- id: P2-F1
  severity: medium
  rule: §6.2; feature-plan Ownership rules
  path: docs/plans/2026-11-21-purchase-receipt-flow.md:25
  evidence: T1 mencantumkan `apps/api/src/test/migration/purchase-receipt-flow.test.ts`, lalu menyatakan tidak ada berkas di `apps/api/src/`. Contract lock §6.2 langkah 2 melarang semua penulisan di `apps/api/src/`.
  fix: Pindahkan tes migrasi ke task dan pemilik BE setelah contract lock, atau selaraskan batas T1 dengan aturan §6.2.

- id: P2-F2
  severity: medium
  rule: T08
  path: docs/plans/2026-11-21-purchase-receipt-flow.md:28
  evidence: T4 dan T6 belum menyebut pemeriksaan `replayed: true` saat replay atau cakupan key per actor, yang diwajibkan T08 untuk setiap endpoint S11.
  fix: Tambahkan kedua pemeriksaan ke verifikasi T4 dan T6.

Coverage: Catatan putaran 1; delta; bagian berubah pada plan, `api.md`, dan `ui.md`; aturan feature-plan, §6.2, T07, T08; hasil pencarian caller serta jalur service integrasi dan payload PO.
Limitations: Tidak menjalankan tes atau perintah Git, sesuai instruksi review. Tidak meninjau bagian di luar delta, kecuali untuk konteks aturan yang dirujuk.
```

## Dispositions

- P2-F1 (and P1-F1 rest): Accepted. `apps/api/src/test/migration/purchase-receipt-flow.test.ts` moves from T1 to T4, the first `be` task, and to the `be` ownership row (precedent: `docs/plans/2026-11-18-purchase-order-tracking.md` T7 and A1 put the migration test in a `be` task). T1 keeps the existing `test:migration` suite green and writes nothing under `apps/api/src/` (flow §6.2 step 2).
- P2-F2: Accepted. T4 and T6 add `replayed: true` on the replay and a key scoped per actor (the same key from another actor is not a replay), as T08 requires.
