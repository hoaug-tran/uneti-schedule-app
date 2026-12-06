import crypto from "node:crypto";
import { AI_CHAT_STORE_LIMITS, AI_LIMITS } from "../app/constants.js";
import { i18nInstance as i18n } from "../app/utils/i18n.js";

const STORE_KEY = "aiChatsV1";

const ALLOWED_SOURCE_HOSTS = new Set(["uneti.edu.vn", "github.com"]);

function isSafeSourceUrl(value) {
  if (typeof value !== "string" || value.length > 1024) return false;
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_SOURCE_HOSTS.has(host) || host.endsWith(".uneti.edu.vn");
  } catch {
    return false;
  }
}

function hashOwner(owner) {
  return crypto
    .createHash("sha256")
    .update(`uneti-ai-chat:${String(owner)}`)
    .digest("hex")
    .slice(0, 32);
}

function defaultThreadTitle() {
  return i18n.getLang() === "en" ? "New chat" : "Cuộc trò chuyện mới";
}

function makeTitle(text) {
  const cleaned = String(text ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return defaultThreadTitle();
  return cleaned.length > AI_CHAT_STORE_LIMITS.MAX_TITLE_CHARS
    ? `${cleaned.slice(0, AI_CHAT_STORE_LIMITS.MAX_TITLE_CHARS - 3)}...`
    : cleaned;
}

function sanitizeStoredSources(sources) {
  if (!Array.isArray(sources) || !sources.length) return undefined;
  const safe = [];
  for (const s of sources.slice(0, 3)) {
    if (!s || typeof s !== "object" || !isSafeSourceUrl(s.url)) continue;
    safe.push({
      id: typeof s.id === "string" ? s.id.slice(0, 64) : "",
      title: typeof s.title === "string" ? s.title.slice(0, 200) : "",
      page: Number.isFinite(Number(s.page)) ? Number(s.page) : 1,
      url: s.url,
      scope: typeof s.scope === "string" ? s.scope.slice(0, 300) : "",
    });
  }
  return safe.length ? safe : undefined;
}

function sanitizeStoredMessage(msg) {
  if (!msg || typeof msg !== "object") return null;
  if (!["user", "assistant"].includes(msg.role)) return null;
  const content = String(msg.content ?? "").slice(0, AI_LIMITS.RESPONSE_CHARS);
  const sources = sanitizeStoredSources(msg.sources);
  return {
    role: msg.role,
    content,
    timestamp: Number.isFinite(msg.timestamp) ? msg.timestamp : Date.now(),
    ...(msg.intent ? { intent: String(msg.intent).slice(0, 32) } : {}),
    ...(Array.isArray(msg.facts) && msg.facts.length
      ? { facts: msg.facts.slice(0, 15).map((f) => String(f).slice(0, 400)) }
      : {}),
    ...(sources ? { sources } : {}),
    ...(Number.isFinite(msg.updatedAt) ? { updatedAt: msg.updatedAt } : {}),
    ...(msg.notice ? { notice: String(msg.notice).slice(0, 300) } : {}),
    ...(msg.model ? { model: String(msg.model).slice(0, 160) } : {}),
    ...(typeof msg.verified === "boolean" ? { verified: msg.verified } : {}),
  };
}

export function createAiChatStore({ store, encryption } = {}) {
  const canEncrypt = () =>
    typeof encryption?.isSafeStorageAvailable === "function" &&
    encryption.isSafeStorageAvailable() &&
    typeof encryption.encrypt === "function" &&
    typeof encryption.decrypt === "function";

  function readAllBuckets() {
    const raw = store?.get(STORE_KEY);
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  }

  function readOwnerState(owner) {
    if (!owner) return { threads: [], unreadable: false };
    const buckets = readAllBuckets();
    const bucketKey = hashOwner(owner);
    const entry = buckets[bucketKey];
    if (!entry) return { threads: [], unreadable: false };
    try {
      let parsed;
      if (typeof entry === "string" && entry.startsWith("enc:")) {
        if (!canEncrypt()) return { threads: [], unreadable: true };
        parsed = JSON.parse(encryption.decrypt(entry.slice(4)));
      } else if (Array.isArray(entry)) {
        parsed = entry;
      } else {
        return { threads: [], unreadable: true };
      }
      if (!Array.isArray(parsed)) return { threads: [], unreadable: true };
      return {
        threads: parsed
          .filter(
            (t) => t && typeof t.id === "string" && Array.isArray(t.messages)
          )
          .slice(0, AI_CHAT_STORE_LIMITS.MAX_THREADS),
        unreadable: false,
      };
    } catch {
      return { threads: [], unreadable: true };
    }
  }

  function writeOwnerThreads(owner, threads) {
    if (!owner) return;
    const bounded = threads
      .slice(0, AI_CHAT_STORE_LIMITS.MAX_THREADS)
      .map((t) => ({
        ...t,
        messages: (t.messages || [])
          .slice(-AI_CHAT_STORE_LIMITS.MAX_MESSAGES_PER_THREAD)
          .map(sanitizeStoredMessage)
          .filter(Boolean),
      }));
    const buckets = { ...readAllBuckets() };
    const bucketKey = hashOwner(owner);
    if (!bounded.length) {
      delete buckets[bucketKey];
    } else if (canEncrypt()) {
      buckets[bucketKey] = `enc:${encryption.encrypt(JSON.stringify(bounded))}`;
    } else {
      buckets[bucketKey] = bounded;
    }
    store?.set(STORE_KEY, buckets);
  }

  return {
    isEncryptedStorage() {
      return canEncrypt();
    },

    listThreads(owner) {
      const { threads } = readOwnerState(owner);
      return threads
        .map((t) => ({
          id: t.id,
          title: t.title || defaultThreadTitle(),
          updatedAt: t.updatedAt || t.createdAt || 0,
          createdAt: t.createdAt || 0,
          messageCount: t.messages?.length || 0,
          preview: t.messages?.at(-1)?.content?.slice(0, 90) || "",
        }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },

    getThread(owner, threadId) {
      if (!owner || typeof threadId !== "string" || !threadId) return null;
      const { threads } = readOwnerState(owner);
      return threads.find((t) => t.id === threadId) || null;
    },

    appendTurn(owner, threadId, userMessage, assistantRecord, entities = {}) {
      if (!owner) return null;
      const { threads, unreadable } = readOwnerState(owner);
      if (unreadable) return null;
      const now = Date.now();
      const id =
        typeof threadId === "string" && threadId.trim()
          ? threadId.trim()
          : `chat_${crypto.randomUUID().slice(0, 12)}`;
      let idx = threads.findIndex((t) => t.id === id);
      let thread;
      if (idx >= 0) {
        thread = { ...threads[idx], messages: [...threads[idx].messages] };
        threads.splice(idx, 1);
      } else {
        thread = {
          id,
          title: makeTitle(userMessage),
          createdAt: now,
          updatedAt: now,
          messages: [],
          entities: {},
        };
      }
      thread.messages.push(
        sanitizeStoredMessage({
          role: "user",
          content: userMessage,
          timestamp: now,
        }),
        sanitizeStoredMessage({
          role: "assistant",
          content: assistantRecord.text || "",
          timestamp: now,
          intent: assistantRecord.intent,
          facts: assistantRecord.facts,
          sources: assistantRecord.sources,
          updatedAt: assistantRecord.updatedAt,
          notice: assistantRecord.notice,
          model: assistantRecord.model,
          verified: Boolean(assistantRecord.verified),
        })
      );
      thread.updatedAt = now;
      const prevIntent = thread.entities?.intent || null;
      const nextIntent = entities?.intent || prevIntent;
      const baseEntities =
        prevIntent && nextIntent && prevIntent !== nextIntent
          ? {}
          : { ...(thread.entities || {}) };
      thread.entities = {
        ...baseEntities,
        ...Object.fromEntries(
          Object.entries(entities || {}).filter(
            ([, v]) => v !== undefined && v !== null
          )
        ),
        lastQuestion: userMessage,
      };
      threads.unshift(thread);
      writeOwnerThreads(owner, threads);
      return thread;
    },

    deleteThread(owner, threadId) {
      if (!owner || typeof threadId !== "string") return false;
      const { threads, unreadable } = readOwnerState(owner);
      if (unreadable) return false;
      const next = threads.filter((t) => t.id !== threadId);
      if (next.length === threads.length) return false;
      writeOwnerThreads(owner, next);
      return true;
    },

    clearOwner(owner) {
      if (!owner) return;
      writeOwnerThreads(owner, []);
    },
  };
}
