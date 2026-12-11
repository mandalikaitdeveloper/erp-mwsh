import { S3Client } from "bun";
import { env } from "../config/env.js";
import { StorageError } from "./errors.js";

const client = new S3Client({
    bucket: env.S3_BUCKET,
    region: env.S3_REGION,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
});

export function generateKey(module: string, entityId: string, ext: string): string {
    const clean = ext.replace(/^\./, "");
    return `${module}/${entityId}/${crypto.randomUUID()}.${clean}`;
}

export async function putObject(key: string, buf: Buffer, contentType: string): Promise<void> {
    try {
        await client.file(key).write(buf, { type: contentType });
    } catch {
        throw new StorageError("Gagal mengunggah file. Coba lagi.", "S3_UPLOAD_ERROR");
    }
}

export async function deleteObject(key: string): Promise<void> {
    try {
        await client.file(key).delete();
    } catch {
        throw new StorageError("Gagal menghapus file. Coba lagi.", "S3_DELETE_ERROR");
    }
}

export function presignUrl(
    key: string,
    expiresIn: number = env.S3_PRESIGNED_TTL_SEC,
    options: { contentDisposition?: string } = {},
): string {
    return client.file(key).presign({ method: "GET", expiresIn, ...options });
}

export function presignPutUrl(
    key: string,
    contentType: string,
    expiresIn: number = env.S3_PRESIGNED_TTL_SEC,
): string {
    return client.file(key).presign({ method: "PUT", type: contentType, expiresIn });
}

export function keyFromUrl(url: string): string {
    return new URL(url).pathname.replace(/^\/+/, "");
}
