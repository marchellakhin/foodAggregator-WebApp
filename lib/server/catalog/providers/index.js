import { CatalogServiceError, CATALOG_ERROR } from "../errors.js";
import {
  PROVIDER_CODE,
  SUPPORTED_PROVIDER_CODES,
  normalizeProviderCode,
} from "./provider.js";
import { DemoProvider } from "./demo.provider.js";
import { ManualProvider, NullProvider } from "./manual.provider.js";

export {
  CatalogProviderError,
  PROVIDER_CODE,
  SUPPORTED_PROVIDER_CODES,
  assertProvider,
  normalizeProviderCode,
  normalizeSnapshot,
  buildUnavailableSnapshot,
} from "./provider.js";
export { DemoProvider, getSyncPeriod, getSyncPeriodStart } from "./demo.provider.js";
export { ManualProvider, NullProvider } from "./manual.provider.js";

const PROVIDERS = Object.freeze({
  [PROVIDER_CODE.DEMO]: () => new DemoProvider(),
  [PROVIDER_CODE.MANUAL]: () => new ManualProvider(),
  [PROVIDER_CODE.NULL]: () => new NullProvider(),
});

export function createCatalogProvider(
  code = PROVIDER_CODE.DEMO,
  options = {}
) {
  const normalized = normalizeProviderCode(code);

  if (!SUPPORTED_PROVIDER_CODES.includes(normalized)) {
    throw new CatalogServiceError(
      `Provider katalog tidak dikenal: ${normalized}`,
      {
        code: CATALOG_ERROR.INVALID_INPUT,
        status: 400,
        details: { supported: SUPPORTED_PROVIDER_CODES },
      }
    );
  }

  return PROVIDERS[normalized](options);
}

export function resolveCatalogProviderFromEnv(env = process.env) {
  return createCatalogProvider(
    normalizeProviderCode(env?.CATALOG_SYNC_PROVIDER, PROVIDER_CODE.DEMO)
  );
}
