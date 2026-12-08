import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { ResponseForecastSettingSchema } from "@erp/shared/forecast/settings/settings.schema";
import { getGlobalSettings } from "../../../modules/application/forecast/settings/settings.service.js";

const servicePath =
    "../../../modules/application/forecast/settings/settings.service.js";
const serviceSourcePath =
    new URL("../../../modules/application/forecast/settings/settings.service.ts", import.meta.url);

test("forecast settings service exposes the Task 5 functional API", async () => {
    let service: object | null = null;
    try {
        service = await import(servicePath);
    } catch {
        service = null;
    }

    expect(service).not.toBeNull();
    expect(Object.keys(service ?? {}).sort()).toEqual(
        [
            "clearHistory",
            "confirmBootstrap",
            "createGroup",
            "deleteGroup",
            "getGlobalSettings",
            "getGroup",
            "getPercentages",
            "listItemOptions",
            "listGroups",
            "listHistory",
            "previewBootstrap",
            "updateForecastHorizon",
            "updateGlobalSettings",
            "updateGroup",
            "updatePercentages",
        ].sort(),
    );
});

test("the GET settings response body parses with the shared response schema", async () => {
    // The preload reset recreates the singleton settings row with its schema defaults.
    const body: unknown = JSON.parse(JSON.stringify(await getGlobalSettings()));

    const parsed = ResponseForecastSettingSchema.safeParse(body);

    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(parsed.data?.auto_switch_margin).toBe(2);
});

test("bootstrap confirmation persistence stays batched", async () => {
    const source = await readFile(serviceSourcePath, "utf8");
    const confirmBody = source.slice(
        source.indexOf("export async function confirmBootstrap"),
        source.indexOf("export async function getPercentages"),
    );

    expect(confirmBody).not.toContain("persistGroup(");
    expect(confirmBody).not.toContain("for (const candidate");
    expect(confirmBody).toContain("createManyAndReturn");
    expect(confirmBody).toContain("$queryRaw<Array<{ item_id: string }>>");
});

test("group summaries do not materialize full group aggregates", async () => {
    const source = await readFile(serviceSourcePath, "utf8");
    const listBody = source.slice(
        source.indexOf("export async function listGroups"),
        source.indexOf("export async function getGroup"),
    );

    expect(listBody).not.toContain("include: groupInclude");
    expect(listBody).not.toContain("responseGroup(");
    expect(listBody).not.toContain("WITH RECURSIVE");
    expect(listBody).not.toContain("mirror_walk");
});
