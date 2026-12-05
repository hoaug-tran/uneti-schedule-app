import crypto from "node:crypto";
import { AI_CONFIG } from "../app/config.js";
import { AI_LIMITS, AI_PHASES } from "../app/constants.js";
import { i18nInstance as i18n } from "../app/utils/i18n.js";
import {
  createAiClient,
  defaultAiSettings,
  validateAiSettings,
  validateAiConfiguration,
} from "./aiClient.js";
import { createStudyAssistant, validateAiQuestion } from "./aiAssistant.js";
import { knowledgeSources, knowledgeVersion } from "../app/knowledge/uneti.js";
import { loadAcademicResults } from "../app/fetcher/academicDb.js";
import * as scheduleDb from "../app/fetcher/scheduleDb.js";
import { memoryManager } from "./aiMemory.js";
import { createAiChatStore } from "./aiChatStore.js";
import { captureSession, assertSession } from "../app/fetcher/sessionState.js";
import { getStudentId } from "../app/fetcher/userStore.js";
import { runGpa } from "./gpaService.js";
import { store } from "../app/utils/store.js";
import * as encryption from "../app/utils/encryption.js";
import { fetchAi } from "./aiNetwork.js";

const { encrypt, decrypt } = encryption;
const aiChatStore = createAiChatStore({ store, encryption });
const loadScheduleAsync = scheduleDb.loadScheduleAsync;
const loadAllSchedulesAsync = scheduleDb.loadAllSchedulesAsync;

let active = null,
  previous = null,
  generation = null,
  activeThreadId = null,
  history = [],
  cachedClientKey = null,
  cachedClient = null;

function clientSignature(conn) {
  const keyHash = conn.apiKey
    ? crypto.createHash("sha256").update(conn.apiKey).digest("hex").slice(0, 12)
    : "";
  return `${conn.provider}|${conn.endpoint}|${conn.model}|${keyHash}`;
}

function getOrCreateClient(connection) {
  const sig = clientSignature(connection);
  if (cachedClient && cachedClientKey === sig) return cachedClient;
  cachedClient = createAiClient(connection, fetchAi);
  cachedClientKey = sig;
  return cachedClient;
}

function state() {
  let saved = store.get("aiConnectionV2");
  if (!saved) {
    const legacy = store.get("aiConnection");
    let custom = { provider: AI_CONFIG.PROVIDER, endpoint: "", model: "" };
    try {
      if (legacy) {
        const { apiKey, ...connection } = validateAiSettings(legacy);
        custom = connection;
      }
    } catch {}
    saved = { mode: "server", custom };
    store.set("aiConnectionV2", saved);
  }
  return saved;
}

function credential(connection, override) {
  if (override !== undefined) return override;
  const saved = store.get("aiCredential");
  if (saved?.endpoint !== connection.endpoint) return "";
  try {
    return decrypt(saved.encrypted);
  } catch {
    throw new Error(i18n.t("aiKeyUnavailable"));
  }
}

function connectionFor(draft) {
  const saved = state();
  if (draft) {
    const { mode, clearKey, ...connection } = validateAiConfiguration(draft);
    return mode === "server"
      ? { ...defaultAiSettings }
      : {
          ...connection,
          apiKey: credential(connection, clearKey ? "" : connection.apiKey),
        };
  }
  return saved.mode === "server"
    ? { ...defaultAiSettings }
    : { ...validateAiSettings(saved.custom), apiKey: credential(saved.custom) };
}

export function getAiSettings() {
  const saved = state();
  const activeConn = saved.mode === "server" ? defaultAiSettings : saved.custom;
  const key = store.get("aiCredential");
  return {
    ...activeConn,
    mode: saved.mode,
    custom: saved.custom,
    hasApiKey: Boolean(key?.endpoint === saved.custom.endpoint),
    historyProtected: aiChatStore.isEncryptedStorage(),
    knowledgeVersion,
    sources: knowledgeSources,
  };
}

export function abortAiRequest() {
  active?.abort();
  active = null;
}

export function clearAiConversation() {
  active?.abort();
  active = null;
  previous = null;
  generation = null;
  activeThreadId = null;
  history = [];
  memoryManager.clear();
}

export async function eraseAiUserData() {
  clearAiConversation();
  cachedClient = null;
  cachedClientKey = null;
  try {
    const owner = await getStudentId();
    if (owner) aiChatStore.clearOwner(owner);
  } catch {}
  try {
    store.set("aiCredential", null);
  } catch {}
}

export function setAiSettings(settings) {
  const { mode, clearKey, apiKey, ...connection } =
    validateAiConfiguration(settings);
  const saved = state();
  if (mode === "custom") {
    if (apiKey)
      store.set("aiCredential", {
        endpoint: connection.endpoint,
        encrypted: encrypt(apiKey),
      });
    else if (clearKey) store.set("aiCredential", null);
    saved.custom = connection;
  }
  cachedClient = null;
  cachedClientKey = null;
  clearAiConversation();
  store.set("aiConnectionV2", { ...saved, mode });
  return getAiSettings();
}

export async function pingAiConnection() {
  const saved = state();
  if (
    saved.mode === "custom" &&
    (!saved.custom?.endpoint || !saved.custom?.model)
  ) {
    return {
      state: "idle",
      mode: saved.mode,
      model: "",
      latencyMs: null,
      listed: null,
    };
  }
  const connection = connectionFor();
  const client = getOrCreateClient(connection);
  const result = await client.health();
  const slow =
    typeof result.latencyMs === "number" && result.latencyMs > 3500;
  return {
    state: result.listed === false || slow ? "degraded" : "ready",
    mode: saved.mode,
    model: result.model,
    listed: result.listed,
    latencyMs: result.latencyMs ?? null,
  };
}

export async function checkAiConnection(draft) {
  const client = createAiClient(connectionFor(draft), fetchAi);
  const result = await client.health();
  await client.chat([{ role: "user", content: "Reply with OK only." }], {
    maxTokens: 128,
  });
  return result;
}

export async function listAiThreads() {
  const snapshot = captureSession();
  const owner = await getStudentId();
  assertSession(snapshot);
  if (!owner) return [];
  return aiChatStore.listThreads(owner);
}

export async function loadAiThread(threadId) {
  const snapshot = captureSession();
  const owner = await getStudentId();
  assertSession(snapshot);
  if (!owner) return null;
  const thread = aiChatStore.getThread(owner, threadId);
  if (!thread) return null;
  active?.abort();
  active = null;
  activeThreadId = thread.id;
  generation = snapshot.generation;
  history = (thread.messages || [])
    .slice(-AI_LIMITS.HISTORY_MESSAGES)
    .map((m) => ({
      role: m.role,
      content: String(m.content || "").slice(0, AI_LIMITS.HISTORY_REPLY_CHARS),
    }));
  const ent = thread.entities || {};
  previous = ent.lastQuestion
    ? {
        question: ent.lastQuestion,
        intent: ent.intent || null,
        subject: ent.subject || ent.course || null,
        score: ent.score ?? null,
        target: ent.target ?? null,
        scope: ent.scope || null,
        toolSummary: ent.toolSummary || null,
      }
    : null;
  memoryManager.clear();
  const mem = memoryManager.get(owner, snapshot.generation);
  mem.history = [...history];
  if (previous) {
    mem.entities = {
      activeCourse: previous.subject,
      activeSemester: ent.semester || null,
      activeScore: previous.score,
      activeScope: previous.scope,
      activeTargetGpa: previous.target,
      activeIntent: previous.intent,
      lastQuestion: previous.question,
      lastToolSummary: previous.toolSummary,
    };
  }
  return thread;
}

export async function deleteAiThread(threadId) {
  const snapshot = captureSession();
  const owner = await getStudentId();
  assertSession(snapshot);
  if (!owner) return false;
  const removed = aiChatStore.deleteThread(owner, threadId);
  if (removed && activeThreadId === threadId) {
    clearAiConversation();
  }
  return removed;
}

export async function clearAllAiThreads() {
  const snapshot = captureSession();
  const owner = await getStudentId();
  assertSession(snapshot);
  if (owner) aiChatStore.clearOwner(owner);
  clearAiConversation();
  return true;
}

export async function askAi(request, onEvidence, onProgress) {
  validateAiQuestion(request);
  const snapshot = captureSession();
  if (generation !== snapshot.generation) {
    clearAiConversation();
    generation = snapshot.generation;
  }
  if (active) throw new Error(i18n.t("aiBusy"));
  const controller = new AbortController();
  active = controller;
  const signal = AbortSignal.any([snapshot.signal, controller.signal]);
  let pendingText = "",
    lastTextAt = 0;
  const publish = (event) => {
    assertSession(snapshot);
    signal.throwIfAborted();
    onProgress?.(event);
  };
  const flushText = () => {
    if (pendingText) {
      publish({ text: pendingText });
      pendingText = "";
      lastTextAt = Date.now();
    }
  };
  try {
    const connection = connectionFor();
    const owner = await getStudentId();
    assertSession(snapshot);
    signal.throwIfAborted();
    const assistant = createStudyAssistant({
      client: getOrCreateClient(connection),
      runGpa,
      loadAcademic: () => (owner ? loadAcademicResults() : null),
      loadSchedule: (key) => (owner ? loadScheduleAsync(key) : null),
      loadAllSchedules: () =>
        owner && typeof loadAllSchedulesAsync === "function"
          ? loadAllSchedulesAsync()
          : null,
    });
    const memSession = owner
      ? memoryManager.get(owner, snapshot.generation)
      : null;
    const conversationPrevious = request.shareData
      ? previous ||
        (memSession?.entities?.lastQuestion
          ? {
              question: memSession.entities.lastQuestion,
              subject: memSession.entities.activeCourse,
              score: memSession.entities.activeScore,
              target: memSession.entities.activeTargetGpa,
              scope: memSession.entities.activeScope,
            }
          : null)
      : null;
    const response = await assistant.answer(request, {
      signal,
      previous: conversationPrevious,
      history: request.shareData ? history : [],
      onEvidence: (evidence) => {
        assertSession(snapshot);
        signal.throwIfAborted();
        onEvidence?.(evidence);
      },
      onProgress: (phase) => {
        if (Object.hasOwn(AI_PHASES, phase)) publish({ phase });
      },
      onDelta: (text) => {
        if (
          typeof text !== "string" ||
          pendingText.length + text.length > AI_LIMITS.RESPONSE_CHARS
        )
          throw new Error(i18n.t("aiOutputLimit"));
        pendingText += text;
        if (Date.now() - lastTextAt >= AI_LIMITS.DELTA_INTERVAL_MS) flushText();
      },
    });
    flushText();
    assertSession(snapshot);
    signal.throwIfAborted();
    const savedModel = response.model ? connection.model : null;
    if (request.shareData && response.intent !== "out_of_scope") {
      previous = {
        question: response.contextQuestion ?? request.message,
        ...response.conversation,
      };
      if (owner) {
        memoryManager.recordTurn(
          owner,
          snapshot.generation,
          request.message,
          response.text,
          {
            intent: response.intent,
            course: response.conversation?.subject,
            score: response.conversation?.score,
            target: response.conversation?.target,
            scope: response.conversation?.scope,
            toolSummary: response.conversation?.toolSummary,
          }
        );
        const savedThread = aiChatStore.appendTurn(
          owner,
          activeThreadId,
          request.message,
          { ...response, model: savedModel },
          {
            intent: response.intent,
            subject: response.conversation?.subject,
            score: response.conversation?.score,
            target: response.conversation?.target,
            scope: response.conversation?.scope,
            toolSummary: response.conversation?.toolSummary,
          }
        );
        if (savedThread?.id) activeThreadId = savedThread.id;
      }
      history.push(
        { role: "user", content: request.message },
        {
          role: "assistant",
          content: response.text.slice(0, AI_LIMITS.HISTORY_REPLY_CHARS),
        }
      );
      while (
        history.length > AI_LIMITS.HISTORY_MESSAGES ||
        history.reduce((sum, row) => sum + row.content.length, 0) >
          AI_LIMITS.HISTORY_CHARS
      )
        history.splice(0, 2);
    } else if (!request.shareData) {
      previous = null;
      history = [];
    }
    const { contextQuestion, conversation, ...result } = response;
    return {
      ...result,
      threadId: activeThreadId,
      model: savedModel,
    };
  } finally {
    if (active === controller) active = null;
  }
}
