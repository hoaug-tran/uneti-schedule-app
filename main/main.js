import dotenv from "dotenv";
dotenv.config();

import path from "path";
import { fileURLToPath } from "url";
import {
  app,
  BrowserWindow,
  Tray,
  nativeImage,
  ipcMain as rawIpcMain,
  Menu,
  screen,
  powerMonitor,
  session,
  shell,
  dialog,
  Notification,
} from "electron";
import fs from "fs/promises";
import { getStoreDir } from "../app/fetcher/storePath.js";
import pkg from "electron-updater";
const { autoUpdater } = pkg;

import { CONFIG } from "../app/config.js";
import { getSchedule, clearAllSchedules } from "../app/fetcher/getSchedule.js";
import { showLoginWindow } from "../app/fetcher/loginWindow.js";
import {
  bootstrapCookiesToSession,
  attachCookieAutoPersist,
  getCookiePartition,
  hasCookies,
  areCookiesValid,
} from "../app/fetcher/cookieManager.js";
import {
  startCookieRefreshService,
  stopCookieRefreshService,
} from "../app/fetcher/cookieRefresh.js";
import { closeDatabase, loadScheduleAsync } from "../app/fetcher/scheduleDb.js";
import {
  isAuthError,
  invalidateSession,
  captureSession,
  assertSession,
} from "../app/fetcher/sessionState.js";
import { getAcademicResults } from "../app/fetcher/getAcademicResults.js";
import { loadAcademicResults } from "../app/fetcher/academicDb.js";
import { runGpa, closeGpaWorker } from "./gpaService.js";
import { weekKey, vietnamNow } from "../app/utils/date.js";
import { i18nInstance as i18n } from "../app/utils/i18n.js";
import {
  startClassReminderService,
  stopClassReminderService,
} from "../app/utils/classNotifier.js";

import { logger } from "../app/utils/logger.js";
import { store } from "../app/utils/store.js";

import {
  isTrustedSender,
  validateIpc,
  externalUrl,
  centerWindowBounds,
} from "./security.js";
import { createUpdateScheduler } from "./updateScheduler.js";
import { flushJsonWrites } from "../app/fetcher/jsonStore.js";
import {
  askAi,
  abortAiRequest,
  getAiSettings,
  setAiSettings,
  checkAiConnection,
  pingAiConnection,
  clearAiConversation,
  eraseAiUserData,
  listAiThreads,
  loadAiThread,
  deleteAiThread,
  clearAllAiThreads,
} from "./aiService.js";
const isDev = !app.isPackaged;
const ipcMain = {
  handle(channel, handler) {
    rawIpcMain.handle(channel, (event, ...args) => {
      if (
        !isTrustedSender(event, win, path.join(__dirname, "../app/index.html"))
      )
        throw new Error("Untrusted IPC sender");
      validateIpc(channel, args);
      const snapshot = captureSession();
      return Promise.resolve(handler(event, ...args)).then((result) => {
        if (
          /^(ai:ask|ai:(?:list|load|delete|clear)-threads|gpa:|academic:|schedule:load-file)/.test(
            channel
          )
        )
          assertSession(snapshot);
        return result;
      });
    });
  },
  on(channel, handler) {
    rawIpcMain.on(channel, (event, ...args) => {
      if (
        !isTrustedSender(event, win, path.join(__dirname, "../app/index.html"))
      )
        return;
      handler(event, ...args);
    });
  },
};

if (isDev && process.env.USE_LOCAL_UPDATE_SERVER === "true") {
  const serverUrl =
    process.env.LOCAL_UPDATE_SERVER_URL || "http://localhost:8080";
  autoUpdater.setFeedURL({
    provider: "generic",
    url: serverUrl,
  });
  logger.info(`[autoUpdater] Using local update server: ${serverUrl}`);
} else if (isDev) {
  autoUpdater.setFeedURL({
    provider: "generic",
    url: "http://localhost:8080",
  });
  logger.info("[autoUpdater] Using local update server: http://localhost:8080");
}

autoUpdater.autoDownload = false;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appIconPath = app.isPackaged
  ? path.join(process.resourcesPath, "assets/uneti.ico")
  : path.join(__dirname, "../app/assets/uneti.ico");

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

app.setAppUserModelId("com.hoaug.uneti.schedule");

let tray, win;
let loginRequiredInFlight = false;

async function requireLogin(reason = "Session expired") {
  if (loginRequiredInFlight) return;
  loginRequiredInFlight = true;
  invalidateSession();
  try {
    logger.warn(`[auth] require login: ${reason}`);
    stopCookieRefreshService();
    stopClassReminderService();
    win?.webContents.send("login-required");
    win?.webContents.send("status", "Session expired, please login again.");

    if (
      Notification.isSupported() &&
      (!win || !win.isVisible() || !win.isFocused())
    ) {
      const iconPath = appIconPath;
      const notif = new Notification({
        title: i18n.t("title"),
        body: i18n.t("sessionExpiredNotification"),
        icon: iconPath,
      });
      notif.on("click", () => {
        showWindow();
      });
      notif.show();
    }
  } finally {
    setTimeout(() => {
      loginRequiredInFlight = false;
    }, 3000);
  }
}

function isAutoLaunchEnabled() {
  if (isDev) return Boolean(store.get("openAtLogin", false));
  return app.getLoginItemSettings().openAtLogin;
}

function setAutoLaunch(enabled) {
  store.set("openAtLogin", enabled);
  if (!isDev) {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: process.execPath,
    });
    logger.info(
      `[startup] Auto-launch set to ${enabled} (${process.execPath})`
    );
  }
}

async function handlePostUpdateCleanup() {
  try {
    const lastVersion = store.get("lastAppVersion");
    const currentVersion = app.getVersion();

    if (lastVersion && lastVersion !== currentVersion) {
      logger.info(
        `[update-cleanup] Upgraded from ${lastVersion} to ${currentVersion}`
      );

      const localAppData = process.env.LOCALAPPDATA || "";
      if (localAppData) {
        const updaterDir = path.join(
          localAppData,
          "uneti-schedule-widget-updater"
        );
        try {
          await fs.rm(updaterDir, { recursive: true, force: true });
        } catch {}
      }

      const storeDir = getStoreDir();
      try {
        const files = await fs.readdir(storeDir);
        for (const f of files) {
          if (f.endsWith(".tmp") || f.includes(".tmp.")) {
            await fs.unlink(path.join(storeDir, f)).catch(() => {});
          }
        }
      } catch {}

      try {
        await session.defaultSession.clearCache();
        if (session.defaultSession.clearCodeCaches) {
          await session.defaultSession.clearCodeCaches({});
        }
      } catch {}

      if (store.get("openAtLogin", false) && !isDev) {
        app.setLoginItemSettings({
          openAtLogin: true,
          path: process.execPath,
        });
      }
    }

    store.set("lastAppVersion", currentVersion);
  } catch (err) {
    logger.warn(`[update-cleanup] failed: ${err?.message}`);
  }
}

ipcMain.handle("get-userData-path", () => app.getPath("userData"));

ipcMain.handle("schedule:cookies-exists", async () => {
  return await hasCookies();
});

ipcMain.handle("schedule:load-file", async (_, isoDate) => {
  try {
    const d = isoDate ? new Date(isoDate) : new Date();
    const key = weekKey(d);

    const schedule = await loadScheduleAsync(key);
    if (!schedule) {
      logger.warn(`[schedule:load-file] no schedule for key: ${key}`);
      return null;
    }

    return {
      weekStart: schedule.week_start,
      data: schedule.data || [],
      updatedAt: schedule.updated_at,
      stale: !!schedule.stale,
    };
  } catch (err) {
    logger.error(`[schedule:load-file] error: ${err}`);
    return null;
  }
});

ipcMain.on("logger:log", (_, level, message, context) => {
  if (
    !["debug", "info", "warn", "error"].includes(level) ||
    typeof message !== "string" ||
    message.length > 4000
  )
    return;
  try {
    if (context && JSON.stringify(context).length > 16000) return;
  } catch {
    return;
  }
  if (logger[level]) {
    logger[level](`[renderer] ${message}`, context);
  } else {
    logger.info(`[renderer] ${message}`, context);
  }
});

ipcMain.handle("academic:load-file", async () => loadAcademicResults());

for (const [channel, action] of Object.entries({
  "ai:settings": () => getAiSettings(),
  "ai:configure": (_, settings) => setAiSettings(settings),
  "ai:health": (_, draft) => checkAiConnection(draft),
  "ai:ping": () => pingAiConnection(),
  "ai:list-threads": () => listAiThreads(),
  "ai:load-thread": (_, threadId) => loadAiThread(threadId),
  "ai:delete-thread": (_, threadId) => deleteAiThread(threadId),
  "ai:clear-threads": () => clearAllAiThreads(),
  "ai:ask": (_, request) =>
    askAi(
      request,
      (evidence) =>
        win?.webContents.send("ai:evidence", {
          requestId: request.requestId,
          evidence,
        }),
      (progress) =>
        win?.webContents.send("ai:progress", {
          requestId: request.requestId,
          ...progress,
        })
    ),
  "ai:abort": () => {
    abortAiRequest();
    return true;
  },
  "ai:clear": () => {
    clearAiConversation();
    return true;
  },
}))
  ipcMain.handle(channel, async (...args) => {
    try {
      return { ok: true, data: await action(...args) };
    } catch (error) {
      return {
        ok: false,
        error: error.message || i18n.t("aiAnswerUnavailable"),
      };
    }
  });

ipcMain.handle("academic:refresh", async (_, options) => {
  try {
    logger.debug("[IPC] academic:refresh");
    const data = await getAcademicResults(options);
    return { ok: true, data };
  } catch (err) {
    logger.warn(`[academic:refresh] fail: ${err?.message}`);
    if (isAuthError(err)) await requireLogin(err?.message);
    return {
      ok: false,
      error: err?.message || String(err),
      auth: isAuthError(err),
    };
  }
});

ipcMain.handle("gpa:plan", async (_, target) => {
  try {
    const data = await loadAcademicResults();
    if (!data?.subjects?.length)
      return { ok: false, error: "No academic results" };
    return { ok: true, data: await runGpa("plan", data.subjects, target) };
  } catch (err) {
    logger.warn(`[gpa:plan] fail: ${err?.message}`);
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle("gpa:simulate", async (_, overrides) => {
  try {
    const data = await loadAcademicResults();
    if (!data?.subjects?.length)
      return { ok: false, error: "No academic results" };
    if (!overrides || Array.isArray(overrides) || typeof overrides !== "object")
      return { ok: false, error: "Invalid GPA overrides" };
    return {
      ok: true,
      data: await runGpa("simulate", data.subjects, overrides),
    };
  } catch (err) {
    logger.warn(`[gpa:simulate] fail: ${err?.message}`);
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle(
  "gpa:custom-plan",
  async (_, target, selectedKeys, targetGradeOverrides) => {
    try {
      const data = await loadAcademicResults();
      if (!data?.subjects?.length)
        return { ok: false, error: "No academic results" };
      return {
        ok: true,
        data: await runGpa(
          "custom",
          data.subjects,
          target,
          selectedKeys,
          targetGradeOverrides
        ),
      };
    } catch (err) {
      logger.warn(`[gpa:custom-plan] fail: ${err?.message}`);
      return { ok: false, error: err?.message || String(err) };
    }
  }
);

ipcMain.handle("widget:refresh", async () => {
  try {
    logger.debug("[IPC] widget:refresh");

    const cookiesValid = await areCookiesValid();
    logger.debug(`[widget:refresh] areCookiesValid result: ${cookiesValid}`);

    if (!cookiesValid) {
      logger.warn(
        "[widget:refresh] Cookies expired or missing, triggering login"
      );
      win?.webContents.send("login-required");
      return { ok: false, auth: true };
    }

    logger.info("[widget:refresh] Cookies valid, refreshing schedule");

    const res0 = await getSchedule(0);
    const res1 = await getSchedule(1);
    if (res0?.authError || res1?.authError) {
      await requireLogin("Refresh detected expired session");
      return { ok: false, auth: true };
    }

    win?.webContents.send("reload");
    return {
      ok: !res0?.stale && !res1?.stale,
      stale: !!(res0?.stale || res1?.stale),
    };
  } catch (err) {
    logger.warn(`[widget:refresh] fail: ${err?.message}`);
    if (isAuthError(err)) {
      await requireLogin(err?.message);
    } else {
      win?.webContents.send("reload");
    }
    return {
      ok: false,
      auth: isAuthError(err),
      error: "Schedule refresh failed",
    };
  }
});

let hasShownMinimizeBalloon = false;
try {
  hasShownMinimizeBalloon = Boolean(store.get("hasShownMinimizeBalloon"));
} catch {}

ipcMain.handle("widget:hide", () => {
  if (win && !win.isDestroyed()) {
    win.hide();
    if (tray && !hasShownMinimizeBalloon) {
      hasShownMinimizeBalloon = true;
      try {
        store.set("hasShownMinimizeBalloon", true);
      } catch {}
      tray.displayBalloon({
        iconType: "info",
        title: i18n.t("title"),
        content: i18n.t("minimizedNotification"),
      });
    }
  }
});
ipcMain.handle("widget:quit", () => {
  app.isQuitting = true;
  app.removeAllListeners("window-all-closed");
  app.quit();
});

let loginFlowPromise = null;
ipcMain.handle("widget:login", () => {
  if (!loginFlowPromise)
    loginFlowPromise = completeLogin().finally(() => {
      loginFlowPromise = null;
    });
  return loginFlowPromise;
});
async function completeLogin() {
  try {
    logger.debug("[IPC] widget:login START");
    if (logoutPromise) await logoutPromise;
    await showLoginWindow(win);
    const snapshot = captureSession();
    logger.debug("[IPC] widget:login window closed, cookies saved");
    startCookieRefreshService(() =>
      requireLogin("Session expired in background refresh")
    );

    logger.debug("[IPC] widget:login fetching schedule");
    try {
      await getSchedule(0);
      logger.debug("[IPC] widget:login fetched offset 0");
      await getSchedule(1);
      logger.debug("[IPC] widget:login fetched offset 1");
      getAcademicResults().catch((err) => {
        logger.warn(
          `[widget:login] prefetch academic results failed: ${err?.message}`
        );
      });
    } catch (e) {
      logger.warn(
        `[widget:login] getSchedule after login failed: ${e?.message || e}`
      );
    }

    assertSession(snapshot);
    logger.debug("[IPC] widget:login sending status ready and login-success");
    win?.webContents.send("status", "Schedule ready");
    win?.webContents.send("login-success");

    startClassReminderService({
      getTodaySchedule: async () => {
        const d = vietnamNow();
        const key = weekKey(d);
        const schedule = await loadScheduleAsync(key);
        return schedule?.data || [];
      },
      onNotificationClick: () => {
        showWindow();
      },
      iconPath: appIconPath,
    });

    showWindow();
    logger.debug("[IPC] widget:login COMPLETE");
  } catch (err) {
    logger.error(`[IPC] widget:login error: ${err?.message}`);
    win?.webContents.send("status", "Login failed.");
    throw new Error("Login failed or cancelled");
  }
}

let logoutPromise = null;
async function logoutAndErase() {
  if (logoutPromise) return logoutPromise;
  invalidateSession();
  clearAiConversation();
  stopCookieRefreshService();
  stopClassReminderService();
  logoutPromise = (async () => {
    const { cancelLoginWindow } = await import("../app/fetcher/loginWindow.js");
    cancelLoginWindow?.();
    const { clearAllCookies } = await import("../app/fetcher/cookieManager.js");
    const { clearUser } = await import("../app/fetcher/userStore.js");
    const { clearAcademicResults } = await import(
      "../app/fetcher/academicDb.js"
    );
    await eraseAiUserData().catch(() => {});
    const results = await Promise.allSettled([
      clearAllCookies(),
      clearAllSchedules(),
      clearUser(),
      clearAcademicResults(),
    ]);
    for (const file of [
      "schedule.json",
      "schedule.json.bak",
      "fragment.html",
      "user.json.bak",
      "academic-results.json.bak",
      "schedules.json.bak",
    ]) {
      try {
        await fs.rm(path.join(getStoreDir(), file), { force: true });
      } catch (error) {
        results.push({ status: "rejected", reason: error });
      }
    }
    win?.webContents.send("login-required");
    win?.webContents.send("reload");
    if (results.some((result) => result.status === "rejected"))
      throw new Error("User data could not be fully erased");
    return { success: true };
  })().finally(() => {
    logoutPromise = null;
  });
  return logoutPromise;
}
ipcMain.handle("widget:logout", () => logoutAndErase());

let inFlightUpdateCheck = null;
let updateCancellation = null;

async function checkForUpdatesSafe() {
  if (inFlightUpdateCheck) {
    return inFlightUpdateCheck;
  }

  const isDev = !app.isPackaged;

  if (isDev) {
    const mockState = process.env.MOCK_UPDATE;
    if (mockState === "available") {
      logger.debug("[mock] Simulating update available");
      return { update: true, version: "1.6.0" };
    } else if (mockState === "error") {
      logger.debug("[mock] Simulating update error");
      return { error: "Network error" };
    }
    logger.debug("[mock] skip checkForUpdates (dev mode)");
    return { update: false, version: app.getVersion() };
  }

  inFlightUpdateCheck = (async () => {
    logger.info("[autoUpdater] Checking for updates...");
    const timeoutMs = 10000;
    const withTimeout = (promise, ms) =>
      Promise.race([
        promise,
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                timeout: true,
              }),
            ms
          )
        ),
      ]);

    try {
      const result = await withTimeout(
        autoUpdater.checkForUpdates(),
        timeoutMs
      );
      if (result?.timeout) {
        logger.warn("[autoUpdater] checkForUpdates() timed out");
        return { error: "Request timed out" };
      }
      if (result?.isUpdateAvailable === true && result?.updateInfo?.version) {
        updateCancellation = result.cancellationToken;
        logger.info(
          `[autoUpdater] Update available: ${result.updateInfo.version}`
        );
        return { update: true, version: result.updateInfo.version };
      }
      logger.info("[autoUpdater] No update available");
      return { update: false, version: app.getVersion() };
    } catch (e) {
      logger.error(`[autoUpdater] check update error: ${e?.message}`, {
        stack: e?.stack,
      });
      return { error: e?.message ?? String(e) };
    } finally {
      inFlightUpdateCheck = null;
    }
  })();

  return inFlightUpdateCheck;
}

ipcMain.handle("app:check-update", async () => {
  return await checkForUpdatesSafe();
});

ipcMain.handle("app:install-update", async () => {
  const isDev = !app.isPackaged;

  if (isDev && process.env.MOCK_UPDATE === "available") {
    logger.debug("[mock] Simulating download with progress");

    for (let i = 0; i <= 100; i += 10) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      win?.webContents.send("update:progress", {
        percent: i,
        transferred: i * 1024 * 1024,
        total: 100 * 1024 * 1024,
      });
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
    win?.webContents.send("update:downloaded");
    logger.debug("[mock] Download complete");
    return true;
  }
  try {
    downloading = true;
    lastTransferred = 0;
    resetStallWatch();
    await autoUpdater.downloadUpdate(updateCancellation || undefined);
    return true;
  } catch (e) {
    logger.error(`install update error: ${e?.message}`);
    downloading = false;
    if (stallTimer) clearTimeout(stallTimer);
    return false;
  }
});

ipcMain.handle("app:confirm-install", async () => {
  const isDev = !app.isPackaged;

  if (isDev && process.env.MOCK_UPDATE === "available") {
    logger.debug("[mock] Simulating app restart for update install");
    dialog.showMessageBox(win, {
      type: "info",
      title: "Mock Update",
      message: "In production, app would restart now to install update v1.6.0",
      buttons: ["OK"],
    });
    return true;
  }
  try {
    logger.info("[autoUpdater] Installing update - preparing to quit");

    await prepareShutdown();
    shutdownComplete = true;
    app.isQuitting = true;

    BrowserWindow.getAllWindows().forEach((w) => {
      try {
        w.destroy();
      } catch (e) {
        logger.warn(`Failed to destroy window: ${e?.message}`);
      }
    });

    app.removeAllListeners("window-all-closed");
    logger.info("[autoUpdater] Calling quitAndInstall (silent mode)");
    app.isQuitting = true;
    autoUpdater.quitAndInstall(true, true);

    return true;
  } catch (e) {
    logger.error(`confirm install error: ${e?.message}`);
    return false;
  }
});

ipcMain.handle("app:get-version", () => app.getVersion());

ipcMain.handle("app:open-external", async (_, url) => {
  await shell.openExternal(externalUrl(url));
  return true;
});

ipcMain.handle("widget:fetch-week", async (_, offset, baseIso) => {
  try {
    logger.debug(
      `[IPC] widget:fetch-week offset: ${offset} baseIso: ${baseIso}`
    );
    let adjustedIso = null;
    if (baseIso) {
      const d = new Date(baseIso);
      if (!Number.isNaN(d.getTime())) {
        d.setDate(d.getDate() + (Number(offset) || 0) * 7);
        adjustedIso = d.toISOString();
        offset = 0;
      }
    }
    const data = await getSchedule(offset, adjustedIso);
    if (data?.authError) {
      requireLogin("Session expired during week fetch");
    }
    return data;
  } catch (err) {
    logger.warn(`fetch-week error: ${err?.message}`);
    if (isAuthError(err)) {
      await requireLogin(err?.message);
    }
    throw err;
  }
});

ipcMain.handle("window:resize-height", (_, height) => {
  if (win && !win.isDestroyed()) {
    const bounds = win.getBounds();
    const workArea = screen.getDisplayMatching(bounds).workArea;
    const newHeight = Math.min(
      workArea.height,
      Math.max(
        Math.min(CONFIG.WINDOW_MIN_HEIGHT, workArea.height),
        Math.min(CONFIG.WINDOW_MAX_HEIGHT, Math.round(height))
      )
    );
    win.setBounds({ ...bounds, height: newHeight });
    return { ok: true, height: newHeight };
  }
  return { ok: false };
});

let stallTimer = null;
let lastTransferred = 0;
let downloading = false;

function resetStallWatch() {
  if (stallTimer) clearTimeout(stallTimer);
  stallTimer = setTimeout(() => {
    if (downloading) {
      win?.webContents.send("update:error", {
        message: i18n.t("updateInterrupted"),
        isDownloadFailure: true,
        githubUrl:
          "https://github.com/hoaug-tran/uneti-schedule-app/releases/latest",
      });
      updateCancellation?.cancel();
      downloading = false;
      lastTransferred = 0;
    }
  }, CONFIG.NETWORK_STALL_TIMEOUT_MS);
}

autoUpdater.on("download-progress", (p) => {
  logger.debug(
    `[autoUpdater] progress: ${p.percent?.toFixed(1)}% (${(
      p.transferred /
      1024 /
      1024
    ).toFixed(1)}MB / ${(p.total / 1024 / 1024).toFixed(1)}MB)`
  );

  if (p.transferred > lastTransferred) {
    lastTransferred = p.transferred;
    resetStallWatch();
  }

  win?.webContents.send("update:progress", {
    percent: p.percent,
    transferred: p.transferred,
    total: p.total,
    bytesPerSecond: p.bytesPerSecond,
  });
});

autoUpdater.on("update-downloaded", () => {
  logger.info("[autoUpdater] update downloaded, ready to install");
  downloading = false;
  if (stallTimer) clearTimeout(stallTimer);
  win?.webContents.send("update:downloaded");

  if (Notification.isSupported() && (!win || !win.isVisible())) {
    const notif = new Notification({
      title: i18n.t("updateAvailable"),
      body: i18n.t("updateReadyNotification"),
      icon: appIconPath,
    });
    notif.on("click", () => {
      showWindow();
    });
    notif.show();
  }

  win?.webContents
    .executeJavaScript(`sessionStorage.setItem('justUpdated', 'true')`)
    .catch(() => {});
});

autoUpdater.on("error", (err) => {
  const msg = err?.message || String(err);
  logger.error(`[autoUpdater] error: ${msg}`);

  downloading = false;
  if (stallTimer) clearTimeout(stallTimer);

  let userMessage = i18n.t("updateError");
  let isDownloadFailure = false;

  if (
    msg.includes("sha512") ||
    msg.includes("checksum") ||
    msg.includes("verification") ||
    msg.includes("corrupt") ||
    msg.includes("integrity")
  ) {
    userMessage = i18n.t("updateChecksum");
    isDownloadFailure = true;
  } else if (
    msg.includes("ENOTFOUND") ||
    msg.includes("ETIMEDOUT") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("net::")
  ) {
    userMessage = i18n.t("updateNetwork");
  } else if (msg.includes("timeout")) {
    userMessage = i18n.t("updateSlow");
    isDownloadFailure = true;
  }

  win?.webContents.send("update:error", {
    message: userMessage,
    isDownloadFailure,
    githubUrl:
      "https://github.com/hoaug-tran/uneti-schedule-app/releases/latest",
  });
});

function createWindow() {
  if (win && !win.isDestroyed()) return win;

  const primary = screen.getPrimaryDisplay();
  const initialBounds = centerWindowBounds(
    primary.workArea,
    CONFIG.WINDOW_DEFAULT_WIDTH,
    CONFIG.WINDOW_DEFAULT_HEIGHT
  );
  win = new BrowserWindow({
    ...initialBounds,
    icon: appIconPath,
    minWidth: initialBounds.width,
    maxWidth: initialBounds.width,
    maxHeight: initialBounds.height,
    minHeight: Math.min(CONFIG.WINDOW_MIN_HEIGHT, initialBounds.height),
    show: true,
    backgroundColor: "#141414",
    frame: false,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    roundedCorners: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.loadFile(path.join(__dirname, "../app/index.html"));

  const isDev = !app.isPackaged;
  if (!isDev) {
    win.webContents.on("before-input-event", (event, input) => {
      if (input.key === "F12") {
        event.preventDefault();
      }
      if (input.control && input.shift && input.key === "I") {
        event.preventDefault();
      }
      if (input.control && input.shift && input.key === "J") {
        event.preventDefault();
      }
    });
  }

  win.webContents.on("console-message", (event, ...args) => {
    const level = event.level ?? args[0];
    const message = event.message ?? args[1];
    const line = event.lineNumber ?? args[2];
    const sourceId = event.sourceId ?? args[3];
    logger.info(
      `[renderer console] [${level}] ${message} (${sourceId}:${line})`
    );
  });

  win.webContents.on(
    "did-fail-load",
    (event, errorCode, errorDescription, validatedURL) => {
      logger.error(
        `[renderer did-fail-load] ${errorCode}: ${errorDescription} (${validatedURL})`
      );
    }
  );

  win.webContents.on("did-finish-load", () => {
    logger.debug("[main] did-finish-load");
    win?.webContents.send(
      "status",
      '<span class="loading-text">Loading</span>'
    );
    win?.webContents.send("reload");
  });

  win.on("close", (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });

  win.on("closed", () => (win = null));

  let blurTimer = null;
  win.on("blur", () => {
    clearTimeout(blurTimer);
    blurTimer = setTimeout(() => {
      if (win && !win.isDestroyed() && !win.isFocused()) win.hide();
    }, CONFIG.WINDOW_BLUR_HIDE_DELAY_MS);
  });

  return win;
}

async function createTray() {
  const appVersion = app.getVersion();
  const iconPath = appIconPath;
  let image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) {
    logger.error(`[Tray] Failed to load icon: ${iconPath}`);
    throw new Error("Application tray icon could not be loaded");
  }
  image = image.resize({ width: 32, height: 32 });

  tray = new Tray(image);
  tray.setToolTip("UNETI Schedule Widget");

  tray.on("click", () => {
    if (!win || win.isDestroyed()) {
      createWindow();
      setTimeout(() => showWindow(), 50);
      return;
    }
    if (win.isVisible()) win.hide();
    else showWindow();
  });
  await updateTrayContextMenu();
}

async function updateTrayContextMenu() {
  if (!tray) return;
  const enabled = isAutoLaunchEnabled();
  const contextMenu = Menu.buildFromTemplate([
    {
      label: i18n.t("trayStartWithWindows"),
      type: "checkbox",
      checked: enabled,
      click: (menuItem) => {
        setAutoLaunch(menuItem.checked);
        updateTrayContextMenu();
      },
    },
    { type: "separator" },
    {
      label: i18n.t("trayClearSchedule"),
      click: async () => {
        try {
          await clearAllSchedules();
          logger.info("[Tray] Schedule data cleared by user");
          if (win && !win.isDestroyed()) {
            win.webContents.send("reload");
          }
        } catch (err) {
          logger.error(`[Tray] Failed to clear schedule data: ${err?.message}`);
        }
      },
    },
    {
      label: i18n.t("trayClearUserData"),
      click: async () => {
        try {
          await logoutAndErase();
          logger.info("[Tray] User data cleared by user");
          win?.webContents.send("reload");
        } catch (err) {
          logger.error(`[Tray] Failed to clear user data: ${err?.message}`);
        }
      },
    },
    {
      label: i18n.t("trayViewLogs"),
      click: () => {
        const logFile = logger.getCurrentLogFile();
        if (logFile) {
          shell.openPath(logFile).catch((err) => {
            logger.error(`[Tray] Failed to open log file: ${err?.message}`);
          });
        }
      },
    },
    {
      label: i18n.t("trayAbout"),
      submenu: [
        {
          label: `${i18n.t("aboutTitle")}`,
          enabled: false,
        },
        { type: "separator" },
        {
          label: `${i18n.t("aboutDeveloper")}: Trần Kính Hoàng (hoaug)`,
          enabled: false,
        },
        {
          label: `${i18n.t("aboutGitHub")}: uneti-schedule-app`,
          click: () => {
            shell
              .openExternal("https://github.com/hoaug-tran/uneti-schedule-app")
              .catch((err) => {
                logger.error(`Failed to open GitHub: ${err?.message}`);
              });
          },
        },
        {
          label: `${i18n.t("aboutEmail")}: hi@trkhoang.com`,
          click: () => {
            shell.openExternal("mailto:hi@trkhoang.com").catch((err) => {
              logger.error(`Failed to open email: ${err?.message}`);
            });
          },
        },
      ],
    },
    { type: "separator" },
    {
      label: i18n.t("trayAutoUpdate"),
      type: "checkbox",
      checked: store.get("autoUpdate", true),
      click: (menuItem) => {
        store.set("autoUpdate", menuItem.checked);
        logger.info(
          `[Tray] Auto-update ${menuItem.checked ? "enabled" : "disabled"}`
        );
        updateTrayContextMenu();
      },
    },
    { type: "separator" },
    {
      label: i18n.t("trayExit"),
      click: () => {
        app.isQuitting = true;
        app.removeAllListeners("window-all-closed");
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
}

ipcMain.on("i18n:set-lang", (_evt, lang) => {
  if (["vi", "en"].includes(lang)) {
    i18n.setLanguage(lang);
    updateTrayContextMenu();
  }
});

function showWindow() {
  if (!win || win.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const bounds = centerWindowBounds(
    display.workArea,
    CONFIG.WINDOW_DEFAULT_WIDTH,
    CONFIG.WINDOW_DEFAULT_HEIGHT
  );
  win.setMinimumSize(1, 1);
  win.setMaximumSize(bounds.width, bounds.height);
  win.setBounds(bounds);
  win.setMinimumSize(
    bounds.width,
    Math.min(CONFIG.WINDOW_MIN_HEIGHT, bounds.height)
  );
  win.show();
  try {
    win.focus();
  } catch {}
}

app.whenReady().then(async () => {
  await handlePostUpdateCleanup();
  if (store.get("openAtLogin", false) && !isDev) {
    app.setLoginItemSettings({
      openAtLogin: true,
      path: process.execPath,
    });
  }
  await createTray();
  createWindow();
  startBackgroundServices();
  await bootstrapCookiesToSession();
  attachCookieAutoPersist();
  const hasCookie = await hasCookies();
  if (hasCookie) {
    logger.info("[main] Cookies found, fetching schedule");
    startCookieRefreshService(() =>
      requireLogin("Session expired in background refresh")
    );
    startClassReminderService({
      getTodaySchedule: async () => {
        const d = vietnamNow();
        const key = weekKey(d);
        const schedule = await loadScheduleAsync(key);
        return schedule?.data || [];
      },
      onNotificationClick: () => {
        showWindow();
      },
      iconPath: appIconPath,
    });

    try {
      const result0 = await getSchedule(0);
      const result1 = await getSchedule(1);

      if (result0?.authError || result1?.authError) {
        logger.warn(
          "[main] Auth error detected on startup, requiring re-login"
        );
        await requireLogin("Startup session expired");
      }

      if (result0?.staleWarning || result1?.staleWarning) {
        const i18nKey =
          result0?.staleMessage || result1?.staleMessage || "staleDataWarning";
        logger.warn(
          `[main] Stale data detected - requiring re-login: ${i18nKey}`
        );
        await requireLogin(i18nKey);
        win?.webContents.send("toast-stale-logout", i18nKey);
      }

      logger.info("[main] fetched schedule in background");
    } catch (err) {
      const errMsg = err?.message || String(err);
      logger.warn(`[main] fetch in background failed: ${errMsg}`);

      if (
        isAuthError(err) ||
        errMsg.includes("Cookie expired") ||
        errMsg.includes("stale session")
      ) {
        logger.warn("[main] Session expired, requiring re-login");
        await requireLogin("Startup session error");
      } else {
        win?.webContents.send("reload");
      }
    }
  } else {
    logger.warn("[main] no cookies, must login first");
    win?.webContents.send("status", "Not logged in, please login.");
    win?.webContents.send("login-required");
  }

  function inActiveHours() {
    const h = vietnamNow().getHours();
    return h >= CONFIG.ACTIVE_HOURS_START && h <= CONFIG.ACTIVE_HOURS_END;
  }

  setInterval(async () => {
    if (!inActiveHours() || !(await hasCookies())) return;
    try {
      const result = await refreshSchedules();
      if (result.auth) await requireLogin("Background session expired");
      win?.webContents.send("reload");
    } catch (err) {
      const errMsg = err?.message || String(err);
      logger.warn(`[main] autoRefresh current week failed: ${errMsg}`);

      if (isAuthError(err)) {
        logger.warn("[main] autoRefresh detected expired session");
        await requireLogin(errMsg);
      }
    }
  }, CONFIG.AUTO_REFRESH_INTERVAL_MS);

  setInterval(async () => {
    if (!inActiveHours() || !(await hasCookies())) return;
    try {
      const result = await getSchedule(1);
      if (result?.authError) await requireLogin("Background session expired");
      win?.webContents.send("reload");
    } catch (err) {
      const errMsg = err?.message || String(err);
      logger.warn(`[main] autoRefresh next week failed: ${errMsg}`);

      if (isAuthError(err)) {
        logger.warn("[main] autoRefresh next week detected expired session");
        await requireLogin(errMsg);
      }
    }
  }, CONFIG.AUTO_REFRESH_NEXT_WEEK_MS);

  powerMonitor.on("resume", async () => {
    try {
      await bootstrapCookiesToSession();
      await getSchedule(0);
      win?.webContents.send("reload");
    } catch (e) {
      logger.warn(`[powerMonitor] resume refresh failed: ${e?.message}`);
    }
  });
});

app.on("window-all-closed", () => {});

let shutdownComplete = false;
let shutdownPromise = null;
let quitCleanupStarted = false;
function prepareShutdown() {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    stopCookieRefreshService();
    stopClassReminderService();
    invalidateSession();
    updateCancellation?.cancel();
    updaterScheduler?.stop();
    const ses = session.fromPartition(getCookiePartition());
    await ses.flushStorageData();
    await closeGpaWorker();
    await closeDatabase();
    await flushJsonWrites();
    await logger.flush?.();
  })();
  return shutdownPromise;
}
app.on("before-quit", (event) => {
  app.isQuitting = true;
  clearAiConversation();
  if (shutdownComplete) return;
  event.preventDefault();
  if (quitCleanupStarted) return;
  quitCleanupStarted = true;
  let timer;
  Promise.race([
    prepareShutdown(),
    new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("Shutdown cleanup timed out")),
        8000
      );
    }),
  ])
    .catch((error) =>
      logger.error("[before-quit] cleanup failed", { error: error.message })
    )
    .finally(() => {
      clearTimeout(timer);
      shutdownComplete = true;
      app.quit();
    });
});

app.on("second-instance", () => {
  if (win && !win.isDestroyed()) {
    showWindow();
  } else {
    createWindow();
  }
});

process.on("uncaughtException", (error) => {
  logger.error(`[UNCAUGHT EXCEPTION] ${error.message}`, { stack: error.stack });
});

process.on("unhandledRejection", (reason, promise) => {
  logger.error(`[UNHANDLED REJECTION] ${reason}`, { promise: String(promise) });
});

function lockDownSessionPermissions(sess) {
  if (!sess) return;
  sess.setPermissionRequestHandler((_wc, _permission, callback) =>
    callback(false)
  );
  sess.setPermissionCheckHandler(() => false);
}

let updaterScheduler;
function startBackgroundServices() {
  lockDownSessionPermissions(session.defaultSession);
  lockDownSessionPermissions(session.fromPartition("persist:uneti-session"));
  lockDownSessionPermissions(
    session.fromPartition("ai-network", { cache: false })
  );
  updaterScheduler = createUpdateScheduler({
    enabled: () => !isDev && store.get("autoUpdate", true),
    check: async () => {
      const result = await checkForUpdatesSafe();
      if (result?.update)
        win?.webContents.send(
          "toast-update",
          "New update available (v" + result.version + "). Click to update."
        );
    },
    onError: (error) =>
      logger.warn("[update] check failed", { error: error.message }),
  });
  updaterScheduler.start();
}
async function refreshSchedules() {
  const first = await getSchedule(0);
  const second = await getSchedule(1);
  return {
    auth: !!(first?.authError || second?.authError),
    stale: !!(first?.stale || second?.stale),
  };
}
