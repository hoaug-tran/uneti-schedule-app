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
  const url = new URL(value.endpoint.trim());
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

export function createAiClient(settings, fetchImpl = fetch) {
  const config = validateAiSettings(settings);
  const native = config.provider === "ollama";
  const send = fetchImpl;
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
      if (body?.stream && /event-stream|ndjson/.test(contentType)) {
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
    async health(signal) {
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
      };
    },
    async chat(
      messages,
      {
        signal,
        schema,
        maxTokens = AI_LIMITS.OUTPUT_TOKENS,
        onDelta,
        onProgress,
      } = {}
    ) {
      let result;
      const stream = Boolean(onDelta) && !schema;
      const progress = { onDelta, onProgress };
      if (native)
        result = await request(
          "/api/chat",
          {
            model: config.model,
            messages,
            stream,
            keep_alive: AI_CONFIG.KEEP_ALIVE,
            options: {
              temperature: 0,
              num_ctx: AI_LIMITS.CONTEXT_TOKENS,
              num_predict: maxTokens,
            },
            ...(schema ? { format: schema } : {}),
          },
          signal,
          AI_LIMITS.REQUEST_TIMEOUT_MS,
          progress
        );
      else {
        const payload = { model: config.model, messages, stream };
        if (config.endpoint === defaultAiSettings.endpoint)
          payload.max_tokens = maxTokens;
        if (schema)
          payload.response_format = {
            type: "json_schema",
            json_schema: { name: "study_assistant", strict: true, schema },
          };
        try {
          result = await request(
            "/chat/completions",
            payload,
            signal,
            AI_LIMITS.REQUEST_TIMEOUT_MS,
            progress
          );
        } catch (error) {
          if (!schema || ![400, 422].includes(error.status)) throw error;
          delete payload.response_format;
          payload.messages = [
            {
              role: "system",
              content: `Return one JSON object matching this schema, without Markdown: ${JSON.stringify(schema)}`,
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
      if (typeof result.streamedText === "string") {
        if (!result.streamedText.trim())
          throw new Error(i18n.t("aiEmptyResponse"));
        return result.streamedText.trim();
      }
      const message = native ? result.message : result.choices?.[0]?.message;
      const content = Array.isArray(message?.content)
        ? message.content
            .filter((part) => part.type === "text")
            .map((part) => part.text)
            .join("\n")
        : message?.content;
      if (typeof content !== "string" || !content.trim())
        throw new Error(i18n.t("aiEmptyModel"));
      if (onDelta) {
        onProgress?.("generating");
        onDelta(content);
      }
      const trimmed = content.trim();
      const fenced =
        schema && /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
      return fenced ? fenced[1].trim() : trimmed;
    },
  };
}
