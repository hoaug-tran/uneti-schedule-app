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
  const icon = el("i");
  icon.setAttribute("data-lucide", name);
  button.append(icon);
  return button;
};
function mount() {
  if (!window.aiAPI || document.getElementById("ai-chat")) return;
  const panel = el("section", "ai-chat");
  panel.id = "ai-chat";
  panel.hidden = true;
  bind(panel, "aiTitle", "aria-label");
  const header = el("header", "ai-head"),
    title = el("div", "ai-heading");
  const back = iconButton("arrow-left", copy("aiBack")),
    connection = el("button", "ai-connection", copy("aiServer"));
  connection.type = "button";
  bind(connection, "aiConnectionSettings", "title");
  title.append(back, el("strong", "", copy("aiHeading")), connection);
  const actions = el("div", "ai-actions"),
    fresh = iconButton("square-pen", copy("aiNewChat")),
    gear = iconButton("settings-2", copy("aiSettings"));
  actions.append(fresh, gear);
  header.append(title, actions);
  const messages = el("div", "ai-messages");
  messages.setAttribute("role", "log");
  messages.setAttribute("aria-live", "polite");
  messages.tabIndex = 0;
  const welcome = el("div", "ai-welcome"),
    welcomeIcon = el("i");
  welcomeIcon.setAttribute("data-lucide", "message-circle");
  welcome.append(welcomeIcon, el("h2", "", copy("aiWelcome")));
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
    ["openai", "OpenAI compatible / 9router"],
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
  endpoint.type = "url";
  endpoint.placeholder = "https://api.example.com/v1";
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
  custom.append(
    field(copy("aiProvider"), provider),
    field(copy("aiBaseUrl"), endpoint),
    field(copy("aiModel"), model),
    field(copy("aiApiKey"), apiKey),
    modelList
  );
  const clearKey = el("button", "ai-text-button", copy("aiDeleteKey"));
  clearKey.type = "button";
  clearKey.hidden = true;
  custom.append(clearKey);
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
  const consentField = el("label", "ai-field ai-checkbox-field");
  consentField.style.display = "flex";
  consentField.style.alignItems = "center";
  consentField.style.gap = "8px";
  consentField.style.cursor = "pointer";
  consentField.style.margin = "8px 0";
  const consentText = el("span", "", copy("aiConsentLabel"));
  consentField.append(consentBox, consentText);
  const serverInfo = el("p", "ai-setting-note", copy("aiServerInfo"));
  const controls = el("div", "ai-setting-actions"),
    test = el("button", "", copy("aiTest")),
    save = el("button", "ai-primary", copy("aiSave"));
  test.type = "button";
  controls.append(test, save);
  const configStatus = el("p", "ai-setting-status");
  configStatus.setAttribute("role", "status");
  const privacy = el("details", "ai-privacy"),
    summary = el("summary", "", copy("aiPrivacyTitle")),
    catalog = el("div", "ai-catalog");
  privacy.append(summary, el("p", "", copy("aiPrivacy")), catalog);
  settings.append(
    field(copy("aiConnection"), mode),
    consentField,
    serverInfo,
    custom,
    controls,
    configStatus,
    privacy
  );
  panel.append(header, settings, messages, form, notice);
  document.body.append(panel);
  let opened = false,
    busy = false,
    epoch = 0,
    activeReply = null,
    draftClearKey = false,
    savedSettings = null,
    lastQuestion = "",
    statusEpoch = 0;
  const icons = () => window.lucide?.createIcons();
  const scroll = (force = false) => {
    if (
      force ||
      messages.scrollHeight - messages.scrollTop - messages.clientHeight <
        AI_LIMITS.AUTOSCROLL_MARGIN
    )
      messages.scrollTop = messages.scrollHeight;
  };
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
  };
  const showChat = () => {
    settings.hidden = true;
    messages.hidden = false;
    form.hidden = false;
    notice.hidden = messages.contains(welcome) ? false : true;
  };
  const close = () => {
    opened = false;
    panel.hidden = true;
    layout();
    document.getElementById("btn-ai")?.focus();
  };
  async function open() {
    opened = true;
    panel.hidden = false;
    showChat();
    layout();
    icons();
    input.focus();
    if (!savedSettings) await loadSettings();
  }
  const reset = async () => {
    epoch++;
    activeReply = null;
    messages.replaceChildren(welcome);
    input.value = "";
    input.style.height = "";
    setBusy(false);
    await window.aiAPI.clear();
    showChat();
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
    reply.replaceChildren();
    if (pending) {
      facts(reply, result);
      reply.append(el("span", "ai-thinking", copy("aiReplying")));
      scroll();
      return;
    }
    if (result.intent !== "policy" && !result.model && !result.verified)
      facts(reply, result);
    if (
      result.verified ||
      result.model ||
      result.intent === "policy" ||
      !result.facts?.length
    )
      reply.append(el("p", "ai-answer", result.text));
    const details = el("details", "ai-details"),
      detailTitle = el(
        "summary",
        "",
        result.sources?.length ? t("aiSources") : t("aiDetails")
      );
    if (result.facts?.length || result.sources?.length) {
      details.append(detailTitle);
      if (result.intent !== "policy" && !result.verified)
        facts(details, result, true);
      for (const source of result.sources || [])
        details.append(
          sourceLink(source),
          el(
            "small",
            "",
            t("aiSourcePage", { page: source.page, scope: source.scope })
          )
        );
      if (result.updatedAt)
        details.append(
          el(
            "small",
            "",
            t("aiUpdated", {
              time: new Date(result.updatedAt).toLocaleString(i18n.getLang(), {
                timeZone: "Asia/Ho_Chi_Minh",
              }),
            })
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
        input.value = result.question || lastQuestion;
        form.requestSubmit();
      });
      reply.append(retry);
    }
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
      indicator = el("span", "ai-thinking");
      indicator.setAttribute("role", "status");
      activeReply.append(indicator);
    }
    if (phaseLabels[phase]) indicator.textContent = t(phaseLabels[phase]);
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
        draftNode.textContent += text;
      indicator.textContent = t(phaseLabels.generating);
    }
    scroll();
  });
  function applyMode() {
    custom.hidden = mode.value !== "custom";
    serverInfo.hidden = mode.value === "custom";
    endpoint.required = model.required = mode.value === "custom";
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
      connection.textContent =
        mode.value === "server" ? t("aiServer") : t("aiCustom");
      connection.dataset.state = "idle";
      notice.textContent = t(
        mode.value === "server" ? "aiServerNotice" : "aiCustomNotice"
      );
      applyMode();
    } catch (error) {
      configStatus.textContent = error.message;
      connection.dataset.state = "error";
    }
  }
  function openSettings() {
    settings.hidden = false;
    messages.hidden = form.hidden = notice.hidden = true;
    configStatus.textContent = "";
    mode.focus();
  }
  mode.addEventListener("change", () => {
    statusEpoch++;
    applyMode();
    configStatus.textContent = "";
  });
  for (const control of [endpoint, model, apiKey, provider])
    control.addEventListener("input", () => {
      statusEpoch++;
      configStatus.textContent = "";
    });
  clearKey.addEventListener("click", () => {
    draftClearKey = true;
    apiKey.value = "";
    apiKey.placeholder = t("aiKeyPendingRemoval");
    clearKey.hidden = true;
  });
  test.addEventListener("click", async () => {
    const ticket = ++statusEpoch;
    test.disabled = true;
    configStatus.textContent = t("aiTesting");
    try {
      const response = await window.aiAPI.health(draft());
      if (ticket !== statusEpoch) return;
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
      configStatus.textContent =
        response.data.listed === false
          ? t("aiUnlistedModel")
          : t("aiConnected");
      connection.dataset.state = "ready";
    } catch (error) {
      if (ticket === statusEpoch) {
        configStatus.textContent = error.message;
        connection.dataset.state = "error";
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
      input.focus();
    } catch (error) {
      configStatus.textContent = error.message;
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
  stop.addEventListener("click", async () => {
    epoch++;
    if (activeReply) {
      activeReply.querySelector(".ai-thinking")?.remove();
      activeReply.querySelector(".ai-draft")?.remove();
      activeReply.append(el("small", "ai-stale", copy("aiStopped")));
    }
    activeReply = null;
    await window.aiAPI.clear();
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
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      if (!settings.hidden) showChat();
      else close();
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
    reply.append(el("span", "ai-thinking", copy("aiSending")));
    input.value = "";
    input.style.height = "";
    setBusy(true);
    scroll(true);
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
      render(reply, response.data);
      connection.dataset.state = response.data.model ? "ready" : "idle";
    } catch (error) {
      if (ticket !== epoch) return;
      reply.querySelector(".ai-thinking")?.remove();
      reply.querySelector(".ai-draft")?.remove();
      reply.append(el("p", "ai-error", error.message));
      const retry = el("button", "ai-text-button", copy("aiRetry"));
      retry.type = "button";
      retry.addEventListener("click", () => {
        input.value = message;
        form.requestSubmit();
      });
      reply.append(retry);
      connection.dataset.state = "error";
    } finally {
      if (ticket === epoch) {
        activeReply = null;
        setBusy(false);
        input.focus();
        scroll();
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
    connection.textContent = t(
      mode.value === "server" ? "aiServer" : "aiCustom"
    );
    apiKey.placeholder = t(
      draftClearKey
        ? "aiKeyPendingRemoval"
        : savedSettings?.hasApiKey
          ? "aiSavedKey"
          : "aiOptional"
    );
    notice.textContent = t(
      mode.value === "server" ? "aiServerNotice" : "aiCustomNotice"
    );
    configStatus.textContent = "";
  });
  setBusy(false);
  icons();
}
if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", mount, { once: true });
else mount();
