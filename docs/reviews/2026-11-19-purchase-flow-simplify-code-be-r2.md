# Purchase CODE review, backend round 2

Reviewed commit: `bc57b1dfa`
Previous reviewed commit: `b6e38fde7`
Reviewer: AGY 1.5.9, `gemini-4-hydrogen-high`, effort high

Verdict: APPROVED

**[Certain]** Delta test-only ini memverifikasi dua `submit` pada PO berbeda (`first` dan `second.slug`) selesai bersamaan dalam 5 detik sementara transaksi terpisah (`holder`) masih memegang shared policy lock.

### Temuan
- **Low — `await holder;` berada di luar `finally`** ([po-approval-policy-race.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/apps/api/src/test/purchase/po/po-approval-policy-race.test.ts#L305-L319)): **[Certain]** `release()` dipanggil di `finally` sehingga lock gate tetap dilepas saat error, tetapi jika assertion atau `submit` di dalam `try` gagal, test langsung keluar sebelum transaksi `holder` selesai menutup/commit. Jika `sleep(5_000)` menang lalu `both` reject belakangan, `both` juga belum memiliki handler `.catch()`.
- **Low — `await holding` berpotensi hang jika lock acquisition gagal** ([po-approval-policy-race.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/apps/api/src/test/purchase/po/po-approval-policy-race.test.ts#L298-L303)): **[Certain]** jika `takeSharedPolicyLock(tx)` reject sebelum `locked()` dipanggil, `await holding` akan menunggu hingga timeout test karena `holder` tidak ikut di-race dengan `holding`.
- **Low — Type cast `as never` pada `createDraft`** ([po-approval-policy-race.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/apps/api/src/test/purchase/po/po-approval-policy-race.test.ts#L289-L292)): **[Certain]** `as never` menonaktifkan pemeriksaan tipe TypeScript pada objek input draft di test.

### Cakupan
- **[Certain]** `await holding` menjamin `holder` sudah memegang `takeSharedPolicyLock(tx)` sebelum `Promise.all` memanggil `submit`, dan `release()` baru berjalan di `finally` setelah `Promise.race` serta seluruh assertion selesai.
- **[Certain]** Dua PO terpisah (`first` dan `second.slug`) dijalankan paralel, dipastikan tidak terkena timeout `sleep(5_000)`, sama-sama berstatus `"PENDING_APPROVAL"`, dan memiliki `slug` yang berbeda.

### Keterbatasan
- **[Certain]** Review hanya memeriksa diff `bc57b1dfa` tanpa membaca keseluruhan [po-approval-policy-race.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/apps/api/src/test/purchase/po/po-approval-policy-race.test.ts) dan tanpa menjalankan tool atau test; klaim hasil (`16 pass, 0 fail`, `API typecheck exit 0`) berasal dari laporan worker.
- **[Likely]** Perilaku helper yang tidak ada dalam diff (`completeDraft`, `createDraft`, `completeDraftForGate`, `takeSharedPolicyLock`, `submit`, dan nilai resolve `"pending"` pada `sleep(5_000)`) disimpulkan dari pemakaiannya di dalam diff.

## Author dispositions

The concurrency scenario is verified and the reviewer approved the test-only delta.
Accept the residual low findings as test harness limitations. Release the held lock in the
failure path and retain the bounded transaction and test timeouts. Leave production code unchanged.
