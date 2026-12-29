export async function readAiStream(
  response,
  { signal, onDelta, onProgress } = {}
) {
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let isDone = false;
  for await (const chunk of response.body) {
    signal?.throwIfAborted();
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines.filter((text) => text.startsWith("data:"))) {
      const data = line.slice("data:".length).trim();
      if (data === "[DONE]") {
        isDone = true;
        continue;
      }
      const payload = JSON.parse(data);
      if (payload.error) throw new Error(payload.error.message);
      if (payload.phase) onProgress?.(payload.phase);
      const choice = payload.choices?.[0];
      if (choice?.delta?.content) {
        if (!content) onProgress?.("generating");
        content += choice.delta.content;
        onDelta?.(choice.delta.content);
      }
      if (choice?.finish_reason) isDone = true;
    }
  }
  if (!isDone) throw new Error("The stream ended early");
  return content;
}
