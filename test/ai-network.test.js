import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./helpers/load.js";
test("AI transport uses an isolated memory session and never inherits cookies or redirects", async () => {
  let partition, sessionOptions, requestOptions;
  const mod = await loadSource("main/aiNetwork.js", {
    electron: {
      session: {
        fromPartition: (name, options) => {
          partition = name;
          sessionOptions = options;
          return {
            fetch: async (url, init) => {
              requestOptions = init;
              return new Response("ok");
            },
          };
        },
      },
    },
  });
  await mod.fetchAi("https://example.test/v1", {
    headers: { Authorization: "Bearer explicit-custom-key" },
    credentials: "include",
    redirect: "follow",
  });
  assert.equal(partition, "ai-network");
  assert.equal(sessionOptions.cache, false);
  assert.equal(requestOptions.credentials, "omit");
  assert.equal(requestOptions.redirect, "error");
  assert.equal(requestOptions.cache, "no-store");
  assert.equal(
    requestOptions.headers.Authorization,
    "Bearer explicit-custom-key"
  );
});
