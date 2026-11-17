import { env } from "../../../config/env.js";

// OpenID Connect Discovery 1.0 document. The endpoints hang under the issuer; the authorize step is the ERP web page.
export function discoveryDocument() {
    const issuerBase = env.OIDC_ISSUER.replace(/\/$/, "");
    return {
        issuer: env.OIDC_ISSUER,
        authorization_endpoint: env.OIDC_AUTHORIZE_URL,
        token_endpoint: `${issuerBase}/token`,
        jwks_uri: `${issuerBase}/jwks`,
        end_session_endpoint: `${issuerBase}/logout`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["ES256"],
        token_endpoint_auth_methods_supported: ["client_secret_basic"],
        code_challenge_methods_supported: ["S256"],
        scopes_supported: ["openid", "email", "profile"],
        claims_supported: ["iss", "sub", "aud", "exp", "iat", "nonce", "sid", "email", "name", "erp_is_system", "erp_division", "erp_position", "app_permissions"],
        backchannel_logout_supported: true,
        backchannel_logout_session_supported: true,
    };
}
