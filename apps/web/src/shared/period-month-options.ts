const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function last7MonthOptions(): { value: string; label: string }[] {
    const now = new Date();
    return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const m = d.getMonth();
        return {
            value: `${d.getFullYear()}-${String(m + 1).padStart(2, "0")}`,
            label: `${MONTH_NAMES[m]!} ${d.getFullYear()}`,
        };
    });
}
