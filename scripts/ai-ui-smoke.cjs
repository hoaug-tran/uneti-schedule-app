const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
app.setPath("userData", path.join(root, "tmp/ai/ui-profile"));
let win;
const watchdog = setTimeout(() => {
  console.error("UI smoke timed out");
  app.exit(1);
}, 45000);
app
  .whenReady()
  .then(async () => {
    const { createStudyAssistant } = await import("../main/aiAssistant.js");
    const { simulateGpa, planGpa } = await import("../app/utils/gpa.js");
    const { knowledgeSources, knowledgeVersion } = await import(
      "../app/knowledge/uneti.js"
    );
    const { isTrustedSender, validateIpc } = await import(
      "../main/security.js"
    );
    const { weekKey, vietnamNow } = await import("../app/utils/date.js");
    const { defaultAiSettings } = await import("../main/aiClient.js");
    const today = vietnamNow(),
      monday = new Date(`${weekKey(today)}T00:00:00`);
    const schedule = {
      updatedAt: Date.now(),
      weekStart: monday.toISOString(),
      data: [],
    };
    const data = {
      updated_at: Date.now(),
      subjects: [
        {
          courseId: "demo-db",
          subjectName: "Cơ sở dữ liệu",
          credits: 3,
          finalScore: 5.5,
          letter: "C",
        },
        {
          courseId: "demo-web",
          subjectName: "Lập trình web",
          credits: 3,
          finalScore: 8.5,
          letter: "A",
        },
      ],
    };
    let modelCalls = 0;
    const assistant = createStudyAssistant({
      client: {
        chat: async (_, options) => {
          modelCalls++;
          options.onProgress?.("processing");
          await new Promise((resolve) => setTimeout(resolve, 150));
          options.onDelta?.("Đang viết từ model");
          await new Promise((resolve) => setTimeout(resolve, 250));
          return "Đây là kết quả mô phỏng. Điểm chính thức không thay đổi. <img src=x onerror=alert()>";
        },
      },
      loadAcademic: async () => data,
      loadSchedule: async () => ({ data: [], updated_at: Date.now() }),
      runGpa: async (op, ...args) =>
        ({ simulate: simulateGpa, plan: planGpa })[op](...args),
    });
    let lastHealthDraft;
    const handlers = {
      "ai:settings": () => ({
        ok: true,
        data: {
          ...defaultAiSettings,
          mode: "server",
          custom: {
            provider: "openai",
            endpoint: "http://localhost:20128/v1",
            model: "ag/gemini-3.8-flash-high",
          },
          knowledgeVersion,
          sources: knowledgeSources,
        },
      }),
      "ai:health": (_, draft) => {
        lastHealthDraft = draft;
        return {
          ok: true,
          data: {
            model: draft?.model || "qwen2.5:3b",
            models: ["ag/gemini-3.8-flash-high"],
            listed: true,
          },
        };
      },
      "ai:clear": () => ({ ok: true, data: true }),
      "ai:configure": () => ({ ok: true, data: true }),
      "ai:ask": async (_, request) => ({
        ok: true,
        data: {
          ...(await assistant.answer(request, {
            onEvidence: (evidence) =>
              win.webContents.send("ai:evidence", {
                requestId: request.requestId,
                evidence,
              }),
            onProgress: (phase) =>
              win.webContents.send("ai:progress", {
                requestId: request.requestId,
                phase,
              }),
            onDelta: (text) =>
              win.webContents.send("ai:progress", {
                requestId: request.requestId,
                text,
              }),
          })),
          model: "Dữ liệu giả - model test",
        },
      }),
      "schedule:load-file": () => schedule,
      "schedule:cookies-exists": () => true,
      "academic:load-file": () => data,
      "app:get-version": () => "1.9.5",
      "widget:fetch-week": () => schedule,
      "window:resize-height": () => true,
      "app:open-external": () => true,
    };
    for (const [channel, fn] of Object.entries(handlers))
      ipcMain.handle(channel, (event, ...args) => {
        assert.ok(
          isTrustedSender(event, win, path.join(root, "app/index.html"))
        );
        validateIpc(channel, args);
        return fn(event, ...args);
      });
    ipcMain.on("logger:log", () => {});
    ipcMain.on("i18n:set-lang", () => {});
    win = new BrowserWindow({
      width: 800,
      height: 610,
      useContentSize: true,
      show: false,
      webPreferences: {
        preload: path.join(root, "main/preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    const errors = [];
    win.webContents.on("console-message", (event) => {
      if (event.level === "error" || event.level === 3)
        errors.push(event.message);
    });
    await win.loadFile(path.join(root, "app/index.html"));
    win.showInactive();
    const js = (code) => win.webContents.executeJavaScript(code);
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.getElementById('btn-ai') && getComputedStyle(document.getElementById('loading-overlay')).display === 'none') { clearInterval(id); resolve(); } }, 50); })`
    );
    assert.equal(
      await js(`document.querySelector('.ai-launcher') !== null`),
      false,
      "No floating button over the footer"
    );
    assert.equal(
      await js(`Boolean(document.querySelector('#btn-ai').closest('.head'))`),
      true
    );
    await js(`document.getElementById('btn-ai').click()`);
    assert.equal(
      await js(
        `document.getElementById('ai-chat').parentElement.classList.contains('body')`
      ),
      true
    );
    assert.equal(
      await js(
        `getComputedStyle(document.querySelector('.footer-bar')).display`
      ),
      "none"
    );
    await fs.mkdir(path.join(root, "tmp/ai"), { recursive: true });
    await new Promise((resolve) => setTimeout(resolve, 180));
    await fs.writeFile(
      path.join(root, "tmp/ai/chat-welcome.png"),
      (await win.webContents.capturePage()).toPNG()
    );
    await js(
      `document.querySelector('.ai-compose textarea').value = 'Giải thích mô phỏng môn Cơ sở dữ liệu lên B+ thì GPA bao nhiêu?'; document.querySelector('.ai-compose').requestSubmit()`
    );
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.ai-facts')) { clearInterval(id); resolve(); } }, 10); })`
    );
    assert.equal(
      await js(`document.querySelector('[aria-label="Dừng trả lời"]').hidden`),
      false,
      "Facts must arrive while AI is still working"
    );
    assert.equal(
      await js(`document.querySelector('.ai-draft') !== null`),
      false,
      "Unverified explanation must not be shown before validation"
    );
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.ai-thinking')?.textContent.includes('đang soạn')) { clearInterval(id); resolve(); } }, 10); })`
    );
    assert.match(
      await js(`document.querySelector('.ai-thinking').textContent`),
      /đang soạn/
    );
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.ai-facts') && document.querySelector('[aria-label="Dừng trả lời"]').hidden) { clearInterval(id); resolve(); } }, 30); })`
    );
    assert.match(
      await js(`document.querySelector('.ai-facts').textContent`),
      /3.75/
    );
    assert.equal(
      await js(`document.querySelector('.ai-answer img') !== null`),
      false,
      "Model output must render as text"
    );
    assert.match(
      await js(`document.querySelector('.ai-answer').textContent`),
      /<img/
    );
    await js(
      `document.querySelector('.ai-answer').textContent = 'Theo giả định này, GPA tăng từ 3.00 lên 3.75. Đây là mô phỏng; điểm chính thức không thay đổi.'`
    );
    await fs.mkdir(path.join(root, "tmp/ai"), { recursive: true });
    for (const theme of ["dark", "light"]) {
      await js(
        `document.documentElement.setAttribute('data-theme', '${theme}')`
      );
      await new Promise((resolve) => setTimeout(resolve, 150));
      win.webContents.invalidate();
      await js(
        `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`
      );
      await fs.writeFile(
        path.join(root, `tmp/ai/chat-${theme}.png`),
        (await win.webContents.capturePage()).toPNG()
      );
    }
    await win.setContentSize(400, 610);
    const overflow = await js(
      `new Promise(resolve => requestAnimationFrame(() => { const p = document.getElementById('ai-chat').getBoundingClientRect(); resolve(p.right > innerWidth + 1 || p.left < 0 || p.bottom > innerHeight + 1); }))`
    );
    assert.equal(overflow, false);
    await new Promise((resolve) => setTimeout(resolve, 150));
    await fs.writeFile(
      path.join(root, "tmp/ai/chat-narrow.png"),
      (await win.webContents.capturePage()).toPNG()
    );
    await win.setContentSize(800, 610);
    await js(`document.querySelector('[aria-label="Cài đặt AI"]').click()`);
    assert.equal(await js(`document.querySelector('.ai-custom').hidden`), true);
    await js(
      `const mode = document.querySelector('.ai-settings select'); mode.value = 'custom'; mode.dispatchEvent(new Event('change'))`
    );
    assert.equal(
      await js(`document.querySelector('.ai-custom').hidden`),
      false
    );
    await js(
      `document.querySelector('.ai-custom input[type="url"]').value = 'http://localhost:20128/v1'; document.querySelector('.ai-custom input[list]').value = 'ag/gemini-3.8-flash-high'; document.querySelector('.ai-setting-actions button').click()`
    );
    await js(`new Promise(resolve => setTimeout(resolve, 50))`);
    assert.equal(
      lastHealthDraft.endpoint,
      "http://localhost:20128/v1",
      "Test must use unsaved draft"
    );
    assert.equal(lastHealthDraft.provider, "openai");
    await new Promise((resolve) => setTimeout(resolve, 180));
    await fs.writeFile(
      path.join(root, "tmp/ai/chat-settings.png"),
      (await win.webContents.capturePage()).toPNG()
    );
    await js(
      `document.querySelector('[aria-label="Về lịch học"]').click(); document.querySelector('.ai-compose textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`
    );
    assert.equal(await js(`document.getElementById('ai-chat').hidden`), true);
    await js(`document.getElementById('btn-ai').click()`);
    win.webContents.send("login-required");
    await js(`new Promise(resolve => setTimeout(resolve, 100))`);
    assert.equal(
      await js(`document.querySelectorAll('.ai-message').length`),
      0
    );
    assert.equal(errors.length, 0, errors.join("\n"));
    assert.equal(modelCalls, 1);
    await js(
      `document.querySelector('.ai-compose textarea').value = 'Unsaved draft'; import('./utils/i18n.js').then(({i18nInstance}) => i18nInstance.setLanguage('en'))`
    );
    await js(`new Promise(resolve => setTimeout(resolve, 150))`);
    assert.equal(
      await js(`document.querySelector('.ai-compose textarea').value`),
      "Unsaved draft"
    );
    assert.equal(
      await js(`document.querySelector('.ai-compose textarea').placeholder`),
      "Ask about your schedule or grades…"
    );
    assert.ok(
      await js(`Boolean(document.querySelector('[aria-label="AI settings"]'))`)
    );
    await js(`document.querySelector('[aria-label="AI settings"]').click()`);
    assert.match(
      await js(`document.querySelector('.ai-settings').textContent`),
      /Default server/
    );
    await js(
      `import('./utils/i18n.js').then(({i18nInstance}) => i18nInstance.setLanguage('vi'))`
    );
    await js(`new Promise(resolve => setTimeout(resolve, 100))`);
    assert.ok(
      await js(`Boolean(document.querySelector('[aria-label="Cài đặt AI"]'))`)
    );

    console.log(
      "AI_UI_SMOKE_PASS (embedded view, header icon, dark/light/narrow, draft settings, XSS, session reset)"
    );
    clearTimeout(watchdog);
    win.destroy();
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    clearTimeout(watchdog);
    app.exit(1);
  });
