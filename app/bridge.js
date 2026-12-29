(() => {
  const runsInTauri = Boolean(window.__TAURI__);
  if (!runsInTauri) return;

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

  function weekKey(date) {
    const d = new Date(date);
    d.setDate(d.getDate() - ((d.getDay() || 7) - 1));
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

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

  const reportReadyOnceListening = () =>
    Promise.all(listeners).then(() => send("ui_ready"));
  window.addEventListener("load", reportReadyOnceListening);
})();
