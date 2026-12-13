# CODE review r1 — branch S4, slice c3 — termin-tracking S4

- Reviewed SHA: 0f91210de (base 861dfa368)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s4-r1/spec-c3.txt; diff /tmp/purchase-termin-tracking-s2s4/code/branch-s4-r1/c3.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE  
Summary: **[Certain]** Ada satu temuan aksesibilitas: status “belum dibaca” hanya tampak sebagai titik visual, karena `aria-label` ditempatkan pada elemen `<span>` generik. Tes memeriksa jumlah titik, tetapi tidak membuktikan status itu dapat diketahui pengguna pembaca layar.

Findings:
- id: F1
  severity: low
  rule: DS-A05
  path: [apps/web/src/features/me/notification/components/notification-list.tsx:76](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Purchase-Flow-s4/apps/web/src/features/me/notification/components/notification-list.tsx:76)
  evidence: Status baca disampaikan lewat titik berwarna di baris 76–82. `aria-label="Belum dibaca"` berada pada `<span>` tanpa role semantik, sehingga tidak memberi nama yang dapat diakses; teks pesan juga tidak membedakan status baca.
  fix: Sampaikan status belum dibaca melalui teks yang dapat diakses, misalnya elemen berteks `sr-only` dalam tombol baris, lalu uji nama atau teks aksesibelnya.

Coverage: Membaca `c3.diff`; seluruh 13 file yang tercantum di diff—`topbar.tsx`, `auth.cross-tab.ts`, dua komponen notifikasi, tiga file fitur notification (service, queries, hook), dan lima file tes—serta `frontend-dev-flow/references/rules.md`, `testing-policy.md`, kedua skill review, `DESIGN.md`, dokumen UI/API/flow/README notification, README termin-tracking, plan S4, dan bukti keamanan FE.  
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak meninjau backend atau kontrak di luar slice c3; bukti keamanan FE mencatat verifikasi sebelumnya, tetapi tidak menggantikan pemeriksaan perilaku backend pada review ini.
```

## Dispositions

- F1 (low) accepted: the unread state gets an accessible text (sr-only "Belum dibaca" inside the row button) and the test checks the accessible name (DS-A05).
