import { describe, expect, test } from "bun:test";
import {
  buildRateUrl,
  parseLatestSellRate,
} from "../../../modules/application/master/exchange-rate/exchange-rate.worker.js";

describe("BI exchange-rate worker", () => {
  test("requests the previous seven days to survive weekends and holidays", () => {
    const url = new URL(buildRateUrl("USD", new Date("2026-08-15T08:00:00+07:00")));

    expect(url.searchParams.get("mts")).toBe("USD");
    expect(url.searchParams.get("startdate")).toBe("2026-08-08");
    expect(url.searchParams.get("enddate")).toBe("2026-08-15");
  });

  test("builds a BI request for Japanese yen", () => {
    const url = new URL(buildRateUrl("JPY", new Date("2026-08-15T08:00:00+07:00")));

    expect(url.searchParams.get("mts")).toBe("JPY");
  });

  test("uses the newest selling rate from a multi-day BI response", () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <DataSet xmlns="http://tempuri.org/">
        <diffgr:diffgram xmlns:diffgr="urn:schemas-microsoft-com:xml-diffgram-v1">
          <NewDataSet xmlns="">
            <Table>
              <nil_subkurslokal>1.00</nil_subkurslokal>
              <jual_subkurslokal>17971.41</jual_subkurslokal>
              <tgl_subkurslokal>2026-08-14T00:00:00+07:00</tgl_subkurslokal>
            </Table>
            <Table>
              <nil_subkurslokal>1.00</nil_subkurslokal>
              <jual_subkurslokal>17965.38</jual_subkurslokal>
              <tgl_subkurslokal>2026-08-13T00:00:00+07:00</tgl_subkurslokal>
            </Table>
          </NewDataSet>
        </diffgr:diffgram>
      </DataSet>`;

    expect(parseLatestSellRate(xml, "USD")).toBe(17971.41);
  });

  test("normalizes JPY quoted per 100 yen to a one-yen rate", () => {
    const xml = `<DataSet>
      <diffgram>
        <NewDataSet>
          <Table>
            <nil_subkurslokal>100.00</nil_subkurslokal>
            <jual_subkurslokal>11277.95</jual_subkurslokal>
            <tgl_subkurslokal>2026-08-14T00:00:00+07:00</tgl_subkurslokal>
          </Table>
        </NewDataSet>
      </diffgram>
    </DataSet>`;

    expect(parseLatestSellRate(xml, "JPY")).toBeCloseTo(112.7795);
  });
});
