import { fileURLToPath } from "node:url";
import path from "node:path";
import { validateAiConfiguration } from "./aiClient.js";
import { validateAiQuestion } from "./aiAssistant.js";
export function isTrustedSender(event, window, entryPath) {
  if (!window || window.isDestroyed() || event.sender !== window.webContents)
    return false;
  const frame = event.senderFrame;
  if (!frame || frame !== window.webContents.mainFrame) return false;
  try {
    const actual = new URL(frame.url);
    if (actual.protocol !== "file:" || actual.search) return false;
    const normalize = (value) =>
      process.platform === "win32"
        ? path.resolve(value).toLowerCase()
        : path.resolve(value);
    return normalize(fileURLToPath(actual)) === normalize(entryPath);
  } catch {
    return false;
  }
}
const ALLOWED_EXTERNAL_HOSTS = new Set([
  "uneti.edu.vn",
  "github.com",
  "meet.google.com",
  "zoom.us",
  "teams.microsoft.com",
]);

function isAllowedExternalHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (ALLOWED_EXTERNAL_HOSTS.has(host)) return true;
  return host.endsWith(".uneti.edu.vn") || host.endsWith(".zoom.us");
}

export function externalUrl(value) {
  if (typeof value !== "string" || value.length > 2048)
    throw new Error("Invalid external URL");
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !isAllowedExternalHost(url.hostname)
  )
    throw new Error("Invalid external URL");
  return url.href;
}
export function validateIpc(channel, args) {
  if (channel === "ai:ask") validateAiQuestion(args[0]);
  if (
    channel === "ai:configure" ||
    (channel === "ai:health" && args[0] !== undefined)
  )
    validateAiConfiguration(args[0]);
  if (
    [
      "ai:ping",
      "ai:list-threads",
      "ai:clear-threads",
      "ai:settings",
      "ai:clear",
      "ai:abort",
    ].includes(channel) &&
    args.length > 0
  )
    throw new Error("Invalid parameters");
  if (channel === "ai:load-thread" || channel === "ai:delete-thread") {
    const id = args[0];
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{4,64}$/.test(id))
      throw new Error("Invalid thread ID");
  }
  const date = (value) => {
    if (
      value !== undefined &&
      value !== null &&
      (typeof value !== "string" ||
        value.length > 40 ||
        !Number.isFinite(new Date(value).getTime()))
    )
      throw new Error("Invalid date");
  };
  const record = (value) => {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      Object.keys(value).length > 1000 ||
      JSON.stringify(value).length > 50000
    )
      throw new Error("Invalid parameters");
    if (
      Object.keys(value).some((key) =>
        ["__proto__", "constructor", "prototype"].includes(key)
      )
    )
      throw new Error("Invalid parameter key");
  };
  if (channel === "schedule:load-file") date(args[0]);
  if (channel === "widget:fetch-week") {
    if (!Number.isInteger(args[0]) || Math.abs(args[0]) > 520)
      throw new Error("Invalid week offset");
    date(args[1]);
  }
  if (
    channel === "window:resize-height" &&
    (!Number.isFinite(args[0]) || args[0] < 1 || args[0] > 10000)
  )
    throw new Error("Invalid window height");
  if (channel === "academic:refresh" && args[0] !== undefined) {
    record(args[0]);
    if (
      Object.keys(args[0]).some((k) => k !== "force") ||
      (args[0].force !== undefined && typeof args[0].force !== "boolean")
    )
      throw new Error("Invalid refresh options");
  }
  if (channel === "gpa:simulate") record(args[0]);
  if (["gpa:plan", "gpa:custom-plan"].includes(channel)) {
    const target = args[0];
    if (
      !["good", "fair", "excellent"].includes(target) &&
      !(
        typeof target === "number" &&
        Number.isFinite(target) &&
        target >= 0 &&
        target <= 4
      )
    )
      throw new Error("Invalid GPA target");
  }
  if (channel === "gpa:custom-plan") {
    if (
      !Array.isArray(args[1]) ||
      args[1].length > 1000 ||
      args[1].some((key) => typeof key !== "string" || key.length > 128)
    )
      throw new Error("Invalid selected courses");
    if (args[2] !== undefined) record(args[2]);
  }
}
export function clampWindow(workArea, width, height) {
  return {
    width: Math.max(1, Math.min(Math.round(width), workArea.width)),
    height: Math.max(1, Math.min(Math.round(height), workArea.height)),
  };
}

export function centerWindowBounds(workArea, width, height) {
  const size = clampWindow(workArea, width, height);
  return {
    ...size,
    x: Math.round(workArea.x + (workArea.width - size.width) / 2),
    y: Math.round(workArea.y + (workArea.height - size.height) / 2),
  };
}
