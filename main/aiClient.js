import { AI_CONFIG } from "../app/config.js";
import { AI_LIMITS, AI_HTTP_ERRORS } from "../app/constants.js";
import { i18nInstance as i18n } from "../app/utils/i18n.js";
import { readAiStream } from "./aiStream.js";

export const defaultAiSettings = Object.freeze({
  provider: AI_CONFIG.PROVIDER,
  endpoint: AI_CONFIG.ENDPOINT,
  model: AI_CONFIG.MODEL,
});

export function validateAiSettings(value) {
  const allowed = ["endpoint", "model", "provider", "apiKey"];
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !allowed.includes(key))
  )
    throw new Error(i18n.t("aiInvalidConnection"));
  if (
    typeof value.endpoint !== "string" ||
    value.endpoint.length > AI_LIMITS.ENDPOINT_CHARS ||
    typeof value.model !== "string" ||
    !value.model.trim() ||
    value.model.length > AI_LIMITS.MODEL_CHARS ||
    /[\s\x00-\x1f]/.test(value.model.trim())
  )
    throw new Error(i18n.t("aiMissingConnection"));
  if (
    value.apiKey !== undefined &&
    (typeof value.apiKey !== "string" ||
      value.apiKey.length > AI_LIMITS.API_KEY_CHARS ||
      /[\x00-\x1f\x7f]/.test(value.apiKey))
  )
    throw new Error(i18n.t("aiInvalidKey"));
  let url;
  try {
    url = new URL(value.endpoint.trim());
  } catch {
    throw new Error(i18n.t("aiInvalidConnection"));
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))
  )
    throw new Error(i18n.t("aiHttpsRequired"));
  let provider = value.provider || "auto";
  if (!["auto", "ollama", "openai"].includes(provider))
    throw new Error(i18n.t("aiInvalidProvider"));
  if (provider === "auto")
    provider =
      /\/api(?:\/|$)/.test(url.pathname) ||
      ["11434", "11435"].includes(url.port)
        ? "ollama"
        : "openai";
  url.pathname = url.pathname
    .replace(/\/(?:chat\/completions|models|api\/(?:chat|tags))\/?$/, "")
    .replace(/\/$/, "");
  if (provider === "openai" && (!url.pathname || url.pathname === "/"))
    url.pathname = "/v1";
  if (provider === "ollama") url.pathname = url.pathname.replace(/\/api$/, "");
  return {
    provider,
    endpoint: url.href.replace(/\/$/, ""),
    model: value.model.trim(),
    ...(value.apiKey ? { apiKey: value.apiKey } : {}),
  };
}

export function validateAiConfiguration(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(i18n.t("aiInvalidSettings"));
  const { mode = "custom", clearKey = false, ...connection } = value;
  if (!["server", "custom"].includes(mode) || typeof clearKey !== "boolean")
    throw new Error(i18n.t("aiChooseMode"));
  if (mode === "server") {
    if (Object.keys(connection).length)
      throw new Error(i18n.t("aiDefaultConfiguration"));
    return { mode };
  }
  return { mode, clearKey, ...validateAiSettings(connection) };
}

async function readLimitedJson(response, signal) {
  if (!response.ok) {
    const messages = Object.fromEntries(
      Object.entries(AI_HTTP_ERRORS).map(([status, key]) => [
        status,
        i18n.t(key),
      ])
    );
    await response.body?.cancel().catch(() => {});
    const error = new Error(
      `${messages[response.status] || i18n.t("aiRequestFailed")} (HTTP ${response.status}).`
    );
    error.status = response.status;
    throw error;
  }
  let text = "",
    bytes = 0;
  const decoder = new TextDecoder();
  for await (const chunk of response.body) {
    signal?.throwIfAborted();
    bytes += chunk.length;
    if (bytes > AI_LIMITS.RESPONSE_BYTES)
      throw new Error(i18n.t("aiResponseTooLarge"));
    text += decoder.decode(chunk, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    throw new Error(i18n.t("aiInvalidJson"));
  }
}

function normalizeToolsForWire(tools) {
  if (!Array.isArray(tools) || !tools.length) return undefined;
  return tools.map((tool) =>
    tool.type === "function" && tool.function
      ? tool
      : {
          type: "function",
          function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters || { type: "object", properties: {} },
          },
        }
  );
}

function parseWireToolCalls(rawCalls) {
  if (!Array.isArray(rawCalls) || !rawCalls.length) return [];
  const calls = [];
  for (let i = 0; i < rawCalls.length; i++) {
    const item = rawCalls[i];
    const fn = item?.function;
    if (!fn || typeof fn.name !== "string" || !fn.name.trim()) continue;
    let args = {};
    if (typeof fn.arguments === "string") {
      try {
        args = fn.arguments.trim() ? JSON.parse(fn.arguments) : {};
      } catch {
        args = {};
      }
    } else if (fn.arguments && typeof fn.arguments === "object") {
      args = fn.arguments;
    }
    calls.push({
      id: item.id || `call_${i + 1}`,
      name: fn.name.trim(),
      arguments: args,
    });
  }
  return calls;
}

function safeParseArgs(raw) {
  if (typeof raw === "string") {
    try {
      const parsed = raw.trim() ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

function convertMessagesForNativeOllama(messages) {
  return messages.map((msg) => {
    if (msg.role === "assistant" && Array.isArray(msg.tool_calls)) {
      return {
        role: "assistant",
        content: msg.content || "",
        tool_calls: msg.tool_calls.map((tc) => ({
          function: {
            name: tc.function?.name || tc.name,
            arguments: safeParseArgs(tc.function?.arguments ?? tc.arguments),
          },
        })),
      };
    }
    if (msg.role === "tool") {
      return {
        role: "tool",
        content: String(msg.content ?? ""),
        ...(msg.name ? { tool_name: msg.name } : {}),
      };
    }
    return { role: msg.role, content: String(msg.content ?? "") };
  });
}

function stripThinkingTags(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .trim();
}

export function createAiClient(settings, fetchImpl = fetch) {
  const config = validateAiSettings(settings);
  const native = config.provider === "ollama";
  const send = fetchImpl;
  let nativeToolsCapable = true;
  let jsonModeCapable = true;
  let temperatureCapable = true;
  let embeddingsCapable = config.endpoint === defaultAiSettings.endpoint;
  const cacheKey = `${config.provider}|${config.endpoint}|${config.model}`;

  async function sendRequest(url, options) {
    const attempts =
      config.endpoint === defaultAiSettings.endpoint || options.method === "GET"
        ? AI_LIMITS.TRANSPORT_ATTEMPTS
        : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        return await send(url, options);
      } catch (error) {
        const transient =
          /ERR_CONNECTION_RESET|ECONNRESET|ERR_CONNECTION_CLOSED|UND_ERR_SOCKET|EPIPE/.test(
            `${error.message} ${error.cause?.code || ""}`
          );
        if (!transient || options.signal.aborted || attempt + 1 >= attempts)
          throw error;
      }
    }
    throw new Error(i18n.t("aiOffline"));
  }
  async function request(
    route,
    body,
    signal,
    timeout = AI_LIMITS.REQUEST_TIMEOUT_MS,
    progress = {}
  ) {
    const combined = AbortSignal.any([
      ...(signal ? [signal] : []),
      AbortSignal.timeout(timeout),
    ]);
    try {
      progress.onProgress?.("connecting");
      const response = await sendRequest(`${config.endpoint}${route}`, {
        method: body ? "POST" : "GET",
        headers: {
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(config.endpoint === defaultAiSettings.endpoint
            ? { "X-Uneti-Client": "uneti-schedule-desktop" }
            : {}),
          ...(config.apiKey
            ? { Authorization: `Bearer ${config.apiKey}` }
            : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: combined,
        redirect: "error",
      });
      if (!response.ok) return await readLimitedJson(response, combined);
      const contentType = response.headers.get("content-type") || "";
      if (body?.stream && /event-stream|ndjson/i.test(contentType)) {
        return {
          streamedText: await readAiStream(response, {
            native,
            signal: combined,
            ...progress,
          }),
        };
      }
      progress.onProgress?.("processing");
      return await readLimitedJson(response, combined);
    } catch (error) {
      if (signal?.aborted) throw new Error(i18n.t("aiStopped"));
      if (combined.aborted) throw new Error(i18n.t("aiTimeout"));
      if (error instanceof TypeError || /^net::ERR_/.test(error.message))
        throw new Error(i18n.t("aiOffline"));
      throw error;
    }
  }
  return {
    cacheKey,
    async health(signal) {
      const started = Date.now();
      const result = await request(
        native ? "/api/tags" : "/models",
        null,
        signal,
        AI_LIMITS.HEALTH_TIMEOUT_MS
      );
      const rows = native ? result.models : result.data;
      if (!Array.isArray(rows)) throw new Error(i18n.t("aiInvalidModels"));
      const models = rows
        .map((row) => (native ? row.name : row.id))
        .filter((name) => typeof name === "string");
      return {
        model: config.model,
        models,
        listed: models.includes(config.model),
        latencyMs: Date.now() - started,
      };
    },
    async embed(inputs, { signal } = {}) {
      if (!embeddingsCapable) return null;
      const list = Array.isArray(inputs) ? inputs : [inputs];
      if (!list.length) return [];
      try {
        const result = await request(
          native ? "/api/embed" : "/embeddings",
          { model: config.model, input: list },
          signal,
          AI_LIMITS.HEALTH_TIMEOUT_MS
        );
        const vectors = native
          ? result?.embeddings
          : result?.data?.map((row) => row.embedding);
        if (
          !Array.isArray(vectors) ||
          vectors.length !== list.length ||
          vectors.some((v) => !Array.isArray(v) || !v.length)
        ) {
          embeddingsCapable = false;
          return null;
        }
        return vectors;
      } catch (error) {
        if (signal?.aborted) throw error;
        if ([400, 404, 405, 422, 501].includes(error.status)) {
          embeddingsCapable = false;
        }
        return null;
      }
    },
    async chatTurn(
      messages,
      {
        tools,
        signal,
        schema,
        jsonMode = false,
        maxTokens = AI_LIMITS.OUTPUT_TOKENS,
        temperature,
        onDelta,
        onProgress,
      } = {}
    ) {
      const wireTools = normalizeToolsForWire(tools);
      const useTools = Boolean(wireTools && nativeToolsCapable);
      const stream = Boolean(onDelta) && !schema && !jsonMode && !useTools;
      const progress = { onDelta, onProgress };
      let result;
      if (native) {
        try {
          result = await request(
            "/api/chat",
            {
              model: config.model,
              messages: convertMessagesForNativeOllama(messages),
              stream,
              keep_alive: AI_CONFIG.KEEP_ALIVE,
              options: {
                temperature:
                  temperature !== undefined
                    ? temperature
                    : schema || jsonMode || useTools
                      ? 0
                      : 0.15,
                num_ctx: AI_LIMITS.CONTEXT_TOKENS,
                num_predict: maxTokens,
              },
              ...(schema ? { format: schema } : jsonMode ? { format: "json" } : {}),
              ...(useTools ? { tools: wireTools } : {}),
            },
            signal,
            AI_LIMITS.REQUEST_TIMEOUT_MS,
            progress
          );
        } catch (error) {
          if (useTools && [400, 422].includes(error.status)) {
            nativeToolsCapable = false;
            return {
              content: "",
              toolCalls: [],
              nativeToolsSupported: false,
            };
          }
          throw error;
        }
      } else {
        const payload = { model: config.model, messages, stream };
        if (config.endpoint === defaultAiSettings.endpoint)
          payload.max_tokens = maxTokens;
        else if (temperature !== undefined && temperatureCapable)
          payload.temperature = temperature;
        if (schema)
          payload.response_format = {
            type: "json_schema",
            json_schema: { name: "study_assistant", strict: false, schema },
          };
        else if (jsonMode && jsonModeCapable)
          payload.response_format = { type: "json_object" };
        if (useTools) {
          payload.tools = wireTools;
          payload.tool_choice = "auto";
        }
        try {
          result = await request(
            "/chat/completions",
            payload,
            signal,
            AI_LIMITS.REQUEST_TIMEOUT_MS,
            progress
          );
        } catch (error) {
          if (useTools && [400, 422].includes(error.status)) {
            nativeToolsCapable = false;
            return {
              content: "",
              toolCalls: [],
              nativeToolsSupported: false,
            };
          }
          if (
            payload.temperature !== undefined &&
            [400, 422].includes(error.status) &&
            !schema &&
            !jsonMode
          ) {
            temperatureCapable = false;
            delete payload.temperature;
            result = await request(
              "/chat/completions",
              payload,
              signal,
              AI_LIMITS.REQUEST_TIMEOUT_MS,
              progress
            );
          } else {
            if ((!schema && !jsonMode) || ![400, 422].includes(error.status))
              throw error;
            if (jsonMode && !schema) jsonModeCapable = false;
            delete payload.response_format;
            delete payload.temperature;
            payload.messages = [
              {
                role: "system",
                content: schema
                  ? `Return one JSON object matching this schema, without Markdown: ${JSON.stringify(schema)}`
                  : "Return one valid JSON object only, without Markdown.",
              },
              ...messages,
            ];
            result = await request(
              "/chat/completions",
              payload,
              signal,
              AI_LIMITS.REQUEST_TIMEOUT_MS,
              progress
            );
          }
        }
      }
      if (typeof result.streamedText === "string") {
        return {
          content: stripThinkingTags(result.streamedText),
          toolCalls: [],
          nativeToolsSupported: nativeToolsCapable,
        };
      }
      const message = native ? result.message : result.choices?.[0]?.message;
      const toolCalls = parseWireToolCalls(message?.tool_calls);
      const rawContent = Array.isArray(message?.content)
        ? message.content
            .filter((part) => part.type === "text")
            .map((part) => part.text)
            .join("\n")
        : typeof message?.content === "string"
          ? message.content
          : "";
      const cleaned = stripThinkingTags(rawContent);
      const fenced =
        (schema || jsonMode) &&
        /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(cleaned);
      const content = fenced ? fenced[1].trim() : cleaned;
      if (onDelta && content && !toolCalls.length) {
        onProgress?.("generating");
        onDelta(content);
      }
      return {
        content,
        toolCalls,
        nativeToolsSupported: nativeToolsCapable,
      };
    },
    async chat(
      messages,
      {
        signal,
        schema,
        maxTokens = AI_LIMITS.OUTPUT_TOKENS,
        temperature,
        onDelta,
        onProgress,
      } = {}
    ) {
      const turn = await this.chatTurn(messages, {
        signal,
        schema,
        maxTokens,
        temperature,
        onDelta,
        onProgress,
      });
      if (!turn.content) {
        throw new Error(i18n.t(onDelta ? "aiEmptyResponse" : "aiEmptyModel"));
      }
      return turn.content;
    },
  };
}
