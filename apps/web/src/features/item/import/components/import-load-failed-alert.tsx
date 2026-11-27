import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface ImportLoadFailedAlertProps {
  /** Names the data that did not load, for example "Pratinjau tidak dapat dimuat". */
  title: string;
  onRetry: () => void;
}

/** A load failure of the import page with its retry action (DS-M07 refresh, DS-W load error). */
export function ImportLoadFailedAlert({ title, onRetry }: ImportLoadFailedAlertProps) {
  return (
    <Alert variant="destructive">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span>Server belum memberi data. Pilih Muat Ulang untuk mencoba lagi.</span>
        <Button type="button" variant="outline" size="sm" onClick={onRetry} className="shrink-0">
          Muat Ulang
        </Button>
      </AlertDescription>
    </Alert>
  );
}
