# CODE review rounds 2 and 3: production batches (Codex gpt-6-luna medium)

Round 2 (commit fc21fbbf8): REVISE with one finding; the rejection of BE F1, and FE F1 to F3, held. Raw output: /tmp/purchase-production-batch/out-code-r2.md
Round 3: see the verdict line at the end.

## Dispositions

- **R2 F1 (medium, FS12, PB-BR10): an uncertain result could be bypassed by closing and reopening the dialog.** Accepted. While the answer is uncertain `requestOpenChange` refuses to close (Esc, overlay, and `Batal`), and `Batal` is disabled. A successful `Muat ulang` releases it. Test: `tracking-batch-dialog.test.tsx` → `the dialog cannot be closed while the answer is uncertain`.

- **R3 F1 (medium, FS12): switching from Produksi to Pengiriman and back remounts the dialog without the lock.** Rejected. The `view` of `TrackingDetail` is fixed per route: `src/app/(application)/purchase/tracking/$poSlug/index.tsx` mounts the production view with `key={poSlug}`, and PO Delivery is another route. The state `editing` and the dialog live inside one mount, so no switch happens within a mount; moving to PO Delivery is a navigation, which the reviewer accepts as leaving the page. The detail is read again on mount, so a reopened dialog starts from the server state, not from the stale one.
