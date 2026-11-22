import { describe, expect, test } from "bun:test";
import { GoogleSheetsClient } from "../../lib/google-sheets.js";

type ValuesCall = { requestBody: { values: string[][] } };

function clientWithFakeApi() {
    const calls: ValuesCall[] = [];
    const client = new GoogleSheetsClient("sheet-id", "RM");
    const fakeApi = {
        spreadsheets: {
            values: {
                update: async (params: ValuesCall) => { calls.push(params); },
                append: async (params: ValuesCall) => { calls.push(params); },
            },
        },
    };
    (client as unknown as { api: typeof fakeApi }).api = fakeApi;
    return { client, calls };
}

// QA Q9: the client writes with USER_ENTERED, so a text cell that starts with =, +, -, @, tab, or CR runs as a formula.
describe("GoogleSheetsClient formula escape (S18, QA Q9)", () => {
    test("writeRange and appendRange prefix a formula text cell with an apostrophe", async () => {
        const { client, calls } = clientWithFakeApi();
        const row = ["=IMPORTXML(\"http://x\")", "+1-2", "-A", "@cmd", "\t=1", "\r=1", "Kain Katun"];

        await client.writeRange("A2", [row]);
        await client.appendRange("A:M", [row]);

        const expected = ["'=IMPORTXML(\"http://x\")", "'+1-2", "'-A", "'@cmd", "'\t=1", "'\r=1", "Kain Katun"];
        expect(calls.map((call) => call.requestBody.values)).toEqual([[expected], [expected]]);
    });

    test("keeps plain numbers, empty cells, and a cell the row builder already escaped", async () => {
        const { client, calls } = clientWithFakeApi();

        await client.writeRange("A2", [["-5", "+3", "-1.25", "0", "", "'=FG-CODE", "TRUE"]]);

        expect(calls[0]?.requestBody.values).toEqual([["-5", "+3", "-1.25", "0", "", "'=FG-CODE", "TRUE"]]);
    });
});

describe("GoogleSheetsClient formula escape after leading whitespace (CODE r9 F1)", () => {
    test("escapes a formula cell that starts with spaces", async () => {
        const { client, calls } = clientWithFakeApi();

        await client.writeRange("A2", [[" =1+1", " 12"]]);

        expect(calls[0]?.requestBody.values).toEqual([["' =1+1", " 12"]]);
    });
});
