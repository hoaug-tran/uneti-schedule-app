import { weekKey } from "./utils/date.js";

const { core, event } = window.__TAURI__;
const listeners = [];

const call = (command, args) =>
  core.invoke(command, args).catch((error) => {
    throw error instanceof Error ? error : new Error(String(error));
  });
const send = (command, args) => void call(command, args).catch(() => {});
const on = (name, callback) => {
  const pending = event.listen(name, ({ payload }) => callback?.(payload));
  listeners.push(pending);
  return () => pending.then((unlisten) => unlisten());
};

const log = (level) => (message, context) =>
  send("logger_log", {
    level,
    message,
    context:
      context instanceof Error
        ? { name: context.name, message: context.message, stack: context.stack }
        : context,
  });

window.scheduleAPI = {
  load: (isoDate) => call("schedule_load_file", { isoDate }),
  cookiesExists: () => call("schedule_cookies_exists"),
  onReload: (cb) => on("reload", cb),
};
window.statusAPI = {
  onToastWarning: (cb) => on("toast-warning", cb),
  onToastStaleLogout: (cb) => on("toast-stale-logout", cb),
};
window.widgetAPI = {
  hide: () => call("widget_hide"),
  quit: () => call("widget_quit"),
  refresh: () => call("widget_refresh"),
  fetchWeek: (offset, baseIso) =>
    call("widget_fetch_week", { offset, baseIso }),
  login: () => call("widget_login"),
  logout: () => call("widget_logout"),
  onLogin: (cb) => on("login-success", cb),
  onLoginRequired: (cb) => on("login-required", cb),
  resizeHeight: (height) => call("window_resize_height", { height }),
};
window.academicAPI = {
  load: () => call("academic_load_file"),
  refresh: (options) => call("academic_refresh", { options }),
  plan: (target) => call("gpa_plan", { target }),
  simulate: (overrides) => call("gpa_simulate", { overrides }),
  customPlan: (target, selectedKeys, targetGradeOverrides) =>
    call("gpa_custom_plan", { target, selectedKeys, targetGradeOverrides }),
};
const settle = (promise) =>
  promise.then(
    (data) => ({ ok: true, data }),
    (error) => ({ ok: false, error: error.message })
  );
window.aiAPI = {
  settings: () => settle(call("ai_settings")),
  configure: (configuration) =>
    settle(call("ai_configure", { configuration })),
  health: (draft) => settle(call("ai_health", { draft })),
  ping: () => settle(call("ai_ping")),
  ask: (request) => settle(call("ai_ask", { request })),
  abort: () => settle(call("ai_abort")),
  clear: () => settle(call("ai_clear")),
  listThreads: () => settle(call("ai_list_threads")),
  loadThread: (id) => settle(call("ai_load_thread", { id })),
  deleteThread: (id) => settle(call("ai_delete_thread", { id })),
  clearThreads: () => settle(call("ai_clear_threads")),
  onEvidence: (cb) => on("ai:evidence", cb),
  onProgress: (cb) => on("ai:progress", cb),
};
window.dateAPI = {
  weekKey: (isoDate) => weekKey(isoDate ? new Date(isoDate) : new Date()),
};
window.updateAPI = {
  check: () => call("app_check_update"),
  install: () => call("app_install_update"),
  confirmInstall: () => call("app_confirm_install"),
  onUpdateToast: (cb) => on("toast-update", cb),
  onProgress: (cb) => on("update:progress", cb),
  onDownloaded: (cb) => on("update:downloaded", cb),
  onError: (cb) => on("update:error", cb),
};
window.loggerAPI = {
  debug: log("debug"),
  info: log("info"),
  warn: log("warn"),
  error: log("error"),
};
window.appAPI = {
  getVersion: () => call("app_get_version"),
  setLanguage: (lang) => send("i18n_set_lang", { lang }),
  openExternal: (url) => call("app_open_external", { url }),
};
window.networkAPI = { isOnline: () => navigator.onLine };

window.addEventListener("error", (e) => window.loggerAPI.error(e.message));
window.addEventListener("unhandledrejection", (e) =>
  window.loggerAPI.error(`Unhandled rejection: ${e.reason?.message ?? e.reason}`)
);

window.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === "w") window.widgetAPI.hide();
});

const reportReadyOnceListening = () =>
  Promise.all(listeners).then(() => send("ui_ready"));
window.addEventListener("load", reportReadyOnceListening);
