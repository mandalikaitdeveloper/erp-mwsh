// MOCK — migrate when BE ships /settings
import { useState, useCallback } from "react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Settings, Users, Bell, Plug, Save, Plus, Trash2, CheckCircle2, XCircle } from "lucide-react";
import { useLocalStore } from "@/lib/mock";

type Tab = "umum" | "pengguna" | "notifikasi" | "integrasi";
const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: "umum", label: "Umum", icon: Settings },
    { id: "pengguna", label: "Pengguna", icon: Users },
    { id: "notifikasi", label: "Notifikasi", icon: Bell },
    { id: "integrasi", label: "Integrasi", icon: Plug },
];

const LBL = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INP = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

// ─── Umum Tab ─────────────────────────────────────────────────────────────────

type UmumSettings = { company_name: string; timezone: string; currency: string; fiscal_year_start: string };
const UMUM_KEY = "mock_settings_umum";
const UMUM_DEFAULT: UmumSettings = { company_name: "PT Rosé Skincare Indonesia", timezone: "Asia/Jakarta", currency: "IDR", fiscal_year_start: "01" };

function useUmumSettings() {
    const [settings, setSettings] = useState<UmumSettings>(() => {
        try { const raw = localStorage.getItem(UMUM_KEY); return raw ? JSON.parse(raw) : UMUM_DEFAULT; } catch { return UMUM_DEFAULT; }
    });
    const save = useCallback((s: UmumSettings) => {
        setSettings(s);
        try { localStorage.setItem(UMUM_KEY, JSON.stringify(s)); } catch {}
    }, []);
    return { settings, save };
}

function UmumTab() {
    const { save } = useUmumSettings();
    const [form, setForm] = useState<UmumSettings>(() => {
        try { const raw = localStorage.getItem(UMUM_KEY); return raw ? JSON.parse(raw) : UMUM_DEFAULT; } catch { return UMUM_DEFAULT; }
    });
    const [saved, setSaved] = useState(false);

    function handleSave(e: React.FormEvent) {
        e.preventDefault();
        save(form);
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
    }

    const SEL = cn(INP, "w-full rounded-md border border-border bg-background px-3");

    return (
        <form onSubmit={handleSave} className="space-y-5 max-w-lg">
            <div>
                <label className={LBL}>Nama Perusahaan</label>
                <Input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className={INP} />
            </div>
            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className={LBL}>Zona Waktu</label>
                    <select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} className={SEL}>
                        <option value="Asia/Jakarta">WIB — Asia/Jakarta (UTC+7)</option>
                        <option value="Asia/Makassar">WITA — Asia/Makassar (UTC+8)</option>
                        <option value="Asia/Jayapura">WIT — Asia/Jayapura (UTC+9)</option>
                    </select>
                </div>
                <div>
                    <label className={LBL}>Mata Uang Default</label>
                    <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className={SEL}>
                        <option value="IDR">IDR — Rupiah</option>
                        <option value="USD">USD — US Dollar</option>
                        <option value="EUR">EUR — Euro</option>
                        <option value="CNY">CNY — Yuan</option>
                    </select>
                </div>
                <div>
                    <label className={LBL}>Awal Tahun Fiskal (Bulan)</label>
                    <select value={form.fiscal_year_start} onChange={(e) => setForm({ ...form, fiscal_year_start: e.target.value })} className={SEL}>
                        {["01","02","03","04","05","06","07","08","09","10","11","12"].map((m, i) => (
                            <option key={m} value={m}>{new Date(2000, i).toLocaleString("id-ID", { month: "long" })}</option>
                        ))}
                    </select>
                </div>
            </div>
            <div className="flex items-center gap-3">
                <Button type="submit" size="sm" className="bg-primary text-primary-foreground">
                    <Save className="h-4 w-4 mr-2" />Simpan Perubahan
                </Button>
                {saved && <span className="text-xs text-green-600 font-semibold">✓ Tersimpan</span>}
            </div>
        </form>
    );
}

// ─── Pengguna Tab ─────────────────────────────────────────────────────────────

type UserRole = "ADMIN" | "MANAGER" | "STAFF" | "VIEWER";
type MockUser = { id: number; name: string; email: string; role: UserRole; active: boolean };

const ROLE_LBL: Record<UserRole, string> = { ADMIN: "Admin", MANAGER: "Manager", STAFF: "Staff", VIEWER: "Viewer" };
const ROLE_CLS: Record<UserRole, string> = {
    ADMIN: "bg-purple-100 text-purple-700 border-purple-200",
    MANAGER: "bg-blue-100 text-blue-700 border-blue-200",
    STAFF: "bg-green-100 text-green-700 border-green-200",
    VIEWER: "bg-zinc-100 text-zinc-600 border-zinc-200",
};
const USER_SEED: MockUser[] = [
    { id: 1, name: "Reffy Virgiawan", email: "reffyvee@gmail.com", role: "ADMIN", active: true },
    { id: 2, name: "Budi Santoso", email: "budi.santoso@rose.id", role: "MANAGER", active: true },
    { id: 3, name: "Siti Nurhaliza", email: "siti.nur@rose.id", role: "STAFF", active: true },
    { id: 4, name: "Ahmad Fauzi", email: "ahmad.f@rose.id", role: "STAFF", active: false },
];

function AddUserDialog({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (d: Omit<MockUser, "id" | "active">) => void }) {
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [role, setRole] = useState<UserRole>("STAFF");
    function submit(e: React.FormEvent) { e.preventDefault(); onSave({ name, email, role }); }
    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader><DialogTitle className="text-sm font-extrabold uppercase">Tambah Pengguna</DialogTitle></DialogHeader>
                <form onSubmit={submit} className="space-y-4">
                    <div><label className={LBL}>Nama Lengkap <span className="text-red-500">*</span></label><Input value={name} onChange={(e) => setName(e.target.value)} required className={INP} /></div>
                    <div><label className={LBL}>Email <span className="text-red-500">*</span></label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={INP} /></div>
                    <div>
                        <label className={LBL}>Peran</label>
                        <select value={role} onChange={(e) => setRole(e.target.value as UserRole)}
                            className={cn(INP, "w-full rounded-md border border-border bg-background px-3")}>
                            {(["ADMIN","MANAGER","STAFF","VIEWER"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LBL[r]}</option>)}
                        </select>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">Tambah</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function PenggunaTab() {
    const { items: users, create, update, remove } = useLocalStore<MockUser>("settings_pengguna", USER_SEED);
    const [addOpen, setAddOpen] = useState(false);
    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">{users.filter((u) => u.active).length} aktif · {users.length} total</p>
                <Button size="sm" className="bg-primary text-primary-foreground" onClick={() => setAddOpen(true)}>
                    <Plus className="h-4 w-4 mr-2" />Tambah Pengguna
                </Button>
            </div>
            <div className="border border-border rounded-md overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                        <tr>
                            <th className="px-4 py-2.5 text-left font-extrabold uppercase text-[10px] text-muted-foreground">Nama</th>
                            <th className="px-4 py-2.5 text-left font-extrabold uppercase text-[10px] text-muted-foreground">Email</th>
                            <th className="px-4 py-2.5 text-left font-extrabold uppercase text-[10px] text-muted-foreground">Peran</th>
                            <th className="px-4 py-2.5 text-left font-extrabold uppercase text-[10px] text-muted-foreground">Status</th>
                            <th className="w-28"></th>
                        </tr>
                    </thead>
                    <tbody>
                        {users.map((u) => (
                            <tr key={u.id} className="border-t border-border hover:bg-muted/30">
                                <td className="px-4 py-3 font-medium">{u.name}</td>
                                <td className="px-4 py-3 text-muted-foreground text-xs font-mono">{u.email}</td>
                                <td className="px-4 py-3">
                                    <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide border", ROLE_CLS[u.role])}>
                                        {ROLE_LBL[u.role]}
                                    </span>
                                </td>
                                <td className="px-4 py-3">
                                    <span className={cn("inline-flex items-center gap-1 text-[10px] font-extrabold uppercase", u.active ? "text-green-600" : "text-slate-400")}>
                                        {u.active ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                                        {u.active ? "Aktif" : "Nonaktif"}
                                    </span>
                                </td>
                                <td className="px-4 py-3">
                                    <div className="flex items-center gap-1">
                                        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => update(u.id, { active: !u.active })}>
                                            {u.active ? "Nonaktifkan" : "Aktifkan"}
                                        </Button>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-red-500" onClick={() => remove(u.id)}>
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {addOpen && <AddUserDialog open onClose={() => setAddOpen(false)} onSave={(d) => { create({ ...d, active: true }); setAddOpen(false); }} />}
        </div>
    );
}

// ─── Notifikasi Tab ───────────────────────────────────────────────────────────

type NotifKey = "purchase" | "manufacturing" | "finance" | "inventory" | "forecasts";
type NotifSettings = Record<NotifKey, { email: boolean; in_app: boolean }>;
const NOTIF_KEY = "mock_settings_notif";
const NOTIF_DEFAULT: NotifSettings = {
    purchase: { email: true, in_app: true },
    manufacturing: { email: true, in_app: true },
    finance: { email: false, in_app: true },
    inventory: { email: false, in_app: true },
    forecasts: { email: false, in_app: false },
};
const NOTIF_LBL: Record<NotifKey, string> = { purchase: "Purchase & Procurement", manufacturing: "Manufacturing", finance: "Finance", inventory: "Inventory", forecasts: "Forecasts & Rekomendasi" };

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
    return (
        <button type="button" onClick={onToggle}
            className={cn("relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                on ? "bg-primary" : "bg-zinc-200")}>
            <span className={cn("inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform", on ? "translate-x-4" : "translate-x-0.5")} />
        </button>
    );
}

function NotifikasiTab() {
    const [prefs, setPrefs] = useState<NotifSettings>(() => {
        try { const raw = localStorage.getItem(NOTIF_KEY); return raw ? JSON.parse(raw) : NOTIF_DEFAULT; } catch { return NOTIF_DEFAULT; }
    });
    const [saved, setSaved] = useState(false);

    function toggle(key: NotifKey, channel: "email" | "in_app") {
        setPrefs((p) => ({ ...p, [key]: { ...p[key], [channel]: !p[key][channel] } }));
    }
    function handleSave() {
        try { localStorage.setItem(NOTIF_KEY, JSON.stringify(prefs)); } catch {}
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
    }

    return (
        <div className="space-y-4 max-w-lg">
            <div className="border border-border rounded-md overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                        <tr>
                            <th className="px-4 py-2.5 text-left font-extrabold uppercase text-[10px] text-muted-foreground">Modul</th>
                            <th className="px-4 py-2.5 text-center font-extrabold uppercase text-[10px] text-muted-foreground w-20">Email</th>
                            <th className="px-4 py-2.5 text-center font-extrabold uppercase text-[10px] text-muted-foreground w-20">In-App</th>
                        </tr>
                    </thead>
                    <tbody>
                        {(Object.keys(prefs) as NotifKey[]).map((key) => (
                            <tr key={key} className="border-t border-border">
                                <td className="px-4 py-3 font-medium">{NOTIF_LBL[key]}</td>
                                <td className="px-4 py-3 text-center"><Toggle on={prefs[key].email} onToggle={() => toggle(key, "email")} /></td>
                                <td className="px-4 py-3 text-center"><Toggle on={prefs[key].in_app} onToggle={() => toggle(key, "in_app")} /></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="flex items-center gap-3">
                <Button size="sm" className="bg-primary text-primary-foreground" onClick={handleSave}>
                    <Save className="h-4 w-4 mr-2" />Simpan Preferensi
                </Button>
                {saved && <span className="text-xs text-green-600 font-semibold">✓ Tersimpan</span>}
            </div>
        </div>
    );
}

// ─── Integrasi Tab ────────────────────────────────────────────────────────────

type Integration = { key: string; name: string; desc: string; status: "coming_soon" | "disconnected" };

const INTEGRATIONS: Integration[] = [
    { key: "sheets", name: "Google Sheets", desc: "Sync data ke Google Sheets secara otomatis.", status: "coming_soon" },
    { key: "whatsapp", name: "WhatsApp Business", desc: "Notifikasi order dan stok via WhatsApp.", status: "coming_soon" },
    { key: "drive", name: "Google Drive", desc: "Backup dokumen dan laporan ke Google Drive.", status: "coming_soon" },
    { key: "smtp", name: "SMTP Email", desc: "Kirim notifikasi via server SMTP custom.", status: "disconnected" },
];

function IntegrasiTab() {
    const [connected, setConnected] = useState<Record<string, boolean>>({});
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
            {INTEGRATIONS.map((intg) => {
                const isOn = connected[intg.key] ?? false;
                const isSoon = intg.status === "coming_soon";
                return (
                    <div key={intg.key} className="border border-border rounded-md p-4 flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <p className="font-extrabold text-sm">{intg.name}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{intg.desc}</p>
                            </div>
                            <span className={cn("shrink-0 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border",
                                isSoon ? "bg-zinc-100 text-zinc-500 border-zinc-200" :
                                isOn ? "bg-green-100 text-green-700 border-green-200" : "bg-zinc-100 text-zinc-500 border-zinc-200")}>
                                {isSoon ? "Segera" : isOn ? "Terhubung" : "Tidak Terhubung"}
                            </span>
                        </div>
                        <Button size="sm" variant="outline" disabled={isSoon}
                            onClick={() => setConnected((s) => ({ ...s, [intg.key]: !s[intg.key] }))}>
                            {isSoon ? "Segera Hadir" : isOn ? "Putus Koneksi" : "Hubungkan"}
                        </Button>
                    </div>
                );
            })}
        </div>
    );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function MockSettingsPage() {
    usePageTitle("Pengaturan");
    const [tab, setTab] = useState<Tab>("umum");
    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Pengaturan</h1>
                <p className="text-sm text-muted-foreground font-medium">Konfigurasi sistem dan preferensi aplikasi.</p>
            </div>
            <div className="flex gap-1 border-b border-border">
                {TABS.map((t) => (
                    <button key={t.id} onClick={() => setTab(t.id)}
                        className={cn("flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wide border-b-2 -mb-px transition-colors",
                            tab === t.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
                        <t.icon className="h-3.5 w-3.5" />
                        {t.label}
                    </button>
                ))}
            </div>
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-6">
                    {tab === "umum" && <UmumTab />}
                    {tab === "pengguna" && <PenggunaTab />}
                    {tab === "notifikasi" && <NotifikasiTab />}
                    {tab === "integrasi" && <IntegrasiTab />}
                </CardContent>
            </Card>
        </div>
    );
}
