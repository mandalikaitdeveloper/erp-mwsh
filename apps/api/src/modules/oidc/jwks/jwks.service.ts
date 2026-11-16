import { oidcSigning } from "../../../lib/oidc-signing.js";

// Public keys only: the current signing key and the previous keys of a rotation.
export const publicJwks = () => oidcSigning.publicJwks();
