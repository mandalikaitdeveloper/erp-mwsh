/** One line of "Sumber" for a source unit (AC17, BR14): "FFO Januari 2027 · WO 7, 8". WO ids are text, in the order the API sends. */
export function sourceUnitText(unit: { label: string; work_order_ids: readonly number[] }): string {
    return unit.work_order_ids.length === 0 ? unit.label : `${unit.label} · WO ${unit.work_order_ids.join(", ")}`;
}
