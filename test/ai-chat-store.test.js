import { test } from "node:test";
import assert from "node:assert/strict";
import { createAiChatStore } from "../main/aiChatStore.js";

function makeMemoryStore() {
  const data = new Map();
  return {
    raw: data,
    get: (k) => data.get(k),
    set: (k, v) => data.set(k, v),
  };
}

test("aiChatStore encrypts per-owner history when safeStorage is available and isolates accounts", () => {
  const backing = makeMemoryStore();
  const chatStore = createAiChatStore({
    store: backing,
    encryption: {
      isSafeStorageAvailable: () => true,
      encrypt: (plain) => `cipher:${Buffer.from(plain).toString("base64")}`,
      decrypt: (cipher) =>
        Buffer.from(cipher.replace(/^cipher:/, ""), "base64").toString("utf8"),
    },
  });

  assert.equal(chatStore.isEncryptedStorage(), true);
  const t1 = chatStore.appendTurn(
    "21103100001",
    null,
    "GPA hiện tại của tôi bao nhiêu?",
    { text: "GPA hiện tại là 3.12.", intent: "academic", model: "qwen3:8b" },
    { intent: "academic", target: 3.2 }
  );
  assert.ok(t1.id);
  const rawStored = JSON.stringify(backing.raw.get("aiChatsV1"));
  assert.doesNotMatch(rawStored, /21103100001|GPA hiện tại|3\.12/);
  assert.match(rawStored, /enc:cipher:/);

  chatStore.appendTurn(
    "21103100002",
    null,
    "Lịch thi tuần sau?",
    { text: "Bạn có 1 ca thi.", intent: "schedule", model: "qwen3:8b" },
    { intent: "schedule" }
  );

  const listA = chatStore.listThreads("21103100001");
  const listB = chatStore.listThreads("21103100002");
  assert.equal(listA.length, 1);
  assert.equal(listB.length, 1);
  assert.match(listA[0].title, /GPA hiện tại/);
  assert.match(listB[0].title, /Lịch thi/);
  assert.equal(chatStore.getThread("21103100002", t1.id), null);

  const loaded = chatStore.getThread("21103100001", t1.id);
  assert.equal(loaded.messages.length, 2);
  assert.equal(loaded.entities.target, 3.2);

  assert.equal(chatStore.deleteThread("21103100001", t1.id), true);
  assert.equal(chatStore.listThreads("21103100001").length, 0);
  assert.equal(chatStore.listThreads("21103100002").length, 1);
});

test("aiChatStore supports multi-turn append and clearOwner cleanly", () => {
  const backing = makeMemoryStore();
  const chatStore = createAiChatStore({
    store: backing,
    encryption: { isSafeStorageAvailable: () => false },
  });
  const first = chatStore.appendTurn("sv1", null, "Q1", { text: "A1" }, { subject: "cs01" });
  const second = chatStore.appendTurn("sv1", first.id, "Q2", { text: "A2" }, { score: 8.5 });
  assert.equal(second.id, first.id);
  assert.equal(second.messages.length, 4);
  assert.equal(second.entities.subject, "cs01");
  assert.equal(second.entities.score, 8.5);
  chatStore.clearOwner("sv1");
  assert.equal(chatStore.listThreads("sv1").length, 0);
});

test("aiChatStore preserves unreadable encrypted bucket on transient safeStorage failure and sanitizes source URLs", () => {
  const backing = makeMemoryStore();
  let decryptEnabled = true;
  const chatStore = createAiChatStore({
    store: backing,
    encryption: {
      isSafeStorageAvailable: () => decryptEnabled,
      encrypt: (plain) => `cipher:${Buffer.from(plain).toString("base64")}`,
      decrypt: (cipher) => {
        if (!decryptEnabled) throw new Error("keyring locked");
        return Buffer.from(cipher.replace(/^cipher:/, ""), "base64").toString(
          "utf8"
        );
      },
    },
  });

  const saved = chatStore.appendTurn(
    "sv_lock",
    null,
    "Quy chế tốt nghiệp?",
    {
      text: "Xem nguồn.",
      intent: "regulations",
      sources: [
        { title: "QĐ 832", url: "https://media.uneti.edu.vn/qd832.pdf" },
        { title: "Bad", url: "http://evil.example/phish" },
        { title: "XSS", url: "javascript:alert(1)" },
      ],
    },
    { intent: "regulations", topic: "graduation" }
  );
  assert.equal(saved.messages[1].sources.length, 1);
  assert.equal(
    saved.messages[1].sources[0].url,
    "https://media.uneti.edu.vn/qd832.pdf"
  );

  const rawBefore = JSON.stringify(backing.raw.get("aiChatsV1"));
  decryptEnabled = false;
  assert.equal(chatStore.listThreads("sv_lock").length, 0);
  const lockedResult = chatStore.appendTurn("sv_lock", null, "Q2", { text: "A2" });
  assert.equal(lockedResult, null);
  assert.equal(JSON.stringify(backing.raw.get("aiChatsV1")), rawBefore);

  decryptEnabled = true;
  assert.equal(chatStore.listThreads("sv_lock").length, 1);
  const switched = chatStore.appendTurn(
    "sv_lock",
    saved.id,
    "Lịch tuần này?",
    { text: "Có 2 buổi." },
    { intent: "schedule" }
  );
  assert.equal(switched.entities.intent, "schedule");
  assert.equal(switched.entities.topic, undefined);
});
