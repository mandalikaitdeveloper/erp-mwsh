import {
  ArrowDown,
  BadgeCheck,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  FileEdit,
  GitBranch,
  MessageSquareWarning,
  Pencil,
  PackageCheck,
  ReceiptText,
  ShieldCheck,
  Truck,
  UserCheck,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const steps = [
  {
    number: "01",
    title: "Cek kandidat kebutuhan",
    description: "Mulai dari daftar Candidates untuk melihat Raw Material dari Work Order yang sudah APPROVED.",
    icon: Boxes,
  },
  {
    number: "02",
    title: "Buat Purchase Draft",
    description: "Pilih supplier dan masukkan item, kuantitas, harga, biaya tambahan, serta termin pembayaran.",
    icon: FileEdit,
  },
  {
    number: "03",
    title: "Review dan publish",
    description: "Periksa total dan alokasi Work Order. Publish mengubah draft menjadi PO ORDERED dan menerbitkan nomor PO.",
    icon: ClipboardCheck,
  },
  {
    number: "04",
    title: "Terima barang",
    description: "Catat Receipt ke gudang Raw Material. Penerimaan sebagian akan membuat status PARTIALLY_RECEIVED.",
    icon: PackageCheck,
  },
  {
    number: "05",
    title: "Bayar termin dan koreksi",
    description: "Tandai termin yang dibayar. Gunakan Reversal bila penerimaan perlu dikoreksi dan sertakan alasan.",
    icon: ReceiptText,
  },
];

const roles = [
  { name: "Operator Purchase", access: "read + write + delete", detail: "Menyiapkan dan memperbaiki draft PO." },
  { name: "Approver / Purchasing Lead", access: "read + approve/order", detail: "Memeriksa lalu menerbitkan PO, amend, atau cancel sisa." },
  { name: "Warehouse / Receiving", access: "read + receive + reverse", detail: "Mencatat penerimaan dan koreksi penerimaan." },
  { name: "Finance", access: "read + pay", detail: "Menandai termin pembayaran yang telah dilunasi." },
];

const workflowCards = [
  {
    title: "Work Order → PO",
    icon: GitBranch,
    summary: "Gunakan alur ini ketika kebutuhan pembelian berasal dari Work Order yang sudah APPROVED.",
    steps: ["Buka Candidates dan pilih periode Work Order.", "Klik Detail RM, bandingkan supplier, lalu pilih Tambah ke Draft.", "Form PO mengisi alokasi Work Order; pastikan total tidak melebihi kuota.", "Review, ajukan approval, publish, terima barang, lalu proses termin."],
    images: [
      { src: "/purchase-candidates-local-page.png", alt: "Tampilan halaman kandidat Work Order pada aplikasi", label: "Candidates · sumber kebutuhan" },
    ],
  },
  {
    title: "Manual PO",
    icon: FileEdit,
    summary: "Gunakan Manual PO untuk kebutuhan tambahan, urgent, atau pembelian yang tidak berasal dari Work Order.",
    steps: ["Masuk ke Purchase Draft dan pilih kategori supplier.", "Isi supplier, tanggal PO, item RM, harga, dan kuantitas manual.", "Tambahkan biaya dan termin pembayaran jika diperlukan.", "Publish setelah pengecekan total dan data supplier selesai."],
    images: [{ src: "/purchase-create-manual-form.png", alt: "Tampilan form Buat Purchase Order pada aplikasi", label: "Buat Purchase Order · form lengkap" }],
  },
];

const screenGuides = [
  { title: "Approval", icon: UserCheck, detail: "Approver membuka Approval PO, mencari nomor/draft, membaca supplier dan total, lalu membuka detail untuk memilih setujui atau minta koreksi. Pembuat dan pengaju tidak boleh menyetujui PO-nya sendiri.", image: "/purchase-approval-page.png", alt: "Screenshot asli halaman Approval Purchase Order pada aplikasi" },
  { title: "Edit draft", icon: Pencil, detail: "Operator membuka draft dari daftar Purchase Draft. Edit digunakan untuk mengganti supplier, tanggal, gudang, baris RM, harga, qty, biaya, atau termin sebelum PO diajukan kembali.", image: "/purchase-draft-local-page.png", alt: "Screenshot asli halaman Purchase Draft pada aplikasi" },
  { title: "Correction", icon: MessageSquareWarning, detail: "Approver memilih Minta Koreksi, wajib mengisi alasan dan scope koreksi. Operator memperbaiki draft, lalu mengajukan approval ulang agar keputusan dan riwayat tetap terlacak.", image: "/purchase-correction-dialog.png", alt: "Screenshot asli dialog Minta Koreksi PO pada halaman detail" },
];

const lifecycleRows = [
  ["DRAFT", "Menyusun item, biaya, dan termin", "write / delete"],
  ["ORDERED", "PO diterbitkan dan menunggu barang", "order / approve"],
  ["PARTIALLY_RECEIVED", "Sebagian barang sudah diterima", "receive / amend"],
  ["RECEIVED", "Seluruh sisa diterima atau diakui kurang", "receive / reverse / pay"],
  ["CANCELLED", "Sisa PO dibatalkan sebelum receipt", "order"],
];

export function PurchaseGuidePage() {
  return (
    <main className="flex w-full flex-col gap-6 p-4 md:p-6">
      <section className="grid gap-6 rounded-md border border-border bg-primary p-6 text-primary-foreground md:grid-cols-[1fr_auto] md:items-end md:p-8">
        <div className="max-w-3xl">
          <Badge variant="secondary" className="mb-4 bg-primary-foreground/15 text-primary-foreground">Pusat Panduan · Purchase</Badge>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Cara kerja Purchase dari kebutuhan sampai pembayaran</h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-primary-foreground/80 md:text-base">
            Gunakan halaman ini sebagai panduan operasional. Pilih alur Work Order atau Manual PO sesuai sumber kebutuhan pembelian Anda.
          </p>
        </div><div className="hidden rounded-md border border-primary-foreground/20 bg-primary-foreground/10 p-4 text-right md:block"><p className="text-[10px] font-black uppercase tracking-widest text-primary-foreground/70">Akses halaman</p><p className="mt-1 text-sm font-semibold">Purchase → Panduan Purchase</p></div>
      </section>

      <nav aria-label="Daftar isi panduan" className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border border-border bg-card px-4 py-3 text-xs">
        <span className="font-black uppercase tracking-widest text-muted-foreground">Di halaman ini</span>
        <a href="#alur-purchase" className="font-semibold text-primary hover:underline">Ringkasan alur</a>
        <a href="#workflow-purchase" className="font-semibold text-primary hover:underline">Work Order &amp; Manual PO</a>
        <a href="#screen-guides" className="font-semibold text-primary hover:underline">Approval, Edit &amp; Correction</a>
        <a href="#lifecycle" className="font-semibold text-primary hover:underline">Lifecycle PO</a>
        <a href="#roles" className="font-semibold text-primary hover:underline">Role &amp; permission</a>
        <a href="#checklist" className="font-semibold text-primary hover:underline">Checklist</a>
      </nav>

      <section aria-labelledby="alur-purchase" className="flex flex-col gap-4">
        <div>
          <h2 id="alur-purchase" className="text-xl font-bold">Alur kerja Purchase</h2>
          <p className="mt-1 text-sm text-muted-foreground">Lima langkah utama dari kebutuhan sampai penyelesaian PO.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-5">
          {steps.map(({ number, title, description, icon: Icon }, index) => (
            <Card key={number} className="relative min-h-[170px] rounded-md border-border shadow-none">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-bold text-primary/25">{number}</span>
                  <Icon className="size-5 text-primary" aria-hidden="true" />
                </div>
                <CardTitle className="text-sm">{title}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs leading-5 text-muted-foreground">{description}</CardContent>
              {index < steps.length - 1 ? <ArrowDown className="absolute -bottom-6 left-1/2 size-4 -translate-x-1/2 text-muted-foreground md:hidden" aria-hidden="true" /> : null}
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="workflow-purchase" className="flex flex-col gap-4">
        <div><h2 id="workflow-purchase" className="text-xl font-bold tracking-tight">Dua jalur pembuatan PO</h2><p className="mt-1 text-sm text-muted-foreground">Tentukan jalur berdasarkan sumber kebutuhan. Status dan kontrol akses tetap mengikuti lifecycle PO.</p></div>
        <Tabs defaultValue="workorder" className="rounded-md border border-border bg-card">
          <TabsList className="h-auto w-full justify-start rounded-none border-b border-border bg-muted/50 p-1">
            <TabsTrigger value="workorder" className="justify-start gap-2 px-4 py-2 text-xs"><GitBranch className="size-4" />Work Order → PO</TabsTrigger>
            <TabsTrigger value="manual" className="justify-start gap-2 px-4 py-2 text-xs"><FileEdit className="size-4" />Manual PO</TabsTrigger>
          </TabsList>
          {workflowCards.map(({ title, icon: Icon, summary, steps: workflowSteps, images }, workflowIndex) => (
            <TabsContent key={title} value={workflowIndex === 0 ? "workorder" : "manual"} className="m-0 p-5">
              <div className="grid gap-6 xl:grid-cols-[minmax(240px,0.7fr)_minmax(0,1.3fr)]">
                <div><div className="mb-4 flex items-center gap-2"><span className="rounded-md bg-primary/10 p-2 text-primary"><Icon className="size-4" /></span><h3 className="text-base font-bold">{title}</h3></div><p className="mb-5 text-sm leading-6 text-muted-foreground">{summary}</p><ol className="space-y-4">{workflowSteps.map((step, index) => <li key={step} className="flex gap-3 text-sm leading-5"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-black text-primary">{index + 1}</span><span className="text-muted-foreground">{step}</span></li>)}</ol></div>
                <div className="grid gap-5">{images.map(({ src, alt, label }) => <figure key={src} className="overflow-hidden rounded-md border border-border bg-muted"><div className="border-b border-border bg-card px-3 py-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">{label}</div><img src={src} alt={alt} className="h-[360px] w-full object-contain object-top" loading="lazy" /><figcaption className="border-t border-border bg-card px-3 py-2 text-[10px] text-muted-foreground">Screenshot halaman aplikasi sebenarnya</figcaption></figure>)}</div>
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </section>

      <section aria-labelledby="screen-guides" className="flex flex-col gap-4">
        <div><h2 id="screen-guides" className="text-xl font-bold tracking-tight">Panduan layar: Approval, Edit, dan Correction</h2><p className="mt-1 text-sm text-muted-foreground">Gunakan tiga layar ini untuk menyelesaikan siklus review tanpa kehilangan alasan dan riwayat perubahan.</p></div>
        <div className="grid gap-5 xl:grid-cols-3">{screenGuides.map(({ title, icon: Icon, detail, image, alt }) => <Card key={title} className="overflow-hidden rounded-md border-border shadow-none"><CardHeader className="border-b border-border bg-muted/40 pb-4"><CardTitle className="flex items-center gap-2 text-base"><span className="rounded-md bg-primary/10 p-2 text-primary"><Icon className="size-4" /></span>{title}</CardTitle><p className="text-sm leading-6 text-muted-foreground">{detail}</p></CardHeader><CardContent className="p-3"><figure className="overflow-hidden rounded-md border border-border bg-muted"><img src={image} alt={alt} className="h-[320px] w-full object-contain object-top" loading="lazy" /><figcaption className="border-t border-border bg-card px-3 py-2 text-[10px] text-muted-foreground">Screenshot halaman aplikasi sebenarnya</figcaption></figure></CardContent></Card>)}</div>
      </section>

      <section aria-labelledby="status-po" className="grid gap-6 lg:grid-cols-2">
        <Card className="rounded-md border-border shadow-none">
          <CardHeader><CardTitle id="status-po" className="flex items-center gap-2 text-base"><BadgeCheck className="size-5 text-primary" />Status PO</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p><strong className="text-foreground">DRAFT</strong> — masih dapat diperbaiki atau dihapus.</p>
            <p><strong className="text-foreground">ORDERED</strong> — sudah diterbitkan dan menunggu penerimaan.</p>
            <p><strong className="text-foreground">PARTIALLY_RECEIVED</strong> — sebagian barang sudah diterima.</p>
            <p><strong className="text-foreground">RECEIVED</strong> — seluruh sisa sudah diterima atau diakui kurang.</p>
          </CardContent>
        </Card>
        <Card className="rounded-md border-border shadow-none">
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="size-5 text-primary" />Aturan penting</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p><CheckCircle2 className="mr-2 inline size-4 text-primary" />Kategori PO otomatis mengikuti supplier: Fragrance, Import, atau Local.</p>
            <p><CheckCircle2 className="mr-2 inline size-4 text-primary" />Tanggal PO tidak boleh mendahului bulan berjalan.</p>
            <p><CheckCircle2 className="mr-2 inline size-4 text-primary" />Amend, cancel, over-receipt, dan reversal wajib memiliki alasan.</p>
            <p><CheckCircle2 className="mr-2 inline size-4 text-primary" />Dokumen termin (invoice supplier dan bukti bayar) diunggah satu per satu, maksimal 50 MB per file; hapus dokumen wajib alasan.</p>
            <p><CheckCircle2 className="mr-2 inline size-4 text-primary" />Amend dapat mengubah ETA, harga per item, mata uang (selama belum ada termin lunas), biaya, dan nominal termin. Qty dikurangi lewat Cancel Sisa.</p>
            <p><CheckCircle2 className="mr-2 inline size-4 text-primary" />Perubahan memakai versi dokumen agar konflik dua operator terdeteksi.</p>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="lifecycle" className="flex flex-col gap-4">
        <div><h2 id="lifecycle" className="text-xl font-bold tracking-tight">Lifecycle dan aksi per status</h2><p className="mt-1 text-sm text-muted-foreground">Gunakan tabel ini untuk mengetahui apa yang boleh dilakukan pada setiap status PO.</p></div>
        <div className="overflow-x-auto rounded-md border border-border bg-card">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead className="bg-muted text-[10px] uppercase tracking-widest text-muted-foreground"><tr><th className="border-b border-r border-border px-4 py-3">Status</th><th className="border-b border-r border-border px-4 py-3">Makna</th><th className="border-b border-border px-4 py-3">Aksi / permission</th></tr></thead>
            <tbody>{lifecycleRows.map(([status, meaning, access]) => <tr key={status} className="hover:bg-muted/40"><td className="border-b border-r border-border px-4 py-3 font-bold text-foreground">{status}</td><td className="border-b border-r border-border px-4 py-3 text-muted-foreground">{meaning}</td><td className="border-b border-border px-4 py-3"><Badge variant="outline" className="font-mono text-[10px]">{access}</Badge></td></tr>)}</tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="roles" className="flex flex-col gap-4">
        <div><h2 id="roles" className="text-xl font-bold">Role dan permission</h2><p className="mt-1 text-sm text-muted-foreground">Akses menu ini mengikuti salah satu permission Purchase `read`. Aksi berikut dapat diberikan sesuai tanggung jawab.</p></div>
        <div className="grid gap-4 md:grid-cols-2">
          {roles.map((role) => <Card key={role.name} className="rounded-md border-border shadow-none"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><Truck className="size-4 text-primary" />{role.name}</CardTitle></CardHeader><CardContent><Badge variant="outline">{role.access}</Badge><p className="mt-3 text-sm text-muted-foreground">{role.detail}</p></CardContent></Card>)}
        </div>
      </section>

      <section aria-labelledby="checklist" className="rounded-md border border-info/25 bg-info/10 p-5">
        <h2 id="checklist" className="text-base font-bold text-foreground">Checklist sebelum publish</h2>
        <div className="mt-4 grid gap-3 text-sm text-muted-foreground md:grid-cols-2"><p><CheckCircle2 className="mr-2 inline size-4 text-success" />Supplier masih aktif dan kategorinya sesuai.</p><p><CheckCircle2 className="mr-2 inline size-4 text-success" />Tanggal PO berada pada bulan berjalan.</p><p><CheckCircle2 className="mr-2 inline size-4 text-success" />Qty, harga, biaya, dan termin sudah direview.</p><p><CheckCircle2 className="mr-2 inline size-4 text-success" />Alokasi Work Order tidak melebihi kuota.</p></div>
      </section>
    </main>
  );
}
