// apps/web/src/features/inventory/fg/stock/import/components/steps/upload.tsx
import { useState } from "react";
import { Upload, FileText, Loader2, Download } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface UploadStepProps {
  onUpload: (e: React.ChangeEvent<HTMLInputElement> | File) => void;
  isPending: boolean;
  onDownloadTemplate: () => void;
  isDownloadingTemplate: boolean;
}

export function UploadStep({
  onUpload,
  isPending,
  onDownloadTemplate,
  isDownloadingTemplate,
}: UploadStepProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) onUpload(droppedFile);
  };

  return (
    <Card
      className={cn(
        "border-dashed border-2 transition-all duration-200 bg-muted/30 rounded-md shadow-none",
        isDragging
          ? "border-primary bg-primary/5 scale-[1.01]"
          : "border-border",
      )}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <CardContent className="flex flex-col items-center justify-center py-20 gap-6">
        <div
          className={cn(
            "p-5 rounded-full transition-colors duration-200",
            isDragging
              ? "bg-primary text-primary-foreground"
              : "bg-primary/10 text-primary",
          )}
        >
          <Upload className="w-12 h-12" />
        </div>
        <div className="text-center">
          <h3 className="text-xl font-bold text-foreground uppercase tracking-tight">
            {isDragging ? "Lepas file di sini" : "Upload file stock opname"}
          </h3>
          <p className="text-sm text-muted-foreground max-w-md mt-2">
            Seret dan lepas file CSV di sini, atau klik tombol di bawah.
            Format: kolom CODE, lalu satu kolom per kode gudang FG atau kode outlet.
            Semua qty menjadi saldo GOOD.
            Sel kosong dilewati; 0 hanya ditulis bila mengubah stok.
            Unduh template: daftar CODE FG aktif dan kolom gudang FG (tanpa QC).
            Kolom outlet boleh ditambah manual.
          </p>
        </div>
        <div className="flex flex-col items-center gap-4">
          <input
            type="file"
            id="file-upload-fg-stock"
            className="hidden"
            accept=".csv"
            onChange={onUpload}
            disabled={isPending}
            data-testid="upload-input"
          />
          <Button
            size="lg"
            className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-primary-foreground shadow-none transition-all"
            asChild
            disabled={isPending}
          >
            <label
              htmlFor="file-upload-fg-stock"
              className="cursor-pointer flex items-center"
            >
              {isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <FileText className="mr-2 h-4 w-4" />
              )}
              Pilih File
            </label>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onDownloadTemplate}
            disabled={isDownloadingTemplate}
          >
            {isDownloadingTemplate ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            Unduh Template
          </Button>
          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
            Format: CSV (Max 10MB)
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
