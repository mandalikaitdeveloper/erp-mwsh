import { describe, expect, test } from "bun:test";
import { QCAttachmentDocumentType, QCAttachmentDocumentTypeEnumSchema } from "../../enums.js";
import {
  ParamQCAttachmentSchema,
  QueryQCAttachmentDownloadSchema,
  QC_ATTACHMENT_MAX_ACTIVE,
  QC_ATTACHMENT_MAX_BYTES,
  QC_BA_MAX_ACTIVE,
  QC_BA_MAX_BYTES,
  RequestQCAttachmentSchema,
  ResponseQCAttachmentDownloadSchema,
  ResponseQCAttachmentSchema,
} from "./attachment.schema.js";

const KEY = "5d0a4b7e-3c2f-4a1b-8e9d-0f1e2d3c4b5a";

describe("QC attachment contract", () => {
  test("uses the term-document limits", () => {
    expect(QC_ATTACHMENT_MAX_BYTES).toBe(52_428_800);
    expect(QC_ATTACHMENT_MAX_ACTIVE).toBe(30);
    // lot-inspection BR52: the signed Berita Acara of one HOLD.
    expect(QC_BA_MAX_ACTIVE).toBe(5);
    expect(QC_BA_MAX_BYTES).toBe(10_485_760);
  });

  test("upload accepts a multipart version string; delete needs a reason", () => {
    const upload = RequestQCAttachmentSchema.pick({ title: true, expected_version: true, idempotency_key: true })
      .required({ title: true });
    expect(upload.parse({ title: "Foto SJ", expected_version: "3", idempotency_key: KEY }).expected_version).toBe(3);
    expect(upload.safeParse({ title: "", expected_version: "3", idempotency_key: KEY }).success).toBe(false);
    expect(upload.safeParse({ title: "x".repeat(121), expected_version: "3", idempotency_key: KEY }).success).toBe(false);
    expect(upload.safeParse({ title: "Foto", expected_version: "0", idempotency_key: KEY }).success).toBe(false);
    const remove = RequestQCAttachmentSchema.pick({ expected_version: true, idempotency_key: true, reason: true })
      .required({ reason: true });
    expect(remove.safeParse({ expected_version: 3, idempotency_key: KEY, reason: "Salah file" }).success).toBe(true);
    expect(remove.safeParse({ expected_version: 3, idempotency_key: KEY }).success).toBe(false);
  });

  test("document_type is a closed enum on the upload request, optional on the base, never null", () => {
    expect(QCAttachmentDocumentType).toEqual(["DELIVERY_NOTE", "PACKING_LIST", "OTHER", "BERITA_ACARA"]);
    const upload = RequestQCAttachmentSchema.pick({ title: true, expected_version: true, idempotency_key: true, document_type: true });
    for (const documentType of QCAttachmentDocumentType) {
      expect(upload.parse({ expected_version: "1", idempotency_key: KEY, document_type: documentType }).document_type).toBe(documentType);
    }
    expect(upload.safeParse({ expected_version: "1", idempotency_key: KEY }).success).toBe(true);
    expect(upload.safeParse({ expected_version: "1", idempotency_key: KEY, document_type: "INVOICE" }).success).toBe(false);
    expect(upload.safeParse({ expected_version: "1", idempotency_key: KEY, document_type: null }).success).toBe(false);
    expect(upload.required({ document_type: true }).safeParse({ expected_version: "1", idempotency_key: KEY }).success).toBe(false);
    expect(QCAttachmentDocumentTypeEnumSchema.safeParse("PACKING_LIST").success).toBe(true);
    expect(QCAttachmentDocumentTypeEnumSchema.safeParse("sj").success).toBe(false);
  });

  test("keeps_opening_version is an optional multipart boolean of the upload (form-templates AB7)", () => {
    const upload = { expected_version: "1", idempotency_key: KEY };
    expect(RequestQCAttachmentSchema.parse(upload).keeps_opening_version).toBeUndefined();
    expect(RequestQCAttachmentSchema.parse({ ...upload, keeps_opening_version: "true" }).keeps_opening_version).toBe(true);
    expect(RequestQCAttachmentSchema.parse({ ...upload, keeps_opening_version: "false" }).keeps_opening_version).toBe(false);
    for (const value of ["", "1", null]) expect(RequestQCAttachmentSchema.safeParse({ ...upload, keeps_opening_version: value }).success).toBe(false);
  });

  test("rejects a free owner id and an uploader field in the request", () => {
    expect(RequestQCAttachmentSchema.safeParse({ expected_version: 1, idempotency_key: KEY, owner_id: "x" }).success).toBe(false);
    expect(RequestQCAttachmentSchema.safeParse({ expected_version: 1, idempotency_key: KEY, uploaded_by: "x" }).success).toBe(false);
  });

  test("response hides the file key and allows a tombstone", () => {
    const attachment = {
      slug: "attachment-a", owner_type: "INCOMING", document_type: "DELIVERY_NOTE", title: "Foto SJ", original_name: "sj.png",
      mime_type: "image/png", size_bytes: 1024, uploaded_by: "qc@test.local", created_at: "2026-10-05T02:00:00.000Z", deleted_at: null,
    };
    expect(ResponseQCAttachmentSchema.safeParse(attachment).success).toBe(true);
    // document_type is required on the response; the API always sends it (BR1).
    const { document_type: _omitted, ...withoutType } = attachment;
    expect(ResponseQCAttachmentSchema.safeParse(withoutType).success).toBe(false);
    expect(ResponseQCAttachmentSchema.safeParse({ ...attachment, document_type: "INVOICE" }).success).toBe(false);
    expect(ResponseQCAttachmentSchema.safeParse({ ...attachment, document_type: "PACKING_LIST" }).success).toBe(true);
    expect(ResponseQCAttachmentSchema.safeParse({ ...attachment, file_key: "qc/attachment-a" }).success).toBe(false);
    expect(ResponseQCAttachmentSchema.safeParse({ ...attachment, mime_type: "text/html" }).success).toBe(false);
    expect(ResponseQCAttachmentSchema.safeParse({ ...attachment, deleted_at: "2026-10-06T02:00:00.000Z", owner_version: 4 }).success).toBe(true);
    expect(ResponseQCAttachmentDownloadSchema.safeParse({ url: "https://s3.test/qc/a?sig=1", expires_at: "2026-10-05T02:05:00.000Z" }).success).toBe(true);
  });

  test("param whitelists the owner type", () => {
    expect(ParamQCAttachmentSchema.safeParse({ owner_type: "INCOMING", owner_slug: "incoming-a" }).success).toBe(true);
    expect(ParamQCAttachmentSchema.safeParse({ owner_type: "ISSUE", owner_slug: "issue-a", attachment_slug: "attachment-a" }).success).toBe(true);
    expect(ParamQCAttachmentSchema.safeParse({ owner_type: "DECISION", owner_slug: "qcd-a" }).success).toBe(true);
    // AC6 (remove-qc-handover): the handover owner is gone from the request contract.
    expect(ParamQCAttachmentSchema.safeParse({ owner_type: "HANDOVER", owner_slug: "handover-a" }).success).toBe(false);
    expect(ParamQCAttachmentSchema.safeParse({ owner_type: "PO", owner_slug: "po-a" }).success).toBe(false);
  });

  test("download disposition accepts inline and attachment and defaults to inline", () => {
    expect(QueryQCAttachmentDownloadSchema.parse({}).disposition).toBe("inline");
    expect(QueryQCAttachmentDownloadSchema.parse({ disposition: "inline" }).disposition).toBe("inline");
    expect(QueryQCAttachmentDownloadSchema.parse({ disposition: "attachment" }).disposition).toBe("attachment");
    expect(QueryQCAttachmentDownloadSchema.safeParse({ disposition: "download" }).success).toBe(false);
    expect(QueryQCAttachmentDownloadSchema.safeParse({ disposition: "inline\r\nX-Evil: 1" }).success).toBe(false);
    expect(QueryQCAttachmentDownloadSchema.safeParse({ disposition: "inline", extra: "1" }).success).toBe(false);
  });
});
