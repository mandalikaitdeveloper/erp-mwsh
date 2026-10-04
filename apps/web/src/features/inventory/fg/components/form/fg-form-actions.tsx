import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";

export function FGFormActions({ onCancel, pending, disabled, label }: {
    onCancel?: () => void;
    pending: boolean;
    disabled: boolean;
    label: string;
}) {
    return (
        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-background px-4 py-4 sm:px-6">
            <Button variant="outline" type="button" onClick={onCancel} className="h-10 flex-1 sm:flex-none">
                Batal
            </Button>
            <Button type="submit" disabled={disabled} className="h-10 flex-1 sm:flex-none">
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {label}
            </Button>
        </div>
    );
}
