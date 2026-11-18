import { useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import type { ResponseSalesAnalyticsChannelDTO } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { MultiSelectForm } from "@/components/ui/form/multi.select";

interface Props {
    channels: readonly ResponseSalesAnalyticsChannelDTO[];
    /** The codes in the URL. */
    selected: readonly string[];
    isLoading: boolean;
    onChange: (codes: string[]) => void;
}

type ChannelFilterValues = { channel_codes: string[] };

/** `MultiSelectForm` needs a form control. The form follows the URL value; a pick goes back to the URL through `onChange`. */
export function ChannelFilter({ channels, selected, isLoading, onChange }: Props) {
    const form = useForm<ChannelFilterValues>({ values: { channel_codes: [...selected] } });
    const current = useRef(selected);
    current.current = selected;

    useEffect(() => {
        const unsubscribe = form.subscribe({
            name: "channel_codes",
            formState: { values: true },
            callback: ({ values }) => {
                const next = values.channel_codes;
                if (next.join(",") !== current.current.join(",")) onChange(next);
            },
        });
        return unsubscribe;
    }, [form, onChange]);

    return (
        <MultiSelectForm
            name="channel_codes"
            control={form.control}
            label="Channel"
            placeholder="Semua channel"
            isLoading={isLoading}
            options={channels.map((channel) => ({
                value: channel.code,
                label: channel.is_active ? channel.name : `${channel.name} (nonaktif)`,
            }))}
        />
    );
}
