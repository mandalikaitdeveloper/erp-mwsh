import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import type {
    RequestForecastSettingDTO,
    ResponseForecastSettingDTO,
} from "../forecast.schema.js";
import type { ForecastSettingsDb } from "./forecast.db.shared.js";

type PrismaSettingRow = {
    id: number;
    use_lead_time: boolean;
    updated_by: string | null;
    updated_at: Date;
};

export const getForecastSetting = async (
    db: ForecastSettingsDb,
): Promise<ResponseForecastSettingDTO> => {
    let setting: PrismaSettingRow;
    try {
        setting = await db.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, use_lead_time: false },
            update: {},
        });
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            setting = await db.forecastSetting.findUniqueOrThrow({
                where: { id: 1 },
            });
        } else {
            throw err;
        }
    }
    return {
        forecast_method: "MODEL" as const,
        use_lead_time: setting.use_lead_time,
        sales_history_months: 3,
        safety_window_months: 4,
        updated_by: setting.updated_by,
        updated_at: setting.updated_at,
    };
};

export const updateForecastSetting = async (
    db: ForecastSettingsDb,
    body: RequestForecastSettingDTO,
    actorEmail: string,
): Promise<ResponseForecastSettingDTO> => {
    let setting: PrismaSettingRow;
    try {
        setting = await db.$transaction(async (tx) =>
            tx.forecastSetting.upsert({
                where: { id: 1 },
                create: {
                    id: 1,
                    use_lead_time: body.use_lead_time,
                    updated_by: actorEmail,
                },
                update: {
                    use_lead_time: body.use_lead_time,
                    updated_by: actorEmail,
                },
            }),
        );
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            // The loser of a concurrent first-create race still owns a write —
            // `update` here (not findUniqueOrThrow) so this caller's
            // use_lead_time/actorEmail actually lands instead of silently
            // reading back whatever the winner wrote.
            setting = await db.$transaction(async (tx) =>
                tx.forecastSetting.update({
                    where: { id: 1 },
                    data: {
                        use_lead_time: body.use_lead_time,
                        updated_by: actorEmail,
                    },
                }),
            );
        } else {
            throw err;
        }
    }
    return {
        forecast_method: "MODEL" as const,
        use_lead_time: setting.use_lead_time,
        sales_history_months: 3,
        safety_window_months: 4,
        updated_by: setting.updated_by,
        updated_at: setting.updated_at,
    };
};