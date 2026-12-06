import { AI_LIMITS } from "../app/constants.js";
import { i18nInstance as i18n } from "../app/utils/i18n.js";

export async function readAiStream(
  response,
  { native = false, signal, onDelta, onProgress } = {}
) {
  const decoder = new TextDecoder();
  let buffer = "",
    content = "",
    thinkBuf = "",
    inThink = false,
    bytes = 0,
    done = false,
    event = "",
    data = [],
    generating = false;

  function emitSafe(chunk) {
    if (!chunk) return;
    if (content.length + chunk.length > AI_LIMITS.RESPONSE_CHARS)
      throw new Error(i18n.t("aiAnswerLimit"));
    if (!generating) {
      generating = true;
      onProgress?.("generating");
    }
    content += chunk;
    onDelta?.(chunk);
  }

  function pushDelta(raw) {
    thinkBuf += raw;
    while (thinkBuf.length > 0) {
      if (inThink) {
        const endIdx = thinkBuf.search(/<\/think>/i);
        if (endIdx >= 0) {
          thinkBuf = thinkBuf.slice(endIdx + 8);
          inThink = false;
          continue;
        }
        if (thinkBuf.length > 16) thinkBuf = thinkBuf.slice(-16);
        return;
      }
      const startIdx = thinkBuf.search(/<think>/i);
      if (startIdx >= 0) {
        if (startIdx > 0) emitSafe(thinkBuf.slice(0, startIdx));
        thinkBuf = thinkBuf.slice(startIdx + 7);
        inThink = true;
        continue;
      }
      const partial = thinkBuf.lastIndexOf("<");
      if (partial >= 0 && thinkBuf.length - partial < 8) {
        if (partial > 0) emitSafe(thinkBuf.slice(0, partial));
        thinkBuf = thinkBuf.slice(partial);
        return;
      }
      emitSafe(thinkBuf);
      thinkBuf = "";
    }
  }

  function accept(payload) {
    if (payload.error) throw new Error(i18n.t("aiIncomplete"));
    if (["queued", "processing"].includes(payload.phase))
      onProgress?.(payload.phase);
    const delta = native
      ? payload.message?.content
      : payload.choices?.[0]?.delta?.content;
    if (typeof delta === "string" && delta) {
      pushDelta(delta);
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
      if (event === "error") throw new Error(i18n.t("aiIncomplete"));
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
  if (!inThink && thinkBuf) {
    emitSafe(thinkBuf);
    thinkBuf = "";
  }
  if (!done) throw new Error(i18n.t("aiDisconnected"));
  return content;
}
