import assert from "node:assert/strict";
import test from "node:test";

import {
  ServiceRoleConfigError,
  createServiceRoleClient,
  readServiceRoleConfig,
} from "../lib/supabase/service.js";

const validEnv = {
  NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
  SUPABASE_SECRET_KEY: "service-secret",
};

test("readServiceRoleConfig reports every missing environment variable", () => {
  assert.throws(
    () => readServiceRoleConfig({}),
    (error) =>
      error instanceof ServiceRoleConfigError &&
      error.missing.includes("NEXT_PUBLIC_SUPABASE_URL") &&
      error.missing.includes("SUPABASE_SECRET_KEY")
  );
});

test("readServiceRoleConfig trims values and rejects non-http URLs", () => {
  const config = readServiceRoleConfig({
    NEXT_PUBLIC_SUPABASE_URL: "  http://localhost:54321  ",
    SUPABASE_SECRET_KEY: "  service-secret  ",
  });

  assert.deepEqual(config, {
    url: "http://localhost:54321",
    secretKey: "service-secret",
  });

  assert.throws(
    () =>
      readServiceRoleConfig({
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
        SUPABASE_SECRET_KEY: "service-secret",
      }),
    /URL http\/https/
  );
});

test("createServiceRoleClient uses the secret key without persisting sessions", () => {
  let captured = null;

  const client = createServiceRoleClient({
    env: validEnv,
    createClientImpl(url, key, options) {
      captured = { url, key, options };
      return { from: () => ({}) };
    },
  });

  assert.equal(captured.url, validEnv.NEXT_PUBLIC_SUPABASE_URL);
  assert.equal(captured.key, validEnv.SUPABASE_SECRET_KEY);
  assert.equal(captured.options.auth.persistSession, false);
  assert.equal(captured.options.auth.autoRefreshToken, false);
  assert.equal(captured.options.auth.detectSessionInUrl, false);
  assert.equal(typeof client.from, "function");
});

test("createServiceRoleClient refuses to run in a browser context", () => {
  const previousWindow = globalThis.window;
  globalThis.window = {};

  try {
    assert.throws(
      () =>
        createServiceRoleClient({
          env: validEnv,
          createClientImpl: () => ({ from: () => ({}) }),
        }),
      (error) =>
        error instanceof ServiceRoleConfigError &&
        error.code === "SERVICE_ROLE_BROWSER_FORBIDDEN"
    );
  } finally {
    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previousWindow;
    }
  }
});
