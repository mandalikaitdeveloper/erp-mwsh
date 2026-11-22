import { useRef, useState, type ChangeEvent } from "react";
import { FileJson, Upload } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api";
import type { ResponseSsoCatalogPreviewDTO, SsoCatalogManifestDTO } from "@erp/shared/integration/client/catalog/catalog.schema";
import { formErrorMessage } from "../integration-client-form.schema";
import { useFormIntegrationSsoCatalog } from "../use.integration-client";
import { readSsoCatalogFile, ssoCatalogIssuesOf, type SsoCatalogIssueLine } from "./sso-catalog.file";

interface Props {
    code: string;
    name: string;
    open: boolean;
    onClose: () => void;
}

type DiffItem = ResponseSsoCatalogPreviewDTO["added"][number];
type ChangedItem = ResponseSsoCatalogPreviewDTO["changed"][number];

const LISTS = [
    ["added", "Baru"],
    ["retired", "Tidak dipakai lagi"],
    ["removed", "Dihapus"],
    ["revived", "Aktif kembali"],
] as const;

const FIELD_LABELS = { description: "Deskripsi", group: "Grup", level: "Level", depends_on: "Butuh" } as const;

const listText = (value: string | string[]): string => (Array.isArray(value) ? (value.length > 0 ? value.join(", ") : "—") : value);

// "Berubah" shows each field that differs, old → new.
const changesOf = (item: ChangedItem): string[] =>
    (Object.keys(FIELD_LABELS) as Array<keyof typeof FIELD_LABELS>)
        .filter((field) => listText(item.old[field]) !== listText(item.new[field]))
        .map((field) => `${FIELD_LABELS[field]}: ${listText(item.old[field])} → ${listText(item.new[field])}`);

function DiffTable({ title, items }: { title: string; items: DiffItem[] }) {
    return (
        <section className="flex flex-col gap-1.5">
            <h3 className="text-sm font-bold">{title} ({items.length})</h3>
            {items.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">Tidak ada.</p>
            ) : (
                <Table>
                    <TableHeader><TableRow><TableHead>Key</TableHead><TableHead>Deskripsi</TableHead></TableRow></TableHeader>
                    <TableBody>
                        {items.map((item) => (
                            <TableRow key={item.key}>
                                <TableCell className="font-mono text-xs">{item.key}</TableCell>
                                <TableCell>{item.description}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
        </section>
    );
}

function ChangedTable({ items }: { items: ChangedItem[] }) {
    return (
        <section className="flex flex-col gap-1.5">
            <h3 className="text-sm font-bold">Berubah ({items.length})</h3>
            {items.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">Tidak ada.</p>
            ) : (
                <Table>
                    <TableHeader><TableRow><TableHead>Key</TableHead><TableHead>Perubahan</TableHead></TableRow></TableHeader>
                    <TableBody>
                        {items.map((item) => (
                            <TableRow key={item.key}>
                                <TableCell className="font-mono text-xs">{item.key}</TableCell>
                                <TableCell>
                                    <ul className="flex flex-col gap-0.5">{changesOf(item).map((line) => <li key={line} className="break-all">{line}</li>)}</ul>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
        </section>
    );
}

// Two steps (D1): pick a .json file, then read the diff from the server. The browser sends the parsed JSON; ERP stores no file (N5).
export function SsoCatalogUploadDialog({ code, name, open, onClose }: Props) {
    const { preview: previewMutation, apply } = useFormIntegrationSsoCatalog();
    const fileInput = useRef<HTMLInputElement>(null);
    const [file, setFile] = useState<{ name: string; size: number } | null>(null);
    const [manifest, setManifest] = useState<SsoCatalogManifestDTO | null>(null);
    const [preview, setPreview] = useState<ResponseSsoCatalogPreviewDTO | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);
    const [issues, setIssues] = useState<SsoCatalogIssueLine[]>([]);
    const [message, setMessage] = useState<string | null>(null);
    const [conflict, setConflict] = useState(false);
    const busy = previewMutation.isPending || apply.isPending;

    const clearFeedback = () => { setFileError(null); setIssues([]); setMessage(null); setConflict(false); };
    const close = () => {
        setFile(null); setManifest(null); setPreview(null); clearFeedback();
        previewMutation.reset(); apply.reset();
        onClose();
    };

    const onPick = async (event: ChangeEvent<HTMLInputElement>) => {
        const picked = event.target.files?.[0];
        event.target.value = "";
        if (!picked) return;
        clearFeedback();
        setPreview(null);
        const result = await readSsoCatalogFile(picked);
        setFile({ name: picked.name, size: picked.size });
        if (result.ok) {
            setManifest(result.manifest);
        } else {
            setManifest(null);
            setFileError(result.message);
        }
    };

    const showError = (error: unknown) => {
        const lines = ssoCatalogIssuesOf(error);
        if (lines.length > 0) setIssues(lines);
        else setMessage(formErrorMessage(error));
    };

    const runPreview = async () => {
        if (!manifest) return;
        clearFeedback();
        try {
            setPreview(await previewMutation.mutateAsync({ code, manifest }));
        } catch (error) {
            setPreview(null);
            showError(error);
        }
    };

    const runApply = async () => {
        if (!manifest || !preview) return;
        clearFeedback();
        try {
            await apply.mutateAsync({ code, name, body: { manifest, catalog_version: preview.catalog_version } });
            close();
        } catch (error) {
            if (error instanceof ApiClientError && error.status === 409) setConflict(true);
            else showError(error);
        }
    };

    const kib = (size: number): string => `${Math.max(1, Math.round(size / 1024))} KiB`;

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) close(); }}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Upload className="size-5 text-primary" aria-hidden /></div>
                    <div className="text-left">
                        <DialogTitle className="text-base font-bold text-foreground">Upload katalog izin — {name}</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">Pilih file .json dari aplikasi ini. Pratinjau menunjukkan perubahan sebelum diterapkan.</DialogDescription>
                    </div>
                </DialogHeader>

                <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" aria-label="File katalog" onChange={(event) => void onPick(event)} />
                        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
                            <FileJson className="mr-1 size-3.5" aria-hidden /> Pilih file
                        </Button>
                        {file && <span className="text-sm">{file.name} <span className="text-[11px] text-muted-foreground">({kib(file.size)})</span></span>}
                        {!preview && (
                            <Button type="button" size="sm" className="ml-auto" disabled={!manifest || busy} onClick={() => void runPreview()}>
                                {previewMutation.isPending ? "Memuat pratinjau..." : "Pratinjau"}
                            </Button>
                        )}
                    </div>
                    {fileError && <p role="alert" className="text-[11px] text-destructive">{fileError}</p>}
                </div>

                {issues.length > 0 && (
                    <Alert variant="destructive">
                        <AlertTitle>File ditolak. Perbaiki file lalu upload lagi.</AlertTitle>
                        <AlertDescription>
                            <ul className="flex flex-col gap-0.5">
                                {issues.map((issue, index) => (
                                    <li key={`${issue.key ?? "file"}-${index}`}>{issue.key && <span className="font-mono">{issue.key}: </span>}{issue.message}</li>
                                ))}
                            </ul>
                        </AlertDescription>
                    </Alert>
                )}
                {message && <p role="alert" className="text-[11px] text-destructive">{message}</p>}
                {conflict && (
                    <Alert variant="destructive">
                        <AlertTitle>Katalog berubah sejak pratinjau. Pratinjau ulang sebelum menerapkan.</AlertTitle>
                        <AlertDescription>
                            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void runPreview()}>Pratinjau ulang</Button>
                        </AlertDescription>
                    </Alert>
                )}

                {preview && (
                    <div className="flex flex-col gap-4">
                        {preview.unchanged ? (
                            <p className="text-sm text-muted-foreground">Katalog sama dengan yang tersimpan. Tidak ada yang perlu diterapkan.</p>
                        ) : (
                            <>
                                <p className="text-[11px] text-muted-foreground">
                                    {preview.added.length} baru · {preview.retired.length} tidak dipakai lagi · {preview.removed.length} dihapus · {preview.revived.length} aktif kembali · {preview.changed.length} berubah
                                </p>
                                {preview.retired.length > 0 && (
                                    <Alert className="border-warning/25 bg-warning/10 text-warning">
                                        <AlertDescription className="text-warning">
                                            {preview.retired.length} izin tidak dipakai lagi. Jabatan tetap menyimpannya, tapi izin itu tidak dikirim ke aplikasi sampai aktif kembali.
                                        </AlertDescription>
                                    </Alert>
                                )}
                                {LISTS.map(([list, title]) => <DiffTable key={list} title={title} items={preview[list]} />)}
                                <ChangedTable items={preview.changed} />
                            </>
                        )}
                    </div>
                )}

                <DialogFooter>
                    <Button type="button" variant="outline" disabled={busy} onClick={close}>Batal</Button>
                    {preview && (
                        <Button type="button" variant="success" disabled={busy || preview.unchanged || conflict} onClick={() => void runApply()}>
                            {apply.isPending ? "Menerapkan..." : "Terapkan"}
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
