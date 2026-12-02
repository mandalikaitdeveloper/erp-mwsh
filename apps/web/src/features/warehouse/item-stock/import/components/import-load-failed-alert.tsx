import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function ImportLoadFailedAlert({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <Alert variant="destructive"><AlertDescription className="flex flex-wrap items-center gap-3">
    <span>{message}</span><Button type="button" variant="outline" onClick={onRetry}>Coba Lagi</Button>
  </AlertDescription></Alert>;
}
