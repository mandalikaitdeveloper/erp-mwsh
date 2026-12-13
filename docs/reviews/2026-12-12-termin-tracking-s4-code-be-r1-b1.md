# CODE review r1 — track be-s4, slice b1 — termin-tracking S4

- Reviewed SHA: bea996da5 (fork b3404062c)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Builder: claude:sonnet
- Spec: /tmp/purchase-termin-tracking-s2s4/code/be-s4-r1/spec-b1.txt; diff /tmp/purchase-termin-tracking-s2s4/code/be-s4-r1/b1.diff (b1 includes the one-line test cleanups); git status before and after: unchanged

## Reply

```text
Verdict: APPROVED  
Summary: [Certain] Fan-out mengikuti BR31 dan A14–A16: hanya akun yang memenuhi kunci izin menerima notifikasi, dan fan-out berada dalam transaksi pembayaran. Tes mencakup penerima, replay, act-as, rollback, duplikasi, dan batching; saya tidak menjalankan tes sesuai instruksi.

Findings:
- Tidak ada.

Coverage: Saya membaca diff, `apps/api/src/lib/notification.ts`, `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`, tes notifikasi dan fixture pembayaran, `apps/api/src/test/setup.ts`, serta file tes PO yang berubah untuk cleanup notifikasi. Saya juga membaca bagian aturan backend, kebijakan tes, checklist review keamanan dan kode, dokumentasi notification, BR31–BR32, AC37, AC40–AC41, AB4, AB6, dan A14–A16, serta bukti keamanan yang diberikan.

Limitations: Saya tidak menjalankan tes atau pemeriksaan otomatis, sesuai instruksi. Saya tidak memeriksa ulang implementasi untuk commit lain di luar diff slice yang diberikan.
```

## Dispositions

- No findings. Slice b1 approved.
