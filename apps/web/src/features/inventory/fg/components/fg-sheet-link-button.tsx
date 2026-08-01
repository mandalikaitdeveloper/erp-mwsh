import { ExternalLink, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

function readSheetUrl(): string | undefined {
    const raw = import.meta.env.VITE_GOOGLE_FG_SHEET_URL;
    return typeof raw === "string" && raw.startsWith("https://") ? raw : undefined;
}

interface Props {
    asMenuItem?: boolean;
}

export function FGSheetLinkButton({ asMenuItem }: Props) {
    const url = readSheetUrl();

    if (asMenuItem) {
        if (!url) {
            return (
                <div className="flex items-center px-2 py-1.5 text-sm opacity-50 cursor-not-allowed">
                    <FileSpreadsheet className="h-4 w-4 mr-2" /> 
                    <span>Buka Spreadsheet (Not Set)</span>
                </div>
            );
        }
        return (
            <a 
                href={url} 
                target="_blank" 
                rel="noopener noreferrer"
                className="flex items-center px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground rounded-sm transition-colors cursor-pointer w-full"
            >
                <FileSpreadsheet className="h-4 w-4 mr-2" /> 
                <span>Buka Spreadsheet</span>
                <ExternalLink className="h-3 w-3 ml-auto opacity-50" />
            </a>
        );
    }

    if (!url) {
        return (
            <Tooltip>
                <TooltipTrigger asChild>
                    <span>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled
                            className="font-bold border-border"
                        >
                            <ExternalLink className="h-4 w-4 mr-2" /> Sheet
                        </Button>
                    </span>
                </TooltipTrigger>
                <TooltipContent variant="light" side="top">URL Google Sheet belum dikonfigurasi</TooltipContent>
            </Tooltip>
        );
    }

    return (
        <Button asChild variant="outline" size="sm" className="font-bold border-border">
            <a href={url} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4 mr-2" /> Sheet
            </a>
        </Button>
    );
}
