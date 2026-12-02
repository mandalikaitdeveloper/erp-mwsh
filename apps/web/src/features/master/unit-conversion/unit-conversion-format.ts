/** Format the server decimal string without changing its digits. */
export function formatUnitConversionDecimal(value: string): string {
    const [integer, fraction] = value.split(".");
    const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return fraction ? `${grouped},${fraction}` : grouped;
}
