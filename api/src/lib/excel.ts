import ExcelJS from "exceljs";

export async function ParseXLSX(buffer: Buffer): Promise<string[][]> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];
    const rows: string[][] = [];
    sheet.eachRow((row) => {
        const cells: string[] = [];
        (row as ExcelJS.Row).eachCell({ includeEmpty: true }, (cell) => {
            const v = cell.value;
            if (v === null || v === undefined) {
                cells.push("");
            } else if (typeof v === "object" && "richText" in v) {
                cells.push(v.richText.map((r) => r.text).join(""));
            } else if (typeof v === "object" && "result" in v) {
                cells.push(String((v as ExcelJS.CellFormulaValue).result ?? ""));
            } else {
                cells.push(String(v));
            }
        });
        rows.push(cells);
    });
    return rows;
}

export function isXlsx(buffer: Buffer): boolean {
    return (
        buffer.length >= 4 &&
        buffer[0] === 0x50 && buffer[1] === 0x4b &&
        buffer[2] === 0x03 && buffer[3] === 0x04
    );
}
