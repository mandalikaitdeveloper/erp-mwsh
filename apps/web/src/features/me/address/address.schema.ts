import { z } from "zod";

export const RequestCreateAddressSchema = z.object({
    label: z.string().min(1).max(100),
    street: z.string().min(1).max(255),
    city: z.string().min(1).max(100),
    province: z.string().min(1).max(100),
    postal_code: z.string().min(1).max(10).nullable().optional(),
    is_default: z.boolean().default(false),
});

export const RequestUpdateAddressSchema = RequestCreateAddressSchema.partial().extend({
    is_default: z.boolean().optional(),
});

export const RequestAddressParamSchema = z.object({ id: z.string().uuid() });

export type RequestCreateAddressDTO = z.input<typeof RequestCreateAddressSchema>;
export type RequestUpdateAddressDTO = z.input<typeof RequestUpdateAddressSchema>;
export type RequestAddressParamDTO = z.infer<typeof RequestAddressParamSchema>;

const addressShape = z.object({
    id: z.string(),
    label: z.string(),
    street: z.string(),
    city: z.string(),
    province: z.string(),
    postal_code: z.string().nullable(),
    is_default: z.boolean(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});

export const ResponseAddressListSchema = z.array(addressShape);
export const ResponseAddressItemSchema = addressShape;

export type AddressDTO = z.infer<typeof addressShape>;
export type ResponseAddressListDTO = z.infer<typeof ResponseAddressListSchema>;
export type ResponseAddressItemDTO = z.infer<typeof ResponseAddressItemSchema>;
