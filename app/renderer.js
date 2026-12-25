import { RANK_THRESHOLDS } from "./constants.js";
import {
  startOfWeek,
  vietnamNow,
  getWeekDays,
  periodTime,
  periodSpan,
  cleanRoom,
} from "./utils/date.js";
import { i18nInstance as i18n } from "./utils/i18n.js";
import { themeManager } from "./utils/theme.js";
import {
  numberOf,
  formatScore,
  courseKeyOf,
  escapeHtml,
  rankOf,
  formatRank,
} from "./utils/format.js";
import { LETTER_POINTS } from "./constants.js";
import {
  gradeOfScore10,
  resolveCourseRecords,
  parseSemesterOrder,
  estimateProcessScore,
  computeCourseFinalScore,
  requiredExamScoreForTarget,
  detectCourseGradingMode,
  extractPracticeComponents,
  computePracticeAverage,
  requiredPracticeScoreForTarget,
} from "./utils/gpa.js";

let appVersionValue = null;
let currentWeek = startOfWeek(vietnamNow());
let gpaViewController = null;
let preFetchedWeek = null;
let justLoggedIn = false;
let activeOpenGpaView = null;
let currentActiveView = "schedule";
let gpaOpenId = 0;
let gpaViewState = null;
let applyGpaData = null;
let gpaRefreshing = false;

const $ = (s, r = document) => r.querySelector(s);

const toastManager = {
  container: null,
  activeTimers: new Map(),
  removalTimers: new Map(),

  getContainer() {
    if (!this.container || !this.container.isConnected) {
      let el = document.getElementById("toast-container");
      if (!el) {
        el = document.createElement("div");
        el.id = "toast-container";
        el.className = "toast-container";
        document.body.appendChild(el);
      }
      this.container = el;
    }
    return this.container;
  },

  show(
    html,
    { id, duration = 3000, type = "info", clickable = false, onClick } = {}
  ) {
    const container = this.getContainer();
    const toastId =
      id || `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let toast = document.getElementById(toastId);

    if (this.activeTimers.has(toastId)) {
      clearTimeout(this.activeTimers.get(toastId));
      this.activeTimers.delete(toastId);
    }

    if (this.removalTimers.has(toastId)) {
      clearTimeout(this.removalTimers.get(toastId));
      this.removalTimers.delete(toastId);
    }

    if (toast && toast.isConnected) {
      toast.classList.remove("hiding");
      toast.className = `toast toast-${type} show`;
      toast.innerHTML = html;
      if (clickable) {
        toast.style.cursor = "pointer";
        toast.onclick = onClick || (() => this.hide(toastId));
      } else if (duration > 0) {
        toast.style.cursor = "pointer";
        toast.onclick = () => this.hide(toastId);
      } else {
        toast.style.cursor = "default";
        toast.onclick = null;
      }
    } else {
      toast = document.createElement("div");
      toast.id = toastId;
      toast.className = `toast toast-${type}`;
      toast.innerHTML = html;
      if (clickable) {
        toast.style.cursor = "pointer";
        toast.onclick = onClick || (() => this.hide(toastId));
      } else if (duration > 0) {
        toast.style.cursor = "pointer";
        toast.onclick = () => this.hide(toastId);
      }
      container.appendChild(toast);
      requestAnimationFrame(() => toast.classList.add("show"));
    }

    if (window.lucide) window.lucide.createIcons();

    if (duration > 0) {
      const timer = setTimeout(() => {
        this.hide(toastId);
      }, duration);
      this.activeTimers.set(toastId, timer);
    }

    return toastId;
  },

  hide(id) {
    if (this.activeTimers.has(id)) {
      clearTimeout(this.activeTimers.get(id));
      this.activeTimers.delete(id);
    }
    if (this.removalTimers.has(id)) {
      clearTimeout(this.removalTimers.get(id));
      this.removalTimers.delete(id);
    }
    const toast = document.getElementById(id);
    if (!toast) return;
    toast.classList.remove("show");
    toast.classList.add("hiding");
    const removalTimer = setTimeout(() => {
      this.removalTimers.delete(id);
      if (toast.parentNode) toast.remove();
    }, 320);
    this.removalTimers.set(id, removalTimer);
  },
};

function createToast(html, options = {}) {
  return toastManager.show(html, options);
}

function hideToast(id) {
  toastManager.hide(id);
}

function showToast(msg, id = "default-toast", type = "info") {
  toastManager.show(msg, { id, type });
}

if (typeof window !== "undefined" && window.statusAPI) {
  window.statusAPI.onToastWarning?.((i18nKey) => {
    const message = i18n.t(i18nKey);
    createToast(message, {
      id: "stale-data-warning",
      duration: 0,
      type: "warning",
      clickable: true,
    });
  });

  window.statusAPI.onToastStaleLogout?.((i18nKey) => {
    const message = i18n.t(i18nKey);
    createToast(message, {
      id: "stale-data-logout",
      duration: 8000,
      type: "warning",
    });
  });
}

function byDay(data) {
  const m = Object.create(null);
  for (const x of data) (m[x.day] ??= []).push(x);
  return m;
}

function createSkeletonHTML() {
  const today = new Date();
  const weekDays = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    weekDays.push(d);
  }

  return `
    <div class="calendar" id="cal">
      ${weekDays
        .map(
          () => `
        <section class="day-col">
          <header class="day-h">
            <div class="skeleton skeleton-line" style="height: 18px; width: 80%; margin: 0 auto;"></div>
          </header>
          <div class="day-body loading">
            <div class="skeleton-block"></div>
          </div>
        </section>
      `
        )
        .join("")}
    </div>
  `;
}

function safeResize() {
  const overlay = document.getElementById("loading-overlay");
  if (overlay && overlay.style.display !== "none") return;

  const content = document.getElementById("content");
  if (!content) return;

  const shell = content.querySelector(".shell");
  if (!shell) return;

  const cal = shell.querySelector(".calendar");
  const gpaPanel = shell.querySelector(".gpa-panel");
  const emptyState = shell.querySelector(".empty-state");

  const head = shell.querySelector(".head");
  const footerBar = shell.querySelector(".footer-bar");
  const headHeight = head ? head.offsetHeight : 0;
  const footerHeight =
    footerBar && footerBar.style.display !== "none"
      ? footerBar.offsetHeight
      : 0;
  const gap = 12;
  const padding = 16;
  const chromeHeight = headHeight + footerHeight + gap + padding;

  let bodyContentHeight = 400;

  if (gpaPanel) {
    bodyContentHeight = gpaPanel.scrollHeight || 450;
  } else if (cal) {
    const dayBodies = cal.querySelectorAll(".day-body");
    let maxDayHeight = 0;
    dayBodies.forEach((db) => {
      const h = db.scrollHeight;
      if (h > maxDayHeight) maxDayHeight = h;
    });
    bodyContentHeight = Math.max(maxDayHeight + 40, 200);
  } else if (emptyState) {
    bodyContentHeight = emptyState.scrollHeight || 300;
  }

  const targetHeight = chromeHeight + bodyContentHeight;
  window.widgetAPI?.resizeHeight?.(targetHeight);
}

let isOnline = true;
let offlineToastId = "offline-warning";

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    isOnline = true;
    window.loggerAPI?.info("Network online");
    hideToast(offlineToastId);
    createToast(i18n.t("onlineRestored"), {
      id: "online-restored",
      duration: 3000,
      type: "success",
    });
  });

  window.addEventListener("offline", () => {
    isOnline = false;
    window.loggerAPI?.warn("Network offline");
    createToast(i18n.t("offlineWarning"), {
      id: offlineToastId,
      duration: 0,
      clickable: true,
      type: "warning",
    });
  });

  if (window.networkAPI && !window.networkAPI.isOnline()) {
    isOnline = false;
    setTimeout(() => {
      createToast(i18n.t("offlineWarning"), {
        id: offlineToastId,
        duration: 0,
        clickable: true,
        type: "warning",
      });
    }, 1000);
  }
}

let updateState = {
  currentVersion: "",
  newVersion: "",
  hasPendingUpdate: false,
};

function showUpdateToast(state, data = {}) {
  const toastId = "update-toast";

  if (state === "available") updateState.hasPendingUpdate = false;

  if (state === "downloading") {
    const pct = Math.round(data.progress || 0);
    const dlMB = ((data.transferred || 0) / 1024 / 1024).toFixed(1);
    const totMB = ((data.total || 0) / 1024 / 1024).toFixed(1);
    const spd = ((data.bytesPerSecond || 0) / 1024 / 1024).toFixed(2);
    const html = `
      <div style="display:flex;flex-direction:column;gap:4px;min-width:200px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span style="display:inline-flex;align-items:center;gap:4px">
            <i data-lucide="download" class="icon-inline"></i>
            ${i18n.t("updateDownloading")}
          </span>
          <b>${pct}%</b>
        </div>
        <div style="background:rgba(255,255,255,.25);border-radius:4px;height:5px;overflow:hidden">
          <div style="height:100%;width:${pct}%;background:#fff;border-radius:4px;transition:width .4s ease"></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:11px;opacity:.85">
          <span>${dlMB} / ${totMB} MB</span>
          <span>${spd} MB/s</span>
        </div>
      </div>`;
    toastManager.show(html, { id: toastId, duration: 0, type: "info" });
    return;
  }

  if (state === "downloaded") {
    const msg = data?.countdown || i18n.t("updateDownloaded");
    toastManager.show(`<b>${escapeHtml(msg)}</b>`, {
      id: toastId,
      duration: 0,
      type: "success",
    });
    return;
  }

  if (state === "error") {
    const errorMsg =
      typeof data === "object"
        ? data?.message || i18n.t("updateError")
        : String(data || i18n.t("updateError"));
    const githubUrl =
      typeof data === "object" && data?.githubUrl
        ? data.githubUrl
        : "https://github.com/hoaug-tran/uneti-schedule-app/releases/latest";
    const isClickable = Boolean(
      typeof data === "object" && data?.isDownloadFailure
    );

    toastManager.show(escapeHtml(errorMsg), {
      id: toastId,
      duration: isClickable ? 10000 : 4000,
      type: "error",
      clickable: isClickable,
      onClick: isClickable
        ? () => window.appAPI?.openExternal?.(githubUrl)
        : undefined,
    });
    return;
  }

  if (state === "checking") {
    toastManager.show(i18n.t("updateChecking"), {
      id: toastId,
      duration: 0,
      type: "info",
    });
    return;
  }

  if (state === "available") {
    const msg = i18n
      .t("updateAvailableMessage")
      .replace("{version}", data.newVersion || updateState.newVersion);
    toastManager.show(msg, {
      id: toastId,
      duration: 10000,
      type: "success",
      clickable: true,
      onClick: async () => {
        showUpdateToast("downloading", { progress: 0 });
        try {
          const ok = await window.updateAPI?.install?.();
          if (!ok)
            showUpdateToast("error", {
              message: i18n.t("updateDownloadRetry"),
              isDownloadFailure: true,
            });
        } catch {
          showUpdateToast("error", {
            message: i18n.t("updateDownloadRetry"),
            isDownloadFailure: true,
          });
        }
      },
    });
    return;
  }

  if (state === "not-available") {
    const msg = `${i18n.t("updateNotAvailable")} (v${data.version || updateState.currentVersion})`;
    toastManager.show(msg, { id: toastId, duration: 3500, type: "info" });
  }
}

window.addEventListener("focus", () => {
  if (updateState.hasPendingUpdate) {
    setTimeout(() => {
      showUpdateToast("available", { newVersion: updateState.newVersion });
    }, 1000);
  }
});

function registerIpcListeners() {
  const justUpdated = sessionStorage.getItem("justUpdated");
  if (justUpdated) {
    sessionStorage.removeItem("justUpdated");
    const version = appVersionValue || "";
    setTimeout(() => {
      createToast(i18n.t("updateSuccess").replace("{version}", version), {
        id: "update-success",
        duration: 5000,
        type: "success",
      });
    }, 2000);
  }
  if (window.scheduleAPI?.onReload) {
    window.scheduleAPI.onReload(async () => {
      window.loggerAPI?.debug("scheduleAPI.onReload triggered");
      if (currentActiveView === "gpa") return;
      await render(window.dateAPI.weekKey(currentWeek));
    });
  }
  if (window.widgetAPI?.onLogin) {
    window.widgetAPI.onLogin(async () => {
      window.loggerAPI?.debug("onLogin event received, re-rendering schedule");
      justLoggedIn = true;
      setTimeout(() => {
        justLoggedIn = false;
      }, 10000);
      hideToast("login-required-toast");
      hideToast("stale-data-logout");
      hideToast("stale-data-warning");
      showToast(i18n.t("loginSuccess"), "action-toast", "success");
      const btnGpa = document.getElementById("btn-gpa");
      if (btnGpa && btnGpa.dataset.view === "gpa") {
        btnGpa.dataset.view = "schedule";
        btnGpa.click();
      } else {
        await render(window.dateAPI.weekKey(currentWeek));
      }
    });
  }
  if (window.widgetAPI?.onLoginRequired) {
    window.widgetAPI.onLoginRequired(() => {
      window.loggerAPI?.debug("onLoginRequired event received");
      createToast(i18n.t("sessionExpired"), {
        id: "login-required-toast",
        type: "error",
        clickable: true,
        duration: 0,
        onClick: () => window.widgetAPI.login(),
      });
      const btnGpa = document.getElementById("btn-gpa");
      if (btnGpa && btnGpa.dataset.view === "gpa") {
        btnGpa.dataset.view = "schedule";
      }
      render(window.dateAPI.weekKey(currentWeek));
    });
  }

  window.updateAPI?.onUpdateToast?.((msg) => {
    const versionMatch = msg.match(/v([\d.]+)/);
    if (versionMatch) {
      updateState.newVersion = versionMatch[1];
      updateState.currentVersion = appVersionValue || "";
      showUpdateToast("available", { newVersion: versionMatch[1] });
    }
  });

  window.updateAPI?.onProgress?.((p) => {
    updateState.progress = p?.percent ?? 0;
    updateState.downloaded = p?.transferred ?? 0;
    updateState.total = p?.total ?? 0;

    showUpdateToast("downloading", {
      progress: p.percent,
      transferred: p.transferred,
      total: p.total,
      bytesPerSecond: p.bytesPerSecond,
    });
  });

  window.updateAPI?.onDownloaded?.(() => {
    let countdown = 5;
    const updateCountdown = () => {
      const message = `${i18n.t("updateDownloaded")} (${countdown}s)`;
      showUpdateToast("downloaded", { countdown: message });
      countdown--;
      if (countdown >= 0) {
        setTimeout(updateCountdown, 1000);
      }
    };
    updateCountdown();

    setTimeout(() => {
      window.updateAPI.confirmInstall();
    }, 5000);
  });

  window.updateAPI?.onError?.((errData) => {
    window.loggerAPI?.error(
      `[Update] Error: ${typeof errData === "object" ? JSON.stringify(errData) : errData}`
    );
    showUpdateToast("error", errData);
  });

  function updateToolbarLabels() {
    const version = appVersionValue || "";
    const titleSpan = document.querySelector(".title span");
    if (titleSpan) {
      titleSpan.innerHTML = `${i18n.t("title")}${version ? ` <span class="version-label">v${escapeHtml(version)}</span>` : ""}`;
    }

    const btnLogin = document.getElementById("btn-login");
    if (btnLogin) btnLogin.textContent = i18n.t(btnLogin.dataset.label);

    const btnLangSpan = document.querySelector("#btn-lang span");
    if (btnLangSpan) btnLangSpan.textContent = i18n.getLang().toUpperCase();

    const btnUpdate = document.getElementById("btn-update");
    if (btnUpdate) btnUpdate.textContent = i18n.t("checkUpdate");

    const btnRefresh = document.getElementById("btn-refresh");
    if (btnRefresh) btnRefresh.textContent = i18n.t("refresh");

    const btnGpa = document.getElementById("btn-gpa");
    if (btnGpa) {
      btnGpa.textContent =
        currentActiveView === "gpa" ? i18n.t("scheduleTab") : "GPA";
    }

    const btnHide = document.getElementById("btn-hide");
    if (btnHide) btnHide.textContent = i18n.t("minimize");

    const btnExit = document.getElementById("btn-exit");
    if (btnExit) btnExit.textContent = i18n.t("exit");

    const btnPrevSpan = document.querySelector("#btn-prev-week span");
    if (btnPrevSpan) btnPrevSpan.textContent = i18n.t("previous");

    const btnCurrentSpan = document.querySelector("#btn-current-week span");
    if (btnCurrentSpan) btnCurrentSpan.textContent = i18n.t("currentWeek");

    const btnNextSpan = document.querySelector("#btn-next-week span");
    if (btnNextSpan) btnNextSpan.textContent = i18n.t("next");
  }

  window.addEventListener("languagechange", async () => {
    window.loggerAPI?.debug("language changed, re-rendering in place");
    const btnGpa = document.getElementById("btn-gpa");
    const isGpa =
      currentActiveView === "gpa" || (btnGpa && btnGpa.dataset.view === "gpa");

    if (isGpa && typeof activeOpenGpaView === "function") {
      updateToolbarLabels();
      await activeOpenGpaView();
    } else {
      await render(window.dateAPI.weekKey(currentWeek), {
        isLanguageChange: true,
      });
    }
  });
}

function getGradeClass(letter) {
  const l = String(letter || "")
    .trim()
    .toUpperCase();
  if (l.startsWith("A")) return "grade-a";
  if (l.startsWith("B")) return "grade-b";
  if (l.startsWith("C")) return "grade-c";
  if (l.startsWith("F")) return "grade-f";
  if (l.startsWith("D")) return "grade-d";
  return "";
}

function formatSemesterTitle(semester) {
  return (
    String(semester || "").replace(/^Hockyphu/i, i18n.t("gpaSummerSemester")) ||
    i18n.t("unknownSemester")
  );
}

function fmtNum(value, digits = 1) {
  const num = numberOf(value);
  return num === null ? "-" : num.toFixed(digits);
}

function getResolutionBadge(record, includeDefault = false) {
  const r = record?.resolution;
  const fromLetter = record?.firstGraded?.letter;
  const toLetter = record?.bestGraded?.letter;
  const tip =
    fromLetter && toLetter && fromLetter !== toLetter
      ? ` title="${escapeHtml(`${fromLetter} -> ${toLetter}`)}"`
      : "";
  if (r === "improved") {
    return `<span class="gpa-course-badge badge-improved"${tip}>${i18n.t("gpaBadgeImproved")}</span>`;
  }
  if (r === "retaken_passed") {
    return `<span class="gpa-course-badge badge-retaken"${tip}>${i18n.t("gpaBadgeRetaken")}</span>`;
  }
  if (r === "retaking") {
    return `<span class="gpa-course-badge badge-retaking"${tip}>${i18n.t("gpaBadgeRetaking")}</span>`;
  }
  if (r === "improving") {
    return `<span class="gpa-course-badge badge-improving"${tip}>${i18n.t("gpaBadgeImproving")}</span>`;
  }
  if (r === "failed") {
    return `<span class="gpa-course-badge badge-failed">${i18n.t("gpaBadgeFailed")}</span>`;
  }
  if (r === "excluded" && includeDefault) {
    return `<span class="gpa-course-badge badge-muted">${i18n.t("gpaTagNoGpa")}</span>`;
  }
  if (r === "pending" && includeDefault) {
    return `<span class="gpa-course-badge badge-pending">${i18n.t("gpaStudying")}</span>`;
  }
  if (r === "passed" && includeDefault) {
    return `<span class="gpa-course-badge badge-passed">${i18n.t("gpaBadgePassed")}</span>`;
  }
  return "";
}

function renderInlineScores(items, prefix) {
  if (!items || !items.length) return `<span class="gpa-detail-empty">-</span>`;
  return `<div class="gpa-inline-scores">${items
    .map(
      (item) =>
        `<span class="gpa-inline-item"><small>${escapeHtml(`${prefix}${item.index}`)}</small><b>${fmtNum(item.value, 1)}</b></span>`
    )
    .join("")}</div>`;
}

function buildScoreSheet(details) {
  const mode = detectCourseGradingMode(details);
  const isPractice = mode === "practice";
  const procEst = estimateProcessScore(details);
  const rows = [];

  const attTheory = details.attendance.theory;
  const attPractice = details.attendance.practice;
  const rollCall = details.attendance.rollCall;
  const attParts = [];
  if (attTheory !== null && attPractice !== null) {
    attParts.push(
      `<span class="gpa-inline-item"><small>${i18n.t("gpaDetailAttTheory")}</small><b>${fmtNum(attTheory, 1)}</b></span>`,
      `<span class="gpa-inline-item"><small>${i18n.t("gpaDetailAttPractice")}</small><b>${fmtNum(attPractice, 1)}</b></span>`
    );
  } else if (attTheory !== null) {
    attParts.push(`<span class="gpa-inline-item"><b>${fmtNum(attTheory, 1)}</b></span>`);
  } else if (attPractice !== null) {
    attParts.push(`<span class="gpa-inline-item"><b>${fmtNum(attPractice, 1)}</b></span>`);
  }
  if (rollCall !== null && rollCall > 0) {
    attParts.push(
      `<span class="gpa-inline-item"><small>${i18n.t("gpaDetailRollCall")}</small><b>${fmtNum(rollCall, 1)}</b></span>`
    );
  }
  if (attParts.length) {
    rows.push(
      `<div class="gpa-sheet-row"><span class="gpa-sheet-label">${isPractice ? i18n.t("gpaDetailAttPractice") : i18n.t("gpaDetailAttendance")}</span><div class="gpa-inline-scores">${attParts.join("")}</div></div>`
    );
  }

  if (details.coef1.length) {
    rows.push(
      `<div class="gpa-sheet-row"><span class="gpa-sheet-label">${i18n.t("gpaDetailCoef1")}</span>${renderInlineScores(details.coef1, "HS1.")}</div>`
    );
  }
  if (details.coef2.length) {
    rows.push(
      `<div class="gpa-sheet-row"><span class="gpa-sheet-label">${i18n.t("gpaDetailCoef2")}</span>${renderInlineScores(details.coef2, "HS2.")}</div>`
    );
  }
  if (details.practice.length) {
    const pracParts = details.practice
      .map(
        (item) =>
          `<span class="gpa-inline-item"><small>TH${item.index}</small><b>${fmtNum(item.value, 1)}</b></span>`
      )
      .join("");
    const hybridAvg =
      !isPractice && details.avgPractice !== null
        ? `<span class="gpa-inline-item is-muted"><small>${i18n.t("gpaDetailAvgPractice")}</small><b>${fmtNum(details.avgPractice, 1)}</b></span>`
        : "";
    rows.push(
      `<div class="gpa-sheet-row"><span class="gpa-sheet-label">${i18n.t("gpaDetailPractice")}</span><div class="gpa-inline-scores">${pracParts}${hybridAvg}</div></div>`
    );
  }

  if (!isPractice) {
    const procValHtml =
      procEst.value !== null
        ? `<div class="gpa-inline-scores"><span class="gpa-inline-item is-strong"><b>${fmtNum(procEst.value, 1)}</b>${procEst.source === "estimated" ? `<small>(${i18n.t("gpaDetailProcessEstimated")})</small>` : ""}</span></div>`
        : `<span class="gpa-detail-empty">-</span>`;
    rows.push(
      `<div class="gpa-sheet-row is-subtotal"><span class="gpa-sheet-label">${i18n.t("gpaDetailProcessAvg")}</span>${procValHtml}</div>`
    );

    const examParts = [];
    if (details.exam1 !== null && details.exam2 !== null) {
      examParts.push(
        `<span class="gpa-inline-item"><small>${i18n.t("gpaDetailExam1")}</small><b>${fmtNum(details.exam1, 1)}</b></span>`,
        `<span class="gpa-inline-item"><small>${i18n.t("gpaDetailExam2")}</small><b>${fmtNum(details.exam2, 1)}</b></span>`
      );
      if (
        details.examFinal !== null &&
        details.examFinal !== details.exam1 &&
        details.examFinal !== details.exam2
      ) {
        examParts.push(
          `<span class="gpa-inline-item is-strong"><small>${i18n.t("gpaDetailExamOfficial")}</small><b>${fmtNum(details.examFinal, 1)}</b></span>`
        );
      }
    } else {
      const singleExam = details.examFinal ?? details.exam2 ?? details.exam1;
      if (singleExam !== null) {
        examParts.push(
          `<span class="gpa-inline-item is-strong"><b>${fmtNum(singleExam, 1)}</b></span>`
        );
      }
    }
    for (const sk of details.skillExams) {
      examParts.push(
        `<span class="gpa-inline-item"><small>${i18n.t("gpaDetailSkillExam")} ${sk.index}</small><b>${fmtNum(sk.value, 1)}</b></span>`
      );
    }
    rows.push(
      `<div class="gpa-sheet-row"><span class="gpa-sheet-label">${i18n.t("gpaDetailExamFinal")}</span>${examParts.length ? `<div class="gpa-inline-scores">${examParts.join("")}</div>` : `<span class="gpa-detail-empty">-</span>`}</div>`
    );
  }

  if (details.final1 !== null && details.final2 !== null) {
    rows.push(
      `<div class="gpa-sheet-row"><span class="gpa-sheet-label">${i18n.t("gpaDetailFinalOfficial")}</span><div class="gpa-inline-scores"><span class="gpa-inline-item is-muted"><small>${i18n.t("gpaDetailFinal1")}</small><b>${fmtNum(details.final1, 1)}</b></span><span class="gpa-inline-item is-muted"><small>${i18n.t("gpaDetailFinal2")}</small><b>${fmtNum(details.final2, 1)}</b></span></div></div>`
    );
  }
  if (!rows.length) {
    rows.push(
      `<div class="gpa-sheet-row"><span class="gpa-sheet-label">${i18n.t("gpaDetailFinalOfficial")}</span><span class="gpa-detail-empty">-</span></div>`
    );
  }

  const extraMeta = [];
  if (details.rank)
    extraMeta.push(`${i18n.t("gpaDetailRank")}: ${escapeHtml(details.rank)}`);
  if (details.absent)
    extraMeta.push(`<span class="gpa-text-warn">${i18n.t("gpaDetailAbsent")}</span>`);
  if (details.examEligible === false)
    extraMeta.push(
      `<span class="gpa-text-warn">${i18n.t("gpaDetailExamEligible")}: ${i18n.t("gpaDetailNo")}</span>`
    );
  if (details.notes.length)
    extraMeta.push(
      `<span class="gpa-text-warn">${escapeHtml(details.notes.join("; "))}</span>`
    );
  if (extraMeta.length) {
    rows.push(
      `<div class="gpa-sheet-row is-note"><span class="gpa-sheet-label">${i18n.t("gpaDetailNotes")}</span><div class="gpa-sheet-note-text">${extraMeta.join(" | ")}</div></div>`
    );
  }

  return `<div class="gpa-score-sheet">${rows.join("")}</div>`;
}

function buildCourseDetailHtml(record) {
  const d = record.details;
  const gradingMode = detectCourseGradingMode(d);
  const isPractice = gradingMode === "practice";
  const procEst = estimateProcessScore(d);
  const examPrimary = d.examFinal ?? d.exam2 ?? d.exam1;

  const topMeta = [
    formatSemesterTitle(d.semester),
    d.credits ? `${d.credits} ${i18n.t("gpaColCredits")}` : "",
    d.courseType,
  ]
    .filter(Boolean)
    .map((s) => `<span>${escapeHtml(s)}</span>`)
    .join(`<span class="gpa-meta-sep">/</span>`);

  const subMeta = [
    d.courseId ? `${i18n.t("gpaDetailCourseCode")}: ${escapeHtml(d.courseId)}` : "",
    d.classSectionId
      ? `${i18n.t("gpaDetailClassSection")}: ${escapeHtml(d.classSectionId)}`
      : "",
    d.className ? `${i18n.t("gpaDetailClassName")}: ${escapeHtml(d.className)}` : "",
    `${i18n.t("gpaDetailCountGpa")}: ${d.excludedFromGpa ? i18n.t("gpaDetailNo") : i18n.t("gpaDetailYes")}`,
  ]
    .filter(Boolean)
    .join(`<span class="gpa-meta-sep">|</span>`);

  const headerScoreHtml = d.isPending
    ? `<span class="gpa-tag-pending">${i18n.t("gpaTagPendingLetter")}</span>`
    : d.finalScore !== null
      ? `<div class="gpa-detail-final-readout">
          <strong class="gpa-final-num">${fmtNum(d.finalScore, 1)}</strong>
          <span class="gpa-final-sub">${fmtNum(d.gradePoint, 1)}</span>
          ${d.letter ? `<span class="grade-pill ${getGradeClass(d.letter)}">${escapeHtml(d.letter)}</span>` : ""}
        </div>`
      : `<span class="gpa-detail-empty">-</span>`;

  const historyHtml =
    record.previousAttempts && record.previousAttempts.length > 0
      ? `<details class="gpa-history-accordion">
          <summary>
            <i data-lucide="history" class="icon-inline"></i>
            <span>${escapeHtml(i18n.t("gpaDetailHistoryToggle", { count: record.previousAttempts.length }))}</span>
          </summary>
          <div class="gpa-history-body">
            ${record.previousAttempts
              .map((att) => {
                const ad = att.details;
                const stateLabel = att.isEffective
                  ? `<span class="gpa-course-badge badge-passed">${i18n.t("gpaDetailHistoryEffective")}</span>`
                  : att.isFailed
                    ? `<span class="gpa-course-badge badge-failed">${i18n.t("gpaBadgeFailed")}</span>`
                    : `<span class="gpa-course-badge badge-muted">${i18n.t("gpaDetailHistorySuperseded")}</span>`;
                const attScoreMeta =
                  ad.finalScore !== null
                    ? `<span class="gpa-history-score"><b>${fmtNum(ad.finalScore, 1)}</b> / ${fmtNum(ad.gradePoint, 1)}${ad.letter ? ` <b class="gpa-calc-letter ${getGradeClass(ad.letter)}">${escapeHtml(ad.letter)}</b>` : ""}</span>`
                    : "";
                return `<div class="gpa-history-item">
                  <div class="gpa-history-head">
                    <div class="gpa-history-title">
                      <b>${escapeHtml(i18n.t("gpaDetailHistoryAttempt", { num: att.attemptNumber }))} - ${escapeHtml(formatSemesterTitle(ad.semester))}</b>
                      ${stateLabel}
                    </div>
                    <div class="gpa-history-right">
                      ${ad.classSectionId ? `<span class="gpa-history-sub">${escapeHtml(ad.classSectionId)}</span>` : ""}
                      ${attScoreMeta}
                    </div>
                  </div>
                  ${buildScoreSheet(ad)}
                </div>`;
              })
              .join("")}
          </div>
        </details>`
      : "";

  const pendingBanner = d.isPending
    ? `<div class="gpa-detail-pending-banner"><i data-lucide="clock" class="icon-inline"></i> ${i18n.t("gpaDetailPendingNotice")}</div>`
    : "";

  const initProcVal = procEst.value !== null ? procEst.value.toFixed(1) : "";
  const initExamVal = examPrimary !== null ? examPrimary.toFixed(1) : "";
  const initPracticeList = extractPracticeComponents(d)
    .map((v) => v.toFixed(1))
    .join(", ");

  const formulaText = isPractice
    ? i18n.t("gpaDetailCalcFormulaPractice")
    : i18n.t("gpaDetailCalcFormulaTheory");

  const calcHtml = isPractice
    ? `<section class="gpa-calc-section" data-calc-mode="practice">
        <div class="gpa-calc-head">
          <div class="gpa-calc-title">
            <i data-lucide="calculator" class="icon-inline"></i>
            <span>${i18n.t("gpaDetailCalcTitlePractice")}</span>
          </div>
          <span class="gpa-calc-formula">${escapeHtml(formulaText)}</span>
        </div>
        <div class="gpa-calc-inputs">
          <label class="gpa-calc-field">
            <span>${i18n.t("gpaDetailCalcPracticeListLabel")}</span>
            <input id="gpa-calc-practice-list" type="text" value="${escapeHtml(initPracticeList)}" placeholder="${escapeHtml(i18n.t("gpaDetailCalcPracticeListPlaceholder"))}" />
          </label>
          <label class="gpa-calc-field">
            <span>${i18n.t("gpaDetailCalcPracticeNextLabel")}</span>
            <input id="gpa-calc-practice-next" type="text" inputmode="decimal" value="" placeholder="${escapeHtml(i18n.t("gpaDetailCalcExamPlaceholder"))}" />
          </label>
          <div class="gpa-calc-field">
            <span>${i18n.t("gpaDetailCalcResultLabel")}</span>
            <div id="gpa-calc-result" class="gpa-calc-output-box">-</div>
          </div>
        </div>
        <div class="gpa-calc-targets-wrap">
          <span class="gpa-calc-targets-label">${i18n.t("gpaDetailCalcTargetsPractice")}:</span>
          <div id="gpa-calc-targets" class="gpa-calc-targets"></div>
        </div>
      </section>`
    : `<section class="gpa-calc-section" data-calc-mode="theory_40_60">
        <div class="gpa-calc-head">
          <div class="gpa-calc-title">
            <i data-lucide="calculator" class="icon-inline"></i>
            <span>${i18n.t("gpaDetailCalcTitle")}</span>
          </div>
          <span class="gpa-calc-formula">${escapeHtml(formulaText)}</span>
        </div>
        <div class="gpa-calc-inputs">
          <label class="gpa-calc-field">
            <span>${i18n.t("gpaDetailCalcProcessLabel")}</span>
            <input id="gpa-calc-process" type="text" inputmode="decimal" value="${escapeHtml(initProcVal)}" placeholder="0 - 10" />
          </label>
          <label class="gpa-calc-field">
            <span>${i18n.t("gpaDetailCalcExamLabel")}</span>
            <input id="gpa-calc-exam" type="text" inputmode="decimal" value="${escapeHtml(initExamVal)}" placeholder="${escapeHtml(i18n.t("gpaDetailCalcExamPlaceholder"))}" />
          </label>
          <div class="gpa-calc-field">
            <span>${i18n.t("gpaDetailCalcResultLabel")}</span>
            <div id="gpa-calc-result" class="gpa-calc-output-box">-</div>
          </div>
        </div>
        <div class="gpa-calc-targets-wrap">
          <span class="gpa-calc-targets-label">${i18n.t("gpaDetailCalcTargets")}:</span>
          <div id="gpa-calc-targets" class="gpa-calc-targets"></div>
        </div>
      </section>`;

  return `<div class="gpa-detail-view">
    <div class="gpa-detail-topbar">
      <button type="button" id="gpa-detail-back" class="gpa-detail-back-btn">
        <i data-lucide="arrow-left" class="icon-inline"></i>
        <span>${i18n.t("gpaDetailBack")}</span>
      </button>
      <div class="gpa-detail-topmeta">${topMeta}</div>
    </div>
    <div class="gpa-detail-surface">
      <header class="gpa-detail-head">
        <div class="gpa-detail-head-main">
          <div class="gpa-detail-title-row">
            <h3>${escapeHtml(d.subjectName || record.subjectName)}</h3>
            ${getResolutionBadge(record, true)}
          </div>
          <div class="gpa-detail-submeta">${subMeta}</div>
        </div>
        <div class="gpa-detail-head-score">${headerScoreHtml}</div>
      </header>
      ${pendingBanner}
      <section class="gpa-detail-block">
        <div class="gpa-block-head">
          <span>${i18n.t("gpaDetailSectionBreakdown")}</span>
        </div>
        ${buildScoreSheet(d)}
      </section>
      ${calcHtml}
      ${historyHtml}
    </div>
  </div>`;
}

function bindCourseCalculator(container) {
  const card = container.querySelector(".gpa-calc-section");
  const resultEl = container.querySelector("#gpa-calc-result");
  const targetsEl = container.querySelector("#gpa-calc-targets");
  if (!card || !resultEl || !targetsEl) return;

  const sanitizeScore = (input) => {
    const raw = input.value;
    const cleaned = raw.replace(/[^0-9.,]/g, "").replace(",", ".");
    if (raw !== cleaned) input.value = cleaned;
    const n = Number(cleaned);
    if (cleaned !== "" && cleaned !== "." && Number.isFinite(n) && n > 10) {
      input.value = "10";
    }
  };

  const TARGET_MILESTONES = [
    { letter: "D", score: 4.0 },
    { letter: "C", score: 5.5 },
    { letter: "B", score: 7.0 },
    { letter: "B+", score: 7.8 },
    { letter: "A", score: 8.5 },
  ];

  const renderCalcResult = (calc) => {
    if (calc) {
      const verdictClass = calc.passed ? "is-pass" : "is-fail";
      const verdictText = calc.passed
        ? i18n.t("gpaDetailCalcPass")
        : i18n.t("gpaDetailCalcFail");
      resultEl.innerHTML = `<b>${calc.finalScore.toFixed(1)}</b> <span class="gpa-calc-sep">/</span> <span>${calc.point.toFixed(1)}</span> <b class="gpa-calc-letter ${getGradeClass(calc.letter)}">${escapeHtml(calc.letter)}</b> <span class="gpa-calc-verdict ${verdictClass}">${verdictText}</span>`;
    } else {
      resultEl.innerHTML = `<span class="gpa-detail-empty">${escapeHtml(i18n.t("gpaDetailCalcEmpty"))}</span>`;
    }
  };

  if (card.dataset.calcMode === "practice") {
    const listInput = container.querySelector("#gpa-calc-practice-list");
    const nextInput = container.querySelector("#gpa-calc-practice-next");
    if (!listInput || !nextInput) return;

    const parseScoresList = (raw) =>
      String(raw || "")
        .split(/[,;\s]+/)
        .map((token) => numberOf(token))
        .filter((v) => v !== null && v >= 0 && v <= 10);

    const updatePractice = () => {
      const existing = parseScoresList(listInput.value);
      const nextVal =
        nextInput.value.trim() === "" ? null : numberOf(nextInput.value);
      const calc = computePracticeAverage(existing, nextVal);
      renderCalcResult(calc);

      targetsEl.innerHTML = TARGET_MILESTONES.map((m) => {
        const req = requiredPracticeScoreForTarget(existing, m.score);
        if (!req.achievable) {
          return `<span class="gpa-calc-target-chip is-disabled"><b class="gpa-target-grade ${getGradeClass(m.letter)}">${m.letter}</b><small>${escapeHtml(i18n.t("gpaDetailCalcImpossible"))}</small></span>`;
        }
        return `<button type="button" class="gpa-calc-target-chip" data-fill-next="${req.score.toFixed(1)}"><b class="gpa-target-grade ${getGradeClass(m.letter)}">${m.letter}</b><span>≥ ${req.score.toFixed(1)}</span></button>`;
      }).join("");
      targetsEl.querySelectorAll("[data-fill-next]").forEach((btn) => {
        btn.addEventListener("click", () => {
          nextInput.value = btn.dataset.fillNext || "";
          updatePractice();
        });
      });
    };

    listInput.addEventListener("input", updatePractice);
    nextInput.addEventListener("input", () => {
      sanitizeScore(nextInput);
      updatePractice();
    });
    updatePractice();
    return;
  }

  const procInput = container.querySelector("#gpa-calc-process");
  const examInput = container.querySelector("#gpa-calc-exam");
  if (!procInput || !examInput) return;

  const updateTheory = () => {
    const proc = numberOf(procInput.value);
    const exam = numberOf(examInput.value);
    const calc =
      proc !== null && exam !== null
        ? computeCourseFinalScore(proc, exam, 0.4)
        : null;
    renderCalcResult(calc);

    if (proc !== null && proc >= 0 && proc <= 10) {
      targetsEl.innerHTML = TARGET_MILESTONES.map((m) => {
        const req = requiredExamScoreForTarget(proc, m.score, 0.4);
        if (!req.achievable) {
          return `<span class="gpa-calc-target-chip is-disabled"><b class="gpa-target-grade ${getGradeClass(m.letter)}">${m.letter}</b><small>${escapeHtml(i18n.t("gpaDetailCalcImpossible"))}</small></span>`;
        }
        return `<button type="button" class="gpa-calc-target-chip" data-fill-exam="${req.examScore.toFixed(1)}"><b class="gpa-target-grade ${getGradeClass(m.letter)}">${m.letter}</b><span>≥ ${req.examScore.toFixed(1)}</span></button>`;
      }).join("");
      targetsEl.querySelectorAll("[data-fill-exam]").forEach((btn) => {
        btn.addEventListener("click", () => {
          examInput.value = btn.dataset.fillExam || "";
          updateTheory();
        });
      });
    } else {
      targetsEl.innerHTML = `<span class="gpa-detail-empty">-</span>`;
    }
  };

  procInput.addEventListener("input", () => {
    sanitizeScore(procInput);
    updateTheory();
  });
  examInput.addEventListener("input", () => {
    sanitizeScore(examInput);
    updateTheory();
  });
  updateTheory();
}

const isGpaSubj = (s) => !s.excludedFromGpa;

const calcSemGpa = (items, semSummary) => {
  if (semSummary?.semGpa4 != null)
    return {
      gpa: semSummary.semGpa4,
      credits: semSummary.accumulatedCredits ?? 0,
    };
  const gpaItems = items.filter(
    (s) => isGpaSubj(s) && !s.isPending && s.gradePoint !== null
  );
  const credits = gpaItems.reduce(
    (sum, s) => sum + (Number(s.credits) || 0),
    0
  );
  const weighted = gpaItems.reduce(
    (sum, s) => sum + (Number(s.gradePoint) || 0) * (Number(s.credits) || 0),
    0
  );
  return { gpa: credits ? weighted / credits : 0, credits };
};

async function render(isoDate, options = {}) {
  const renderId = ++gpaOpenId;
  gpaViewController?.abort();
  gpaViewState = null;
  applyGpaData = null;
  currentActiveView = "schedule";
  const el = $("#content");
  window.loggerAPI?.debug(`[render] START, isoDate: ${isoDate}`);

  try {
    const payload = await window.scheduleAPI?.load?.(isoDate);
    const hasCookies = await window.scheduleAPI?.cookiesExists?.();

    if (!appVersionValue && window.appAPI?.getVersion) {
      try {
        appVersionValue = await window.appAPI.getVersion();
      } catch {
        appVersionValue = "";
      }
    }
    if (renderId !== gpaOpenId) return;
    let version = appVersionValue || "";
    let state = "first";
    let loginKey = "login";

    if (hasCookies) {
      state = "ok";
      loginKey = "logout";
      hideToast("login-required-toast");
      if (payload?.weekStart) {
        currentWeek = new Date(payload.weekStart);
      }
    } else if (payload?.weekStart) {
      state = "expired";
      loginKey = "loginAgain";
      currentWeek = new Date(payload.weekStart);
    } else {
      state = "first";
    }
    const loginLabel = i18n.t(loginKey);

    const currentWeekKey = window.dateAPI.weekKey(vietnamNow());
    const thisWeekKey = window.dateAPI.weekKey(isoDate);
    const isCurrentWeek = currentWeekKey === thisWeekKey;

    if (
      state === "ok" &&
      currentWeekKey === thisWeekKey &&
      payload &&
      !options.isLanguageChange
    ) {
      if (preFetchedWeek !== currentWeekKey) {
        preFetchedWeek = currentWeekKey;
        setTimeout(async () => {
          try {
            await window.widgetAPI.fetchWeek(-1);
            await window.widgetAPI.fetchWeek(1);
          } catch (e) {
            window.loggerAPI?.warn(`pre-fetch failed: ${e}`);
          }
        }, 100);
      }
    }

    let metaHtml = "";
    let bodyHtml = "";

    if (
      !Array.isArray(payload?.data) ||
      (!payload.data.length && !payload.weekStart)
    ) {
      if (state === "ok") {
        metaHtml = i18n.t("noData");
        bodyHtml = `
          <div class="empty-state">
            <i data-lucide="calendar-check-2" class="empty-icon"></i>
            <div class="empty-title">${i18n.t("noClass")}</div>
            <div class="empty-desc">${i18n.t("refreshReminder")}</div>
            <button id="btn-empty-refresh" class="empty-btn">${i18n.t("refresh")}</button>
          </div>
        `;
      } else {
        metaHtml = i18n.t("noData");
        bodyHtml = `
          <div class="empty-state">
            <i data-lucide="calendar-off" class="empty-icon"></i>
            <div class="empty-title">${i18n.t("noData")}</div>
            <div class="empty-desc">${i18n.t("noDataDesc")}</div>
            <button id="btn-empty-login" class="empty-btn">${loginLabel}</button>
          </div>
        `;
      }
    } else {
      const { updatedAt, data, weekStart } = payload;
      const grouped = byDay(data);
      const firstDay = new Date(weekStart);
      const lastDay = new Date(firstDay);
      lastDay.setDate(firstDay.getDate() + 6);

      const weekDays = getWeekDays(firstDay, lastDay);
      const locale = i18n.getLang() === "vi" ? "vi-VN" : "en-US";
      const now = vietnamNow();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

      metaHtml = `${i18n.t("updated")}: ${new Date(updatedAt).toLocaleString(locale)}<br/>`;
      if (payload.stale)
        metaHtml += `<span class="cache-stale" role="status">${i18n.t("cachedDataWarning")}</span><br/>`;
      metaHtml += `<span class="week-range">${i18n.t("week")}: ${firstDay.toLocaleDateString(locale)} <i data-lucide="arrow-right" class="icon-inline"></i> ${lastDay.toLocaleDateString(locale)}</span>`;

      bodyHtml = `
    <div class="calendar" id="cal">
      ${weekDays
        .map((d) => {
          const entries = grouped[d] ?? [];
          const isToday = isCurrentWeek && d === todayStr;
          return `
            <section class="day-col${isToday ? " is-today" : ""}">
              <header class="day-h${isToday ? " is-today" : ""}">
                ${new Date(d).toLocaleDateString(locale, {
                  weekday: "long",
                  day: "2-digit",
                  month: "2-digit",
                })}
              </header>
              <div class="day-body">
                ${
                  entries.length > 0
                    ? entries
                        .map(
                          (s) => `
                            <article class="card">
                              <div class="subject">${escapeHtml(s.subject)}</div>
                              <div class="line period">
                                ${i18n.t("period")} ${escapeHtml(periodSpan(s.periods))}
                                <span class="sep"> | </span>${periodTime(s.periods)}
                                <span class="sep"> | </span>${escapeHtml(s.session)}
                                <span class="tag type-${escapeHtml((s.type || "").toLowerCase())}">${escapeHtml(s.type)}</span>
                              </div>
                              <div class="line room">${escapeHtml(cleanRoom(s.room || ""))}</div>
                              ${
                                s.teacher
                                  ? `<div class="line teacher">${i18n.t("instructor")} ${escapeHtml(s.teacher)}</div>`
                                  : ""
                              }
                            </article>
                          `
                        )
                        .join("")
                    : `<div class="no-class">${i18n.t("noClass")}</div>`
                }
              </div>
            </section>`;
        })
        .join("")}
    </div>`;
    }

    el.innerHTML = `
  <div class="shell">
    <div class="head">
      <div class="title">
        <img src="assets/uneti.webp" class="logo" alt="logo" />
        <span>${i18n.t("title")}${version ? ` <span class="version-label">v${escapeHtml(version)}</span>` : ""}</span>
      </div>
      <div class="actions">
        <div class="left-group">
          <button id="btn-lang" class="lang-btn" title="${i18n.t("changeLanguage")}">
            <i data-lucide="globe" class="icon"></i>
            <span>${i18n.getLang().toUpperCase()}</span>
          </button>
          <button id="btn-update">${i18n.t("checkUpdate")}</button>
          <button id="btn-login" data-label="${loginKey}">${loginLabel}</button>
          <button id="btn-refresh">${i18n.t("refresh")}</button>
          <button id="btn-gpa">GPA</button>
          <button id="btn-ai" class="theme-btn" title="${i18n.t("aiTitle")}" aria-label="${i18n.t("aiTitle")}" aria-expanded="false" aria-controls="ai-chat">
            <i data-lucide="message-circle" class="icon"></i>
          </button>
        </div>
        <div class="right-group">
          <button id="btn-theme" class="theme-btn" title="${i18n.t("toggleTheme")}" aria-label="${i18n.t("toggleTheme")}">
            <i data-lucide="sun" class="icon"></i>
          </button>
          <button id="btn-hide">${i18n.t("minimize")}</button>
          <button id="btn-exit">${i18n.t("exit")}</button>
        </div>
      </div>
    </div>

    <div class="body">
      ${bodyHtml}
    </div>

    <div class="footer-bar">
      <div class="meta">${metaHtml}</div>
      <div class="week-nav">
        <button id="btn-prev-week" class="nav-btn">
          <i data-lucide="chevron-left" class="icon"></i>
          <span>${i18n.t("previous")}</span>
        </button>
        <button id="btn-current-week" class="nav-btn"${isCurrentWeek ? " disabled" : ""}>
          <span>${i18n.t("currentWeek")}</span>
        </button>
        <button id="btn-next-week" class="nav-btn">
          <span>${i18n.t("next")}</span>
          <i data-lucide="chevron-right" class="icon"></i>
        </button>
      </div>
    </div>
  </div>`;

    requestAnimationFrame(() => {
      safeResize();
    });

    const cal = document.getElementById("cal");
    if (cal) {
      cal.addEventListener(
        "wheel",
        (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            cal.scrollLeft += e.deltaY;
            e.preventDefault();
          }
        },
        { passive: false }
      );
    }

    const btnUpdate = $("#btn-update");
    const btnLogin = $("#btn-login");
    const btnRefresh = $("#btn-refresh");
    const btnGpa = $("#btn-gpa");
    const btnHide = $("#btn-hide");
    const btnExit = $("#btn-exit");
    const btnPrevWeek = $("#btn-prev-week");
    const btnCurrentWeek = $("#btn-current-week");
    const btnNextWeek = $("#btn-next-week");
    const btnTheme = $("#btn-theme");
    const btnEmptyLogin = $("#btn-empty-login");
    const btnEmptyRefresh = $("#btn-empty-refresh");

    if (btnEmptyRefresh) {
      btnEmptyRefresh.onclick = async () => {
        btnEmptyRefresh.disabled = true;
        createToast(i18n.t("fetchingWeek"), {
          id: "action-toast",
          duration: 0,
          type: "info",
        });
        try {
          const refreshed = await window.widgetAPI.refresh();
          if (!refreshed?.ok) {
            createToast(
              refreshed?.auth ? i18n.t("sessionExpired") : i18n.t("fetchError"),
              { id: "action-toast", duration: 3500, type: "error" }
            );
            return;
          }
          createToast(i18n.t("fetchSuccess"), {
            id: "action-toast",
            duration: 3000,
            type: "success",
          });
        } catch {
          createToast(i18n.t("fetchError"), {
            id: "action-toast",
            duration: 3500,
            type: "error",
          });
        } finally {
          btnEmptyRefresh.disabled = false;
        }
      };
    }

    if (btnEmptyLogin) {
      btnEmptyLogin.onclick = async () => {
        const body = document.querySelector(".body");
        if (body) body.innerHTML = createSkeletonHTML();
        try {
          await window.widgetAPI?.login?.();
        } catch {
          await render(window.dateAPI.weekKey(currentWeek));
        }
      };
    }

    const btnLang = $("#btn-lang");
    if (btnLang) {
      btnLang.onclick = () => {
        const nextLang = i18n.getLang() === "vi" ? "en" : "vi";
        i18n.setLanguage(nextLang);
      };
    }

    const updateThemeIcon = () => {
      if (!btnTheme) return;
      const theme = themeManager.getTheme();
      const iconEl = btnTheme.querySelector("[data-lucide]");
      if (!iconEl) return;
      const icons = { light: "sun", dark: "moon", system: "monitor" };
      iconEl.setAttribute("data-lucide", icons[theme] || "sun");
      if (window.lucide) window.lucide.createIcons();
    };

    if (btnTheme) {
      updateThemeIcon();
      btnTheme.onclick = () => {
        themeManager.cycleTheme();
        updateThemeIcon();
      };
    }

    if (btnUpdate) {
      btnUpdate.onclick = async () => {
        btnUpdate.disabled = true;
        showUpdateToast("checking");

        try {
          const res = await window.updateAPI?.check?.();
          if (res?.update) {
            updateState.newVersion = res.version;
            updateState.currentVersion = appVersionValue || "";
            showUpdateToast("available", { newVersion: res.version });
          } else if (res?.error) {
            showUpdateToast("error", {
              message: res.error,
              isDownloadFailure: false,
            });
          } else {
            showUpdateToast("not-available", { version: res?.version });
          }
        } catch {
          showUpdateToast("error", {
            message: i18n.t("updateConnectRetry"),
            isDownloadFailure: true,
          });
        } finally {
          btnUpdate.disabled = false;
        }
      };
    }

    let openGpaView = null;
    if (btnGpa) {
      openGpaView = async () => {
        const openId = ++gpaOpenId;
        gpaViewController?.abort();
        currentActiveView = "gpa";
        activeOpenGpaView = openGpaView;
        const body = document.querySelector(".body");
        const footerBar = document.querySelector(".footer-bar");
        const isCurrentView = () =>
          openId === gpaOpenId && currentActiveView === "gpa" && body.isConnected;

        btnGpa.dataset.view = "gpa";
        btnGpa.textContent = i18n.t("scheduleTab");
        btnGpa.classList.add("active");
        if (footerBar) footerBar.style.display = "none";

        const hasAuthCookies = await window.scheduleAPI?.cookiesExists?.();
        if (!isCurrentView()) return;
        if (!hasAuthCookies) {
          body.innerHTML = `
            <div class="empty-state">
              <i data-lucide="graduation-cap" class="empty-icon"></i>
              <div class="empty-title">${i18n.t("gpaNotLoggedInTitle")}</div>
              <div class="empty-desc">${i18n.t("gpaNotLoggedInDesc")}</div>
              <button id="btn-empty-gpa-login" class="empty-btn">${i18n.t("login")}</button>
            </div>
          `;
          if (window.lucide) window.lucide.createIcons();
          const btnEmptyGpaLogin = document.getElementById(
            "btn-empty-gpa-login"
          );
          if (btnEmptyGpaLogin) {
            btnEmptyGpaLogin.onclick = () => window.widgetAPI?.login?.();
          }
          return;
        }

        body.innerHTML = `
          <div class="gpa-panel">
            <div class="gpa-head">
              <div>
                <h3 class="gpa-head-title">${i18n.t("gpaTitle")}</h3>
                <p class="gpa-head-sub">${i18n.t("gpaLoading")}</p>
              </div>
              <select disabled><option>${i18n.t("gpaTargetGood")}</option></select>
            </div>
            ${Array.from({ length: 4 })
              .map(
                () => `
              <section class="gpa-semester">
                <div class="gpa-semester-head">
                  <div class="skeleton skeleton-line" style="height: 14px; width: 30%;"></div>
                </div>
                <div class="gpa-skeleton-list">
                  ${Array.from({ length: 3 })
                    .map(
                      () => `
                    <div class="gpa-skeleton-row">
                      <span class="skeleton skeleton-line w40"></span>
                      <span class="skeleton skeleton-line"></span>
                      <span class="skeleton skeleton-line w30"></span>
                    </div>
                  `
                    )
                    .join("")}
                </div>
              </section>
            `
              )
              .join("")}
          </div>
        `;

        let viewData = null;
        const renderView = async (
          data,
          selectedTarget = "good",
          overrides = {},
          customSelectedKeys = [],
          customGradeOverrides = {},
          detailKey = null
        ) => {
          if (!isCurrentView()) return;
          viewData = data;
          gpaViewState = {
            selectedTarget,
            overrides,
            customSelectedKeys,
            customGradeOverrides,
            detailKey,
          };
          gpaViewController?.abort();
          const viewController = new AbortController();
          gpaViewController = viewController;
          const viewSignal = viewController.signal;
          if (footerBar) footerBar.style.display = "none";
          if (!data?.subjects?.length) {
            body.innerHTML = `<div class="gpa-panel"><div class="gpa-head"><div><h3 class="gpa-head-title">${i18n.t("gpaNoDataTitle")}</h3><p class="gpa-head-sub">${i18n.t("gpaNoDataDesc")}</p></div></div></div>`;
            return;
          }

          const isCustomMode = Array.isArray(customSelectedKeys);
          const plan = isCustomMode
            ? await window.academicAPI?.customPlan?.(
                selectedTarget,
                customSelectedKeys,
                customGradeOverrides
              )
            : await window.academicAPI?.plan?.(selectedTarget);
          if (viewSignal.aborted || !isCurrentView()) return;

          const suggestionMap = new Map(
            (plan?.data?.suggestions || []).map((s) => [s.key, s])
          );

          const GRADE_BASELINE_SCORES = { A: 8.5, "B+": 8.0, B: 7.0 };
          const effectiveOverrides = { ...overrides };

          if (isCustomMode) {
            for (const key of customSelectedKeys) {
              if (
                effectiveOverrides[key] === undefined ||
                effectiveOverrides[key] === "" ||
                effectiveOverrides[key] === null
              ) {
                const targetGrade = customGradeOverrides[key] || "A";
                effectiveOverrides[key] =
                  GRADE_BASELINE_SCORES[targetGrade] || 8.5;
              }
            }
          } else {
            for (const [key, s] of suggestionMap) {
              if (
                effectiveOverrides[key] === undefined ||
                effectiveOverrides[key] === "" ||
                effectiveOverrides[key] === null
              ) {
                const targetGrade = s.improveTo || "A";
                effectiveOverrides[key] =
                  GRADE_BASELINE_SCORES[targetGrade] || 8.5;
              }
            }
          }

          const simulation =
            await window.academicAPI?.simulate?.(effectiveOverrides);
          if (viewSignal.aborted || !isCurrentView()) return;
          const projected = simulation?.ok ? simulation.data : null;

          const resolved = resolveCourseRecords(data.subjects);
          const groups = resolved.courses.reduce((acc, s) => {
            const sem = s.semester || i18n.t("unknownSemester");
            (acc[sem] ||= []).push(s);
            return acc;
          }, Object.create(null));

          const sortedGroups = Object.entries(groups).sort(
            ([nameA, subsA], [nameB, subsB]) => {
              const pendA =
                subsA.length > 0 && subsA.every((s) => s.isPending);
              const pendB =
                subsB.length > 0 && subsB.every((s) => s.isPending);
              if (pendA !== pendB) return pendA ? -1 : 1;
              return parseSemesterOrder(nameB) - parseSemesterOrder(nameA);
            }
          );

          const targetLabels = {
            excellent: i18n.t("gpaTargetExcellent"),
            good: i18n.t("gpaTargetGood"),
            fair: i18n.t("gpaTargetFair"),
          };

          const currentGpa = data?.summary?.cumGpa4 ?? null;
          const currentGpa10 = data?.summary?.cumGpa10 ?? null;
          const localGpa = plan?.data?.gpa ?? 0;
          const hasActiveProjections =
            Object.keys(overrides).length > 0 ||
            (Array.isArray(customSelectedKeys) &&
              customSelectedKeys.length > 0);
          const projectedGpa = hasActiveProjections
            ? (projected?.gpa ?? localGpa)
            : (currentGpa ?? localGpa);
          const projectedGpa10 = hasActiveProjections
            ? (projected?.gpa10 ?? null)
            : (currentGpa10 ?? null);
          const delta4 = currentGpa != null ? projectedGpa - currentGpa : null;
          const delta10 =
            projectedGpa10 != null && currentGpa10 != null
              ? projectedGpa10 - currentGpa10
              : null;
          const accCredits =
            data?.summary?.accumulatedCredits ?? plan?.data?.credits ?? 0;
          const passedKeys = new Set(
            resolved.courses
              .filter(
                (s) =>
                  !s.excludedFromGpa &&
                  s.bestGraded &&
                  (numberOf(s.bestGraded.gradePoint) ?? 0) >= 1.0
              )
              .map((s) => s.courseKey)
          );

          let additionalCredits = 0;
          const countedKeys = new Set();
          for (const s of resolved.courses) {
            if (s.excludedFromGpa) continue;
            const key = s.courseKey;
            if (!key || passedKeys.has(key) || countedKeys.has(key)) continue;
            const ov = overrides[key];
            if (ov !== undefined && ov !== null && ov !== "") {
              const num = numberOf(ov);
              if (num !== null && num >= 4.0) {
                additionalCredits += Number(s.credits) || 0;
                countedKeys.add(key);
              }
            }
          }
          const projectedAccCredits = accCredits + additionalCredits;

          const rank =
            data?.summary?.academicRank || rankOf(currentGpa || localGpa) || "";
          const projectedRank = rankOf(projectedGpa);
          const rankOrder = Object.fromEntries(
            RANK_THRESHOLDS.map(({ rank, order }) => [rank, order])
          );

          let deltaRankHtml = `<span class="gpa-delta-eq"><i data-lucide="minus" class="icon-inline"></i></span>`;
          if (projectedRank && rank && projectedRank !== rank) {
            const isUp =
              (rankOrder[projectedRank] || 0) > (rankOrder[rank] || 0);
            deltaRankHtml = isUp
              ? `<span class="gpa-delta-up"><i data-lucide="trending-up" class="icon-inline"></i> ${escapeHtml(formatRank(projectedRank, i18n.getLang()))}</span>`
              : `<span class="gpa-delta-down"><i data-lucide="trending-down" class="icon-inline"></i> ${escapeHtml(formatRank(projectedRank, i18n.getLang()))}</span>`;
          }

          const deltaSign = (v) => {
            if (v === null)
              return `<span class="gpa-delta-eq"><i data-lucide="minus" class="icon-inline"></i></span>`;
            const rounded = Number(v.toFixed(2));
            if (rounded > 0)
              return `<span class="gpa-delta-up">+${rounded.toFixed(2)}</span>`;
            if (rounded < 0)
              return `<span class="gpa-delta-down">${rounded.toFixed(2)}</span>`;
            return `<span class="gpa-delta-eq"><i data-lucide="minus" class="icon-inline"></i></span>`;
          };

          let planMsg = "";
          if (plan?.data?.achieved) {
            planMsg = `<span class="gpa-status-ok">${i18n.t("gpaPlanAchieved").replace("{target}", targetLabels[selectedTarget] || "")}</span>`;
          } else if (isCustomMode) {
            const selectedCredits = (plan?.data?.suggestions || []).reduce(
              (sum, s) => sum + (Number(s.credit) || 0),
              0
            );
            if (plan?.data?.possible) {
              planMsg = `<span class="gpa-status-ok">${i18n.t("gpaCustomSelected").replace("{count}", customSelectedKeys.length).replace("{credits}", selectedCredits)} - ${i18n.t("gpaCustomTargetAchieved").replace("{gpa}", (plan.data.projectedGpa || 0).toFixed(2))}</span>`;
            } else if (customSelectedKeys.length === 0) {
              planMsg = `<span class="gpa-status-warn">${escapeHtml(i18n.t("gpaPlanMinimum", { credits: plan?.data?.additionalCreditsNeeded || 0, target: targetLabels[selectedTarget] || "" }))}</span>`;
            } else {
              planMsg = `<span class="gpa-status-warn">${i18n.t("gpaCustomSelected").replace("{count}", customSelectedKeys.length).replace("{credits}", selectedCredits)} - ${i18n.t("gpaCustomNeedMore").replace("{credits}", plan?.data?.additionalCreditsNeeded || 0)}</span>`;
            }
          } else if (plan?.data?.possible) {
            const suggestCredits = (plan?.data?.suggestions || []).reduce(
              (sum, s) => sum + (Number(s.credit) || 0),
              0
            );
            planMsg = escapeHtml(
              i18n.t("gpaPlanSummary", {
                count: plan.data.suggestions.length,
                credits: suggestCredits,
              })
            );
          } else {
            planMsg = `<span class="gpa-status-warn">${i18n.t("gpaPlanImpossible")}</span>`;
          }

          const healthItems = [];
          if (resolved.stats.failedCredits > 0) {
            healthItems.push(
              `<span class="gpa-health-pill is-warn">${escapeHtml(i18n.t("gpaHealthDebt", { credits: resolved.stats.failedCredits }))}</span>`
            );
          }
          if (resolved.stats.retakeCredits > 0) {
            const curr = data?.curriculum;
            const isFreshCurr =
              curr &&
              (curr.totalProgramCredits != null ||
                !curr.courses?.length ||
                curr.courses.some((c) => c.category));
            const totalReq = isFreshCurr
              ? numberOf(curr?.totalRequiredCredits)
              : null;
            if (totalReq && totalReq > 0) {
              const pct = ((resolved.stats.retakeCredits / totalReq) * 100).toFixed(1);
              const overLimit = Number(pct) > 5;
              healthItems.push(
                `<span class="gpa-health-pill${overLimit ? " is-warn" : ""}">${escapeHtml(i18n.t("gpaHealthRetakePct", { credits: resolved.stats.retakeCredits, total: totalReq, pct }))}</span>`
              );
            } else {
              healthItems.push(
                `<span class="gpa-health-pill">${escapeHtml(i18n.t("gpaHealthRetake", { credits: resolved.stats.retakeCredits }))}</span>`
              );
            }
          }
          if (resolved.stats.improvedCount > 0) {
            healthItems.push(
              `<span class="gpa-health-pill is-ok">${escapeHtml(i18n.t("gpaHealthImproved", { count: resolved.stats.improvedCount }))}</span>`
            );
          }
          const healthStrip = healthItems.length
            ? `<div class="gpa-health-strip">${healthItems.join("")}</div>`
            : "";

          const displayCurrentGpa4 =
            currentGpa != null
              ? `<b>${currentGpa.toFixed(2)}</b>`
              : `<span class="gpa-delta-eq" title="${i18n.t("gpaSignInUpdate")}">${localGpa.toFixed(2)}*</span>`;
          const summaryCard = `<div class="gpa-summary-card">
            <table class="gpa-summary-table">
              <thead><tr><th></th><th>${i18n.t("gpaSummaryActual")}</th><th>${i18n.t("gpaSummaryProjected")}</th><th>${i18n.t("gpaSummaryDelta")}</th></tr></thead>
              <tbody>
                <tr><td>GPA / 4.0</td><td>${displayCurrentGpa4}</td><td><b>${projectedGpa.toFixed(2)}</b></td><td>${deltaSign(delta4)}</td></tr>
                ${currentGpa10 != null ? `<tr><td>GPA / 10</td><td>${currentGpa10.toFixed(2)}</td><td>${projectedGpa10 != null ? projectedGpa10.toFixed(2) : '<i data-lucide="minus" class="icon-inline"></i>'}</td><td>${deltaSign(delta10)}</td></tr>` : ""}
                <tr><td>${i18n.t("gpaSummaryCredits")}</td><td>${escapeHtml(accCredits)}</td><td><b>${projectedAccCredits}</b></td><td>${additionalCredits > 0 ? `<span class="gpa-delta-up">+${additionalCredits} ${i18n.t("gpaCreditsUnit")}</span>` : `<span class="gpa-delta-eq"><i data-lucide="minus" class="icon-inline"></i></span>`}</td></tr>
                ${rank ? `<tr><td>${i18n.t("gpaSummaryRank")}</td><td>${escapeHtml(formatRank(rank, i18n.getLang()))}</td><td><b>${escapeHtml(formatRank(projectedRank, i18n.getLang()))}</b></td><td>${deltaRankHtml}</td></tr>` : ""}
              </tbody>
            </table>
            ${healthStrip}
            <div class="gpa-summary-footer">
              <div class="gpa-plan-msg">${planMsg}</div>
              <div class="gpa-summary-actions">
                ${
                  hasActiveProjections
                    ? `<button id="gpa-reset" class="gpa-reset-btn">${i18n.t("gpaResetBtn")}</button>`
                    : !plan?.data?.achieved
                      ? `<button id="gpa-auto-suggest" class="gpa-suggest-btn"><i data-lucide="sparkles" class="icon-inline"></i> ${i18n.t("gpaAutoSuggestBtn")}</button>`
                      : ""
                }
                <div class="gpa-target-wrap">
                  <span class="gpa-target-label">${i18n.t("gpaTargetLabel")}:</span>
                  <div class="gpa-custom-select" id="gpa-target-wrap">
                    <button class="gpa-custom-select-btn" id="gpa-target-btn" aria-haspopup="listbox">${targetLabels[selectedTarget] || ""}</button>
                    <ul class="gpa-custom-select-list" id="gpa-target-list" role="listbox">
                      <li data-val="excellent" role="option" ${selectedTarget === "excellent" ? 'class="selected"' : ""}>${i18n.t("gpaTargetExcellent")}</li>
                      <li data-val="good" role="option" ${selectedTarget === "good" ? 'class="selected"' : ""}>${i18n.t("gpaTargetGood")}</li>
                      <li data-val="fair" role="option" ${selectedTarget === "fair" ? 'class="selected"' : ""}>${i18n.t("gpaTargetFair")}</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>`;

          const sectionsHtml = sortedGroups
            .map(([semester, semSubjects]) => {
              const semStats = calcSemGpa(
                semSubjects,
                data?.semesterSummaries?.[semester]
              );
              const isCurrentSem =
                semSubjects.length > 0 &&
                semSubjects.every(
                  (s) =>
                    s.isPending ||
                    (!s.letter &&
                      s.gradePoint === null &&
                      s.finalScore === null)
                );
              const semBadge = isCurrentSem
                ? ` <span class="gpa-sem-current-badge">${i18n.t("gpaStudying")}</span>`
                : "";
              const rowsHtml = semSubjects
                .map((s) => {
                  const key = courseKeyOf(s);
                  const isGpa = !s.excludedFromGpa && Boolean(key);
                  const isPending =
                    s.isPending ||
                    (!s.letter &&
                      s.gradePoint === null &&
                      s.finalScore === null);
                  const suggestion = suggestionMap.get(key);
                  const hasOverride = Object.hasOwn(overrides, key);
                  const overrideVal = hasOverride ? overrides[key] : null;

                  const isSelected = isCustomMode
                    ? customSelectedKeys.includes(key)
                    : Boolean(suggestion);

                  const currentSubjPoint =
                    numberOf(s.gradePoint ?? s.point) ?? 0;
                  const possibleGrades = ["A", "B+", "B"].filter(
                    (g) => (LETTER_POINTS[g] || 0) > currentSubjPoint
                  );
                  const targetGrade = isSelected
                    ? customGradeOverrides[key] ||
                      (suggestion ? suggestion.improveTo : possibleGrades[0])
                    : null;

                  const hasTargetScore =
                    !hasOverride && isSelected && Boolean(targetGrade);
                  const targetDefaultScore = targetGrade
                    ? (GRADE_BASELINE_SCORES[targetGrade] || 8.5).toFixed(1)
                    : null;

                  const placeholder = hasTargetScore
                    ? targetDefaultScore
                    : s.finalScore != null
                      ? Number(s.finalScore).toFixed(1)
                      : isPending
                        ? "-"
                        : "0.0";

                  const input = isGpa
                    ? `<input class="gpa-score-input${hasOverride ? " has-override" : ""}${hasTargetScore ? " has-target-score" : ""}${isPending ? " is-pending-input" : ""}" data-gpa-key="${escapeHtml(key)}" value="${overrideVal ?? ""}" placeholder="${placeholder}" inputmode="decimal" aria-label="${escapeHtml(i18n.t("gpaProjectedLabel", { subject: s.subjectName }))}">`
                    : `<span class="gpa-tag-nogpa">${i18n.t("gpaTagNoGpa")}</span>`;

                  let suggestionCell = "";
                  if (!isGpa || isPending) {
                    suggestionCell = `<i data-lucide="minus" class="icon-inline"></i>`;
                  } else if (!possibleGrades.length) {
                    suggestionCell = `<i data-lucide="minus" class="icon-inline"></i>`;
                  } else {
                    const currentTarget = isSelected
                      ? targetGrade || possibleGrades[0]
                      : null;
                    const displayLabel = isSelected
                      ? currentTarget
                      : `+ ${i18n.t("gpaCustomSelectSubject")}`;
                    const gradeItems = possibleGrades
                      .map(
                        (g) =>
                          `<div class="gpa-target-item${g === currentTarget ? " active" : ""}" data-val="${g}">${g}</div>`
                      )
                      .join("");
                    const removeItem = isSelected
                      ? `<div class="gpa-target-item item-remove" data-val="__unselect">${i18n.t("gpaCustomUnselect")}</div>`
                      : "";

                    suggestionCell = `
                  <div class="gpa-target-dropdown ${isSelected ? "selected" : "unselected"}" data-target-key="${escapeHtml(key)}">
                    <button type="button" class="gpa-target-trigger" title="${i18n.t("gpaCustomClickToToggle")}">
                      <span>${escapeHtml(displayLabel)}</span>
                      <i data-lucide="chevron-down" class="icon-chevron"></i>
                    </button>
                    <div class="gpa-target-menu">
                      ${gradeItems}
                      ${removeItem}
                    </div>
                  </div>
                `;
                  }

                  const letterCell = isPending
                    ? `<span class="gpa-tag-pending">${i18n.t("gpaTagPendingLetter")}</span>`
                    : s.letter
                      ? `<span class="grade-pill ${getGradeClass(s.letter)}">${escapeHtml(s.letter)}</span>`
                      : `<i data-lucide="minus" class="icon-inline"></i>`;
                  const statusBadge = getResolutionBadge(s, false);

                  return `<tr>
                <td class="gpa-col-name">
                  <div class="gpa-name-cell">
                    <button type="button" class="gpa-course-link" data-course-key="${escapeHtml(key)}" title="${escapeHtml(i18n.t("gpaDetailViewHint"))}">${escapeHtml(s.subjectName)}</button>
                    ${statusBadge}
                  </div>
                </td>
                <td class="gpa-col-tc gpa-cell-center">${escapeHtml(s.credits ?? "-")}</td>
                <td class="gpa-col-letter gpa-cell-center">${letterCell}</td>
                <td class="gpa-col-score gpa-cell-center">${input}</td>
                <td class="gpa-col-suggest gpa-cell-center">${suggestionCell}</td>
              </tr>`;
                })
                .join("");

              const regCredits = semSubjects.reduce(
                (sum, s) => sum + (Number(s.credits) || 0),
                0
              );
              const semSummaryText = isCurrentSem
                ? i18n
                    .t("gpaCurrentSemSummary")
                    .replace("{credits}", regCredits)
                : i18n
                    .t("gpaSemSummary")
                    .replace("{gpa}", semStats.gpa.toFixed(2))
                    .replace("{credits}", semStats.credits);
              const semTitle =
                String(semester || "").replace(
                  /^Hockyphu/i,
                  i18n.t("gpaSummerSemester")
                ) || i18n.t("unknownSemester");
              return `<section class="gpa-semester">
              <div class="gpa-semester-head">
                <span class="gpa-sem-title"><b>${escapeHtml(semTitle)}</b>${semBadge}</span>
                <span>${semSummaryText}</span>
              </div>
              <table>
                <thead>
                  <tr>
                    <th class="gpa-col-name">${i18n.t("gpaColSubject")}</th>
                    <th class="gpa-col-tc gpa-cell-center">${i18n.t("gpaColCredits")}</th>
                    <th class="gpa-col-letter gpa-cell-center">${i18n.t("gpaColLetter")}</th>
                    <th class="gpa-col-score gpa-cell-center">${i18n.t("gpaProjectedCol")} <i data-lucide="pencil" class="icon-inline"></i></th>
                    <th class="gpa-col-suggest gpa-cell-center">${i18n.t("gpaTargetCol")}</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </section>`;
            })
            .join("");

          const prevPanel = body.querySelector(".gpa-panel");
          const savedScrollTop = prevPanel ? prevPanel.scrollTop : 0;

          body.innerHTML = `<div class="gpa-panel">${summaryCard}${sectionsHtml}</div>`;
          if (window.lucide) window.lucide.createIcons();

          const newPanel = body.querySelector(".gpa-panel");
          if (newPanel && savedScrollTop > 0) {
            newPanel.scrollTop = savedScrollTop;
            requestAnimationFrame(() => {
              if (newPanel) newPanel.scrollTop = savedScrollTop;
            });
          }

          const showCourseDetail = (key, scrollTop = 0) => {
            const record = resolved.byKey.get(key);
            if (!record) return;
            gpaViewController?.abort();
            const detailController = new AbortController();
            gpaViewController = detailController;
            gpaViewState = { ...gpaViewState, detailKey: key };
            body.innerHTML = `<div class="gpa-panel">${buildCourseDetailHtml(record)}</div>`;
            if (window.lucide) window.lucide.createIcons();
            bindCourseCalculator(body);
            const backToGpa = async () => {
              await renderView(
                viewData,
                selectedTarget,
                overrides,
                customSelectedKeys,
                customGradeOverrides
              );
              const restored = body.querySelector(".gpa-panel");
              if (restored) restored.scrollTop = scrollTop;
            };
            document
              .getElementById("gpa-detail-back")
              ?.addEventListener("click", backToGpa);
            document.addEventListener(
              "keydown",
              (e) => {
                if (e.key !== "Escape") return;
                const aiPanel = document.getElementById("ai-chat");
                if (aiPanel && !aiPanel.hidden) return;
                e.preventDefault();
                backToGpa();
              },
              { signal: detailController.signal }
            );
          };

          if (detailKey && resolved.byKey.has(detailKey)) {
            showCourseDetail(detailKey, savedScrollTop);
            return;
          }
          gpaViewState.detailKey = null;

          body.querySelectorAll(".gpa-course-link").forEach((btn) => {
            btn.addEventListener("click", () => {
              showCourseDetail(
                btn.dataset.courseKey,
                body.querySelector(".gpa-panel")?.scrollTop ?? 0
              );
            });
          });

          document
            .getElementById("gpa-reset")
            ?.addEventListener("click", () => {
              renderView(viewData, selectedTarget, {}, [], {});
            });

          document
            .getElementById("gpa-auto-suggest")
            ?.addEventListener("click", async () => {
              const autoPlan = await window.academicAPI?.plan?.(selectedTarget);
              if (viewSignal.aborted || !isCurrentView()) return;
              const suggestions = autoPlan?.data?.suggestions || [];
              const nextKeys = suggestions.map((s) => s.key);
              const nextGradeOverrides = {};
              const nextOverrides = {};
              for (const s of suggestions) {
                const targetGrade = s.improveTo || "A";
                nextGradeOverrides[s.key] = targetGrade;
                nextOverrides[s.key] =
                  GRADE_BASELINE_SCORES[targetGrade] || 8.5;
              }
              renderView(
                viewData,
                selectedTarget,
                nextOverrides,
                nextKeys,
                nextGradeOverrides
              );
            });

          body.querySelectorAll(".gpa-target-trigger").forEach((btn) => {
            btn.addEventListener("click", (e) => {
              e.stopPropagation();
              const parent = btn.closest(".gpa-target-dropdown");
              if (!parent) return;
              const wasOpen = parent.classList.contains("open");
              body
                .querySelectorAll(".gpa-target-dropdown.open")
                .forEach((d) => d.classList.remove("open"));
              if (!wasOpen) parent.classList.add("open");
            });
          });

          body.querySelectorAll(".gpa-target-item").forEach((item) => {
            item.addEventListener("click", (e) => {
              e.stopPropagation();
              const parent = item.closest(".gpa-target-dropdown");
              if (!parent) return;
              parent.classList.remove("open");
              const key = parent.dataset.targetKey;
              if (!key) return;
              const val = item.dataset.val;

              let currentKeys = customSelectedKeys || [];
              let currentGradeOverrides = { ...customGradeOverrides };
              if (!Array.isArray(customSelectedKeys)) {
                currentKeys = Array.from(suggestionMap.keys());
                for (const [k, s] of suggestionMap) {
                  if (!currentGradeOverrides[k] && s.improveTo) {
                    currentGradeOverrides[k] = s.improveTo;
                  }
                }
              }

              let nextKeys;
              const nextGradeOverrides = { ...currentGradeOverrides };
              const nextOverrides = { ...overrides };

              if (val === "__unselect" || !val) {
                nextKeys = currentKeys.filter((k) => k !== key);
                delete nextGradeOverrides[key];
                delete nextOverrides[key];
              } else {
                nextKeys = currentKeys.includes(key)
                  ? currentKeys
                  : [...currentKeys, key];
                nextGradeOverrides[key] = val;
                nextOverrides[key] = GRADE_BASELINE_SCORES[val] || 8.5;
              }

              renderView(
                viewData,
                selectedTarget,
                nextOverrides,
                nextKeys,
                nextGradeOverrides
              );
            });
          });

          document.addEventListener(
            "click",
            () => {
              body
                .querySelectorAll(".gpa-target-dropdown.open")
                .forEach((d) => {
                  d.classList.remove("open");
                  d.querySelector("button")?.setAttribute(
                    "aria-expanded",
                    "false"
                  );
                });
            },
            { signal: viewSignal }
          );

          const targetBtn = document.getElementById("gpa-target-btn");
          const targetList = document.getElementById("gpa-target-list");
          const targetWrap = document.getElementById("gpa-target-wrap");
          if (targetBtn && targetList && targetWrap) {
            targetBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              const open = targetWrap.classList.toggle("open");
              targetBtn.setAttribute("aria-expanded", String(open));
            });
            targetList.querySelectorAll("li").forEach((li) =>
              li.addEventListener("click", () => {
                const val = li.dataset.val;
                if (val && val !== selectedTarget) {
                  renderView(
                    viewData,
                    val,
                    overrides,
                    customSelectedKeys,
                    customGradeOverrides
                  );
                } else {
                  targetWrap.classList.remove("open");
                }
              })
            );
            document.addEventListener(
              "click",
              (e) => {
                if (!targetWrap.contains(e.target)) {
                  targetWrap.classList.remove("open");
                  targetBtn.setAttribute("aria-expanded", "false");
                }
              },
              { signal: viewSignal }
            );
          }

          enableDropdownKeyboard(body, viewSignal);
          body.querySelectorAll(".gpa-score-input").forEach((inp) => {
            inp.addEventListener("input", (event) => {
              const raw = event.target.value;
              const cleaned = raw.replace(/[^0-9.,]/g, "").replace(",", ".");
              if (raw !== cleaned) event.target.value = cleaned;
              const score = Number(cleaned);
              if (
                cleaned !== "" &&
                cleaned !== "." &&
                Number.isFinite(score) &&
                score > 10
              )
                event.target.value = "10";
            });
            inp.addEventListener("change", (event) => {
              const key = event.target.dataset.gpaKey;
              if (!key) return;
              const value = String(event.target.value).trim().replace(",", ".");
              const score = Number(value);

              let currentKeys = customSelectedKeys || [];
              let currentGradeOverrides = { ...customGradeOverrides };
              if (!Array.isArray(customSelectedKeys)) {
                currentKeys = Array.from(suggestionMap.keys());
                for (const [k, s] of suggestionMap) {
                  if (!currentGradeOverrides[k] && s.improveTo) {
                    currentGradeOverrides[k] = s.improveTo;
                  }
                }
              }

              const nextOverrides = { ...overrides };
              const nextGradeOverrides = { ...currentGradeOverrides };
              let nextKeys = [...currentKeys];

              const subject = resolved.byKey.get(key);
              const isPendingSubj = Boolean(subject?.isPending);
              const currentPoint = subject
                ? (numberOf(
                    subject.bestGraded?.gradePoint ??
                      subject.gradePoint ??
                      subject.point
                  ) ?? 0)
                : 0;

              if (value === "") {
                delete nextOverrides[key];
                delete nextGradeOverrides[key];
                nextKeys = nextKeys.filter((k) => k !== key);
              } else if (Number.isFinite(score) && score >= 0 && score <= 10) {
                nextOverrides[key] = score;
                if (!isPendingSubj) {
                  const grade = gradeOfScore10(score);
                  if (grade && grade.point > currentPoint) {
                    nextGradeOverrides[key] = grade.letter;
                    if (!nextKeys.includes(key)) {
                      nextKeys.push(key);
                    }
                  } else {
                    delete nextGradeOverrides[key];
                    nextKeys = nextKeys.filter((k) => k !== key);
                  }
                }
              } else {
                event.target.value = "";
                delete nextOverrides[key];
                delete nextGradeOverrides[key];
                nextKeys = nextKeys.filter((k) => k !== key);
              }

              renderView(
                viewData,
                selectedTarget,
                nextOverrides,
                nextKeys,
                nextGradeOverrides
              );
            });
          });
        };

        const showData = (data) => {
          const saved = gpaViewState;
          return renderView(
            data,
            saved?.selectedTarget,
            saved?.overrides,
            saved?.customSelectedKeys,
            saved?.customGradeOverrides,
            saved?.detailKey
          );
        };
        applyGpaData = async (data) => {
          if (isCurrentView()) await showData(data);
        };

        const cached = await window.academicAPI?.load?.();
        if (!isCurrentView()) return;
        if (cached?.subjects?.length) {
          await showData(cached);
          if (isOnline && isCurrentView()) {
            window.academicAPI
              ?.refresh?.({ force: false })
              .then((res) => {
                if (!res?.ok || !res.data?.subjects?.length || !isCurrentView())
                  return;
                if (gpaRefreshing || res.data.updated_at === viewData?.updated_at)
                  return;
                viewData = res.data;
                const isEditing = body.contains(document.activeElement) &&
                  document.activeElement.matches("input");
                if (!gpaViewState?.detailKey && !isEditing) showData(viewData);
              })
              .catch(() => {});
          }
          return;
        }

        if (!isOnline) {
          body.innerHTML = `
            <div class="empty-state">
              <i data-lucide="graduation-cap" class="empty-icon"></i>
              <div class="empty-title">${i18n.t("gpaNoDataTitle")}</div>
              <div class="empty-desc">${i18n.t("gpaNoDataDesc")}</div>
            </div>
          `;
          if (window.lucide) window.lucide.createIcons();
          return;
        }

        const refreshed = await window.academicAPI?.refresh?.();
        if (!isCurrentView()) return;
        const data = refreshed?.data;
        if (!data?.subjects?.length) {
          body.innerHTML = `
            <div class="empty-state">
              <i data-lucide="graduation-cap" class="empty-icon"></i>
              <div class="empty-title">${i18n.t("gpaNoDataTitle")}</div>
              <div class="empty-desc">${i18n.t("gpaNoDataDesc")}</div>
            </div>
          `;
          if (window.lucide) window.lucide.createIcons();
          return;
        }

        await showData(data);
      };

      btnGpa.onclick = async () => {
        if (btnGpa.dataset.view === "gpa") {
          currentActiveView = "schedule";
          btnGpa.dataset.view = "schedule";
          btnGpa.textContent = "GPA";
          btnGpa.classList.remove("active");
          const footerBar = document.querySelector(".footer-bar");
          if (footerBar) footerBar.style.display = "";
          await render(window.dateAPI.weekKey(currentWeek));
          return;
        }
        await openGpaView();
      };
    }

    if (btnLogin) {
      btnLogin.onclick = async () => {
        if (state === "ok") {
          await window.widgetAPI?.logout?.();
        } else {
          const body = document.querySelector(".body");
          if (body) body.innerHTML = createSkeletonHTML();
          try {
            await window.widgetAPI?.login?.();
          } catch {
            await render(window.dateAPI.weekKey(currentWeek));
          }
        }
      };
    }

    if (btnRefresh) {
      btnRefresh.onclick = async () => {
        btnRefresh.disabled = true;
        const isGpaView =
          currentActiveView === "gpa" ||
          (btnGpa && btnGpa.dataset.view === "gpa");
        const loadingMsg = isGpaView
          ? i18n.t("fetchingGpa")
          : i18n.t("fetchingWeek");
        createToast(loadingMsg, {
          id: "action-toast",
          duration: 0,
          type: "info",
        });
        try {
          if (isGpaView) {
            gpaRefreshing = true;
            const openId = gpaOpenId;
            const res = await window.academicAPI?.refresh?.({ force: true });
            if (!res?.ok) {
              createToast(
                res?.auth ? i18n.t("sessionExpired") : i18n.t("gpaRefreshError"),
                { id: "action-toast", duration: 3500, type: "error" }
              );
              return;
            }
            if (openId === gpaOpenId) await applyGpaData?.(res.data);
            createToast(i18n.t("gpaRefreshSuccess"), {
              id: "action-toast",
              duration: 3000,
              type: "success",
            });
          } else {
            const refreshed = await window.widgetAPI.refresh();
            if (!refreshed?.ok) {
              createToast(
                refreshed?.auth
                  ? i18n.t("sessionExpired")
                  : i18n.t("fetchError"),
                { id: "action-toast", duration: 3500, type: "error" }
              );
              return;
            }
            createToast(i18n.t("fetchSuccess"), {
              id: "action-toast",
              duration: 3000,
              type: "success",
            });
          }
        } catch {
          createToast(
            isGpaView ? i18n.t("gpaRefreshError") : i18n.t("fetchError"),
            { id: "action-toast", duration: 3500, type: "error" }
          );
        } finally {
          gpaRefreshing = false;
          btnRefresh.disabled = false;
        }
      };
    }

    if (btnHide) btnHide.onclick = () => window.widgetAPI.hide();
    if (btnExit) btnExit.onclick = () => window.widgetAPI.quit();

    if (btnPrevWeek) {
      btnPrevWeek.onclick = async () => {
        window.loggerAPI?.debug("[btnPrevWeek] Clicked, disabling button");
        btnPrevWeek.disabled = true;
        try {
          await changeWeek(-1);
        } finally {
          btnPrevWeek.disabled = false;
        }
      };
    }

    if (btnCurrentWeek) {
      btnCurrentWeek.onclick = async () => {
        if (btnCurrentWeek.disabled || isChangingWeek) return;
        btnCurrentWeek.disabled = true;
        try {
          currentWeek = startOfWeek(vietnamNow());
          await render(window.dateAPI.weekKey(currentWeek));
        } finally {
          const isNowCurrent =
            window.dateAPI.weekKey(currentWeek) ===
            window.dateAPI.weekKey(vietnamNow());
          btnCurrentWeek.disabled = isNowCurrent;
        }
      };
    }

    if (btnNextWeek) {
      btnNextWeek.onclick = async () => {
        window.loggerAPI?.debug("[btnNextWeek] Clicked, disabling button");
        btnNextWeek.disabled = true;
        try {
          await changeWeek(1);
        } finally {
          btnNextWeek.disabled = false;
        }
      };
    }

    if (state !== "ok") {
      if (btnRefresh) btnRefresh.style.display = "none";
    }

    if (window.lucide) window.lucide.createIcons();
  } catch (e) {
    window.loggerAPI?.error(`[render] Exception: ${e?.message ?? e}`);
    el.innerHTML = `<div class="empty">${i18n.t("renderError")} ${escapeHtml(e?.message ?? e)}</div>`;
  } finally {
    const overlay = document.getElementById("loading-overlay");
    if (overlay) {
      overlay.style.opacity = "0";
      overlay.style.display = "none";
      overlay.style.pointerEvents = "none";
    }
    safeResize();
  }
}

let isChangingWeek = false;

async function changeWeek(offset) {
  if (isChangingWeek) {
    window.loggerAPI?.debug(
      "[changeWeek] Already changing, ignoring spam click"
    );
    return;
  }

  isChangingWeek = true;
  const actionToastId = "action-toast";

  try {
    const calendarEl = document.getElementById("cal");
    if (calendarEl) {
      calendarEl.outerHTML = createSkeletonHTML();
    }

    createToast(i18n.t("fetchingWeek"), {
      id: actionToastId,
      duration: 0,
      type: "info",
    });
    const payload = await window.widgetAPI.fetchWeek(
      offset,
      currentWeek.toISOString()
    );

    if (!payload || !payload.weekStart) {
      const targetWeek = new Date(currentWeek);
      targetWeek.setDate(targetWeek.getDate() + offset * 7);
      const cacheKey = window.dateAPI.weekKey(targetWeek);
      const cachedData = await window.scheduleAPI?.load?.(cacheKey);

      if (cachedData && cachedData.weekStart) {
        currentWeek = new Date(cachedData.weekStart);
        await render(window.dateAPI.weekKey(currentWeek));
        if (!isOnline) {
          createToast(i18n.t("offlineMode"), {
            id: actionToastId,
            duration: 3500,
            type: "warning",
          });
        } else {
          createToast(i18n.t("loadFailed"), {
            id: actionToastId,
            duration: 3500,
            type: "error",
          });
        }
      } else {
        createToast(i18n.t("noDataForWeek"), {
          id: actionToastId,
          duration: 3500,
          type: "error",
        });
      }
      return;
    }

    currentWeek = new Date(payload.weekStart);
    await render(window.dateAPI.weekKey(currentWeek));
    createToast(i18n.t("fetchSuccess"), {
      id: actionToastId,
      duration: 3000,
      type: "success",
    });
  } catch (err) {
    window.loggerAPI?.error(`[changeWeek] ERROR: ${err?.message}`, err);

    if (
      err?.message?.includes("Cookie expired") ||
      err?.message?.includes("Session") ||
      err?.message?.includes("No cookies")
    ) {
      createToast(i18n.t("sessionExpired"), {
        id: actionToastId,
        type: "error",
        clickable: true,
        duration: 0,
        onClick: () => window.widgetAPI.login(),
      });
      return;
    }

    try {
      const targetWeek = new Date(currentWeek);
      targetWeek.setDate(targetWeek.getDate() + offset * 7);
      const cacheKey = window.dateAPI.weekKey(targetWeek);
      const cachedData = await window.scheduleAPI?.load?.(cacheKey);

      if (cachedData && cachedData.weekStart) {
        currentWeek = new Date(cachedData.weekStart);
        await render(window.dateAPI.weekKey(currentWeek));
        if (!isOnline) {
          createToast(i18n.t("offlineMode"), {
            id: actionToastId,
            duration: 3500,
            type: "warning",
          });
        } else {
          createToast(i18n.t("loadFailed"), {
            id: actionToastId,
            duration: 3500,
            type: "error",
          });
        }
      } else {
        createToast(i18n.t("fetchError") + ": " + (err?.message || "Unknown"), {
          id: actionToastId,
          duration: 4000,
          type: "error",
        });
      }
    } catch {
      createToast(i18n.t("fetchError") + ": " + (err?.message || "Unknown"), {
        id: actionToastId,
        duration: 4000,
        type: "error",
      });
    }
  } finally {
    isChangingWeek = false;
  }
}

let isAppInitialized = false;

async function initApp() {
  if (isAppInitialized) return;
  isAppInitialized = true;
  window.loggerAPI?.debug("initApp triggered");
  try {
    appVersionValue = await window.appAPI?.getVersion?.();
  } catch {
    appVersionValue = "";
  }

  registerIpcListeners();
  await render(window.dateAPI.weekKey(currentWeek));
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}

function enableDropdownKeyboard(root, signal) {
  const wraps = [
    ...root.querySelectorAll(".gpa-target-dropdown"),
    ...root.querySelectorAll("#gpa-target-wrap"),
  ];
  for (const wrap of wraps) {
    const trigger = wrap.querySelector("button");
    const options = [
      ...wrap.querySelectorAll(".gpa-target-item, li[data-val]"),
    ];
    if (!trigger || !options.length) continue;
    const menu = options[0].parentElement;
    menu.setAttribute("role", "listbox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    for (const option of options) {
      option.setAttribute("role", "option");
      option.tabIndex = -1;
      option.setAttribute(
        "aria-selected",
        String(
          option.classList.contains("active") ||
            option.classList.contains("selected")
        )
      );
    }
    const close = () => {
      wrap.classList.remove("open");
      trigger.setAttribute("aria-expanded", "false");
    };
    trigger.addEventListener(
      "click",
      () =>
        queueMicrotask(() => {
          if (!signal.aborted)
            trigger.setAttribute(
              "aria-expanded",
              String(wrap.classList.contains("open"))
            );
        }),
      { signal }
    );
    trigger.addEventListener(
      "keydown",
      (event) => {
        if (
          !["ArrowDown", "ArrowUp", "Enter", " ", "Escape"].includes(event.key)
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") {
          close();
          return;
        }
        wrap.classList.add("open");
        trigger.setAttribute("aria-expanded", "true");
        options[event.key === "ArrowUp" ? options.length - 1 : 0].focus();
      },
      { signal }
    );
    for (const [index, option] of options.entries())
      option.addEventListener(
        "keydown",
        (event) => {
          let next = index;
          if (event.key === "ArrowDown") next = (index + 1) % options.length;
          else if (event.key === "ArrowUp")
            next = (index + options.length - 1) % options.length;
          else if (event.key === "Home") next = 0;
          else if (event.key === "End") next = options.length - 1;
          else if (event.key === "Escape") {
            event.preventDefault();
            close();
            trigger.focus();
            return;
          } else if (["Enter", " "].includes(event.key)) {
            event.preventDefault();
            option.click();
            close();
            if (trigger.isConnected) trigger.focus();
            return;
          } else return;
          event.preventDefault();
          options[next].focus();
        },
        { signal }
      );
    wrap.addEventListener(
      "focusout",
      (event) => {
        if (!wrap.contains(event.relatedTarget)) close();
      },
      { signal }
    );
  }
}

window.appAPI?.setLanguage?.(i18n.getLang());
document.documentElement.lang = i18n.getLang();
