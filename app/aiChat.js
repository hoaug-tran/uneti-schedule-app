import { AI_LIMITS, AI_PHASES } from "./constants.js";
import { i18nInstance as i18n } from "./utils/i18n.js";

const t = (key, params) => i18n.t(key, params);
const copy = (key) => ({ key });
const bindings = new WeakMap();

function bind(node, key, attribute) {
  const target = attribute
    ? node
    : node.appendChild(document.createTextNode(""));
  const update = () =>
    attribute
      ? node.setAttribute(attribute, t(key))
      : (target.nodeValue = t(key));
  const updates = bindings.get(node) || [];
  updates.push(() => {
    if (attribute || target.parentNode === node) update();
  });
  bindings.set(node, updates);
  node.dataset.aiLocalized = "";
  update();
}

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (className === "ai-thinking") node.setAttribute("role", "status");
  if (text?.key) bind(node, text.key);
  else if (text != null) node.textContent = text;
  return node;
};

const iconEl = (name) => {
  const icon = el("i");
  icon.setAttribute("data-lucide", name);
  return icon;
};

const iconButton = (name, label) => {
  const button = el("button", "ai-icon-button");
  button.type = "button";
  if (label?.key) {
    bind(button, label.key, "title");
    bind(button, label.key, "aria-label");
  } else {
    button.title = label;
    button.setAttribute("aria-label", label);
  }
  button.append(iconEl(name));
  return button;
};

function createThinkingNode(labelKey) {
  const wrap = el("span", "ai-thinking");
  wrap.setAttribute("role", "status");
  const dots = el("span", "ai-dots");
  dots.append(el("span"), el("span"), el("span"));
  const text = el("span", "ai-thinking-label", labelKey ? copy(labelKey) : "");
  wrap.append(dots, text);
  return wrap;
}

function normalizeMathSymbols(text) {
  return String(text || "").replace(/>=/g, "\u2265").replace(/<=/g, "\u2264");
}

function appendInlineMarkdown(parent, text) {
  const tokenRe = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*[^*\s\n][^*\n]*?[^*\s\n]\*|\*[^*\s\n]\*)/g;
  let lastIndex = 0;
  let match;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.append(
        document.createTextNode(
          normalizeMathSymbols(text.slice(lastIndex, match.index))
        )
      );
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      const strong = document.createElement("strong");
      strong.textContent = normalizeMathSymbols(token.slice(2, -2));
      parent.append(strong);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      const code = document.createElement("code");
      code.className = "ai-md-code";
      code.textContent = token.slice(1, -1);
      parent.append(code);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      const em = document.createElement("em");
      em.textContent = normalizeMathSymbols(token.slice(1, -1));
      parent.append(em);
    } else {
      parent.append(document.createTextNode(normalizeMathSymbols(token)));
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parent.append(
      document.createTextNode(normalizeMathSymbols(text.slice(lastIndex)))
    );
  }
}

function renderFormattedAnswer(rawText) {
  const container = el("div", "ai-answer");
  const lines = String(rawText || "").replace(/\r\n/g, "\n").split("\n");
  let listEl = null;
  let listType = null;
  let paraLines = [];

  const flushPara = () => {
    if (!paraLines.length) return;
    const p = el("p", "ai-md-p");
    paraLines.forEach((line, idx) => {
      if (idx > 0) p.append(document.createElement("br"));
      appendInlineMarkdown(p, line);
    });
    container.append(p);
    paraLines = [];
  };

  const flushList = () => {
    if (!listEl) return;
    container.append(listEl);
    listEl = null;
    listType = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushPara();
      flushList();
      continue;
    }
    const headingMatch = /^#{1,4}\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      flushPara();
      flushList();
      const h = el("p", "ai-md-heading");
      appendInlineMarkdown(h, headingMatch[1]);
      container.append(h);
      continue;
    }
    const ulMatch = /^[-*]\s+(.+)$/.exec(trimmed);
    if (ulMatch) {
      flushPara();
      if (listType !== "ul") {
        flushList();
        listEl = el("ul", "ai-md-list");
        listType = "ul";
      }
      const li = document.createElement("li");
      appendInlineMarkdown(li, ulMatch[1]);
      listEl.append(li);
      continue;
    }
    const olMatch = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (olMatch) {
      flushPara();
      if (listType !== "ol") {
        flushList();
        listEl = el("ol", "ai-md-list");
        listType = "ol";
      }
      const li = document.createElement("li");
      appendInlineMarkdown(li, olMatch[1]);
      listEl.append(li);
      continue;
    }
    flushList();
    paraLines.push(rawLine);
  }
  flushPara();
  flushList();
  return container;
}

function formatShortTime(ts) {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleString(i18n.getLang(), {
      timeZone: "Asia/Ho_Chi_Minh",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function mount() {
  if (!window.aiAPI || document.getElementById("ai-chat")) return;

  const panel = el("section", "ai-chat");
  panel.id = "ai-chat";
  panel.hidden = true;
  bind(panel, "aiTitle", "aria-label");

  const header = el("header", "ai-head"),
    title = el("div", "ai-heading");
  const back = iconButton("arrow-left", copy("aiBack"));
  const connection = el("button", "ai-connection");
  connection.type = "button";
  connection.dataset.state = "idle";
  const connectionDot = el("span", "ai-connection-dot");
  connectionDot.setAttribute("aria-hidden", "true");
  const connectionLabel = el("span", "", copy("aiServer"));
  const connectionStatus = el("span", "ai-connection-status");
  connection.append(connectionDot, connectionLabel, connectionStatus);
  title.append(back, el("strong", "", copy("aiHeading")), connection);

  const actions = el("div", "ai-actions"),
    historyToggle = iconButton("history", copy("aiHistory")),
    fresh = iconButton("square-pen", copy("aiNewChat")),
    gear = iconButton("settings-2", copy("aiSettings"));
  actions.append(historyToggle, fresh, gear);
  header.append(title, actions);

  const body = el("div", "ai-body");
  const historyDrawer = el("aside", "ai-history-drawer");
  historyDrawer.hidden = true;
  const historyHead = el("div", "ai-history-head");
  const clearAllBtn = el("button", "ai-text-button", copy("aiClearAllHistory"));
  clearAllBtn.type = "button";
  historyHead.append(el("strong", "", copy("aiHistory")), clearAllBtn);
  const historyList = el("div", "ai-history-list");
  const historyFoot = el("div", "ai-history-foot");
  const historyFootLabel = el("span", "", copy("aiHistoryLocal"));
  historyFoot.append(iconEl("shield-check"), historyFootLabel);
  historyDrawer.append(historyHead, historyList, historyFoot);

  const mainCol = el("div", "ai-main");
  const messages = el("div", "ai-messages");
  messages.setAttribute("role", "log");
  messages.setAttribute("aria-live", "polite");
  messages.tabIndex = 0;

  const welcome = el("div", "ai-welcome");
  welcome.append(iconEl("message-circle"), el("h2", "", copy("aiWelcome")));
  const prompts = el("div", "ai-prompts");

  const form = el("form", "ai-compose"),
    input = el("textarea");
  input.rows = 1;
  input.maxLength = AI_LIMITS.QUESTION_CHARS;
  bind(input, "aiPlaceholder", "placeholder");
  bind(input, "aiQuestionLabel", "aria-label");

  const send = iconButton("arrow-up", copy("aiSend")),
    stop = iconButton("square", copy("aiStop"));
  send.type = "submit";
  send.classList.add("ai-send");
  stop.hidden = true;
  form.append(input, send, stop);

  for (const [label, message] of [
    ["aiTomorrow", "aiTomorrowPrompt"],
    ["aiGpa", "aiGpaPrompt"],
    ["aiPlanQuick", "aiPlanQuickPrompt"],
    ["aiPolicy", "aiPolicyPrompt"],
  ]) {
    const button = el("button", "", copy(label));
    button.type = "button";
    button.addEventListener("click", () => {
      input.value = t(message);
      form.requestSubmit();
    });
    prompts.append(button);
  }
  welcome.append(prompts);
  messages.append(welcome);

  const notice = el("small", "ai-notice", copy("aiServerNotice"));

  const disclaimer = el("small", "ai-notice", copy("aiDisclaimer"));

  const settings = el("form", "ai-settings");
  settings.hidden = true;
  const mode = el("select"),
    provider = el("select"),
    endpoint = el("input"),
    model = el("input"),
    apiKey = el("input");
  for (const [value, label] of [
    ["server", copy("aiDefaultServer")],
    ["custom", copy("aiCustom")],
  ]) {
    const option = el("option", "", label);
    option.value = value;
    mode.append(option);
  }
  for (const [value, label] of [
    ["openai", "OpenAI compatible / 9router / Gemini"],
    ["ollama", "Ollama"],
  ]) {
    const option = el("option", "", label);
    option.value = value;
    provider.append(option);
  }

  const field = (label, control) => {
    const node = el("label", "ai-field", label);
    node.append(control);
    return node;
  };

  const modeField = el("div", "ai-field");
  const modeHead = el("div", "ai-field-head");
  const modeLabel = el("span", "", copy("aiConnection"));
  const infoTip = el("span", "ai-info-tip");
  infoTip.tabIndex = 0;
  infoTip.setAttribute("role", "note");
  bind(infoTip, "aiServerNoteToggle", "aria-label");
  const tooltip = el("div", "ai-tooltip");
  tooltip.setAttribute("role", "tooltip");
  tooltip.append(
    el("strong", "", copy("aiServerWarningTitle")),
    el("p", "", copy("aiServerWarningBody"))
  );
  infoTip.append(iconEl("alert-circle"), tooltip);
  modeHead.append(modeLabel, infoTip);
  modeField.append(modeHead, mode);

  endpoint.type = "url";
  endpoint.placeholder = "https://api.openai.com/v1";
  endpoint.maxLength = AI_LIMITS.ENDPOINT_CHARS;
  bind(model, "aiModelPlaceholder", "placeholder");
  model.maxLength = AI_LIMITS.MODEL_CHARS;
  model.setAttribute("list", "ai-model-list");
  const modelList = el("datalist");
  modelList.id = "ai-model-list";
  apiKey.type = "password";
  apiKey.autocomplete = "off";
  apiKey.placeholder = t("aiOptional");
  apiKey.maxLength = AI_LIMITS.API_KEY_CHARS;

  const custom = el("div", "ai-custom");
  const customGrid = el("div", "ai-custom-grid");
  const clearKey = el("button", "ai-text-button", copy("aiDeleteKey"));
  clearKey.type = "button";
  clearKey.hidden = true;
  const apiKeyField = el("div", "ai-field");
  const apiKeyHead = el("div", "ai-field-head ai-field-head-split");
  apiKeyHead.append(el("span", "", copy("aiApiKey")), clearKey);
  apiKeyField.append(apiKeyHead, apiKey);
  customGrid.append(
    field(copy("aiProvider"), provider),
    field(copy("aiBaseUrl"), endpoint),
    field(copy("aiModel"), model),
    apiKeyField
  );
  custom.append(customGrid, modelList);

  const consentBox = el("input");
  consentBox.type = "checkbox";
  consentBox.checked =
    localStorage.getItem("uneti_ai_share_consent") !== "false";
  consentBox.addEventListener("change", () => {
    localStorage.setItem(
      "uneti_ai_share_consent",
      consentBox.checked ? "true" : "false"
    );
  });
  const consentCard = el("label", "ai-toggle-card");
  const consentCopy = el("div", "ai-toggle-copy");
  consentCopy.append(
    el("span", "ai-toggle-title", copy("aiConsentLabel")),
    el("span", "ai-toggle-sub", copy("aiConsentSub"))
  );
  const switchWrap = el("span", "ai-switch");
  const switchTrack = el("span", "ai-switch-track");
  switchWrap.append(consentBox, switchTrack);
  consentCard.append(consentCopy, switchWrap);

  const controlsRow = el("div", "ai-setting-footer");
  const configStatus = el("div", "ai-setting-status");
  configStatus.setAttribute("role", "status");
  const controls = el("div", "ai-setting-actions"),
    test = el("button", "", copy("aiTest")),
    save = el("button", "ai-primary", copy("aiSave"));
  test.type = "button";
  controls.append(test, save);
  controlsRow.append(configStatus, controls);

  const setConfigStatus = (text, tone = "", spinning = false) => {
    configStatus.replaceChildren();
    if (tone) configStatus.dataset.tone = tone;
    else delete configStatus.dataset.tone;
    if (!text) return;
    if (spinning) {
      const spin = el("span", "ai-spinner");
      spin.setAttribute("aria-hidden", "true");
      configStatus.append(spin);
    }
    configStatus.append(el("span", "ai-setting-status-text", text));
  };

  const privacy = el("details", "ai-privacy"),
    summary = el("summary", "", copy("aiPrivacyTitle")),
    catalog = el("div", "ai-catalog");
  privacy.append(summary, el("p", "", copy("aiPrivacy")), catalog);

  const settingsInner = el("div", "ai-settings-inner");
  settingsInner.append(
    modeField,
    consentCard,
    custom,
    controlsRow,
    privacy
  );
  settings.append(settingsInner);

  mainCol.append(settings, messages, disclaimer, form, notice);
  body.append(historyDrawer, mainCol);
  panel.append(header, body);
  document.body.append(panel);

  let opened = false,
    busy = false,
    epoch = 0,
    activeReply = null,
    activeThreadId = null,
    draftClearKey = false,
    savedSettings = null,
    lastQuestion = "",
    pingEpoch = 0,
    testEpoch = 0,
    clearArmed = false,
    clearArmTimer = null,
    liveConnection = { state: "idle", detail: "" },
    draftConnection = null,
    pingTimer = null,
    thinkCycleTimer = null;

  const THINK_CYCLE_KEYS = ["aiThinkStep1", "aiThinkStep2", "aiThinkStep3"];
  let thinkStepIndex = 0;

  function stopThinkCycle() {
    if (thinkCycleTimer) {
      clearInterval(thinkCycleTimer);
      thinkCycleTimer = null;
    }
  }

  function startThinkCycle() {
    stopThinkCycle();
    thinkStepIndex = 0;
    thinkCycleTimer = setInterval(() => {
      if (!busy || !activeReply) {
        stopThinkCycle();
        return;
      }
      if (activeReply.querySelector(".ai-draft")) {
        stopThinkCycle();
        return;
      }
      const labelNode = activeReply.querySelector(".ai-thinking-label");
      if (labelNode) {
        thinkStepIndex = (thinkStepIndex + 1) % THINK_CYCLE_KEYS.length;
        labelNode.textContent = t(THINK_CYCLE_KEYS[thinkStepIndex]);
      }
    }, 2400);
  }

  const icons = () => window.lucide?.createIcons();
  const scroll = (force = false) => {
    if (
      force ||
      messages.scrollHeight - messages.scrollTop - messages.clientHeight <
        AI_LIMITS.AUTOSCROLL_MARGIN
    )
      messages.scrollTop = messages.scrollHeight;
  };

  const CONNECTION_STATES = {
    ready: ["aiStateReady", "aiStateReadyShort"],
    checking: ["aiStateChecking", "aiStateCheckingShort"],
    degraded: ["aiStateDegraded", "aiStateDegradedShort"],
    error: ["aiStateError", "aiStateErrorShort"],
    idle: ["aiStateIdle", "aiStateIdleShort"],
  };

  // A connection being tested in settings is shown until the draft changes.
  function renderConnection() {
    const { state, detail } = draftConnection || liveConnection;
    const known = CONNECTION_STATES[state] ? state : "idle";
    const [longKey, shortKey] = CONNECTION_STATES[known];
    const description = detail ? `${t(longKey)} - ${detail}` : t(longKey);
    const activeMode = draftConnection
      ? mode.value
      : savedSettings?.mode || mode.value;
    connection.dataset.state = known;
    connectionLabel.textContent = t(
      activeMode === "server" ? "aiServer" : "aiCustom"
    );
    connectionStatus.textContent = t(shortKey);
    connection.title = description;
    connection.setAttribute(
      "aria-label",
      `${connectionLabel.textContent}: ${description}`
    );
  }

  function setLiveConnection(state, detail = "") {
    liveConnection = { state, detail };
    renderConnection();
  }

  function setDraftConnection(state, detail = "") {
    draftConnection = state ? { state, detail } : null;
    renderConnection();
  }

  async function runAutoPing() {
    if (!opened || busy || typeof window.aiAPI.ping !== "function") return;
    const ticket = ++pingEpoch;
    if (liveConnection.state !== "ready") setLiveConnection("checking");
    try {
      const response = await window.aiAPI.ping();
      if (ticket !== pingEpoch) return;
      if (!response?.ok) throw new Error(response?.error || "");
      const info = response.data || {};
      const detail =
        info.model && info.latencyMs != null
          ? `${info.model} (${info.latencyMs}ms)`
          : info.model || "";
      setLiveConnection(info.state || "ready", detail);
    } catch (error) {
      if (ticket === pingEpoch) setLiveConnection("error", error.message);
    }
  }

  function startHeartbeat() {
    stopHeartbeat();
    runAutoPing();
    pingTimer = setInterval(() => {
      if (opened && !busy && document.visibilityState !== "hidden") {
        runAutoPing();
      }
    }, 60000);
  }

  function stopHeartbeat() {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  }

  const layout = () => {
    const host = document.querySelector("#content .body");
    if (opened && host && panel.parentElement !== host) host.append(panel);
    const launcher = document.getElementById("btn-ai");
    if (launcher) {
      launcher.classList.toggle("active", opened);
      launcher.setAttribute("aria-expanded", String(opened));
    }
    document.querySelector(".shell")?.classList.toggle("ai-open", opened);
  };
  new MutationObserver(layout).observe(document.getElementById("content"), {
    childList: true,
    subtree: true,
  });

  const setBusy = (value) => {
    busy = value;
    send.hidden = value;
    stop.hidden = !value;
    send.disabled = value || !input.value.trim();
    if (value) startThinkCycle();
    else stopThinkCycle();
  };

  const showChat = () => {
    settings.hidden = true;
    messages.hidden = false;
    form.hidden = disclaimer.hidden = false;
    notice.hidden = messages.contains(welcome) ? false : true;
    testEpoch++;
    setDraftConnection(null);
  };

  const close = () => {
    opened = false;
    panel.hidden = true;
    stopHeartbeat();
    layout();
    document.getElementById("btn-ai")?.focus();
  };

  async function refreshHistoryList() {
    if (typeof window.aiAPI.listThreads !== "function") return;
    const ticket = epoch;
    try {
      const res = await window.aiAPI.listThreads();
      if (ticket !== epoch || !res?.ok) return;
      const list = Array.isArray(res.data) ? res.data : [];
      historyList.replaceChildren();
      clearAllBtn.hidden = !list.length;
      if (!list.length) {
        historyList.append(el("p", "ai-history-empty", copy("aiHistoryEmpty")));
        return;
      }
      for (const item of list) {
        const row = el("div", "ai-history-item");
        if (item.id === activeThreadId) row.classList.add("active");
        row.tabIndex = 0;
        const meta = el("div", "ai-history-meta");
        meta.append(
          el("span", "ai-history-title", item.title),
          el(
            "span",
            "ai-history-sub",
            `${formatShortTime(item.updatedAt)} - ${t("aiMsgCount", { count: item.messageCount })}`
          )
        );
        const del = el("button", "ai-history-del");
        del.type = "button";
        del.title = t("aiDeleteThread");
        del.setAttribute("aria-label", t("aiDeleteThread"));
        del.append(iconEl("trash-2"));
        del.addEventListener("click", async (e) => {
          e.stopPropagation();
          await window.aiAPI.deleteThread(item.id);
          if (activeThreadId === item.id) {
            await reset();
          } else {
            await refreshHistoryList();
          }
        });
        row.addEventListener("click", () => selectThread(item.id));
        row.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            selectThread(item.id);
          }
        });
        row.append(meta, del);
        historyList.append(row);
      }
      icons();
    } catch {}
  }

  async function selectThread(threadId) {
    if (busy || typeof window.aiAPI.loadThread !== "function") return;
    const ticket = ++epoch;
    const res = await window.aiAPI.loadThread(threadId);
    if (ticket !== epoch || !res?.ok || !res.data) return;
    const thread = res.data;
    activeThreadId = thread.id;
    activeReply = null;
    messages.replaceChildren();
    for (const m of thread.messages || []) {
      if (m.role === "user") {
        messages.append(el("div", "ai-message ai-user", m.content));
      } else {
        const reply = el("article", "ai-message ai-assistant");
        render(reply, {
          text: m.content,
          intent: m.intent,
          facts: m.facts || [],
          sources: m.sources || [],
          updatedAt: m.updatedAt || null,
          notice: m.notice || null,
          model: Boolean(m.model),
          verified: m.verified !== false,
        });
        messages.append(reply);
      }
    }
    if (!messages.children.length) messages.append(welcome);
    showChat();
    if (window.innerWidth <= 560) {
      historyDrawer.hidden = true;
      historyToggle.classList.remove("active");
    }
    await refreshHistoryList();
    scroll(true);
    icons();
  }

  async function open() {
    opened = true;
    panel.hidden = false;
    showChat();
    layout();
    icons();
    input.focus();
    if (!savedSettings) await loadSettings();
    await refreshHistoryList();
    if (opened) startHeartbeat();
  }

  const reset = async () => {
    epoch++;
    activeReply = null;
    activeThreadId = null;
    messages.replaceChildren(welcome);
    input.value = "";
    input.style.height = "";
    setBusy(false);
    await window.aiAPI.clear();
    showChat();
    await refreshHistoryList();
    icons();
  };

  const sourceLink = (source) => {
    const button = el("button", "ai-source", source.title);
    button.type = "button";
    button.addEventListener("click", () =>
      window.appAPI.openExternal(source.url)
    );
    return button;
  };

  function facts(reply, result, full = false) {
    const rows = result.facts || [];
    if (!rows.length) return;
    const block = el("div", "ai-facts");
    for (const text of full
      ? rows
      : result.intent === "policy"
        ? rows.slice(0, 1)
        : rows.slice(0, 2))
      block.append(el("p", "", text));
    reply.append(block);
  }

  function render(reply, result, pending = false) {
    if (pending) {
      reply.dataset.evidenceReady = "1";
      let indicator = reply.querySelector(".ai-thinking");
      if (!indicator) {
        reply.replaceChildren(createThinkingNode("aiSynthesizing"));
      } else {
        const lbl = indicator.querySelector(".ai-thinking-label");
        if (lbl) lbl.textContent = t("aiSynthesizing");
      }
      scroll();
      return;
    }
    reply.replaceChildren();
    if (result.intent !== "policy" && !result.model && !result.verified)
      facts(reply, result);
    if (result.text) {
      reply.append(renderFormattedAnswer(result.text));
      if (navigator.clipboard) {
        const bar = el("div", "ai-reply-toolbar");
        const copyBtn = el("button", "ai-copy-btn");
        copyBtn.type = "button";
        const copyLabel = el("span", "", copy("aiCopyAnswer"));
        copyBtn.append(iconEl("copy"), copyLabel);
        copyBtn.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(result.text);
            copyLabel.textContent = t("aiCopied");
            setTimeout(() => {
              copyLabel.textContent = t("aiCopyAnswer");
            }, 1500);
          } catch {}
        });
        bar.append(copyBtn);
        reply.append(bar);
      }
    }
    if (result.sources?.length) {
      const details = el("details", "ai-details");
      details.append(el("summary", "", t("aiSources")));
      for (const source of result.sources)
        details.append(
          sourceLink(source),
          el(
            "small",
            "",
            source.page
              ? t("aiSourcePage", { page: source.page, scope: source.scope })
              : source.scope
          )
        );
      reply.append(details);
    }
    if (result.notice) reply.append(el("small", "ai-stale", result.notice));
    if (!result.model && result.warning) {
      const retry = el("button", "ai-text-button", copy("aiRetryModel"));
      retry.type = "button";
      retry.title = result.warning;
      retry.addEventListener("click", () => {
        if (busy) return;
        input.value = result.question || lastQuestion;
        form.requestSubmit();
      });
      reply.append(retry);
    }
    icons();
    scroll();
  }

  window.aiAPI.onEvidence?.(({ requestId, evidence }) => {
    if (requestId === epoch && busy && activeReply)
      render(activeReply, evidence, true);
  });

  const phaseLabels = AI_PHASES;
  window.aiAPI.onProgress?.(({ requestId, phase, text }) => {
    if (requestId !== epoch || !busy || !activeReply) return;
    let indicator = activeReply.querySelector(".ai-thinking");
    if (!indicator) {
      indicator = createThinkingNode();
      activeReply.append(indicator);
    }
    const labelNode = indicator.querySelector(".ai-thinking-label");
    if (phaseLabels[phase] && labelNode)
      labelNode.textContent = t(phaseLabels[phase]);
    if (typeof text === "string" && text) {
      let draftNode = activeReply.querySelector(".ai-draft");
      if (!draftNode) {
        draftNode = el("p", "ai-answer ai-draft");
        draftNode.setAttribute("aria-live", "off");
        activeReply.insertBefore(draftNode, indicator);
      }
      if (
        draftNode.textContent.length + text.length <=
        AI_LIMITS.RESPONSE_CHARS
      )
        draftNode.textContent = normalizeMathSymbols(
          draftNode.textContent + text
        );
      if (labelNode) labelNode.textContent = t(phaseLabels.generating);
    }
    scroll();
  });

  function applyMode() {
    const isCustom = mode.value === "custom";
    custom.hidden = !isCustom;
    endpoint.required = model.required = isCustom;
  }

  const draft = () =>
    mode.value === "server"
      ? { mode: "server" }
      : {
          mode: "custom",
          provider: provider.value,
          endpoint: endpoint.value.trim(),
          model: model.value.trim(),
          ...(apiKey.value ? { apiKey: apiKey.value } : {}),
          clearKey: draftClearKey,
        };

  async function loadSettings() {
    try {
      const response = await window.aiAPI.settings();
      if (!response.ok) throw new Error(response.error);
      savedSettings = response.data;
      mode.value = savedSettings.mode || "server";
      const saved = savedSettings.custom || savedSettings;
      provider.value = saved.provider || "openai";
      endpoint.value = saved.endpoint || "";
      model.value = saved.model || "";
      apiKey.value = "";
      apiKey.placeholder = savedSettings.hasApiKey
        ? t("aiSavedKey")
        : t("aiOptional");
      clearKey.hidden = !savedSettings.hasApiKey;
      draftClearKey = false;
      catalog.replaceChildren();
      for (const source of savedSettings.sources || [])
        catalog.append(sourceLink(source));
      pingEpoch++;
      setLiveConnection("idle");
      historyFootLabel.textContent = t(
        savedSettings.historyProtected
          ? "aiHistoryEncrypted"
          : "aiHistoryLocal"
      );
      notice.textContent = t(
        mode.value === "server" ? "aiServerNotice" : "aiCustomNotice"
      );
      applyMode();
    } catch (error) {
      setConfigStatus(error.message, "error");
      setLiveConnection("error", error.message);
    }
  }

  function openSettings() {
    settings.hidden = false;
    messages.hidden =
      form.hidden =
      disclaimer.hidden =
      notice.hidden =
        true;
    historyDrawer.hidden = true;
    historyToggle.classList.remove("active");
    setConfigStatus("");
    icons();
    mode.focus();
  }

  const discardTest = () => {
    testEpoch++;
    setConfigStatus("");
    setDraftConnection(null);
  };

  mode.addEventListener("change", () => {
    applyMode();
    discardTest();
  });

  for (const control of [endpoint, model, apiKey, provider])
    control.addEventListener("input", discardTest);

  clearKey.addEventListener("click", () => {
    draftClearKey = true;
    apiKey.value = "";
    apiKey.placeholder = t("aiKeyPendingRemoval");
    clearKey.hidden = true;
    discardTest();
  });

  test.addEventListener("click", async () => {
    const ticket = ++testEpoch;
    test.disabled = true;
    setConfigStatus(t("aiTesting"), "warn", true);
    setDraftConnection("checking");
    const startedAt = performance.now();
    try {
      const response = await window.aiAPI.health(draft());
      if (ticket !== testEpoch) return;
      if (!response.ok) throw new Error(response.error);
      modelList.replaceChildren();
      for (const name of (response.data.models || []).slice(
        0,
        AI_LIMITS.MODEL_OPTIONS
      )) {
        const option = el("option");
        option.value = name;
        modelList.append(option);
      }
      const pingMs =
        typeof response.data.latencyMs === "number" &&
        Number.isFinite(response.data.latencyMs)
          ? Math.max(1, Math.round(response.data.latencyMs))
          : Math.max(1, Math.round(performance.now() - startedAt));
      const unlisted = response.data.listed === false;
      setConfigStatus(
        unlisted
          ? t("aiUnlistedModelPing", { ms: pingMs })
          : t("aiConnectedPing", { ms: pingMs }),
        unlisted ? "warn" : "ok"
      );
      const detail = `${response.data.model || ""} (${pingMs}ms)`.trim();
      setDraftConnection(unlisted ? "degraded" : "ready", detail);
    } catch (error) {
      if (ticket === testEpoch) {
        setConfigStatus(error.message, "error");
        setDraftConnection("error", error.message);
      }
    } finally {
      test.disabled = false;
    }
  });

  settings.addEventListener("submit", async (event) => {
    event.preventDefault();
    save.disabled = true;
    try {
      const response = await window.aiAPI.configure(draft());
      if (!response.ok) throw new Error(response.error);
      await reset();
      await loadSettings();
      runAutoPing();
      input.focus();
    } catch (error) {
      setConfigStatus(error.message, "error");
    } finally {
      save.disabled = false;
    }
  });

  document.addEventListener("click", (event) => {
    if (event.target.closest("#btn-ai")) {
      if (opened) close();
      else open();
    } else if (event.target.closest("#btn-gpa") && opened) close();
  });

  back.addEventListener("click", () => {
    if (!settings.hidden) showChat();
    else close();
  });
  gear.addEventListener("click", () =>
    settings.hidden ? openSettings() : showChat()
  );
  connection.addEventListener("click", openSettings);
  fresh.addEventListener("click", reset);

  historyToggle.addEventListener("click", async () => {
    if (!settings.hidden) showChat();
    historyDrawer.hidden = !historyDrawer.hidden;
    historyToggle.classList.toggle("active", !historyDrawer.hidden);
    if (!historyDrawer.hidden) await refreshHistoryList();
  });

  clearAllBtn.addEventListener("click", async () => {
    if (typeof window.aiAPI.clearThreads !== "function") return;
    if (!clearArmed) {
      clearArmed = true;
      clearAllBtn.textContent = t("aiConfirmClearAll");
      clearTimeout(clearArmTimer);
      clearArmTimer = setTimeout(() => {
        clearArmed = false;
        clearAllBtn.textContent = t("aiClearAllHistory");
      }, 4000);
      return;
    }
    clearArmed = false;
    clearTimeout(clearArmTimer);
    clearAllBtn.textContent = t("aiClearAllHistory");
    await window.aiAPI.clearThreads();
    await reset();
  });

  stop.addEventListener("click", async () => {
    epoch++;
    if (activeReply) {
      activeReply.querySelector(".ai-thinking")?.remove();
      activeReply.querySelector(".ai-draft")?.remove();
      activeReply.append(el("small", "ai-stale", copy("aiStopped")));
    }
    activeReply = null;
    if (typeof window.aiAPI.abort === "function") {
      await window.aiAPI.abort();
    } else {
      await window.aiAPI.clear();
    }
    setBusy(false);
    input.focus();
  });

  for (const subscribe of [
    window.widgetAPI?.onLogin,
    window.widgetAPI?.onLoginRequired,
    window.statusAPI?.onToastStaleLogout,
  ])
    subscribe?.(() => {
      reset();
    });

  input.addEventListener("input", () => {
    send.disabled = !input.value.trim();
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, AI_LIMITS.INPUT_HEIGHT)}px`;
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (opened) {
      event.preventDefault();
      if (!settings.hidden) showChat();
      else if (!historyDrawer.hidden) {
        historyDrawer.hidden = true;
        historyToggle.classList.remove("active");
      } else close();
    } else {
      window.widgetAPI?.hide?.();
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || busy) return;
    const ticket = ++epoch;
    lastQuestion = message;
    welcome.remove();
    notice.hidden = true;
    messages.append(el("div", "ai-message ai-user", message));
    const reply = el("article", "ai-message ai-assistant");
    activeReply = reply;
    messages.append(reply);
    reply.append(createThinkingNode("aiSending"));
    input.value = "";
    input.style.height = "";
    setBusy(true);
    scroll(true);
    let failed = false;
    try {
      const shareConsent =
        localStorage.getItem("uneti_ai_share_consent") !== "false";
      const response = await window.aiAPI.ask({
        message,
        shareData: shareConsent,
        requestId: ticket,
        view: document.querySelector(".gpa-panel") ? "academic" : "schedule",
      });
      if (ticket !== epoch) return;
      if (!response.ok) throw new Error(response.error);
      if (response.data.threadId) activeThreadId = response.data.threadId;
      render(reply, response.data);
      if (response.data.model) {
        pingEpoch++;
        setLiveConnection(
          "ready",
          liveConnection.state === "ready"
            ? liveConnection.detail
            : response.data.model
        );
      } else if (response.data.warning) {
        pingEpoch++;
        setLiveConnection("degraded", response.data.warning);
      }
      await refreshHistoryList();
    } catch (error) {
      if (ticket !== epoch) return;
      reply.querySelector(".ai-thinking")?.remove();
      reply.querySelector(".ai-draft")?.remove();
      reply.append(el("p", "ai-error", error.message));
      const retry = el("button", "ai-text-button", copy("aiRetry"));
      retry.type = "button";
      retry.addEventListener("click", () => {
        if (busy) return;
        input.value = message;
        form.requestSubmit();
      });
      reply.append(retry);
      failed = true;
    } finally {
      if (ticket === epoch) {
        activeReply = null;
        setBusy(false);
        input.focus();
        scroll();
        if (failed) runAutoPing();
      }
      while (messages.children.length > AI_LIMITS.VISIBLE_MESSAGES)
        messages.firstElementChild.remove();
    }
  });

  window.addEventListener("languagechange", () => {
    for (const node of [
      panel,
      welcome,
      ...panel.querySelectorAll("[data-ai-localized]"),
      ...welcome.querySelectorAll("[data-ai-localized]"),
    ]) {
      for (const update of bindings.get(node) || []) update();
    }
    const activeMode = savedSettings?.mode || mode.value;
    renderConnection();
    apiKey.placeholder = t(
      draftClearKey
        ? "aiKeyPendingRemoval"
        : savedSettings?.hasApiKey
          ? "aiSavedKey"
          : "aiOptional"
    );
    notice.textContent = t(
      activeMode === "server" ? "aiServerNotice" : "aiCustomNotice"
    );
    historyFootLabel.textContent = t(
      savedSettings?.historyProtected ? "aiHistoryEncrypted" : "aiHistoryLocal"
    );
    setConfigStatus("");
    refreshHistoryList();
  });

  setBusy(false);
  icons();
}

if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", mount, { once: true });
else mount();
