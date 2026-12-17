import { Fragment, useEffect, useMemo, useState } from "react";
import { ArrowRight, BookOpen, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { backendOrigin } from "@/lib/ssr";
import type { IntegrationScopeDTO } from "@erp/shared/integration/scope";
import { scopePillLabel } from "../integration-client.labels";
import {
    INTEGRATION_OPENAPI_FILENAME, INTEGRATION_OPENAPI_RAW, integrationApiDoc as doc, isCursorCatalog, sharedParamsOf,
    type DocEndpoint, type DocWriteEndpoint,
} from "../integration-docs.openapi";
import { ENDPOINT_PURPOSE, ERROR_GUIDE, SYNC_SCHEDULE } from "../integration-docs.content";
import { buildIntegrationSamples } from "../integration-docs.samples";
import {
    Bullets, CodeBlock, CopyLine, DocSection, ErrorTable, FieldTable, InlineCode, MoreDetail, ParamTable,
} from "./integration-docs.parts";
import { pill } from "./table/columns";

// OpenAPI hanya memuat security bearer; scope per endpoint diturunkan dari tag operasi.
// A tag lists every scope that opens it; one of them is enough.
const TAG_SCOPES: Record<string, readonly IntegrationScopeDTO[]> = {
    catalog: ["integration:catalog:read"],
    "outlet-stock": ["integration:outlet-stock:read"],
    "stock-document": ["integration:stock:write"],
    warehouse: ["integration:warehouse:read"],
    outlet: ["integration:outlet:read"],
};

const FLOW = ["Frontend POS / Ecommerce", "Backend Anda (menyimpan key)", "ERP"];

const STEPS = [
    { title: "Buat API key", detail: "Klik Buat API Key di atas. Salin key segera. ERP menampilkan key satu kali." },
    { title: "Simpan di server", detail: "Simpan key sebagai ERP_API_KEY di env server backend. Jangan simpan key di frontend." },
    { title: "Panggil API", detail: "Kirim header Authorization: Bearer <key> dari backend Anda." },
];

const ENVELOPE_EXAMPLE = `{
  "status": "success",
  "data": {
    "items": [ { "code": "GOR-30", "name": "...", "...": "..." } ],
    "next_cursor": "JTdCJTIybSUy...",
    "server_time": "2026-10-15T08:38:22.051Z"
  }
}`;

const STOCK_ENVELOPE_EXAMPLE = `{
  "status": "success",
  "data": {
    "outlet": { "slug": "outlet-kemang", "code": "KMG", "name": "Outlet Kemang", "type": "RETAIL" },
    "items": [ { "fg_code": "GOR-30", "fg_name": "...", "qty": 12, "updated_at": "2026-10-03T02:10:00.000Z" } ],
    "last_updated_at": "2026-10-03T02:10:00.000Z",
    "next_cursor": null,
    "server_time": "2026-10-16T08:00:00.000Z"
  }
}`;

const ERROR_EXAMPLE = `{
  "success": false,
  "error": "UnauthorizedError",
  "message": "Invalid API key",
  "code": "INTEGRATION_UNAUTHORIZED",
  "requestId": "f1c6d9d4-cf21-46a8-9a24-d7655f77333a"
}`;

// Origin backend sama dengan yang dipakai apiFetch di browser ("" = same-origin); SSR memakai placeholder
// karena origin server (API_URL) bisa berupa alamat internal.
function useIntegrationBaseUrl(): string {
    const [origin, setOrigin] = useState("https://<host-erp>");
    useEffect(() => setOrigin(backendOrigin() || window.location.origin), []);
    return `${origin}${doc.serverPath}`;
}

const downloadOpenApi = () => {
    const url = URL.createObjectURL(new Blob([INTEGRATION_OPENAPI_RAW], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = INTEGRATION_OPENAPI_FILENAME;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

type EndpointHeadingProps = { endpoint: DocEndpoint | DocWriteEndpoint; scopes: IntegrationScopeDTO[] };

// Method, path, scope, and a warning when the client lacks the scope; shared by read and write endpoints.
function EndpointHeading({ endpoint, scopes }: EndpointHeadingProps) {
    const accepted = TAG_SCOPES[endpoint.tag] ?? [];
    const granted = accepted.length === 0 || accepted.some((scope) => scopes.includes(scope));
    const methodTone = endpoint.method === "GET" ? "border-success/25 bg-success/10 text-success" : "border-primary/25 bg-primary/10 text-primary";
    return (
        <div className="flex flex-wrap items-center gap-2">
            <span className={cn(pill, methodTone)}>{endpoint.method}</span>
            <span className="break-all font-mono text-sm font-bold text-foreground">{endpoint.path}</span>
            {accepted.map((scope) => <span key={scope} className={cn(pill, "border-info/25 bg-info/10 text-info")}>{scopePillLabel(scope)}</span>)}
            {!granted && <span className={cn(pill, "border-warning/25 bg-warning/10 text-warning")}>Client ini belum punya izin</span>}
        </div>
    );
}

// Parameter katalog identik → tampil sekali; endpoint lain menampilkan parameternya sendiri.
const sharedParams = sharedParamsOf(doc.endpoints.filter(isCursorCatalog));

export function IntegrationDocs({ scopes }: { scopes: IntegrationScopeDTO[] }) {
    const baseUrl = useIntegrationBaseUrl();
    const samples = useMemo(() => buildIntegrationSamples(baseUrl), [baseUrl]);
    const firstPath = doc.endpoints[0]?.path ?? "";

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-6">
                <div className="flex items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><BookOpen className="size-5 text-primary" /></div>
                    <div>
                        <h2 className="text-base font-bold">Dokumentasi Integrasi</h2>
                        <p className="text-[11px] text-muted-foreground">Untuk developer backend aplikasi Anda · OpenAPI v{doc.version}</p>
                    </div>
                </div>
                <Button size="sm" variant="outline" onClick={downloadOpenApi}>
                    <Download className="mr-1 size-3.5" /> Unduh OpenAPI (JSON)
                </Button>
            </CardHeader>
            <CardContent className="border-t border-border p-4 md:p-6">
                <Tabs defaultValue="start" className="gap-6">
                    <div className="overflow-x-auto">
                        <TabsList>
                            <TabsTrigger value="start">Mulai</TabsTrigger>
                            <TabsTrigger value="endpoints">Endpoint</TabsTrigger>
                            <TabsTrigger value="sync">Sinkronisasi</TabsTrigger>
                            <TabsTrigger value="errors">Error</TabsTrigger>
                            <TabsTrigger value="code">Contoh Kode</TabsTrigger>
                        </TabsList>
                    </div>

                    <TabsContent value="start" className="flex flex-col gap-6">
                        <p className="text-sm text-foreground">
                            API ini dipanggil oleh <b>server backend</b> aplikasi Anda, tidak pernah langsung dari kasir, mobile, atau browser.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                            {FLOW.map((node, index) => (
                                <Fragment key={node}>
                                    {index > 0 && <ArrowRight className="size-4 text-muted-foreground" aria-hidden />}
                                    <span className={cn("rounded-md border px-3 py-1.5 text-xs font-bold text-foreground", index === 1 ? "border-info/25 bg-info/10" : "border-border bg-muted/50")}>{node}</span>
                                </Fragment>
                            ))}
                        </div>
                        <div className="grid gap-3 md:grid-cols-3">
                            {STEPS.map((step, index) => (
                                <div key={step.title} className="flex gap-3 rounded-md border border-border p-4">
                                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground tabular-nums">{index + 1}</span>
                                    <div>
                                        <p className="text-sm font-bold text-foreground">{step.title}</p>
                                        <p className="mt-1 text-sm text-muted-foreground">{step.detail}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="grid gap-4 md:grid-cols-2">
                            <CopyLine label="Base URL" value={baseUrl} />
                            <CopyLine label="Header" value={`Authorization: Bearer ${doc.bearerFormat}`} />
                        </div>
                        <DocSection title="Tes koneksi" hint="Jalankan perintah ini dari terminal server Anda. Response 200 berarti key benar. Perintah ini memanggil katalog; client tanpa scope katalog mendapat 403.">
                            <CodeBlock label="perintah tes" code={`curl -H "Authorization: Bearer $ERP_API_KEY" \\\n  "${baseUrl}${firstPath}?take=5"`} />
                            <CodeBlock label="perintah cek stok" code={`curl -H "Authorization: Bearer $ERP_API_KEY" \\\n  "${baseUrl}/outlets/<code-outlet>/stock?fg_codes=<code-fg>"`} />
                        </DocSection>
                    </TabsContent>

                    <TabsContent value="endpoints" className="flex flex-col gap-6">
                        <div className="flex flex-col gap-3">
                            {doc.endpoints.map((endpoint) => (
                                <div key={endpoint.operationId} className="flex flex-col gap-2 rounded-md border border-border p-4">
                                    <EndpointHeading endpoint={endpoint} scopes={scopes} />
                                    <p className="text-sm text-muted-foreground">{ENDPOINT_PURPOSE[endpoint.operationId] ?? endpoint.summary}</p>
                                    <MoreDetail label={`Lihat field response (${(doc.schemas[endpoint.itemSchema]?.length ?? 0) + endpoint.envelopeFields.length})`}>
                                        <div className="flex flex-col gap-3">
                                            {!(sharedParams && isCursorCatalog(endpoint)) && <ParamTable params={endpoint.params} />}
                                            {endpoint.envelopeFields.length > 0 && <FieldTable fields={endpoint.envelopeFields} />}
                                            <FieldTable fields={doc.schemas[endpoint.itemSchema] ?? []} />
                                        </div>
                                    </MoreDetail>
                                </div>
                            ))}
                            {doc.writeEndpoints.map((endpoint) => (
                                <div key={endpoint.operationId} className="flex flex-col gap-2 rounded-md border border-border p-4">
                                    <EndpointHeading endpoint={endpoint} scopes={scopes} />
                                    <p className="text-sm text-muted-foreground">{ENDPOINT_PURPOSE[endpoint.operationId] ?? endpoint.summary}</p>
                                    <p className="text-sm text-muted-foreground">
                                        Endpoint ini mengubah stok ERP. Body, idempotensi, dan daftar error ada di <InlineCode>docs/integration/README.md</InlineCode> dan file OpenAPI (tombol Unduh OpenAPI di atas).
                                    </p>
                                </div>
                            ))}
                        </div>
                        <DocSection title="Aturan stok outlet" hint="Baca aturan ini sebelum memakai endpoint stok outlet.">
                            <Bullets items={[
                                <>Stok saat ini adalah saldo live stok item di outlet: kondisi GOOD ditambah kondisi RETURN. Response tidak berisi periode stok.</>,
                                <>ERP mengubah stok outlet saat admin mengirim atau menerima transfer item, dan saat client dengan izin Dokumen stok (tulis) mengirim dokumen stok. Di outlet yang belum diatur untuk client, adjust, pindah kondisi, dan Impor Penjualan Outlet juga mengubah stok. Tanpa dokumen stok, penjualan di outlet tidak mengurangi stok ERP.</>,
                                <>Baca <InlineCode>last_updated_at</InlineCode> untuk menilai umur data stok outlet.</>,
                                <><InlineCode>qty</InlineCode> menghitung stok GOOD dan RETURN. Stok reject tidak dihitung. Saldo tidak pernah negatif. Item tanpa saldo di outlet memberi <InlineCode>qty</InlineCode> 0 dan <InlineCode>updated_at</InlineCode> null.</>,
                                <>Bila ERP mengirim 404, cari outlet di katalog dengan <InlineCode>slug</InlineCode> yang Anda simpan. Ambil <InlineCode>code</InlineCode> terbaru, lalu ulangi request.</>,
                            ]} />
                        </DocSection>
                        {sharedParams && (
                            <DocSection title="Parameter katalog" hint="Semua opsional dan berlaku untuk kedua endpoint katalog di atas.">
                                <ParamTable params={sharedParams} />
                            </DocSection>
                        )}
                        <MoreDetail label="Lihat bentuk response katalog">
                            <CodeBlock label="bentuk response katalog" code={ENVELOPE_EXAMPLE} />
                        </MoreDetail>
                        <MoreDetail label="Lihat bentuk response stok outlet">
                            <CodeBlock label="bentuk response stok outlet" code={STOCK_ENVELOPE_EXAMPLE} />
                        </MoreDetail>
                    </TabsContent>

                    <TabsContent value="sync" className="flex flex-col gap-6">
                        <p className="text-sm text-foreground">Sync menjaga katalog di database Anda sama dengan ERP. Jalankan tiga jadwal ini. Endpoint stok outlet bukan untuk sync: panggil endpoint itu saat Anda butuh stok terbaru.</p>
                        <div className="grid gap-3 md:grid-cols-3">
                            {SYNC_SCHEDULE.map((item) => (
                                <div key={item.when} className="rounded-md border border-border p-4">
                                    <p className="text-[10px] font-extrabold uppercase text-primary">{item.when}</p>
                                    <p className="mt-1 text-sm font-bold text-foreground">{item.title}</p>
                                    <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>
                                </div>
                            ))}
                        </div>
                        <DocSection title="3 aturan penting">
                            <Bullets items={[
                                <>Ulangi request dengan <InlineCode>cursor=next_cursor</InlineCode> sampai <InlineCode>next_cursor</InlineCode> bernilai null.</>,
                                <>Simpan <InlineCode>server_time</InlineCode> dari halaman pertama sebagai watermark, tetapi hanya jika semua halaman berhasil.</>,
                                <>Bila <InlineCode>deleted_at</InlineCode> terisi, ERP sudah menghapus record itu. Hapus atau sembunyikan record itu di sisi Anda.</>,
                            ]} />
                        </DocSection>
                        <MoreDetail label="Aturan lengkap">
                            <Bullets items={[
                                <>Bila run gagal di tengah, pertahankan watermark lama dan ulangi dari awal.</>,
                                <>Finished goods memakai <InlineCode>code</InlineCode> (kode SKU item) sebagai kunci upsert dan tidak punya <InlineCode>slug</InlineCode>. Outlet tetap memakai <InlineCode>slug</InlineCode>.</>,
                                <>Cursor finished goods dari sebelum pembaruan ini memberi 422. Mulai ulang dengan full sync tanpa cursor.</>,
                                <>Jangan ambil watermark dari <InlineCode>max(updated_at)</InlineCode>. Record yang ERP buat selama sync dapat terlewat.</>,
                                <>ERP tetap mengirim barang nonaktif dengan status seperti <InlineCode>DISCONTINUE</InlineCode>.</>,
                                <>Incremental sync tidak mengirim penghapusan permanen. Incremental sync juga tidak mengirim perubahan nama kategori, unit, atau ukuran. Full sync malam mengambil perubahan ini.</>,
                                <>Jangan lakukan rekonsiliasi dari hasil yang memakai <InlineCode>codes</InlineCode> atau <InlineCode>search</InlineCode>.</>,
                                <>Tulis <InlineCode>updated_since</InlineCode> dengan akhiran <InlineCode>Z</InlineCode>, atau URL-encode tanda <InlineCode>+</InlineCode>.</>,
                            ]} />
                        </MoreDetail>
                    </TabsContent>

                    <TabsContent value="errors" className="flex flex-col gap-6">
                        <ErrorTable rows={ERROR_GUIDE} />
                        <Bullets items={[
                            <>Catat <InlineCode>requestId</InlineCode> dari setiap response error dan sertakan saat melapor ke tim ERP.</>,
                            <>Batas default 600 request per menit per client.</>,
                            <>Ganti key tanpa downtime: buat key baru, deploy ke server, lalu revoke key lama. Maksimal 2 key aktif.</>,
                        ]} />
                        <MoreDetail label="Lihat contoh response error">
                            <CodeBlock label="contoh error" code={ERROR_EXAMPLE} />
                        </MoreDetail>
                    </TabsContent>

                    <TabsContent value="code" className="flex flex-col gap-6">
                        <Tabs defaultValue={samples[0]!.id}>
                            <TabsList>
                                {samples.map((sample) => <TabsTrigger key={sample.id} value={sample.id}>{sample.label}</TabsTrigger>)}
                            </TabsList>
                            {samples.map((sample) => (
                                <TabsContent key={sample.id} value={sample.id} className="flex flex-col gap-2">
                                    <p className="text-sm text-muted-foreground">{sample.description}</p>
                                    <CodeBlock label={`contoh ${sample.label}`} code={sample.code} tall />
                                </TabsContent>
                            ))}
                        </Tabs>
                        <DocSection title="Atau generate client dari file OpenAPI" hint="Unduh file dengan tombol di kanan atas.">
                            <Bullets items={[
                                <><b className="text-foreground">Postman:</b> Import file ke Postman. Isi base URL dan Bearer Token.</>,
                                <><b className="text-foreground">Go:</b> <InlineCode>oapi-codegen -generate types,client -package erp {INTEGRATION_OPENAPI_FILENAME} &gt; erp.gen.go</InlineCode></>,
                                <><b className="text-foreground">TypeScript:</b> <InlineCode>bunx openapi-typescript {INTEGRATION_OPENAPI_FILENAME} -o erp.d.ts</InlineCode></>,
                            ]} />
                        </DocSection>
                    </TabsContent>
                </Tabs>
            </CardContent>
        </Card>
    );
}
