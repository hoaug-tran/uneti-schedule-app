const { app, BrowserWindow, ipcMain, nativeImage, Tray } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const appRoot = process.env.UNETI_SMOKE_APP_ROOT
  ? path.resolve(process.env.UNETI_SMOKE_APP_ROOT)
  : root;
const entryPath = path.join(appRoot, "app/index.html");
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
    const { createAiChatStore } = await import("../main/aiChatStore.js");
    const { simulateGpa, planGpa, solveCustomGpaPlan } = await import(
      "../app/utils/gpa.js"
    );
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
      summary: {
        cumGpa4: 3.0,
        cumGpa10: 7.0,
        accumulatedCredits: 6,
        debtCredits: 0,
        academicRank: "Khá",
      },
      curriculum: { totalRequiredCredits: 150 },
      subjects: [
        {
          courseId: "demo-db",
          subjectName: "Cơ sở dữ liệu",
          credits: 3,
          semester: "2 (2024 - 2025)",
          finalScore: 5.5,
          gradePoint: 2.0,
          letter: "C",
          raw: {
            TC_SV_KetQuaHocTap_DiemChuyenCan_LyThuyet: 9,
            TC_SV_KetQuaHocTap_DiemHeSo11: 6.5,
            TC_SV_KetQuaHocTap_DiemHeSo21: 6.0,
            TC_SV_KetQuaHocTap_DiemTBThuongKy: 6.4,
            TC_SV_KetQuaHocTap_DiemThi1: 5.0,
            TC_SV_KetQuaHocTap_DiemTongKet1: 5.5,
            TC_SV_KetQuaHocTap_TenLoaiMonHoc: "Lý thuyết",
          },
        },
        {
          courseId: "demo-web",
          classSectionId: "2025_WEB_02",
          subjectName: "Lập trình web",
          credits: 3,
          semester: "Hockyphu (2025 - 2026)",
          finalScore: 8.5,
          gradePoint: 4.0,
          letter: "A",
          raw: {
            TC_SV_KetQuaHocTap_DiemChuyenCan_LyThuyet: 10,
            TC_SV_KetQuaHocTap_DiemHeSo11: 8.5,
            TC_SV_KetQuaHocTap_DiemHeSo12: 9.0,
            TC_SV_KetQuaHocTap_DiemHeSo21: 8.5,
            TC_SV_KetQuaHocTap_DiemTBThuongKy: 8.8,
            TC_SV_KetQuaHocTap_DiemThi1: 8.3,
            TC_SV_KetQuaHocTap_DiemTongKet1: 8.5,
            TC_SV_KetQuaHocTap_TenLoaiMonHoc: "Lý thuyết",
          },
        },
        {
          courseId: "demo-web",
          classSectionId: "2023_WEB_01",
          subjectName: "Lập trình web",
          credits: 3,
          semester: "2 (2023 - 2024)",
          finalScore: 4.5,
          gradePoint: 1.0,
          letter: "D",
          raw: {
            TC_SV_KetQuaHocTap_DiemTBThuongKy: 5.5,
            TC_SV_KetQuaHocTap_DiemThi1: 3.8,
            TC_SV_KetQuaHocTap_DiemTongKet1: 4.5,
            TC_SV_KetQuaHocTap_TenLoaiMonHoc: "Lý thuyết",
          },
        },
        {
          courseId: "demo-lab",
          classSectionId: "2025_LAB_01",
          subjectName: "Thực hành mạng máy tính",
          credits: 2,
          semester: "1 (2025 - 2026)",
          finalScore: 9.0,
          gradePoint: 4.0,
          letter: "A",
          raw: {
            TC_SV_KetQuaHocTap_DiemChuyenCan_ThucHanh: 10,
            TC_SV_KetQuaHocTap_DiemThucHanh1: 9,
            TC_SV_KetQuaHocTap_DiemThucHanh2: 9,
            TC_SV_KetQuaHocTap_DiemThucHanh3: 8,
            TC_SV_KetQuaHocTap_DiemThucHanh4: 9,
            TC_SV_KetQuaHocTap_DiemTBThucHanh: 9.0,
            TC_SV_KetQuaHocTap_DiemTongKet1: 9.0,
            TC_SV_KetQuaHocTap_TenLoaiMonHoc: "Thực hành",
          },
        },
      ],
    };
    const memMap = new Map();
    const chatStore = createAiChatStore({
      store: {
        get: (k) => memMap.get(k),
        set: (k, v) => memMap.set(k, v),
      },
      encryption: { isSafeStorageAvailable: () => false },
    });
    const ownerId = "smoke-student-001";
    let modelCalls = 0;
    const assistant = createStudyAssistant({
      client: {
        cacheKey: "smoke-client",
        chatTurn: async (_, options = {}) => {
          modelCalls++;
          if (options.jsonMode) {
            return {
              content: JSON.stringify({
                category: "call_tools",
                tool_calls: [
                  {
                    name: "simulate_gpa",
                    arguments: {
                      courseQuery: "Cơ sở dữ liệu",
                      letterGrade: "B+",
                    },
                  },
                ],
              }),
            };
          }
          options.onProgress?.("processing");
          await new Promise((resolve) => setTimeout(resolve, 150));
          options.onProgress?.("generating");
          options.onDelta?.("Theo giả định này, ");
          await new Promise((resolve) => setTimeout(resolve, 200));
          return {
            content:
              "Theo giả định này, GPA tăng từ 3.25 lên **3.81** (điều kiện >= 3.60 để Xuất sắc).\n\n- Môn Cơ sở dữ liệu: đạt **B+**\n\nĐây là mô phỏng; điểm chính thức không thay đổi. <img src=x onerror=alert()>",
          };
        },
      },
      loadAcademic: async () => data,
      loadSchedule: async () => ({ data: [], updated_at: Date.now() }),
      loadAllSchedules: async () => ({}),
      runGpa: async (op, ...args) =>
        ({ simulate: simulateGpa, plan: planGpa })[op](...args),
    });
    let lastHealthDraft;
    let activeThreadId = null;
    let deferAcademicRefresh = false;
    let academicError = null;
    let finishAcademicRefresh;
    let academicLoadGate = null;
    let planGate = null;
    const handlers = {
      "ai:settings": () => ({
        ok: true,
        data: {
          ...defaultAiSettings,
          mode: "server",
          historyProtected: true,
          custom: {
            provider: "openai",
            endpoint: "http://localhost:20128/v1",
            model: "ag/gemini-3.8-flash-high",
          },
          knowledgeVersion,
          sources: knowledgeSources,
        },
      }),
      "ai:ping": () => ({
        ok: true,
        data: {
          state: "ready",
          mode: "server",
          model: defaultAiSettings.model,
          latencyMs: 42,
          listed: true,
        },
      }),
      "ai:health": (_, draft) => {
        lastHealthDraft = draft;
        return {
          ok: true,
          data: {
            model: draft?.model || defaultAiSettings.model,
            models: ["ag/gemini-3.8-flash-high"],
            listed: true,
            latencyMs: 55,
          },
        };
      },
      "ai:clear": () => {
        activeThreadId = null;
        return { ok: true, data: true };
      },
      "ai:abort": () => ({ ok: true, data: true }),
      "ai:configure": () => ({ ok: true, data: true }),
      "ai:list-threads": () => ({
        ok: true,
        data: chatStore.listThreads(ownerId),
      }),
      "ai:load-thread": (_, threadId) => {
        const thread = chatStore.getThread(ownerId, threadId);
        if (!thread) return { ok: false, error: "Not found" };
        activeThreadId = thread.id;
        return { ok: true, data: thread };
      },
      "ai:delete-thread": (_, threadId) => {
        const deleted = chatStore.deleteThread(ownerId, threadId);
        if (activeThreadId === threadId) activeThreadId = null;
        return { ok: true, data: deleted };
      },
      "ai:clear-threads": () => {
        chatStore.clearOwner(ownerId);
        activeThreadId = null;
        return { ok: true, data: true };
      },
      "ai:ask": async (_, request) => {
        const res = await assistant.answer(request, {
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
        });
        const saved = chatStore.appendTurn(
          ownerId,
          request.threadId || activeThreadId,
          request.message,
          res,
          { intent: res.intent }
        );
        activeThreadId = saved?.id || activeThreadId;
        return {
          ok: true,
          data: {
            ...res,
            threadId: activeThreadId,
            model: "Dữ liệu giả - model test",
          },
        };
      },
      "schedule:load-file": () => schedule,
      "schedule:cookies-exists": () => true,
      "academic:load-file": () => academicLoadGate || data,
      "academic:refresh": () => deferAcademicRefresh
        ? new Promise((resolve) => { finishAcademicRefresh = () => resolve({ ok: true, data }); })
        : academicError || ({ ok: true, data }),
      "gpa:plan": (_, target) => planGate || ({
        ok: true,
        data: planGpa(data.subjects, target),
      }),
      "gpa:simulate": (_, overrides) => ({
        ok: true,
        data: simulateGpa(data.subjects, overrides),
      }),
      "gpa:custom-plan": (_, target, keys, gradeOv) => ({
        ok: true,
        data: solveCustomGpaPlan(data.subjects, target, keys, gradeOv),
      }),
      "app:get-version": () => "1.9.6",
      "widget:fetch-week": () => schedule,
      "window:resize-height": () => true,
      "app:open-external": () => true,
    };
    for (const [channel, fn] of Object.entries(handlers))
      ipcMain.handle(channel, (event, ...args) => {
        assert.ok(
          isTrustedSender(event, win, entryPath)
        );
        validateIpc(channel, args);
        return fn(event, ...args);
      });
    ipcMain.on("logger:log", () => {});
    ipcMain.on("i18n:set-lang", () => {});
    const iconPath = appRoot.endsWith(".asar")
      ? path.join(path.dirname(appRoot), "assets/uneti.ico")
      : path.join(appRoot, "app/assets/uneti.ico");
    const icon = nativeImage.createFromPath(iconPath);
    assert.equal(icon.isEmpty(), false, "Windows icon must decode in source and packaged app");
    const trayProbe = new Tray(icon.resize({ width: 32, height: 32 }));
    assert.ok(trayProbe.getBounds().width > 0, "Windows must allocate the tray icon");
    trayProbe.destroy();
    win = new BrowserWindow({
      icon: iconPath,
      width: 800,
      height: 610,
      useContentSize: true,
      show: false,
      webPreferences: {
        preload: path.join(appRoot, "main/preload.cjs"),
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
    await win.loadFile(entryPath);
    win.showInactive();
    const js = (code) => win.webContents.executeJavaScript(code).catch(error => {
      console.error(`Renderer test expression: ${code}`);
      throw error;
    });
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
    await js(`Promise.race([document.querySelector('.title .logo').decode().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 5000))])`);
    assert.ok(await js(`(() => { const logo = document.querySelector('.title .logo'); return logo && logo.complete && logo.naturalWidth > 0 && logo.getBoundingClientRect().width > 0; })()`), "App header logo must load and remain visible");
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
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.ai-connection')?.dataset.state === 'ready') { clearInterval(id); resolve(); } }, 20); })`
    );
    assert.equal(
      await js(`document.querySelector('.ai-connection-status').textContent`),
      "Sẵn sàng",
      "Connection state must be readable without hovering"
    );
    const connRect = await js(
      `(() => { const r = document.querySelector('.ai-connection').getBoundingClientRect(); return { h: r.height }; })()`
    );
    assert.ok(
      connRect.h <= 24,
      `Connection heartbeat pill must stay compact (<=24px), got ${connRect.h}`
    );

    await js(
      `document.querySelector('.ai-compose textarea').value = 'Please explain what this simulation is and why'; document.querySelector('.ai-compose').requestSubmit()`
    );
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.ai-assistant[data-evidence-ready="1"]')) { clearInterval(id); resolve(); } }, 10); })`
    );
    assert.equal(
      await js(`document.querySelector('[aria-label="Dừng trả lời"]').hidden`),
      false,
      "Evidence must arrive while AI is still working"
    );
    assert.ok(
      await js(`Boolean(document.querySelector('.ai-dots'))`),
      "Animated bouncing dots thinking indicator must render"
    );
    assert.equal(
      await js(`document.querySelector('.ai-facts') !== null`),
      false,
      "Raw tool facts must not clutter chat bubble"
    );
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.ai-answer') && document.querySelector('[aria-label="Dừng trả lời"]').hidden) { clearInterval(id); resolve(); } }, 30); })`
    );
    assert.match(
      await js(`document.querySelector('.ai-answer').textContent`),
      /3\.81/
    );
    assert.equal(
      await js(`document.querySelector('.ai-answer strong')?.textContent`),
      "3.81",
      "Markdown **bold** must render as <strong>"
    );
    assert.equal(
      await js(`document.querySelectorAll('.ai-answer ul.ai-md-list li').length`),
      1,
      "Markdown list must render as <ul><li>"
    );
    assert.equal(
      await js(`document.querySelector('.ai-answer').textContent.includes('**')`),
      false,
      "Raw ** markdown tokens must not leak into rendered chat text"
    );
    assert.equal(
      await js(`document.querySelector('.ai-answer').textContent.includes('>=')`),
      false,
      "Raw ASCII >= must be converted to ≥ in AI chat"
    );
    assert.match(
      await js(`document.querySelector('.ai-answer').textContent`),
      /≥ 3\.60/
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
    assert.ok(
      await js(`Boolean(document.querySelector('.ai-copy-btn'))`),
      "Copy button must render on assistant response"
    );

    await js(`document.querySelector('[aria-label="Lịch sử đoạn chat"]').click()`);
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.ai-history-item')) { clearInterval(id); resolve(); } }, 20); })`
    );
    assert.equal(
      await js(`document.querySelector('.ai-history-drawer').hidden`),
      false,
      "History drawer must open and display saved threads"
    );
    const sidebarGap = await js(`(() => {
      const drawer = document.querySelector('.ai-history-drawer').getBoundingClientRect();
      const compose = document.querySelector('.ai-compose').getBoundingClientRect();
      return Math.round(compose.left - drawer.right);
    })()`);
    assert.ok(
      sidebarGap >= 10,
      `History drawer must have >=10px gap from chat input box, got ${sidebarGap}px`
    );
    if (process.env.AI_SMOKE_SHOT_DIR) {
      await fs.mkdir(process.env.AI_SMOKE_SHOT_DIR, { recursive: true });
      await new Promise((r) => setTimeout(r, 120));
      await fs.writeFile(
        path.join(process.env.AI_SMOKE_SHOT_DIR, "ai-history-open.png"),
        (await win.webContents.capturePage()).toPNG()
      );
    }
    await js(
      `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`
    );
    assert.equal(
      await js(`document.querySelector('.ai-history-drawer').hidden`),
      true,
      "Escape must close history drawer first"
    );
    assert.equal(
      await js(`document.getElementById('ai-chat').hidden`),
      false,
      "AI panel must remain open after Escape closes history drawer"
    );

    for (const theme of ["dark", "light"]) {
      await js(
        `document.documentElement.setAttribute('data-theme', '${theme}')`
      );
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    await win.setContentSize(400, 610);
    const overflow = await js(
      `new Promise(resolve => requestAnimationFrame(() => { const p = document.getElementById('ai-chat').getBoundingClientRect(); resolve(p.right > innerWidth + 1 || p.left < 0 || p.bottom > innerHeight + 1); }))`
    );
    assert.equal(overflow, false);
    await win.setContentSize(800, 610);

    await js(`document.querySelector('[aria-label="Cài đặt AI"]').click()`);
    assert.equal(await js(`document.querySelector('.ai-custom').hidden`), true);
    assert.deepEqual(
      await js(`(() => {
        const note = document.querySelector('.ai-data-note');
        const box = document.querySelector('.ai-switch input');
        const seen = [Boolean(note.querySelector('svg')), note.offsetHeight > 0];
        box.click();
        seen.push(note.offsetHeight > 0);
        box.click();
        return [...seen, note.textContent, document.querySelectorAll('.ai-notice').length];
      })()`),
      [true, true, false, "Câu hỏi và dữ liệu liên quan được gửi tới server AI.", 1],
      "Data notice must live in settings and follow the sharing toggle"
    );
    const uiGeom = await js(`(() => {
      const tip = document.querySelector('.ai-info-tip').getBoundingClientRect();
      const sw = document.querySelector('.ai-switch').getBoundingClientRect();
      const sel = getComputedStyle(document.querySelector('.ai-settings select'));
      const tooltipVis = getComputedStyle(document.querySelector('.ai-tooltip')).visibility;
      return {
        tipW: tip.width,
        tipH: tip.height,
        swW: sw.width,
        swH: sw.height,
        selPadR: parseFloat(sel.paddingRight),
        tooltipVis,
      };
    })()`);
    assert.ok(
      Math.abs(uiGeom.tipW - uiGeom.tipH) <= 1 && uiGeom.tipW <= 18,
      `Info icon must be crisp square (<=18px), got ${uiGeom.tipW}x${uiGeom.tipH}`
    );
    assert.ok(
      uiGeom.swW <= 42 && uiGeom.swH <= 24,
      `Toggle switch must be compact (not giant checkbox), got ${uiGeom.swW}x${uiGeom.swH}`
    );
    assert.ok(
      uiGeom.selPadR >= 30,
      `Select dropdown chevron must have >=30px right padding, got ${uiGeom.selPadR}`
    );
    assert.equal(
      uiGeom.tooltipVis,
      "hidden",
      "Tooltip must stay hidden until hovered or focused"
    );
    // Native window resize and activation settle asynchronously on Windows runners.
    win.webContents.debugger.attach("1.3");
    await win.webContents.debugger.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: true });
    await win.webContents.debugger.sendCommand("Page.bringToFront");
    let hoverState;
    for (let attempt = 0; attempt < 20; attempt++) {
      const tipCenter = await js(`new Promise(resolve => requestAnimationFrame(() => {
        const tip = document.querySelector('.ai-info-tip');
        tip.scrollIntoView({ block: 'nearest' });
        const r = tip.getBoundingClientRect();
        resolve({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }))`);
      await win.webContents.debugger.sendCommand("Input.dispatchMouseEvent", {
        type: "mouseMoved", x: tipCenter.x, y: tipCenter.y,
      });
      await new Promise(resolve => setTimeout(resolve, 50));
      hoverState = await js(`(() => {
        const tip = document.querySelector('.ai-info-tip');
        const r = tip.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { visible: getComputedStyle(document.querySelector('.ai-tooltip')).visibility,
          hovered: tip.matches(':hover'), hit: tip.contains(hit),
          target: hit?.outerHTML.slice(0, 200), x: r.x, y: r.y, viewport: [innerWidth, innerHeight] };
      })()`);
      if (hoverState.hovered && hoverState.visible === "visible") break;
    }
    assert.equal(hoverState.hovered && hoverState.visible === "visible", true,
      `Tooltip must become visible on mouse hover: ${JSON.stringify(hoverState)}`);
    win.webContents.debugger.detach();
    if (process.env.AI_SMOKE_SHOT_DIR) {
      await js(`document.documentElement.setAttribute('data-theme', 'dark')`);
      await new Promise((r) => setTimeout(r, 120));
      await fs.writeFile(
        path.join(process.env.AI_SMOKE_SHOT_DIR, "ai-settings-tooltip.png"),
        (await win.webContents.capturePage()).toPNG()
      );
      win.webContents.sendInputEvent({ type: "mouseMove", x: 10, y: 10 });
      await new Promise((r) => setTimeout(r, 180));
      await fs.writeFile(
        path.join(process.env.AI_SMOKE_SHOT_DIR, "ai-settings-dark.png"),
        (await win.webContents.capturePage()).toPNG()
      );
      await js(`document.documentElement.setAttribute('data-theme', 'light')`);
      await new Promise((r) => setTimeout(r, 120));
      await fs.writeFile(
        path.join(process.env.AI_SMOKE_SHOT_DIR, "ai-settings-light.png"),
        (await win.webContents.capturePage()).toPNG()
      );
      await js(`document.documentElement.setAttribute('data-theme', 'dark')`);
    }
    win.webContents.sendInputEvent({ type: "mouseMove", x: 10, y: 10 });

    await js(
      `const mode = document.querySelector('.ai-settings select'); mode.value = 'custom'; mode.dispatchEvent(new Event('change'))`
    );
    assert.equal(
      await js(`document.querySelector('.ai-custom').hidden`),
      false
    );
    // The window resize can land late on a busy machine.
    const customScroll = await js(`(async () => {
      const s = document.querySelector('.ai-settings');
      for (let i = 0; i < 40 && s.scrollHeight > s.clientHeight + 2; i++)
        await new Promise((r) => setTimeout(r, 50));
      return { sh: s.scrollHeight, ch: s.clientHeight };
    })()`);
    assert.ok(
      customScroll.sh <= customScroll.ch + 2,
      `Custom API settings must fit 800x610 without vertical scroll, got scrollHeight=${customScroll.sh} > clientHeight=${customScroll.ch}`
    );
    if (process.env.AI_SMOKE_SHOT_DIR) {
      await new Promise((r) => setTimeout(r, 120));
      await fs.writeFile(
        path.join(process.env.AI_SMOKE_SHOT_DIR, "ai-settings-custom.png"),
        (await win.webContents.capturePage()).toPNG()
      );
    }
    await js(
      `document.querySelector('.ai-custom input[type="url"]').value = 'http://localhost:20128/v1'; document.querySelector('.ai-custom input[list]').value = 'ag/gemini-3.8-flash-high'; document.querySelector('.ai-setting-actions button').click()`
    );
    await js(`new Promise(resolve => setTimeout(resolve, 60))`);
    assert.equal(
      lastHealthDraft.endpoint,
      "http://localhost:20128/v1",
      "Test must use unsaved draft"
    );
    assert.equal(lastHealthDraft.provider, "openai");
    assert.match(
      await js(`document.querySelector('.ai-setting-status').textContent`),
      /55ms/,
      "Connection test status must display ping latency in ms"
    );
    const statusAlign = await js(`(() => {
      const s = document.querySelector('.ai-setting-status').getBoundingClientRect();
      const b = document.querySelector('.ai-setting-actions').getBoundingClientRect();
      return Math.abs((s.top + s.height / 2) - (b.top + b.height / 2));
    })()`);
    assert.ok(
      statusAlign <= 3,
      `Connection status must sit inline on the same row as action buttons, got diff=${statusAlign}px`
    );

    await js(
      `document.querySelector('[aria-label="Về lịch học"]').click(); document.querySelector('.ai-compose textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`
    );
    assert.equal(await js(`document.getElementById('ai-chat').hidden`), true);

    deferAcademicRefresh = true;
    await js(`document.getElementById('btn-gpa').click()`);
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.gpa-course-link')) { clearInterval(id); resolve(); } }, 20); })`
    );
    assert.equal(
      await js(`document.querySelectorAll('.gpa-course-link').length`),
      3,
      "Superseded earlier attempt must be deduplicated from main GPA table"
    );
    assert.ok(
      await js(`Boolean(document.querySelector('.badge-improved'))`),
      "Improved course badge must render"
    );
    if (process.env.AI_SMOKE_SHOT_DIR) {
      await new Promise((r) => setTimeout(r, 120));
      await fs.writeFile(
        path.join(process.env.AI_SMOKE_SHOT_DIR, "gpa-main.png"),
        (await win.webContents.capturePage()).toPNG()
      );
    }
    await js(
      `document.querySelector('.gpa-course-link[data-course-key="demo-web"]').click()`
    );
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.getElementById('gpa-detail-back')) { clearInterval(id); resolve(); } }, 20); })`
    );
    assert.equal(typeof finishAcademicRefresh, "function");
    finishAcademicRefresh();
    deferAcademicRefresh = false;
    await js(`new Promise(resolve => setTimeout(resolve, 100))`);
    assert.equal(await js(`Boolean(document.querySelector('.gpa-detail-view'))`), true, "Background GPA refresh must not close course details");
    assert.match(
      await js(`document.querySelector('.gpa-detail-view').textContent`),
      /HS1\.1/
    );
    assert.equal(
      await js(`document.getElementById('gpa-detail-back').textContent.trim()`),
      "Quay lại",
      "Back button must be concise"
    );
    assert.equal(
      await js(`document.getElementById('gpa-calc-weight')`),
      null,
      "Ratio dropdown must be removed (UNETI uses 40/60 standard)"
    );
    assert.equal(
      await js(`document.getElementById('gpa-calc-process').value`),
      "8.8",
      "Calculator must pre-fill process score (40%)"
    );
    await js(
      `const e = document.getElementById('gpa-calc-exam'); e.value = '9.0'; e.dispatchEvent(new Event('input'))`
    );
    assert.match(
      await js(`document.getElementById('gpa-calc-result').textContent`),
      /8\.9.*A/
    );
    const calcAlign = await js(`(() => {
      const p = document.getElementById('gpa-calc-process').getBoundingClientRect();
      const o = document.getElementById('gpa-calc-result').getBoundingClientRect();
      const pills = document.querySelectorAll('.gpa-detail-view .grade-pill').length;
      return { pH: p.height, oH: o.height, topDiff: Math.abs(p.top - o.top), pills };
    })()`);
    assert.ok(
      Math.abs(calcAlign.pH - calcAlign.oH) <= 1 && calcAlign.topDiff <= 1,
      `Projected final box must align identically with inputs, got ${JSON.stringify(calcAlign)}`
    );
    assert.equal(
      calcAlign.pills,
      1,
      `Course detail must avoid repeated grade pill spam (expected 1 official header pill, got ${calcAlign.pills})`
    );
    assert.equal(
      await js(`document.querySelector('.gpa-detail-view').textContent.includes('>=')`),
      false,
      "Course detail must use ≥ instead of ASCII >="
    );
    assert.match(
      await js(`document.getElementById('gpa-calc-targets').textContent`),
      /≥/
    );
    assert.equal(
      await js(`document.querySelector('.gpa-calc-mode-pill')`),
      null,
      "No AI-slop pill badge for formula"
    );
    assert.equal(
      await js(`document.querySelector('.gpa-history-accordion').open`),
      false,
      "Previous attempt history accordion must be collapsed by default"
    );
    if (process.env.AI_SMOKE_SHOT_DIR) {
      await new Promise((r) => setTimeout(r, 120));
      await fs.writeFile(
        path.join(process.env.AI_SMOKE_SHOT_DIR, "gpa-detail-theory-clean.png"),
        (await win.webContents.capturePage()).toPNG()
      );
      await js(`document.querySelector('.gpa-history-accordion summary').click()`);
      await new Promise((r) => setTimeout(r, 120));
      assert.equal(
        await js(`document.querySelector('.gpa-history-accordion').open`),
        true
      );
      await fs.writeFile(
        path.join(process.env.AI_SMOKE_SHOT_DIR, "gpa-detail-history-clean.png"),
        (await win.webContents.capturePage()).toPNG()
      );
    }
    await js(`document.getElementById('gpa-detail-back').click()`);
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.gpa-course-link[data-course-key="demo-lab"]')) { clearInterval(id); resolve(); } }, 20); })`
    );
    await js(
      `document.querySelector('.gpa-course-link[data-course-key="demo-lab"]').click()`
    );
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.gpa-calc-section[data-calc-mode="practice"]')) { clearInterval(id); resolve(); } }, 20); })`
    );
    assert.equal(
      await js(`document.getElementById('gpa-calc-practice-list').value`),
      "10.0, 9.0, 9.0, 8.0, 9.0",
      "Practice calculator must pre-fill attendance + lab scores"
    );
    assert.match(
      await js(`document.getElementById('gpa-calc-result').textContent`),
      /9\.0.*A/
    );
    if (process.env.AI_SMOKE_SHOT_DIR) {
      await new Promise((r) => setTimeout(r, 120));
      await fs.writeFile(
        path.join(process.env.AI_SMOKE_SHOT_DIR, "gpa-detail-practice-clean.png"),
        (await win.webContents.capturePage()).toPNG()
      );
    }
    await js(`document.getElementById('gpa-detail-back').click()`);
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.gpa-summary-card')) { clearInterval(id); resolve(); } }, 20); })`
    );
    await js(`document.getElementById('btn-gpa').click()`);
    await js(
      `new Promise(resolve => { const id = setInterval(() => { if (document.getElementById('btn-ai')) { clearInterval(id); resolve(); } }, 20); })`
    );

    await js(`document.getElementById('btn-ai').click()`);
    // Late completions must not restore a view the user has already left.
    for (const reopen of [false, true]) {
      deferAcademicRefresh = true;
      await js(`document.getElementById('btn-gpa').click()`);
      await js(`new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.gpa-course-link')) { clearInterval(id); resolve(); } }, 10); })`);
      const finishOldRefresh = finishAcademicRefresh;
      await js(`document.getElementById('btn-gpa').click()`);
      await js(`new Promise(resolve => setTimeout(resolve, 40))`);
      deferAcademicRefresh = false;
      if (reopen) {
        await js(`document.getElementById('btn-gpa').click()`);
        await js(`new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.gpa-course-link')) { clearInterval(id); resolve(); } }, 10); })`);
        await js(`document.querySelector('.gpa-course-link').click()`);
      }
      finishOldRefresh();
      await js(`new Promise(resolve => setTimeout(resolve, 80))`);
      assert.equal(await js(`Boolean(document.querySelector('.gpa-detail-view'))`), reopen,
        "An earlier GPA session must not overwrite the current page");
      if (reopen) await js(`document.getElementById('btn-gpa').click()`);
      await js(`new Promise(resolve => setTimeout(resolve, 40))`);
    }
    const waitFor = (expression, message) =>
      js(`new Promise((resolve, reject) => {
        const started = Date.now();
        const id = setInterval(() => {
          if (${expression}) { clearInterval(id); resolve(); }
          else if (Date.now() - started > 3000) { clearInterval(id); reject(new Error(${JSON.stringify(message)})); }
        }, 20);
      })`);
    const refreshGpa = async (type) => {
      await js(`document.getElementById('btn-refresh').click()`);
      await waitFor(
        `document.querySelector('.toast.toast-${type}') && !document.getElementById('btn-refresh').disabled`,
        `GPA refresh must settle with a ${type} toast`
      );
    };
    await js(`document.getElementById('btn-gpa').click()`);
    await waitFor(`document.querySelector('.gpa-course-link')`, "GPA view must open");
    await js(`document.getElementById('gpa-target-btn').click(); document.querySelector('#gpa-target-list [data-val="excellent"]').click()`);
    await waitFor(`document.getElementById('gpa-auto-suggest')`, "GPA target must be selected");
    await refreshGpa("success");
    assert.equal(
      await js(`Boolean(document.getElementById('gpa-auto-suggest'))`),
      true,
      "GPA refresh must keep the selected target"
    );
    academicError = { ok: false, error: "offline" };
    await refreshGpa("error");
    academicError = null;
    await js(`document.querySelector('.gpa-course-link').click()`);
    await refreshGpa("success");
    assert.equal(
      await js(`Boolean(document.querySelector('.gpa-detail-view'))`),
      true,
      "GPA refresh must keep course details open"
    );
    await js(`document.getElementById('btn-gpa').click()`);
    await waitFor(`!document.querySelector('.gpa-panel')`, "Schedule must return");

    let finishLoad;
    academicLoadGate = new Promise(resolve => { finishLoad = resolve; });
    await js(`document.getElementById('btn-gpa').click()`);
    await js(`new Promise(resolve => setTimeout(resolve, 40))`);
    await js(`document.getElementById('btn-gpa').click()`);
    finishLoad(data);
    academicLoadGate = null;
    await js(`new Promise(resolve => setTimeout(resolve, 80))`);
    assert.equal(await js(`Boolean(document.querySelector('.gpa-panel'))`), false,
      "A delayed academic load must not replace the schedule");

    await js(`document.getElementById('btn-gpa').click()`);
    await js(`new Promise(resolve => { const id = setInterval(() => { if (document.querySelector('.gpa-course-link')) { clearInterval(id); resolve(); } }, 10); })`);
    await js(`document.getElementById('gpa-target-btn').click(); document.querySelector('#gpa-target-list [data-val="excellent"]').click()`);
    await js(`new Promise(resolve => { const id = setInterval(() => { if (document.getElementById('gpa-auto-suggest')) { clearInterval(id); resolve(); } }, 10); })`);
    let finishPlan;
    planGate = new Promise(resolve => { finishPlan = resolve; });
    await js(`document.getElementById('gpa-auto-suggest').click(); document.querySelector('.gpa-course-link').click()`);
    finishPlan({ ok: true, data: planGpa(data.subjects, 'good') });
    planGate = null;
    await js(`new Promise(resolve => setTimeout(resolve, 80))`);
    assert.equal(await js(`Boolean(document.querySelector('.gpa-detail-view'))`), true,
      "Late auto-suggestions must not close course details");
    win.webContents.send("reload");
    await js(`new Promise(resolve => setTimeout(resolve, 80))`);
    assert.equal(await js(`Boolean(document.querySelector('.gpa-detail-view'))`), true,
      "Background schedule reload must not close GPA details");
    await js(`document.getElementById('btn-gpa').click()`);
    await js(`new Promise(resolve => setTimeout(resolve, 40))`);
    await js(`document.getElementById('btn-ai').click()`);
    if (await js(`document.getElementById('ai-chat').hidden`)) await js(`document.getElementById('btn-ai').click()`);
    win.webContents.send("login-required");
    await js(`new Promise(resolve => setTimeout(resolve, 100))`);
    assert.equal(
      await js(`document.querySelectorAll('.ai-message').length`),
      0
    );
    assert.equal(errors.length, 0, errors.join("\n"));
    assert.equal(modelCalls, 2);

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
      "AI_UI_SMOKE_PASS (auto-ping heartbeat, toggle switch, info callout, history drawer, Escape stepping, dark/light/narrow, draft settings, XSS, session reset)"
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
