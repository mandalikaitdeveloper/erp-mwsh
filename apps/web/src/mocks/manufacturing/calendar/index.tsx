import { useState, useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { WO } from "@/mocks/manufacturing/_types";

const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

const WO_BAR_CLS: Record<string, string> = {
    DRAFT: "bg-zinc-200 text-zinc-700",
    RELEASED: "bg-blue-200 text-blue-800",
    IN_PROGRESS: "bg-amber-200 text-amber-800",
    COMPLETED: "bg-emerald-200 text-emerald-800",
    CANCELLED: "bg-slate-200 text-slate-500 line-through",
};

type WOWithDates = WO & { startTs: number; endTs: number };

function parseYMD(s: string): Date {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
}

function isoDate(d: Date): string {
    return d.toISOString().slice(0, 10);
}

function CalendarGrid({ year, month, wos }: { year: number; month: number; wos: WOWithDates[] }) {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: (number | null)[] = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
    while (cells.length % 7 !== 0) cells.push(null);

    const monthStart = new Date(year, month, 1).getTime();
    const monthEnd = new Date(year, month + 1, 0, 23, 59, 59).getTime();

    const visibleWOs = wos.filter((w) => w.startTs <= monthEnd && w.endTs >= monthStart);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = isoDate(today);

    return (
        <div>
            <div className="grid grid-cols-7 mb-1">
                {DAYS.map((d) => (
                    <div key={d} className="text-center text-[10px] font-extrabold uppercase text-muted-foreground py-1">{d}</div>
                ))}
            </div>
            <div className="grid grid-cols-7 gap-0 border-t border-l border-border">
                {cells.map((day, idx) => {
                    if (day === null) {
                        return <div key={`empty-${idx}`} className="border-b border-r border-border min-h-[90px] bg-muted/20" />;
                    }
                    const cellDate = isoDate(new Date(year, month, day));
                    const isToday = cellDate === todayStr;
                    const cellTs = new Date(year, month, day).getTime();

                    const dayWOs = visibleWOs.filter((w) => w.startTs <= cellTs && w.endTs >= cellTs);

                    return (
                        <div key={day} className={cn("border-b border-r border-border min-h-[90px] p-1", isToday && "bg-primary/5")}>
                            <span className={cn("inline-flex items-center justify-center w-5 h-5 text-xs font-bold rounded-full",
                                isToday ? "bg-primary text-primary-foreground" : "text-foreground"
                            )}>
                                {day}
                            </span>
                            <div className="mt-0.5 space-y-0.5">
                                {dayWOs.slice(0, 3).map((w) => (
                                    <div key={w.id} className={cn("rounded px-1 py-0.5 text-[9px] font-bold truncate", WO_BAR_CLS[w.status] ?? "bg-zinc-200 text-zinc-700")}>
                                        {w.ref_no}
                                    </div>
                                ))}
                                {dayWOs.length > 3 && (
                                    <div className="text-[9px] text-muted-foreground px-1">+{dayWOs.length - 3} lagi</div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export function MockCalendarPage() {
    usePageTitle("Kalender Produksi");
    const today = new Date();
    const [year, setYear] = useState(today.getFullYear());
    const [month, setMonth] = useState(today.getMonth());

    const wos: WOWithDates[] = useMemo(() => {
        try {
            const raw: WO[] = JSON.parse(localStorage.getItem("mock_store_manufacturing_wo") ?? "[]");
            return raw.map((w) => ({
                ...w,
                startTs: parseYMD(w.start_date).getTime(),
                endTs: parseYMD(w.due_date).getTime(),
            }));
        } catch {
            return [];
        }
    }, []);

    const prevMonth = () => {
        if (month === 0) { setMonth(11); setYear((y) => y - 1); }
        else setMonth((m) => m - 1);
    };
    const nextMonth = () => {
        if (month === 11) { setMonth(0); setYear((y) => y + 1); }
        else setMonth((m) => m + 1);
    };
    const goToday = () => { setYear(today.getFullYear()); setMonth(today.getMonth()); };

    const statsThisMonth = useMemo(() => {
        const mStart = new Date(year, month, 1).getTime();
        const mEnd = new Date(year, month + 1, 0, 23, 59, 59).getTime();
        const visible = wos.filter((w) => w.startTs <= mEnd && w.endTs >= mStart);
        return {
            total: visible.length,
            active: visible.filter((w) => w.status === "IN_PROGRESS" || w.status === "RELEASED").length,
            done: visible.filter((w) => w.status === "COMPLETED").length,
        };
    }, [wos, year, month]);

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
                {[
                    { label: "Total WO Bulan Ini", value: statsThisMonth.total, cls: "text-foreground" },
                    { label: "Berjalan", value: statsThisMonth.active, cls: "text-amber-600" },
                    { label: "Selesai", value: statsThisMonth.done, cls: "text-green-600" },
                ].map((s) => (
                    <Card key={s.label} className="rounded-md border border-border">
                        <CardContent className="px-4 py-3">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">{s.label}</p>
                            <p className={cn("text-2xl font-extrabold", s.cls)}>{s.value}</p>
                        </CardContent>
                    </Card>
                ))}
            </div>

            <Card className="rounded-md border border-border">
                <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="icon" className="h-7 w-7" onClick={prevMonth}>
                            <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <h2 className="text-sm font-extrabold uppercase w-44 text-center">{MONTHS[month]} {year}</h2>
                        <Button variant="outline" size="icon" className="h-7 w-7" onClick={nextMonth}>
                            <ChevronRight className="h-4 w-4" />
                        </Button>
                    </div>
                    <Button variant="outline" size="sm" className="h-7 text-xs" onClick={goToday}>Hari Ini</Button>
                </div>

                <CardContent className="px-4 pb-4 pt-3">
                    <CalendarGrid year={year} month={month} wos={wos} />

                    <div className="mt-4 flex flex-wrap gap-3">
                        {Object.entries(WO_BAR_CLS).map(([status, cls]) => (
                            <div key={status} className="flex items-center gap-1.5">
                                <span className={cn("inline-block w-3 h-3 rounded", cls.split(" ")[0])} />
                                <span className="text-[10px] font-extrabold uppercase text-muted-foreground">{status.replace("_", " ")}</span>
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
