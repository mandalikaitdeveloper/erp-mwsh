import { Loader2 } from "lucide-react";
import { useState } from "react";
import { ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QueryConvertUnitSchema, type QueryConvertUnitDTO, type ResponseUnitConversionDTO } from "@erp/shared/master/unit-conversion/unit-conversion.schema";
import { useUnitConversionConvert } from "../use.unit-conversion";
import { formatUnitConversionDecimal } from "../unit-conversion-format";
import { UnitSelect } from "./unit-conversion-level-rows";
import { conversionErrorIssues } from "../unit-conversion-form.schema";

type UnitConversionCheckProps = { detail: ResponseUnitConversionDTO; dirty: boolean };
export function UnitConversionCheck({ detail, dirty }: UnitConversionCheckProps) {
    const [quantity, setQuantity] = useState("1");
    const [from, setFrom] = useState(detail.base_unit.id);
    const [to, setTo] = useState(detail.base_unit.id);
    const [errors, setErrors] = useState<Partial<Record<"quantity" | "from_unit_id" | "to_unit_id", string>>>({});
    const [query, setQuery] = useState<QueryConvertUnitDTO | null>(null);
    const result = useUnitConversionConvert(detail.id, query);
    const units = [detail.base_unit, ...detail.units.map(({ unit }) => unit)];
    const issues = result.error instanceof ApiClientError ? conversionErrorIssues(result.error.body) : [];
    const serverError = (key: string) => issues.find((issue) => (Array.isArray(issue.path) ? issue.path.join(".") : issue.path) === key)?.message;
    const hasFieldError = ["quantity", "from_unit_id", "to_unit_id"].some((key) => serverError(key));
    const check = () => {
        if (result.isFetching) return;
        const parsed = QueryConvertUnitSchema.safeParse({ quantity, from_unit_id: from, to_unit_id: to });
        if (!parsed.success) {
            const next: typeof errors = {};
            for (const issue of parsed.error.issues) {
                const key = issue.path[0];
                if (key === "quantity" || key === "from_unit_id" || key === "to_unit_id") next[key] = issue.message;
            }
            setErrors(next);
            setQuery(null);
            return;
        }
        setErrors({});
        if (query && query.quantity === parsed.data.quantity && query.from_unit_id === parsed.data.from_unit_id && query.to_unit_id === parsed.data.to_unit_id) void result.refetch();
        else setQuery(parsed.data);
    };
    return <section className="space-y-3"><h3 className="font-semibold">Cek hitung</h3>
        {dirty && <p className="text-sm text-muted-foreground">Simpan dulu untuk cek hitung dengan data baru</p>}
        <label className="block text-sm" htmlFor="conversion-quantity">Jumlah</label>
        <Input
            id="conversion-quantity"
            type="number"
            step="any"
            value={quantity}
            onChange={(e) => { setQuantity(e.target.value); setQuery(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); check(); } }}
        />
        {(errors.quantity || serverError("quantity")) && <p role="alert" className="text-sm text-destructive">{errors.quantity || serverError("quantity")}</p>}
        <span className="text-sm">Dari</span>
        <UnitSelect
            label="Dari"
            value={from}
            onChange={(value) => { setFrom(value); setQuery(null); }}
            units={units}
            disabled={false}
        />
        {(errors.from_unit_id || serverError("from_unit_id")) && <p role="alert" className="text-sm text-destructive">{errors.from_unit_id || serverError("from_unit_id")}</p>}
        <span className="text-sm">Ke</span>
        <UnitSelect
            label="Ke"
            value={to}
            onChange={(value) => { setTo(value); setQuery(null); }}
            units={units}
            disabled={false}
        />
        {(errors.to_unit_id || serverError("to_unit_id")) && <p role="alert" className="text-sm text-destructive">{errors.to_unit_id || serverError("to_unit_id")}</p>}
        <Button type="button" variant="outline" onClick={check} disabled={result.isFetching}>Cek hitung</Button>
        {result.isFetching && <p role="status"><Loader2 aria-hidden="true" className="inline size-4 animate-spin" /> Memuat hasil...</p>}
        {result.isError && !hasFieldError && <p role="alert" className="text-sm text-destructive">{result.error instanceof ApiClientError ? result.error.message : "Terjadi kesalahan. Coba lagi."}</p>}
        {query && result.data && <p>Hasil: {formatUnitConversionDecimal(result.data.value)} {result.data.to_unit.name}</p>}
    </section>;
}
