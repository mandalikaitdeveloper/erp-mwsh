import { expect, test } from "bun:test";

test("forecast settings service exposes the Task 5 functional API", async () => {
    const servicePath =
        "../../../modules/application/forecast/settings/settings.service.js";

    let service: object | null = null;
    try {
        service = await import(servicePath);
    } catch {
        service = null;
    }

    expect(service).not.toBeNull();
    expect(Object.keys(service ?? {}).sort()).toEqual(
        [
            "confirmBootstrap",
            "createGroup",
            "deleteGroup",
            "getGlobalSettings",
            "getGroup",
            "getPercentages",
            "listFgOptions",
            "listGroups",
            "listHistory",
            "previewBootstrap",
            "updateGlobalSettings",
            "updateGroup",
            "updatePercentages",
        ].sort(),
    );
});
