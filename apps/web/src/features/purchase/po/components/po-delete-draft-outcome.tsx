import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";

export const DELETE_UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
export const DELETE_GONE_TEXT = "Draft sudah dihapus";

type PoDeleteDraftNoticeProps = {
    description: string;
    checking: boolean;
    disabled: boolean;
    onCheck: () => void;
};

/** The DS-M07 notice of a lost delete answer, with "Periksa Data". It leads the body of the dialog (DS-W04). */
export function PoDeleteDraftNotice({ description, checking, disabled, onCheck }: PoDeleteDraftNoticeProps) {
    return (
        <MutationOutcomeNotice
            title={DELETE_UNCERTAIN_TITLE}
            description={description}
            actionLabel={checking ? "Memeriksa..." : "Periksa Data"}
            onAction={onCheck}
            disabled={disabled}
        />
    );
}
