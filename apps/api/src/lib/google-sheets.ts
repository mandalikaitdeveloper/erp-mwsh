import { google } from "googleapis";
import { escapeSpreadsheetFormula } from "@erp/shared/lib/spreadsheet-formula";
import { env } from "../config/env.js";

// USER_ENTERED parses each cell, so a text cell that starts with =, +, -, @, tab, or CR would run as a
// formula (S18). Every write escapes those cells here, for all sheet row builders.
const toSheetValues = (values: string[][]): string[][] =>
    values.map((row) => row.map(escapeSpreadsheetFormula));

export class GoogleSheetsClient {
    private readonly spreadsheetId: string;
    private readonly tabName: string;
    private readonly api: ReturnType<typeof google.sheets>;

    constructor(spreadsheetId: string, tabName: string) {
        this.spreadsheetId = spreadsheetId;
        this.tabName       = tabName;

        const auth = new google.auth.JWT({
            email:  env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
            key:    env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
            scopes: ["https://www.googleapis.com/auth/spreadsheets"],
        });
        this.api = google.sheets({ version: "v4", auth });
    }

    async readRange(range: string): Promise<string[][]> {
        const res = await this.api.spreadsheets.values.get({
            spreadsheetId: this.spreadsheetId,
            range:         `${this.tabName}!${range}`,
        });
        return (res.data.values ?? []) as string[][];
    }

    async writeRange(range: string, values: string[][]): Promise<void> {
        await this.api.spreadsheets.values.update({
            spreadsheetId:    this.spreadsheetId,
            range:            `${this.tabName}!${range}`,
            valueInputOption: "USER_ENTERED",
            requestBody:      { values: toSheetValues(values) },
        });
    }

    async appendRange(range: string, values: string[][]): Promise<void> {
        await this.api.spreadsheets.values.append({
            spreadsheetId:    this.spreadsheetId,
            range:            `${this.tabName}!${range}`,
            valueInputOption: "USER_ENTERED",
            requestBody:      { values: toSheetValues(values) },
        });
    }

    async clearRange(range: string): Promise<void> {
        await this.api.spreadsheets.values.clear({
            spreadsheetId: this.spreadsheetId,
            range:         `${this.tabName}!${range}`,
        });
    }


    private async getSheetId(): Promise<number> {
        const meta = await this.api.spreadsheets.get({ spreadsheetId: this.spreadsheetId });
        const tab  = meta.data.sheets?.find((s) => s.properties?.title === this.tabName);
        if (tab?.properties?.sheetId == null)
            throw new Error(`Tab "${this.tabName}" not found in spreadsheet`);
        return tab.properties.sheetId;
    }

    async deleteRow(rowIndex: number): Promise<void> {
        const sheetId = await this.getSheetId();
        await this.api.spreadsheets.batchUpdate({
            spreadsheetId: this.spreadsheetId,
            requestBody: {
                requests: [{
                    deleteDimension: {
                        range: {
                            sheetId,
                            dimension:  "ROWS",
                            startIndex: rowIndex - 1,
                            endIndex:   rowIndex,
                        },
                    },
                }],
            },
        });
    }
}


