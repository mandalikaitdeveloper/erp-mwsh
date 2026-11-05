// Smoke test Integration API yang dikendalikan oleh docs/integration/openapi.v1.json:
// setiap path GET di dokumen dipanggil. Halaman di-walk lewat next_cursor dengan take maksimum path itu;
// detail (data = satu objek) dicek sekali. Tiap record dicek terhadap `required` + `additionalProperties: false`.
// Usage (apps/api, server sudah jalan):
//   ERP_API_KEY=erp_xxx_yyy [ERP_BASE_URL=http://localhost:3000] bun scripts/integration-smoke.ts
type Schema = { $ref?: string; required?: string[]; properties?: Record<string, Schema>; additionalProperties?: boolean; items?: Schema; maximum?: number };
type Parameter = { name: string; in: string; schema: Schema };
type Operation = { operationId: string; parameters?: Parameter[]; responses: Record<string, { content?: Record<string, { schema: Schema }> }> };
type Doc = { servers: { url: string }[]; paths: Record<string, { get?: Operation }>; components: { schemas: Record<string, Schema> } };

const apiKey = process.env.ERP_API_KEY;
if (!apiKey) throw new Error("Set ERP_API_KEY (jalankan scripts/seed-integration-client.ts untuk membuatnya).");
const doc = (await Bun.file(new URL("../../../docs/integration/openapi.v1.json", import.meta.url)).json()) as Doc;
const base = `${process.env.ERP_BASE_URL ?? "http://localhost:3000"}${doc.servers[0]!.url}`;
const headers = { Authorization: `Bearer ${apiKey}` };
const resolve = (s: Schema): Schema => (s.$ref ? doc.components.schemas[s.$ref.split("/").pop()!]! : s);

const problemsOf = (item: Record<string, unknown>, schema: Schema): string[] => [
    ...(schema.required ?? []).filter((k) => !(k in item)).map((k) => `field wajib hilang: ${k}`),
    ...(schema.additionalProperties === false ? Object.keys(item).filter((k) => !(k in (schema.properties ?? {}))).map((k) => `field tak terdokumentasi: ${k}`) : []),
];

let failed = false;
const unauth = await fetch(`${base}${Object.keys(doc.paths)[0]}`);
console.log(`[${unauth.status === 401 ? "OK" : "FAIL"}] tanpa key → ${unauth.status} (harus 401)`);
failed ||= unauth.status !== 401;

// Nilai untuk path param: diambil dari record pertama daftarnya. SKIP hanya bila daftar menjawab 200 dan kosong;
// hasil lain adalah FAIL (plan N6).
type LookupResult = { kind: "value"; value: string } | { kind: "empty" } | { kind: "failed" };
const LOOKUPS: Record<string, { listPath: string; field: string; label: string; empty: string }> = {
    "{code}": { listPath: "/catalog/outlets?take=1", field: "code", label: "code outlet", empty: "katalog outlet kosong" },
    "{po_number}": { listPath: "/purchase-orders?take=1", field: "po_number", label: "nomor PO", empty: "daftar PO kosong" },
};
const lookups = new Map<string, LookupResult>();
for (const [param, lookup] of Object.entries(LOOKUPS)) {
    if (!Object.keys(doc.paths).some((path) => path.includes(param))) continue;
    const res = await fetch(`${base}${lookup.listPath}`, { headers });
    const body = res.status === 200 ? ((await res.json().catch(() => undefined)) as { data?: { items?: unknown } } | undefined) : undefined;
    const items = Array.isArray(body?.data?.items) ? (body.data.items as Record<string, unknown>[]) : undefined;
    const value = items?.[0]?.[lookup.field];
    if (!items) {
        console.log(`[FAIL] lookup ${lookup.label} → HTTP ${res.status}`);
        failed = true;
        lookups.set(param, { kind: "failed" });
    } else if (items.length === 0) {
        lookups.set(param, { kind: "empty" });
    } else if (typeof value === "string" && value.length > 0) {
        lookups.set(param, { kind: "value", value });
    } else {
        // A non-empty list whose first record has no usable identifier is a contract failure, not a skip.
        console.log(`[FAIL] lookup ${lookup.label} → record pertama tanpa ${lookup.field}`);
        failed = true;
        lookups.set(param, { kind: "failed" });
    }
}

const takeOf = (operation: Operation): number => operation.parameters?.find((param) => param.name === "take")?.schema.maximum ?? 100;

for (const [path, ops] of Object.entries(doc.paths)) {
    const operation = ops.get;
    if (!operation) continue;
    const param = Object.keys(LOOKUPS).find((key) => path.includes(key));
    const found = param ? lookups.get(param) : undefined;
    if (param && found?.kind === "failed") continue;
    if (param && found?.kind === "empty") { console.log(`[SKIP] ${operation.operationId} ${path} → ${LOOKUPS[param]!.empty}`); continue; }
    const url = `${base}${param && found?.kind === "value" ? path.replace(param, encodeURIComponent(found.value)) : path}`;
    const data = resolve(operation.responses["200"]!.content!["application/json"]!.schema).properties!.data!;
    const problems: string[] = [];

    if (data.$ref) {
        // Detail: data adalah satu objek, tanpa cursor.
        const res = await fetch(url, { headers });
        if (res.status !== 200) problems.push(`HTTP ${res.status}: ${await res.text()}`);
        else {
            const body = (await res.json()) as { data: Record<string, unknown> };
            problems.push(...problemsOf(body.data, resolve(data)).map((p) => `${String(body.data.slug)}: ${p}`));
        }
        console.log(`[${problems.length ? "FAIL" : "OK"}] ${operation.operationId} ${path} → 1 objek`);
    } else {
        const itemSchema = resolve(resolve(data).properties!.items!.items!);
        const take = takeOf(operation);
        let cursor: string | null = null, pages = 0, count = 0;
        do {
            const res = await fetch(`${url}?take=${take}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { headers });
            if (res.status !== 200) { problems.push(`HTTP ${res.status}: ${await res.text()}`); break; }
            const { data: page } = (await res.json()) as { data: { items: Record<string, unknown>[]; next_cursor: string | null } };
            for (const item of page.items) problems.push(...problemsOf(item, itemSchema).map((p) => `${String(item.slug ?? item.fg_slug)}: ${p}`));
            cursor = page.next_cursor; pages++; count += page.items.length;
        } while (cursor);
        console.log(`[${problems.length ? "FAIL" : "OK"}] ${operation.operationId} ${path} → ${count} item, ${pages} halaman`);
    }
    for (const p of problems.slice(0, 10)) console.log(`    ${p}`);
    failed ||= problems.length > 0;
}
process.exit(failed ? 1 : 0);
