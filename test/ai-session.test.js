import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./helpers/load.js";
import {
  validateAiSettings,
  validateAiConfiguration,
  defaultAiSettings,
} from "../main/aiClient.js";
import * as session from "../app/fetcher/sessionState.js";

async function setup() {
  let owner = "student-a",
    release,
    started;
  const pending = new Promise((resolve) => {
    started = resolve;
  });
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const saved = new Map(),
    calls = [],
    connections = [];
  const mod = await loadSource("main/aiService.js", {
    "./aiNetwork.js": { fetchAi: () => {} },
    "./aiClient.js": {
      defaultAiSettings,
      validateAiSettings,
      validateAiConfiguration,
      createAiClient: (config) => {
        connections.push(config);
        return {
          health: async () => ({ model: "test" }),
          chat: async () => "unused",
        };
      },
    },
    "../app/utils/encryption.js": {
      encrypt: () => "encrypted",
      decrypt: () => "test-key",
    },
    "./aiAssistant.js": {
      validateAiQuestion: () => {},
      createStudyAssistant: ({ loadAcademic }) => ({
        answer: async (request, options) => {
          calls.push({
            owner,
            previous: options.previous,
            history: [...options.history],
          });
          const data = await loadAcademic();
          started();
          if (request.message === "wait") await gate;
          options.signal.throwIfAborted();
          await options.onEvidence({ facts: [data?.owner ?? "none"] });
          return {
            question: request.message,
            contextQuestion: request.message,
            text: "Test reply",
            model: true,
            facts: [data?.owner ?? "none"],
          };
        },
      }),
    },
    "../app/fetcher/academicDb.js": {
      loadAcademicResults: async () => ({ owner }),
    },
    "../app/fetcher/scheduleDb.js": { loadScheduleAsync: async () => null },
    "../app/fetcher/userStore.js": { getStudentId: async () => owner },
    "../app/fetcher/sessionState.js": session,
    "./gpaService.js": { runGpa: async () => ({}) },
    "../app/utils/store.js": {
      store: {
        get: (key, fallback) => saved.get(key) ?? fallback,
        set: (key, value) => saved.set(key, value),
      },
    },
  });
  return {
    mod,
    calls,
    saved,
    connections,
    started: pending,
    release,
    switchOwner(value) {
      owner = value;
      session.invalidateSession();
    },
  };
}

test("AI cancels old login results/evidence and clears prior context on account switch", async () => {
  const { mod, calls, started, release, switchOwner } = await setup();
  await mod.askAi({ message: "first", shareData: true });
  const evidence = [];
  const pending = mod.askAi({ message: "wait", shareData: true }, (value) =>
    evidence.push(value)
  );
  await started;
  await new Promise((resolve) => setImmediate(resolve));
  switchOwner("student-b");
  release();
  await assert.rejects(pending);
  assert.equal(evidence.length, 0);
  const result = await mod.askAi({ message: "new", shareData: true });
  assert.deepEqual(Array.from(result.facts), ["student-b"]);
  assert.equal(calls.at(-1).previous, null);
  assert.equal(calls.at(-1).history.length, 0);
});

test("AI starts on server default, preserves custom settings and never exposes a saved key", async () => {
  const { mod, saved, connections } = await setup();
  saved.set("aiConnection", {
    endpoint: "http://localhost:20128/v1",
    model: "ag/gemini-3.8-flash-high",
  });
  const initial = mod.getAiSettings();
  assert.equal(initial.mode, "server");
  assert.equal(initial.endpoint, defaultAiSettings.endpoint);
  assert.equal(initial.custom.model, "ag/gemini-3.8-flash-high");
  const output = mod.setAiSettings({
    mode: "custom",
    provider: "openai",
    endpoint: "http://localhost:20128/v1",
    model: "ag/gemini-3.8-flash-high",
    apiKey: "private-test-key",
  });
  assert.equal(output.hasApiKey, true);
  assert.doesNotMatch(
    JSON.stringify(output),
    /private-test-key|test-key|encrypted/
  );
  assert.equal(saved.get("aiCredential").encrypted, "encrypted");
  assert.doesNotMatch(
    JSON.stringify(saved.get("aiConnectionV2")),
    /private-test-key/
  );
  await mod.checkAiConnection({
    mode: "custom",
    provider: "openai",
    endpoint: "http://localhost:20128/v1",
    model: "draft-model",
  });
  assert.equal(connections.at(-1).model, "draft-model");
  assert.equal(connections.at(-1).apiKey, "test-key");
  await mod.checkAiConnection({
    mode: "custom",
    provider: "openai",
    endpoint: "https://other.example/v1",
    model: "draft-model",
  });
  assert.equal(
    connections.at(-1).apiKey,
    "",
    "Never forward saved credentials to a different endpoint"
  );
  mod.setAiSettings({ mode: "server" });
  assert.equal(mod.getAiSettings().mode, "server");
  assert.equal(mod.getAiSettings().custom.model, "ag/gemini-3.8-flash-high");
});

test("AI permits one active question and Clear cancels it without saving conversation", async () => {
  const { mod, started, release, calls } = await setup();
  const first = mod.askAi({ message: "wait", shareData: true });
  await started;
  await assert.rejects(
    mod.askAi({ message: "second", shareData: true }),
    /Đang xử lý/
  );
  mod.clearAiConversation();
  release();
  await assert.rejects(first);
  await mod.askAi({ message: "new", shareData: true });
  assert.equal(calls.at(-1).previous, null);
});
