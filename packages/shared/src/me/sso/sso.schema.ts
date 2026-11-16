import { z } from "zod";

// Query parameters of the authorize page, sent unchanged (docs/modules/sso/api.md → Authorize request parameters).
// The redirect URI is matched by exact string in the service (BR2), so it is not parsed here.
export const RequestSsoAuthorizeSchema = z.object({
  client_id: z.string().trim().min(1, "client_id wajib diisi").max(40, "client_id maksimal 40 karakter"),
  redirect_uri: z.string().min(1, "redirect_uri wajib diisi").max(500, "redirect_uri maksimal 500 karakter"),
  response_type: z.literal("code", { message: "response_type harus code" }),
  scope: z.string().min(1, "scope wajib diisi").max(500, "scope maksimal 500 karakter")
    .refine((scope) => scope.split(" ").includes("openid"), "scope harus memuat openid"),
  state: z.string().min(1, "state wajib diisi").max(512, "state maksimal 512 karakter"),
  nonce: z.string().min(1, "nonce wajib diisi").max(512, "nonce maksimal 512 karakter"),
  // RFC 7636 §4.2: 43 to 128 base64url characters.
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/, "code_challenge tidak valid"),
  code_challenge_method: z.literal("S256", { message: "code_challenge_method harus S256" }),
});
export type RequestSsoAuthorizeDTO = z.input<typeof RequestSsoAuthorizeSchema>;

export const ResponseSsoAuthorizeSchema = z.object({
  redirect_to: z.string(),
}).strict();
export type ResponseSsoAuthorizeDTO = z.infer<typeof ResponseSsoAuthorizeSchema>;

// One app the account may open (sidebar group "Aplikasi").
export const ResponseSsoAppSchema = z.object({
  code: z.string(),
  name: z.string(),
  sso_launch_url: z.string(),
}).strict();
export type ResponseSsoAppDTO = z.infer<typeof ResponseSsoAppSchema>;
