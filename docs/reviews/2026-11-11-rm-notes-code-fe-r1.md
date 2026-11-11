# RM notes — CODE review fe r1

- Reviewed commit: b5c6b887 (diff af548da0..b5c6b887 -- apps/web, 23 files)
- Reviewer: AGY CLI 1.5.3, model `gemini-3.8-flash-high` (user choice 2026-11-12), `--mode plan --sandbox`
- Author: Claude Code (claude-opus-5-5)
- Verdict: REVISE (1 high, 0 medium, 1 low)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Implementasi frontend untuk fitur catatan RM (commit `b5c6b887`) sebagian besar solid, terintegrasi rapi dengan kontrak `@erp/shared`, dan teruji menyeluruh, namun memerlukan revisi karena komponen dialog form [rm-note-dialog.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/components/rm-note-dialog.tsx#L23-L53) melanggar aturan wajib `FF01` dan `FF06` dengan mengabaikan `react-hook-form` serta `handleApiFormError` sehingga rincian kesalahan validasi 422 dari backend gagal dipetakan ke field pengguna. Selain itu, prop types pada tiga komponen baru didefinisikan secara inline alih-alih menggunakan tipe bernama `Props` (`FT06`).

Findings:
- id: F1
  severity: high
  rule: FF01, FF06
  path: apps/web/src/features/forecast/rm-note/components/rm-note-dialog.tsx:23-53
  evidence: |
    Komponen [RmNoteDialog](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/components/rm-note-dialog.tsx#L23-L53) mengabaikan aturan wajib `FF01` dengan mengelola form secara manual via `useState("")` dan elemen native `<form onSubmit=...>` alih-alih menggunakan `react-hook-form` (`useForm` + `zodResolver`) serta wrapper `<Form methods={form}>`.
    
    Konsekuensi langsungnya (`FF06` dan `ui.md` baris 74: "422 → field text"): saat endpoint mengembalikan `422 ValidationError`, blok `catch` hanya menangkap `cause.message` (`"Validasi gagal"` dari validator Hono `src/lib/validator.ts:15`) dan menampilkannya di alert bawah tanpa memetakan rincian field dari `cause.body.details` (`[{ path: ["text"], message: "Catatan maksimal 2000 karakter" }]`) melalui `handleApiFormError(cause, form.setError)`. Akibatnya, pengguna hanya melihat pesan generik `"Validasi gagal"` tanpa penjelasan field mana yang salah. Pengujian di [rm-note-dialog.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm-note/components/rm-note-dialog.test.tsx#L710) lolos semu karena memalsukan mock error dengan pesan spesifik di tingkat atas (`new ApiClientError(422, "Catatan maksimal 2000 karakter")`), bukan payload error backend riil.
  fix: |
    Refactor `RmNoteDialog` menggunakan `react-hook-form` (`useForm`, `zodResolver`), skema `RequestRmNoteSaveSchema.pick({ text: true })`, wrapper `<Form methods={form}>`, dan integrasi `handleApiFormError`:
    ```tsx
    import { useEffect } from "react";
    import { useForm } from "react-hook-form";
    import { zodResolver } from "@hookform/resolvers/zod";
    import { NotebookPen } from "lucide-react";
    import { RM_NOTE_MAX_LENGTH, RequestRmNoteSaveSchema, type ResponseRmNoteDTO } from "@erp/shared/forecast/rm/note.schema";
    import { Button } from "@/components/ui/button";
    import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
    import { Form } from "@/components/ui/form/main";
    import { Label } from "@/components/ui/label";
    import { Textarea } from "@/components/ui/textarea";
    import { handleApiFormError } from "@/lib/utils/error";
    import { formatForecastPeriod } from "@/features/forecast/components/period-label";
    import { useFormRmNote } from "../use.rm-note";
    import { formatNoteTime } from "./rm-note-format";

    interface Props {
        open: boolean;
        onOpenChange: (open: boolean) => void;
        rmSlug: string;
        rmName: string;
        rmCode: string | null;
        period: { month: number; year: number };
        note: ResponseRmNoteDTO | null;
    }

    const noteFormSchema = RequestRmNoteSaveSchema.pick({ text: true });
    type NoteFormValues = { text: string };

    export function RmNoteDialog({ open, onOpenChange, rmSlug, rmName, rmCode, period, note }: Props) {
        const save = useFormRmNote(rmSlug);
        const form = useForm<NoteFormValues>({
            resolver: zodResolver(noteFormSchema),
            defaultValues: { text: note?.text ?? "" },
        });
        const text = form.watch("text") ?? "";

        useEffect(() => {
            if (open) {
                form.reset({ text: note?.text ?? "" });
                form.clearErrors();
            }
        }, [open, form, note?.text]);

        const submit = form.handleSubmit(async (values) => {
            if (save.isPending) return;
            try {
                await save.mutateAsync({ month: period.month, year: period.year, text: values.text, version: note?.version ?? 0 });
                onOpenChange(false);
            } catch (cause) {
                const status = (cause as { status?: number }).status;
                if (status !== 409) {
                    const handled = handleApiFormError(cause, form.setError);
                    if (!handled) {
                        form.setError("text", {
                            type: "server",
                            message: cause instanceof Error ? cause.message : "Gagal menyimpan catatan. Coba lagi.",
                        });
                    }
                }
            }
        });

        const fieldError = form.formState.errors.text?.message;

        return (
            <Dialog open={open} onOpenChange={(next) => { if (!save.isPending) onOpenChange(next); }}>
                <DialogContent className="max-w-lg gap-5">
                    <DialogHeader className="flex flex-row items-start gap-3">
                        <div className="shrink-0 rounded-md bg-primary/10 p-2.5"><NotebookPen className="size-5 text-primary" /></div>
                        <div className="min-w-0 space-y-1">
                            <DialogTitle className="text-base font-bold text-foreground">Catatan RM</DialogTitle>
                            <DialogDescription className="text-sm">{rmName} · Periode {formatForecastPeriod(period.month, period.year)}</DialogDescription>
                            <p className="text-[9px] text-muted-foreground">{rmCode ?? "Tanpa kode"}</p>
                        </div>
                    </DialogHeader>
                    <Form methods={form} onSubmit={submit} className="space-y-5">
                        <div className="space-y-2">
                            <Label htmlFor="rm-note-text" className="text-[10px] font-extrabold uppercase text-muted-foreground">Catatan</Label>
                            <Textarea
                                id="rm-note-text"
                                {...form.register("text")}
                                maxLength={RM_NOTE_MAX_LENGTH}
                                rows={5}
                                aria-invalid={fieldError ? true : undefined}
                                aria-describedby="rm-note-help"
                                disabled={save.isPending}
                                className="max-h-64 text-sm"
                            />
                            <div id="rm-note-help" className="flex items-start justify-between gap-3 text-xs text-muted-foreground">
                                <span>Kosongkan untuk menghapus catatan bulan ini.</span>
                                <span className="shrink-0 tabular-nums">{text.length}/{RM_NOTE_MAX_LENGTH}</span>
                            </div>
                            {fieldError && <p role="alert" className="text-sm text-destructive">{fieldError}</p>}
                            {note && <p className="text-[11px] text-muted-foreground">Terakhir diubah oleh {note.updated_by} · {formatNoteTime(note.updated_at)}</p>}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => onOpenChange(false)}>Batal</Button>
                            <Button type="submit" disabled={save.isPending}>{save.isPending ? "Menyimpan…" : "Simpan"}</Button>
                        </div>
                    </Form>
                </DialogContent>
            </Dialog>
        );
    }
    ```

- id: F2
  severity: low
  rule: FT06
  path: apps/web/src/features/forecast/rm-note/components/rm-note-cell.tsx:13, apps/web/src/features/forecast/rm-note/components/rm-note-dialog.tsx:13, apps/web/src/features/forecast/rm-note/components/rm-note-history-dialog.tsx:13
  evidence: |
    Ketiga komponen menggunakan inline type literal `{ ... }` pada parameter fungsinya alih-alih mendeklarasikan type atau interface bernama `Props`:
    - [rm-note-cell.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/components/rm-note-cell.tsx#L13-L20): `export function RmNoteCell({ rmSlug, rmName, rmCode, period, note, readOnly = false }: { ... })`
    - [rm-note-dialog.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/components/rm-note-dialog.tsx#L13-L21): `export function RmNoteDialog({ open, onOpenChange, rmSlug, rmName, rmCode, period, note }: { ... })`
    - [rm-note-history-dialog.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/components/rm-note-history-dialog.tsx#L13-L19): `export function RmNoteHistoryDialog({ open, onOpenChange, rmSlug, rmName, period }: { ... })`
    Aturan `FT06` mensyaratkan: "MUST type props with a named Props type or interface in the component file."
  fix: |
    Deklarasikan `interface Props { ... }` atau `type Props = { ... }` secara eksplisit pada masing-masing file komponen.

Coverage:
- 23 berkas dalam slice peninjauan (`af548da0..b5c6b887`):
  - [material-columns.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/discontinue/components/material-columns.tsx): penambahan prop `period`, integrasi kolom `note` dengan `meta.label: "CATATAN"` (FU09) dan render `RmNoteCell`.
  - [material-tab.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/discontinue/components/material-tab.tsx): passing `period` ke `getDiscontinueMaterialColumns` dengan memoization dependency `[table.sortBy, table.order, table.onSort, period]`.
  - [rm-note-cell.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/components/rm-note-cell.tsx): render sel catatan, pemotongan 2 baris dengan `Tooltip` (tanpa atribut `title`), fallback em-dash `" — "`, tombol edit berpagar `<Can perm={PERMISSIONS.forecastRm.adjust}>`, tombol riwayat tanpa pagar mutasi, serta pemisahan dialog edit & history.
  - [rm-note-dialog.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/components/rm-note-dialog.tsx): dialog edit catatan satu field (DS-F04), counter panjang teks `0/2000`, pemeliharaan teks input saat reload akibat konflik 409, dan penonaktifan tombol submit saat pending.
  - [rm-note-format.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/components/rm-note-format.ts): helper `formatNoteTime` dengan `Intl.DateTimeFormat("id-ID")` tingkat modul (FD08) dan pemetaan label aksi revisi `revisionAction` ("Dibuat", "Dihapus", "Diubah").
  - [rm-note-history-dialog.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/components/rm-note-history-dialog.tsx): dialog riwayat catatan berpaginasi paged 20 (D10, FD04), filter periode (ALL vs PERIOD) dengan reset halaman 1, accessible name pada select trigger, serta status loading/empty/error.
  - [rm-note.queries.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/rm-note.queries.ts): konstanta root key `RM_NOTE_KEY = "forecast.rm.note"`, factory `queryOptions` dengan query key berpasangan `[RM_NOTE_KEY, "history", rmSlug, query]` dan `staleTime: 30_000` (sesuai `ui.md`).
  - [rm-note.service.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/rm-note.service.ts): pemanggilan API via `apiFetch`, validasi schema client-side `RequestRmNoteSaveSchema.parse`, encoding slug `encodeURIComponent`, dan tipe pengembalian eksplisit DTO shared.
  - [use.rm-note.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm-note/use.rm-note.ts): pemisahan hook READ `useRmNoteHistory` (`enabled: open`) dan WRITE `useFormRmNote` (`useMutation` dengan generic eksplisit), invalidasi prefix `forecastRmKeys.all`, `DISCONTINUE_KEY`, dan `RM_NOTE_KEY` pada `onSuccess` dan `onError` (status 409), serta notifikasi atom.
  - [columns.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/components/columns.tsx): penempatan kolom `note` sebelum aksi di Master RM dengan periode `periods[0]` (plan N8).
  - [recommendation-columns.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/components/recommendation-columns.tsx): penempatan kolom `note` pada tabel rekomendasi dengan periode `options.periods[0]`.
  - [planning-report.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/planning-report.ts): sinkronisasi label laporan `"Catatan"`, fallback em-dash, dan sanitasi HTML print.
  - 11 berkas pengujian frontend:
    - [material-tab.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/discontinue/components/material-tab.test.tsx#L83-L103): verifikasi AC10 (catatan bulan berjalan) dan AC5 (gating `forecast:rm:adjust`).
    - [discontinue-search.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/discontinue/discontinue-search.test.ts#L30-L34): verifikasi kolom laporan default mencakup `"note"`.
    - [rm-note-cell.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm-note/components/rm-note-cell.test.tsx): verifikasi interaksi sel, tooltip, gating `<Can>`, read-only prop, dan rendering aman (bebas HTML injection).
    - [rm-note-dialog.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm-note/components/rm-note-dialog.test.tsx): verifikasi counter karakter, version 0 pada first note, penanganan konflik 409, dan penutupan dialog.
    - [rm-note-history-dialog.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm-note/components/rm-note-history-dialog.test.tsx): verifikasi label revisi, filter periode, paging, query `enabled` hanya saat terbuka, dan bebas HTML injection.
    - [rm-note.queries.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm-note/rm-note.queries.test.ts): verifikasi query key dan delegasi ke service.
    - [rm-note.service.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm-note/rm-note.service.test.ts): verifikasi pemanggilan `apiFetch` secara presisi (`expect(...).toEqual([...])`) (FQ07), encoding URL slug, dan penolakan payload tidak valid sebelum request.
    - [use.rm-note.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm-note/use.rm-note.test.tsx): verifikasi alur mutasi, notifikasi tersimpan/dihapus, penanganan 409, serta invalidasi query key.
    - [columns.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm/components/columns.test.tsx#L84-L94): verifikasi posisi kolom Catatan sebelum AKSI pada Master RM.
    - [recommendation-columns.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx#L90-L103): verifikasi render sel Catatan pada grup rekomendasi dan penyembunyian aksi pada readOnly.
    - [planning-report.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm/planning-report.test.ts#L14-L27): verifikasi escaping entitas HTML (`&lt;b&gt;`) dan pembuatan query export.
- Dokumen pendukung yang diperiksa:
  - Modul docs: [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/rm-notes/README.md), [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/rm-notes/ui.md), [flow.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/rm-notes/flow.md), [api.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/rm-notes/api.md).
  - Plan: [2026-11-11-rm-notes.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-11-rm-notes.md) (tasks T5-T8, Notes N5-N8, Ledger baris 96–102).
  - Artefak keamanan: `/tmp/rm-notes/2026-11-11-rm-notes-fe-security.md` (low L1 FF08 accepted).
  - Backend route & schema reference: [note.route.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/note/note.route.ts), [note.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/note.schema.ts).

### Coverage (owasp.md)
- Idempotency: not found: catatan RM bukan transaksi mutasi uang/stok/posting dokumen sehingga `idempotency_key` n/a (FS10); replay teks identik dijamin idempoten tanpa duplikasi revisi via BR6 pada server; tombol submit dinonaktifkan saat `save.isPending`.
- Race conditions: not found: konflik versi 409 ditangani secara anggun oleh `useFormRmNote` (re-fetch otomatis) dan `RmNoteDialog` (mempertahankan teks ketikan pengguna di form sementara versi reloaded diterima untuk retry berikutnya) (BR5, AC4, AB2).
- N+1: not found: sel tabel `RmNoteCell` tidak melakukan request per baris karena data `note` dibaca sekaligus dalam batch oleh backend reader; request riwayat hanya dipicu saat dialog riwayat dibuka (`enabled: open`) (FD06, FQ07).
- A01 Access control / API1 / API5 / API7: not found: halaman diproteksi guard `forecast:rm:read`; tombol edit dibungkus `<Can perm={PERMISSIONS.forecastRm.adjust}>` sesuai izin PUT backend; tombol riwayat terbuka untuk `forecast:rm:read` sesuai izin GET backend (FS01); SSRF n/a.
- A02 Misconfiguration / API8: not found: tidak ada perubahan konfigurasi CORS, header keamanan, atau expose endpoint debug.
- A03 Supply chain: not found: tidak ada penambahan pustaka/dependency pihak ketiga baru.
- A04 Cryptography: n/a: fitur ini tidak mengelola token atau kunci kriptografi di browser (FS02).
- A05 Injection: not found: teks catatan dan revisi dirender sebagai teks murni di React (bebas XSS); cetak print diescape via fungsi `escapeHtml` di `print-report.ts` (FS03); formula CSV ditangani backend.
- A06 Insecure design / API6: not found: alur otorisasi dan version checking server-authoritative; penghapusan catatan tanpa ConfirmDialog telah disetujui dalam desain (`ui.md`) dan dicatat sebagai low L1 yang diterima pada security review.
- A07 Authentication / API2: not found: menggunakan PASETO bearer bawaan monorepo via `apiFetch`, tanpa penyimpanan token di Web Storage (FS02).
- A08 Data integrity: not found: tidak ada field otoritatif client (`created_by`, `version`, dsb.) yang dipalsukan; form hanya mengirim data input teks dan concurrency token `version` (FS09).
- A09 Logging and alerting: not found: tidak ada logging informasi sensitif atau payload ke console browser (FS06).
- A10 Exceptional conditions: found (lihat F1): penanganan error 422 tidak memetakan `body.details` via `handleApiFormError` sehingga pengguna hanya melihat pesan generik `"Validasi gagal"`.
- API3 Object properties: not found: request diparsing strict dengan `RequestRmNoteSaveSchema` sebelum dikirim; response dibatasi oleh DTO shared.
- API4 Resource consumption: not found: panjang teks dibatasi `maxLength={2000}` di textarea dan skema Zod; paginasi riwayat dibatasi `take: 20` (maksimal backend 100).
- API9 Inventory: not found: endpoint backend terdaftar di `/forecast/rm/notes/*` dan Postman collection dijadwalkan pada task T9.
- API10 Third-party APIs: n/a: tidak ada panggilan ke API pihak ketiga di browser.

Limitations:
- Sesuai instruksi `NO-SHELL RULE`, pengujian interaktif di terminal atau browser tidak dijalankan langsung; verifikasi didasarkan pada audit statis menyeluruh berkas kode, perbandingan kontrak backend/shared, saved diff `review-fe-b5c6b887.diff`, catatan ledger commit, dan artefak bukti keamanan `/tmp/rm-notes/2026-11-11-rm-notes-fe-security.md`.


## Dispositions

| Finding | Disposition | Evidence / change |
|---|---|---|
| F1 high (FF01, FF06) | accepted | Confirmed: `validator.ts:15` throws `ValidationError("Validasi gagal", issues)`, and the dialog showed only `message`. The dialog now uses `useForm` + `zodResolver(RequestRmNoteSaveSchema.pick({ text: true }))`, `<Form>`, and `TextareaForm`; 400/422 details map to the field through `handleApiFormError`; other non-409 errors go to the `errorAtom` toast. Tests now mock the real body (details), plus a 500 toast case and a client-side 2001-character case (RED 3 fail → GREEN). Lesson L133 |
| F2 low (FT06) | accepted | `RmNoteCell`, `RmNoteDialog`, and `RmNoteHistoryDialog` now type their props with a named `Props` interface |

Re-run after the fix: rm-note UI 21 pass; forecast UI 585 pass; web gate 2569 pass (0 error, 1 old F003 warn); `verify-greps.ts --include-ui` no hit.
