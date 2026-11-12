import { AI_LIMITS } from "../app/constants.js";
import { i18nInstance as i18n } from "../app/utils/i18n.js";

export async function readAiStream(
  response,
  { native = false, signal, onDelta, onProgress } = {}
) {
  const decoder = new TextDecoder();
  let buffer = "",
    content = "",
    bytes = 0,
    done = false,
    event = "",
    data = [],
    generating = false;
  function accept(payload) {
    if (payload.error) throw new Error(i18n.t("aiIncomplete"));
    if (["queued", "processing"].includes(payload.phase))
      onProgress?.(payload.phase);
    const delta = native
      ? payload.message?.content
      : payload.choices?.[0]?.delta?.content;
    if (typeof delta === "string" && delta) {
      if (content.length + delta.length > AI_LIMITS.RESPONSE_CHARS)
        throw new Error(i18n.t("aiAnswerLimit"));
      if (!generating) {
        generating = true;
        onProgress?.("generating");
      }
      content += delta;
      onDelta?.(delta);
    }
    if (
      native
        ? payload.done === true
        : payload.choices?.[0]?.finish_reason != null
    )
      done = true;
  }
  function dispatch() {
    if (!data.length) {
      event = "";
      return;
    }
    const text = data.join("\n");
    data = [];
    if (text === "[DONE]") done = true;
    else {
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        throw new Error(i18n.t("aiInvalidStream"));
      }
      if (!event || event === "message" || event === "status") accept(payload);
    }
    event = "";
  }
  function line(value) {
    const text = value.replace(/\r$/, "");
    if (native) {
      if (text.trim()) {
        try {
          accept(JSON.parse(text));
        } catch (error) {
          if (error instanceof SyntaxError)
            throw new Error(i18n.t("aiInvalidStream"));
          throw error;
        }
      }
      return;
    }
    if (!text) dispatch();
    else if (text.startsWith("event:")) event = text.slice(6).trim();
    else if (text.startsWith("data:")) data.push(text.slice(5).trimStart());
  }
  for await (const chunk of response.body) {
    signal?.throwIfAborted();
    bytes += chunk.length;
    if (bytes > AI_LIMITS.RESPONSE_BYTES)
      throw new Error(i18n.t("aiResponseTooLarge"));
    buffer += decoder.decode(chunk, { stream: true });
    if (buffer.length > AI_LIMITS.STREAM_BUFFER_CHARS)
      throw new Error(i18n.t("aiStreamLimit"));
    let split;
    while ((split = buffer.indexOf("\n")) >= 0) {
      line(buffer.slice(0, split));
      buffer = buffer.slice(split + 1);
    }
  }
  buffer += decoder.decode();
  if (buffer) line(buffer);
  if (!native) dispatch();
  if (!done) throw new Error(i18n.t("aiDisconnected"));
  return content;
}
