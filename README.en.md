<div align="center">

# UNETI Schedule Widget

Class schedule, exams, transcript and GPA on Windows, plus an AI assistant for quick study questions.

![Version](https://img.shields.io/github/package-json/v/hoaug-tran/uneti-schedule-app?label=Version&style=for-the-badge&color=16a34a)
![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-2563eb?style=for-the-badge)
![Language](https://img.shields.io/badge/Language-JavaScript-f7df1e?style=for-the-badge)
![Electron](https://img.shields.io/badge/Electron-44.x-47848f?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge)

[Features](#features) | [Screenshots](#screenshots) | [Install](#installation) | [Usage](#usage) | [AI Assistant](#ai-study-assistant) | [FAQ](#faq-and-troubleshooting) | [Tiếng Việt](README.md)

</div>

> [!CAUTION]
> **DISCLAIMER**
>
> This is an independent open-source project and is **NOT** affiliated with, endorsed by, or connected to **UNETI** (University of Economics - Technology for Industries).
>
> The app accesses the student portal with your own signed-in session to fetch schedule and grade data. Use it at your own risk. The author is not responsible for display discrepancies, missed classes or exams, or any other issue.

## Introduction

I wrote this widget because checking a schedule meant opening a browser, signing into the student portal and clicking through a few tabs, sometimes while the portal was slow or down. Now it is one click on the tray icon, and the last saved copy still works without internet.

Transcript, GPA calculation and score simulation came next so I could see which course is worth improving. The current version also has a built-in **AI Study Assistant**: ask "what do I have tomorrow", "how many credits does my major still need" or "what happens to my GPA if I raise these two courses to B+" and get an answer based on your own data.

## Features

| | |
| --- | --- |
| **Schedule and exams** | Weekly view with reminders in Vietnam time. Current week refreshes every hour, next week every 6 hours. Works offline for up to 30 days. |
| **Transcript and GPA** | 4.0 and 10.0 GPA per semester and cumulative. Retaken or improved courses keep the highest score. Non-GPA courses (PE, Defense Education...) are listed separately. |
| **Course details** | Click a course to see every score component, earlier attempts, and the minimum exam score needed for `D`, `C`, `B`, `B+`, `A`. Practice courses use their own average formula. |
| **GPA planner** | Pick Excellent, Good or Fair as a target and the app suggests the fewest courses to improve. Type projected scores to see GPA change in real time. |
| **AI Study Assistant** | Ask about schedules, exams, grades, training points, credit progress for your exact major and cohort, multi-course simulations and academic regulations. Default server or your own API. |
| **Privacy** | No password storage. Cookies, API keys and chat history are encrypted on your machine. A switch lets you allow or block AI access to academic data. |
| **Extras** | Dark/Light theme, Vietnamese/English UI, system tray, automatic update check every 6 hours. |

## Screenshots

<table>
  <tr>
    <td align="center" width="50%"><img src="assets/img/regular.png" alt="Weekly class schedule" /><br /><sub>Weekly class schedule</sub></td>
    <td align="center" width="50%"><img src="assets/img/exam.png" alt="Exam schedule" /><br /><sub>Exam schedule</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="assets/img/gpa.png" alt="Transcript and GPA" /><br /><sub>Transcript and GPA summary</sub></td>
    <td align="center" width="50%"><img src="assets/img/course-detail.png" alt="Course details" /><br /><sub>Course breakdown and score calculator</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="assets/img/aim.png" alt="GPA simulation" /><br /><sub>GPA simulation and rank projection</sub></td>
    <td align="center" width="50%"><img src="assets/img/suggest.png" alt="Course suggestions" /><br /><sub>Courses worth improving</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="assets/img/ai-assistant.png" alt="AI Study Assistant" /><br /><sub>AI assistant and chat history</sub></td>
    <td align="center" width="50%"><img src="assets/img/ai-settings.png" alt="AI settings" /><br /><sub>AI connection settings</sub></td>
  </tr>
</table>

## Installation

Needs **Windows 10/11 (64-bit)** and internet for the first sign-in.

1. Download the latest `.exe` from [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases).
2. Run the installer and open the app.
3. Sign in with your UNETI student account.

> [!NOTE]
> The installer is unsigned, so Windows may show "Unknown Publisher". Only download from this repository's Releases page and check the version first.

## Usage

**Schedule.** After sign-in the current week appears automatically. Use **Previous** / **Next** to change weeks and click **Refresh** before exam days or course registration.

**Transcript and GPA planning.**

1. Click **GPA** on the toolbar for cumulative GPA, per-semester GPA and courses waiting for grades.
2. Click a course name for details. The calculator below uses `0.4 × Process + 0.6 × Exam` for theory/combined courses and the average of all components for practice courses.
3. Pick a target (**Excellent ≥ 3.60**, **Good ≥ 3.20**, **Fair ≥ 2.50**) and click **Auto Suggest**, or set a letter grade / 10-point score per course. Click **Reset** to go back to real grades.

**Tray menu.** Right-click the icon for **Start with Windows**, **Clear Schedule Data**, **Logout** (wipes cookies, schedule, grades and chat history), **View Logs**, auto-update toggle and **Exit**.

## AI Study Assistant

Click the chat icon next to **GPA**. Questions in plain Vietnamese work, with or without diacritics.

| You ask | The assistant does |
| --- | --- |
| "What classes do I have tomorrow?" | Reads the saved schedule and lists sessions, rooms and periods |
| "How many credits does my major still need?" | Compares earned credits with the curriculum for your major and cohort |
| "If I raise course X and Y to B+, what is my GPA?" | Simulates both together with fixed formulas, no guessed numbers |
| "What was my training score last semester?" | Reads it from the semester summary |
| "Does retaking PE lower my degree class?" | Looks up the regulation and cites article and page |

- **Connection:** default server or your own **Custom API** (OpenAI, Gemini, Groq, 9router, local Ollama). **Test connection** shows status and ping (ms) next to the button.
- **History:** chats stay on your machine, encrypted per account, and are deleted on logout or account switch.
- **Numbers:** every GPA, score and credit figure is computed by tools before it reaches the answer, and any mismatch with the data is blocked.

| AI receives | AI never receives |
| --- | --- |
| Your question | Password, login cookies |
| Schedule and grade facts needed for it (when sharing is on) | Student ID, name, national ID, phone, email, address |
| Cohort, major, specialization, program type | Anything while the sharing switch is off |

> [!TIP]
> The default server runs on shared GPU hardware with a queue, so it can be slow at times. Switch to a Custom API in AI Settings for 1-3 second replies.

## FAQ and Troubleshooting

### FAQ

| Question | Answer |
| --- | --- |
| Is it free? | Yes, open-source under the MIT License. |
| Does it store my password? | No. Only a session cookie, encrypted with Windows Credential Manager or `safeStorage`. |
| Why do I sign in again sometimes? | UNETI cookies expire. Sign in again when that happens. |
| Does it work offline? | Yes. Saved schedules work for up to 30 days, with a warning after 6 hours. |
| Where is data stored? | In `%APPDATA%/uneti-schedule-widget/`. Logging out wipes cookies, schedule, grades and chat history. |
| Can the AI assistant see my password or student ID? | No. Only your question and the schedule/grade facts needed are sent, and only when sharing is on. See [AI Study Assistant](#ai-study-assistant) for the full table. |
| Does a Custom API cost money? | That depends on the provider you pick. The default server and Ollama on your own machine are free. |
| Is there a macOS or Linux build? | Not yet, Windows 10/11 (64-bit) only. |

### Troubleshooting

| Problem | Fix |
| --- | --- |
| Login window does not open | Check your connection, try the student portal in a browser, restart the app. Still failing: right-click tray, choose **Logout**, try again. |
| Schedule or grades do not match the portal | Click **Refresh** in that tab. Schedule still off: right-click tray, choose **Clear Schedule Data** and refresh, or open **View Logs**. |
| Changing weeks sends you to login | The cookie expired, sign in again. |
| "You are Offline" will not go away | Wait 5-10 seconds and click **Refresh**. Otherwise right-click tray, choose **Exit** and reopen. |
| Auto-update fails | Exit the app, download the latest installer from [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases) and install over the old version. |
| Does not start with Windows | Right-click tray, turn off **Start with Windows**, wait 2 seconds, turn it on again. |
| AI is slow or shows a connection error | Open settings in the assistant and use **Test connection** to see ping. If the default server is busy, switch to a Custom API. |

> [!TIP]
> Still stuck? Open an [issue](https://github.com/hoaug-tran/uneti-schedule-app/issues) or email me, and attach the output of **View Logs** (logs are already scrubbed of sensitive data).

## Development

### Requirements

- Windows 10/11 (64-bit)
- Node.js 22.12 or newer
- pnpm (recommended) or npm. The repo ships both `pnpm-lock.yaml` and `package-lock.json`, CI uses npm.

### Run from source

```bash
git clone https://github.com/hoaug-tran/uneti-schedule-app.git
cd uneti-schedule-app
pnpm install
pnpm dev
```

With npm, use `npm ci` and `npm run dev` instead.

### Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Run the app in development mode |
| `pnpm check` | Syntax-check all source files |
| `pnpm test` | Run all unit tests (Node test runner) |
| `pnpm build --publish never` | Build the NSIS installer into `dist/`, generate release notes from CHANGELOG and verify the installer afterwards |
| `pnpm update-server` | Start a local update server at `http://localhost:8080` |
| `pnpm release:notes` | Extract the current version's CHANGELOG section into `dist/release-notes.md` |

Electron UI plus AI flow check (offline, uses mock data):

```bash
pnpm exec electron scripts/ai-ui-smoke.cjs
```

### Project layout

```text
app/        Renderer UI, GPA logic, UNETI portal fetchers, regulation knowledge
main/       Electron main process, IPC, security, updater, all AI code
scripts/    AI gateway, syntax check, release notes, build verification, smoke tests
test/       Unit and regression tests
training/   Dataset and Modelfile for the Ollama model
docs/       Technical docs
assets/     README images
```

### Running your own AI gateway

The default AI server runs `scripts/ai-gateway.js` in front of Ollama and only allows the 10 read-only tools. To host your own:

```bash
ollama pull qwen3:8b
node scripts/ai-gateway.js
```

Main environment variables: `UNETI_AI_PORT`, `UNETI_AI_MODEL`, `UNETI_AI_EMBED_MODEL`, `UNETI_AI_GATEWAY_TOKEN`, `OLLAMA_URL`. Then open AI Settings in the app, choose **Custom API** and enter the gateway address. Details are in [AI Assistant architecture](docs/ai/ARCHITECTURE.md).

### Tech stack

Electron 44.x, JavaScript (ES Modules), JSON local storage, Keytar and `safeStorage` for encryption, Lucide Icons, plain CSS.

### More docs

- [CHANGELOG](CHANGELOG.md)
- [AI Assistant architecture](docs/ai/ARCHITECTURE.md) (Vietnamese)
- [Local update server testing](docs/TEST_UPDATE_SERVER.md) (Vietnamese)

## License and Contact

Released under the [MIT License](LICENSE).

**Trần Kính Hoàng (hoaug)** | [GitHub](https://github.com/hoaug-tran) | [Facebook](https://facebook.com/hoaugtr) | hi@trkhoang.com

<div align="center">

Made with ❤️ by Trần Kính Hoàng, Student / Staff at the University of Economics - Technology for Industries (UNETI)

</div>
