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
const loadScheduleAsync = scheduleDb.loadScheduleAsync;
const loadAllSchedulesAsync = scheduleDb.loadAllSchedulesAsync;
import { memoryManager } from "./aiMemory.js";
import { captureSession, assertSession } from "../app/fetcher/sessionState.js";
import { getStudentId } from "../app/fetcher/userStore.js";
import { runGpa } from "./gpaService.js";
import { store } from "../app/utils/store.js";
import { encrypt, decrypt } from "../app/utils/encryption.js";
import { fetchAi } from "./aiNetwork.js";

let active = null,
  previous = null,
  generation = null,
  history = [];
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
  const active = saved.mode === "server" ? defaultAiSettings : saved.custom;
  const key = store.get("aiCredential");
  return {
    ...active,
    mode: saved.mode,
    custom: saved.custom,
    hasApiKey: Boolean(key?.endpoint === saved.custom.endpoint),
    knowledgeVersion,
    sources: knowledgeSources,
  };
}
export function clearAiConversation() {
  active?.abort();
  active = null;
  previous = null;
  generation = null;
  history = [];
  memoryManager.clear();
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
  clearAiConversation();
  store.set("aiConnectionV2", { ...saved, mode });
  return getAiSettings();
}
export async function checkAiConnection(draft) {
  const client = createAiClient(connectionFor(draft), fetchAi);
  const result = await client.health();
  await client.chat([{ role: "user", content: "Reply with OK only." }], {
    maxTokens: 24,
  });
  return result;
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
      client: createAiClient(connection, fetchAi),
      runGpa,
      loadAcademic: () => (owner ? loadAcademicResults() : null),
      loadSchedule: (key) => (owner ? loadScheduleAsync(key) : null),
      loadAllSchedules: () => (owner ? loadAllSchedulesAsync() : null),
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
    previous = request.shareData
      ? {
          question: response.contextQuestion ?? request.message,
          ...response.conversation,
        }
      : null;
    if (request.shareData) {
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
          }
        );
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
    } else history = [];
    const { contextQuestion, conversation, ...result } = response;
    return { ...result, model: response.model ? connection.model : null };
  } finally {
    if (active === controller) active = null;
  }
}
