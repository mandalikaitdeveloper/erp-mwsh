import { expect, test } from "bun:test";
import { lotPlace } from "../../modules/application/qc/internal/lot-place.shared.js";

// Plan N1: one helper reads the place until T23. A lot of the first device has no stored place yet.
test("the stored place of a lot wins over the place that its coverage rule gives", () => {
    expect(lotPlace({ stock_place: "QC_WAREHOUSE", incoming: { coverage_rule: "DIRECT" } })).toBe("QC_WAREHOUSE");
    expect(lotPlace({ stock_place: "DESTINATION", incoming: { coverage_rule: "COUNT" } })).toBe("DESTINATION");
    expect(lotPlace({ stock_place: null, incoming: { coverage_rule: "DIRECT" } })).toBe("DESTINATION");
    expect(lotPlace({ stock_place: null, incoming: { coverage_rule: "COUNT" } })).toBe("QC_WAREHOUSE");
    expect(lotPlace({ stock_place: null, incoming: { coverage_rule: "LEGACY" } })).toBe("QC_WAREHOUSE");
});
