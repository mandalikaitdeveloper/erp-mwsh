import { z } from "zod";
import prisma from "../../../../../config/prisma.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import {
  decodeRecipeCsvText,
  FGRecipeImportRowSchema,
  RecipeImportIssueSchema,
  ResponseFGRecipeImportPreviewSchema,
  type RecipeImportGroupDTO,
  type RecipeImportIssueDTO,
  type RecipeImportPreviewRowDTO,
  type ResponseFGRecipeImportPreviewDTO,
} from "@erp/shared/forecast/recipe/import/import.schema";
import { parseRecipeCsv } from "./import-parse.shared.js";

const PREFIX = "recipe:import";
const ORPHAN_ERROR_MAX_LENGTH = 200;

type PreviewRowWork = {
  preview: RecipeImportPreviewRowDTO;
  groupCode: string | null;
  parsed: z.output<typeof FGRecipeImportRowSchema> | null;
};

const normalizedCell = (value: string): string => decodeRecipeCsvText(value).trim();

const issue = (rowNumber: number, message: string): RecipeImportIssueDTO =>
  RecipeImportIssueSchema.parse({ row_number: rowNumber, message });

const addRowIssue = (row: RecipeImportPreviewRowDTO, message: string): RecipeImportIssueDTO => {
  const rowIssue = issue(row.row_number, message);
  row.errors.push(rowIssue);
  return rowIssue;
};

const fingerprint = (value: Pick<ResponseFGRecipeImportPreviewDTO, "groups" | "rows" | "orphan_errors">): string =>
  new Bun.CryptoHasher("sha256")
    .update(JSON.stringify({ groups: value.groups, rows: value.rows, orphan_errors: value.orphan_errors }))
    .digest("hex");

export const preview = async (
  buffer: Buffer,
  actorEmail: string,
): Promise<ResponseFGRecipeImportPreviewDTO> => {
  const csv = parseRecipeCsv(buffer);
  const groupsByCode = new Map<string, RecipeImportGroupDTO>();
  const workRows: PreviewRowWork[] = [];
  const previewRowByNumber = new Map<number, RecipeImportPreviewRowDTO>();
  const orphanErrors: RecipeImportIssueDTO[] = [];

  for (const source of csv.rows) {
    const rawFgCode = source.values["FG CODE"] ?? "";
    const rawBarcode = source.values["RM BARCODE"] ?? "";
    const normalizedFgCode = normalizedCell(rawFgCode);
    const normalizedBarcode = normalizedCell(rawBarcode);
    const rawDescription = normalizedCell(source.values.DESCRIPTION ?? "");
    const rawQuantity = source.values.QUANTITY ?? "";
    const rawFlag = source.values["USE SIZE CALC"] ?? "";
    const parsed = FGRecipeImportRowSchema.safeParse({
      "FG CODE": rawFgCode,
      DESCRIPTION: source.values.DESCRIPTION ?? "",
      "RM BARCODE": rawBarcode,
      QUANTITY: rawQuantity,
      "USE SIZE CALC": rawFlag,
    });

    const previewRow: RecipeImportPreviewRowDTO = {
      row_number: source.row_number,
      fg_code: normalizedFgCode,
      rm_barcode: normalizedBarcode,
      description: rawDescription || null,
      quantity_text: rawQuantity,
      use_size_calc_text: rawFlag,
      errors: [],
    };
    previewRowByNumber.set(previewRow.row_number, previewRow);
    const groupable = normalizedFgCode.length > 0 && normalizedFgCode.length <= 255;
    if (!groupable) {
      const message = normalizedFgCode.length > 255
        ? "FG CODE melebihi batas 255 karakter"
        : "FG CODE wajib diisi";
      const orphan = issue(source.row_number, message.slice(0, ORPHAN_ERROR_MAX_LENGTH));
      orphanErrors.push(orphan);
      previewRow.errors.push(orphan);
      workRows.push({ preview: previewRow, groupCode: null, parsed: parsed.success ? parsed.data : null });
      continue;
    }

    let group = groupsByCode.get(normalizedFgCode);
    if (!group) {
      group = {
        fg_code: normalizedFgCode,
        fg_id: null,
        description: parsed.success ? parsed.data.DESCRIPTION ?? null : rawDescription || null,
        row_numbers: [],
        items: [],
        errors: [],
      };
      groupsByCode.set(normalizedFgCode, group);
    }
    group.row_numbers.push(source.row_number);

    if (!parsed.success) {
      for (const validationIssue of parsed.error.issues) {
        const rowIssue = addRowIssue(previewRow, validationIssue.message);
        group.errors.push(rowIssue);
      }
    }
    const normalizedDescription = parsed.success ? parsed.data.DESCRIPTION ?? null : rawDescription || null;
    if (group.row_numbers.length > 1 && group.description !== normalizedDescription) {
      const message = `Deskripsi untuk FG '${normalizedFgCode}' harus sama pada semua baris`;
      if (!group.errors.some((groupIssue) => groupIssue.message === message)) {
        group.errors.push(...group.row_numbers.flatMap((rowNumber) => {
          const affectedRow = previewRowByNumber.get(rowNumber);
          return affectedRow ? [addRowIssue(affectedRow, message)] : [];
        }));
      }
    }
    workRows.push({ preview: previewRow, groupCode: normalizedFgCode, parsed: parsed.success ? parsed.data : null });
  }

  const fgCodes = [...groupsByCode.keys()];
  const barcodes = [...new Set(workRows.map((row) => row.preview.rm_barcode).filter((barcode) => barcode.length > 0))];
  const [finishGoods, materials] = await Promise.all([
    fgCodes.length > 0
      ? prisma.finishGood.findMany({ where: { code: { in: fgCodes }, deleted_at: null }, select: { id: true, code: true } })
      : Promise.resolve([]),
    barcodes.length > 0
      ? prisma.rawMaterial.findMany({
          where: { barcode: { in: barcodes }, deleted_at: null, is_others: false },
          select: { id: true, barcode: true },
        })
      : Promise.resolve([]),
  ]);
  const finishGoodByCode = new Map(finishGoods.map((fg) => [fg.code, fg]));
  const materialByBarcode = new Map(materials.flatMap((material) => material.barcode ? [[material.barcode, material] as const] : []));

  for (const group of groupsByCode.values()) {
    const finishGood = finishGoodByCode.get(group.fg_code);
    if (!finishGood) {
      group.errors.push(...group.row_numbers.map((rowNumber) => {
        const row = previewRowByNumber.get(rowNumber);
        const rowIssue = issue(rowNumber, `FG dengan CODE '${group.fg_code}' tidak ditemukan`);
        if (row) row.errors.push(rowIssue);
        return rowIssue;
      }));
    } else {
      group.fg_id = finishGood.id;
    }
  }

  for (const row of workRows) {
    if (!row.groupCode) continue;
    const group = groupsByCode.get(row.groupCode);
    if (!group) continue;
    if (row.preview.rm_barcode.length === 0) continue;
    const material = materialByBarcode.get(row.preview.rm_barcode);
    if (!material) {
      const rowIssue = addRowIssue(row.preview, `RM dengan BARCODE '${row.preview.rm_barcode}' tidak ditemukan atau tidak valid`);
      group.errors.push(rowIssue);
      continue;
    }
    if (!row.parsed) continue;
    group.items.push({
      rm_id: material.id,
      rm_barcode: row.preview.rm_barcode,
      quantity: row.parsed.QUANTITY,
      use_size_calc: row.parsed["USE SIZE CALC"],
      row_number: row.preview.row_number,
    });
  }

  const groups = [...groupsByCode.values()];
  const rows = workRows.map((row) => row.preview);
  const validFg = groups.filter((group) => group.errors.length === 0 && group.items.length > 0).length;
  const importId = crypto.randomUUID();
  const result = ResponseFGRecipeImportPreviewSchema.parse({
    import_id: importId,
    payload_hash: "0".repeat(64),
    total_fg: groups.length,
    total_rows: rows.length,
    valid_fg: validFg,
    invalid_fg: groups.length - validFg,
    orphan_rows: orphanErrors.length,
    rows,
    groups,
    orphan_errors: orphanErrors,
  });
  result.payload_hash = fingerprint(result);
  await ImportCacheService.save(PREFIX, importId, result, actorEmail, 300);
  return result;
};

export const getPreview = async (
  importId: string,
  requesterEmail: string,
): Promise<ResponseFGRecipeImportPreviewDTO> => {
  const cached: unknown = await ImportCacheService.get<unknown>(PREFIX, importId, requesterEmail);
  if (!cached) throw new NotFoundError("Sesi import tidak ditemukan atau sudah kedaluwarsa");
  return ResponseFGRecipeImportPreviewSchema.parse(cached);
};
