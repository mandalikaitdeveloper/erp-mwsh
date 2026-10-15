import { serializeIntegrationOpenApi } from "../src/lib/integration-openapi.js";

const target = new URL("../../../docs/integration/openapi.v1.json", import.meta.url);
await Bun.write(target, serializeIntegrationOpenApi());
console.log(`integration-openapi: wrote ${target.pathname}`);
