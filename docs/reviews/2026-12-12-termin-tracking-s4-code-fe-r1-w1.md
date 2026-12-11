# CODE review r1 — track fe-s4, slice w1 — termin-tracking S4

- Reviewed SHA: c2b27cdfb (fork b3404062c)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Builder: claude:sonnet
- Spec: /tmp/purchase-termin-tracking-s2s4/code/fe-s4-r1/spec-w1.txt; diff /tmp/purchase-termin-tracking-s2s4/code/fe-s4-r1/w1.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE  
Summary: [Certain] Hook dan service mengikuti scope S4; cache pribadi juga dibersihkan saat ganti akun. Satu ketidaksesuaian tersisa: invalidasi setelah mark read tidak meminta refetch untuk semua query notifikasi.

Findings:
- id: F1
  severity: low
  rule: FD05
  path: apps/web/src/features/me/notification/use.notification.ts:20
  evidence: `invalidateQueries({ queryKey: [NOTIFICATION_KEY] })` tidak menyertakan `type: "all"` seperti yang diwajibkan FD05. Query yang tidak aktif dapat tetap menyimpan hasil lama sampai dipasang kembali.
  fix: Gunakan `invalidateQueries({ queryKey: [NOTIFICATION_KEY], type: "all" })` dan sesuaikan assertion hook test.

Coverage: Diff dibaca lebih dulu. Saya membuka penuh seluruh enam file yang berubah/baru: `apps/web/src/features/auth/auth.cross-tab.ts`, `apps/web/src/features/me/notification/notification.queries.ts`, `notification.service.ts`, `use.notification.ts`, serta kedua test notification dan test cache auth. Saya juga membaca aturan frontend, testing policy, checklist code review dan security review, UI/API docs notification, bagian BR31–BR32 dan AC37–AC41/AC45 serta AB4/AB6, plan T10–T13, security evidence, dan DESIGN.md.

Limitations: Tes tidak dijalankan sesuai instruksi. Komponen bell/topbar berada di task T11 dan tidak termasuk diff ini, jadi AC layar AC38/AC45 serta DS UI yang relevan belum dapat dinilai dari slice ini. Integrity scenarios: mark read berulang aman menurut kontrak API dan tidak memakai idempotency key; dua mark-read paralel bergantung pada idempotensi backend, yang belum diverifikasi terhadap route dalam review frontend ini; tidak ada pola HTTP N+1—list memakai satu request per halaman dengan assertion panggilan layanan.
```

## Dispositions

- F1 (low) accepted: `invalidateQueries` after mark read uses `type: "all"` (FD05); hook test asserts it. Cheap, fixed with the r1 batch.
