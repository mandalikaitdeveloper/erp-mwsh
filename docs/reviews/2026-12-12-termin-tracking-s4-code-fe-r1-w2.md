# CODE review r1 — track fe-s4, slice w2 — termin-tracking S4

- Reviewed SHA: c2b27cdfb (fork b3404062c)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Builder: claude:sonnet
- Spec: /tmp/purchase-termin-tracking-s2s4/code/fe-s4-r1/spec-w2.txt; diff /tmp/purchase-termin-tracking-s2s4/code/fe-s4-r1/w2.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE
Summary: [Certain] Kode bell mengikuti perilaku yang didesain untuk klik, navigasi, dan act-as. Namun tes UI belum membuktikan perubahan unread count yang diwajibkan AC38 dan AC45.

Findings:
- id: F1
  severity: medium
  rule: FQ01
  path: apps/web/src/test/me/notification/notification-bell.test.tsx:134
  evidence: Tes AC38 memeriksa pemanggilan mark-read dan navigasi, tetapi tidak memeriksa badge berubah dari 1 menjadi 0. Tes AC45 memeriksa tidak ada pemanggilan mark-read, tetapi tidak memeriksa unread count tetap 1. Kedua hasil count adalah klausa eksplisit pada AC terkait.
  fix: Uji kedua hasil count dengan state query yang diperbarui setelah invalidasi sukses untuk AC38, serta badge tetap bernilai 1 selama klik act-as untuk AC45.

Coverage: `/tmp/purchase-termin-tracking-s2s4/code/fe-s4-r1/w2.diff`; seluruh file yang tercantum dalam diff (`topbar.tsx`, `notification-bell.tsx`, `notification-list.tsx`, `notification-bell.test.tsx`); service, queries, dan hook notifikasi yang dipakai komponen; `frontend-dev-flow/references/rules.md`; `testing-policy.md`; checklist `frontend-code-review` dan `frontend-security-review`; `DESIGN.md`; dokumen modul notifikasi (`README.md`, `ui.md`, `api.md`); bagian acceptance criteria, BR31–BR32, dan AB4–AB6 di README termin-tracking; rencana T10–T13; bukti keamanan FE.

Limitations: Tes tidak dijalankan sesuai instruksi. Review ini mencakup diff FE dan dependensinya; perilaku endpoint backend serta bukti hasil eksekusi gate tidak diverifikasi langsung.
```

## Dispositions

- F1 (medium) accepted: the AC38 test must show the badge going from 1 to 0 after the successful mark read and the count refetch; the AC45 test must show the badge staying at 1 (L268, one case per clause).
