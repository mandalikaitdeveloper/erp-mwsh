import { existsSync } from "node:fs";
import { resolve } from "node:path";

const COLLECTION_PATH = resolve(
    process.cwd(),
    "docs",
    "postman",
    "erp-mandalika.postman_collection.json",
);
const DEFAULT_UID = "56244996-5b2aac5d-638c-4709-a3e6-58f3530bb67f";
const API_BASE = "https://api.getpostman.com";

const mode = process.argv[2] ?? "push";

async function main() {
    if (!existsSync(COLLECTION_PATH)) {
        console.error(`✗ File tidak ditemukan: ${COLLECTION_PATH}`);
        process.exit(1);
    }

    const raw = await Bun.file(COLLECTION_PATH).text();
    let collection: unknown;
    try {
        collection = JSON.parse(raw);
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`✗ JSON invalid: ${msg}`);
        process.exit(1);
    }

    console.log(`✓ JSON valid (${(raw.length / 1024).toFixed(1)} KB)`);

    if (mode === "validate") {
        return;
    }

    // Push mode
    const apiKey = process.env.POSTMAN_API_KEY;
    if (!apiKey) {
        console.error(
            "✗ POSTMAN_API_KEY tidak di-set.\n" +
                "  Buat key di: https://web.postman.co/settings/me/api-keys\n" +
                "  Tambahkan ke api/.env: POSTMAN_API_KEY=PMAK-xxx",
        );
        process.exit(1);
    }

    const uid = process.env.POSTMAN_COLLECTION_UID ?? DEFAULT_UID;
    const url = `${API_BASE}/collections/${uid}`;

    console.log(`→ PUT ${url}`);

    const res = await fetch(url, {
        method: "PUT",
        headers: {
            "X-Api-Key": apiKey,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ collection }),
    });

    const data = (await res.json()) as {
        collection?: { uid?: string; name?: string };
        error?: { message?: string; name?: string };
    };

    if (!res.ok) {
        console.error(`✗ Sync gagal (HTTP ${res.status}):`);
        console.error(JSON.stringify(data, null, 2));
        process.exit(1);
    }

    console.log(
        `✓ Synced ke Postman Cloud — ${data.collection?.name ?? "(no name)"} (uid: ${data.collection?.uid ?? uid})`,
    );
    console.log("  Postman Desktop akan auto-refresh dari cloud workspace.");
}

main().catch(console.error);
