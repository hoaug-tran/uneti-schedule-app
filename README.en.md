<div align="center">

# UNETI Schedule Widget

Your UNETI schedule, grades, and GPA plans on Windows. Written in Rust, with a 5.6 MB installer.

[![Release](https://img.shields.io/github/v/release/hoaug-tran/uneti-schedule-app?style=flat-square&color=16a34a)](https://github.com/hoaug-tran/uneti-schedule-app/releases/latest)
![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011-2563eb?style=flat-square)
[![MIT](https://img.shields.io/badge/License-MIT-555?style=flat-square)](LICENSE)

**[Download the latest release](https://github.com/hoaug-tran/uneti-schedule-app/releases/latest)**

[Installation](#installation) | [Screenshots](#screenshots) | [Usage](#usage) | [AI assistant](#ai-study-assistant) | [Development](#development) | [Tiếng Việt](README.md)

</div>

## Notice and Disclaimer

> [!IMPORTANT]
> **DISCLAIMER**
>
> This project is an independent open-source initiative and is **NOT** affiliated with, endorsed by, or connected to **UNETI** (University of Economic and Technical Industries).
>
> The application accesses the student portal with your signed-in session to retrieve schedule data for the authenticated user. Use this application at your own risk. The author(s) accept no responsibility for any errors, missed classes, or other issues resulting from the use of this software.

## Introduction

I wrote this widget to make checking my UNETI schedule more convenient. Instead of opening a browser and signing in to the student portal every time, I can open it from the system tray. Saved schedules remain available when I am offline or the university website is unavailable.

The app also includes grades, course details, GPA simulations, and an AI assistant for questions about academic records and UNETI regulations. While running with a connection and a valid session, it refreshes the schedule every hour between 6 a.m. and midnight. You can also click **Refresh** whenever you need an update.

## What’s in the widget?

- **Class and exam schedules.** Browse by week, get a notification about 20 minutes before a class or exam, and view saved schedules offline.
- **Grades and course details.** Track semester and cumulative GPA on 4-point and 10-point scales, score components, and previous attempts. Non-GPA courses are listed separately.
- **GPA planning.** Try projected grades, calculate the exam score you need, and find a plan for your target GPA.
- **AI study assistant.** Ask about schedules, grades, credit progress, and UNETI regulations using the default server or a custom API.

The app supports light and dark themes, Vietnamese and English, and starting with Windows. When automatic updates are enabled, it checks for releases every six hours.

## Lighter than version 1.9

Version 1.9 ran on Electron, so it shipped with a whole browser. Version 2.0 is rewritten in Rust and draws its own interface on the GPU.

| | 1.9 (Electron) | 2.0 (Rust) |
| --- | --- | --- |
| Installer | 117 MB | 5.6 MB |
| Installed size | 376 MB | 19 MB |
| RAM while open | 273 MB | about 90 MB |
| RAM while in the tray | 271 MB | 19 - 51 MB |
| Start time | 0.9 s | 0.4 s |
| Processes | 4 | 1 |

<sub>Measured on one Ryzen 9 5900HX laptop with Windows 11; RAM is private process memory. The first start after booting is slower, about 0.7 - 1.1 s. Other computers will give other numbers.</sub>

## Screenshots

<p align="center">
  <a href="assets/img/regular.png"><img src="assets/img/regular.png" width="48%" alt="Weekly class schedule" /></a>
  <a href="assets/img/exam.png"><img src="assets/img/exam.png" width="48%" alt="Exam schedule" /></a>
  <br />
  <sub>Class and exam schedules</sub>
</p>

<p align="center">
  <a href="assets/img/gpa.png"><img src="assets/img/gpa.png" width="48%" alt="Grades and GPA" /></a>
  <a href="assets/img/course-detail.png"><img src="assets/img/course-detail.png" width="48%" alt="Course details" /></a>
  <br />
  <sub>Grades and course details</sub>
</p>

<p align="center">
  <a href="assets/img/aim.png"><img src="assets/img/aim.png" width="48%" alt="GPA simulation" /></a>
  <a href="assets/img/suggest.png"><img src="assets/img/suggest.png" width="48%" alt="Grade-improvement suggestions" /></a>
  <br />
  <sub>GPA simulation and suggested courses to improve</sub>
</p>

## Installation

The app supports **Windows 10/11 (64-bit)**.

1. Download the `.exe` file from the [latest release](https://github.com/hoaug-tran/uneti-schedule-app/releases/latest).
2. Run the installer and follow the setup instructions.
3. Open the app and sign in with your UNETI account.

> [!IMPORTANT]
> You need an internet connection for the first login. After that, saved schedules remain available offline for up to 30 days.

> [!NOTE]
> The current installer is unsigned, so Windows may display "Unknown Publisher". Download only from this project’s Releases page and check the version before installing.

> [!NOTE]
> The app uses Microsoft Edge WebView2 only to open the UNETI sign-in page. It is included in Windows 11 and most Windows 10 installations. If it is missing, the app says so when you sign in and links to the Microsoft download.

### Upgrading from version 1.9

Version 2.0 is installed per user and does not need administrator rights. On first launch it copies your session, schedules, grades, chat history, API key, and settings from the old version, then removes the old version. If the old version was installed for all users, Windows asks for administrator permission once to remove it; you can decline and uninstall it yourself later.

The old version's data is kept until the next update or until you sign out.

## Usage

### Sign in and view your schedule

Click **Login** to open the UNETI sign-in page, then enter your usual student portal username and password.

> [!NOTE]
> You type your password on the UNETI page. The app only stores the session cookies, encrypted with Windows DPAPI for your Windows account.

Your schedule appears after you sign in. Use **Previous** and **Next** to move between weeks, and **Current** to return to this week.

Click **Refresh** to retrieve the latest schedule from the student portal. Even with automatic refresh, check for changes before exams or other important dates.

Clicking outside the window or choosing **Minimize** hides the app in the system tray, where it keeps running to send reminders. Click the tray icon to reopen it where you left off. Press `Esc` to go back and `Ctrl+W` to hide the window.

### Grades and GPA planning

1. Click **GPA** in the navigation bar.
2. The app automatically fetches your official academic history from UNETI student portal and computes your 4.0 and 10.0 scale GPA (per semester and cumulative). Ongoing semesters display registered credits and pending courses.
3. **Choose Target**: Select your desired academic honors goal (**Excellent ≥ 3.60**, **Good ≥ 3.20**, **Fair ≥ 2.50**).
4. **Auto Suggestion**: Click **Auto suggest**, and the app will select the fewest courses among the evaluated options that need an A grade to achieve your target.
5. **Custom Simulation**: You can customize target letter grades (A, B+, B, C, D) directly via the dropdown, or type a score in the **Projected** field. Changing one updates the other and the summary table above. Click **Reset Projected** to return to your actual scores.
6. Non-GPA subjects (such as Physical Education, Defense Education, TOEIC entrance tests...) are automatically classified and excluded from GPA calculation.

**Course details.**

Click a course name in the transcript to see score components, final grades, and previous attempts. You can calculate the exam score needed for D, C, B, B+, or A, or enter a projected score to try a different outcome.

Theory and combined courses use `0.4 × coursework + 0.6 × exam`; practical courses use the arithmetic mean of their score components. Simulations run locally and do not change official grades on the student portal.

### System tray options

Right-click the system tray icon to open the menu:

- **Start with Windows**: Open the app when you sign in to Windows
- **Clear Schedule Data**: Delete cached schedules (use when schedule is corrupted)
- **Clear User Data (Logout)**: Sign out and delete the session, schedules, grades, chat history, and API key from this computer
- **View Logs**: Open the log file to find the cause of an error. Logs are kept for 7 days
- **About**: Developer, GitHub page, and contact email
- **Auto CheckUpdate**: Tell you when a new version is available (enabled by default)
- **Exit**: Quit app

## AI study assistant

You can open the assistant using the chat icon next to **GPA**. It uses your academic records to answer questions about schedules, grades, credit progress, and UNETI regulations.

Ask in Vietnamese, with or without diacritics, or in English. For example:

- "What classes do I have tomorrow, and in which rooms?"
- "How many more credits do I need to complete my program?"
- "What would my GPA be if I improved these two courses to B+?"
- "Can I reach 3.2 if I get B+ in every course this semester?"
- "What was my conduct score last semester?"
- "Does retaking Physical Education lower my degree classification?"
- "With a process score of 7, what exam score do I need for a B?"
- "How many classes have I missed, and could I be barred from the exam?"
- "Did I meet the scholarship conditions last semester?"

The assistant can look up schedules, grades, attendance, credit progress for your major, specialization, and cohort; simulate several courses together; work out required exam scores; and examine academic trends. Its regulation library covers UNETI's Decision 832 and the university's public documents on conduct scores, scholarships, tuition exemptions, discipline, procedures, and the library.

<p align="center">
  <a href="assets/img/ai-assistant.png"><img src="assets/img/ai-assistant.png" width="80%" alt="AI study assistant and conversation history" /></a>
</p>

**How it handles academic data**

Common Vietnamese questions about schedules, grades, attendance, credits, and GPA simulations are answered directly from your data without reaching the model. Common regulation questions are answered from the source documents, with the source shown. GPA, projected grades, and credits are calculated by application tools rather than relying on the language model to do the arithmetic. The agent has eleven read-only tools for retrieving records, planning GPA targets, running simulations, and searching regulations.

The application checks numerical claims against tool results. It can revise an answer or fall back to tool data if a discrepancy is detected. For regulations, it can cite source documents, articles, and page numbers when available in its knowledge base. These checks reduce errors; they do not guarantee that every AI response is correct. If data is missing, refresh the timetable or transcript before asking again.

See the [AI architecture documentation](docs/ai/ARCHITECTURE.md) for the agent, knowledge retrieval, tools, and verification flow (in Vietnamese).

**Connection settings**

- **Default server:** use the project's AI infrastructure without supplying your own API key. The server shares GPU resources and uses a queue, so response times may vary.
- **Custom API:** use an OpenAI-compatible endpoint (for example, OpenAI, Gemini, Groq, or 9router through a compatible API), or run Ollama locally. Enter the endpoint, model, and API key if required by the provider.

Open **AI Settings** and use **Test connection** to check availability and latency. Custom API costs depend on your provider. Local Ollama does not require a paid API, but uses your machine's resources.

<p align="center">
  <a href="assets/img/ai-settings.png"><img src="assets/img/ai-settings.png" width="72%" alt="AI connection settings" /></a>
</p>

## Data and privacy

The application uses your student portal session and does not store your password. Local data is kept under `%APPDATA%\com.hoaug.uneti.schedule\`.

**Data stored on your device**

- Session cookies, custom API keys, and chat history are encrypted with Windows DPAPI. Only the Windows account that saved them can decrypt them.
- Schedules, grades, and the student profile from the portal are stored as unencrypted JSON for offline viewing. Chat history is kept separately for each student account.
- Signing out triggers removal of cookies, cached schedules, grades, user information, the account's chat history, and the saved API key. It does not erase data held by an external AI provider.

**Data sent to AI services**

- When academic data sharing is enabled, your question, conversation context, and relevant records (schedules, grades, credits, major and cohort information, etc.) may be sent to the selected AI service.
- Identifying fields such as name, student ID, national ID, phone number, email, and address are excluded from the academic profile passed to AI. Passwords and session cookies are not used as model context. Do not include sensitive information in your questions.
- When sharing is disabled, the assistant does not send your question to the model for processing. It can only search local regulations or explain that sharing is required. Schedules and grades are not included in the AI context.

When using an external API, the provider's own data processing and retention policies apply. Relevant source files: [`assistant`](src/ai/assistant), [`chats.rs`](src/ai/assistant/chats.rs), and [`secret.rs`](src/storage/secret.rs).

## FAQ

- **Is the app free?**

  Yes, completely free and open-source.

- **Does the app store passwords?**

  No. The app only stores encrypted session cookies on your computer.

- **Why do I need to login again?**

  UNETI sessions expire. When your session expires, sign in again to retrieve new data.

- **Is the schedule accurate?**

  Schedules come from UNETI. Saved data may be outdated when a refresh fails or the app is offline; check the student portal when needed.

- **Does the app work offline?**

  Yes. Saved schedules remain available for up to 30 days, and the time of the last update is shown in the footer. Refresh resumes when the app has a connection and a valid session.

- **Where is data stored?**

  `%APPDATA%\com.hoaug.uneti.schedule\`. Cookies, API keys, and chat history are encrypted with Windows DPAPI.

- **Does uninstalling remove my data?**

  No, unless you choose to delete application data while uninstalling. That removes schedules, grades, your session, chat history, and settings, including anything left from version 1.9.

## Troubleshooting

**Cannot Login**

Click Login but login window doesn't open.

1. Check your internet connection. If the app says WebView2 is missing, click the message to download it from Microsoft
2. Check whether you can sign in to the UNETI student portal in your browser
3. Restart app
4. Right-click tray → Clear User Data (Logout) → Try again

**Incorrect or Missing Schedule**

Schedule doesn't match UNETI website.

1. Click "Refresh" button
2. If still wrong: Right-click tray → Clear Schedule Data
3. Check logs: Right-click tray → View Logs

**Week Navigation Redirects to Login**

Clicking Previous/Next redirects to login screen.

**Cause**: Cookies expired.

**Solution**: Sign in again to start a new session.

**Still Shows Offline With a Working Connection**

The message "You are Offline, schedule may not be up to date" stays on screen.

1. Wait 5-10 seconds
2. Click "Refresh" button
3. Restart app
4. If still not working, try Right-click tray → Exit → Open app

**App does not update automatically / Update failed**

The application does not update to a newer version automatically, or the update process fails.

**Possible causes**:
- Unstable or interrupted network connection
- File write permissions blocked by antivirus software or Windows Defender
- The downloaded update has the wrong signature, so the app refuses to install it
- An application or installer error; check the logs for details

**Solution**:
1. Fully exit the application
2. Visit the [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases) page
3. Download and install the **latest version**
4. Install it over the existing version. You do not need to uninstall first, and your data is kept

> [!NOTE]
> You may need to sign in again after upgrading if the session has expired or the stored data format has changed.

**App Doesn't Auto-Start**

"Start with Windows" enabled but doesn't auto-start.

1. Right-click tray → Disable "Start with Windows"
2. Wait 2 seconds
3. Right-click tray → Enable again
4. Restart computer to test

> [!WARNING]
> If you still encounter errors, please open an [issue](https://github.com/hoaug-tran/uneti-schedule-app/issues) on GitHub.

## Development

**Stack:**

- Rust, with an interface drawn on the GPU through Direct3D 11 by [GPUI](https://www.gpui.rs)
- WebView2 only for the UNETI sign-in page
- JSON for schedule and academic-result storage, Windows DPAPI for encryption
- Lucide Icons

| Folder | Contents |
| --- | --- |
| `src/ui/` | Interface: schedule, grades, assistant, and shared components |
| `src/app/` | Tray, sign-in, reminders, notifications, and updates |
| `src/uneti/` | Reads schedules and grades from the UNETI portal and stores them |
| `src/gpa/` | GPA calculation and planning |
| `src/ai/` | Study assistant |
| `src/electron/` | Copies data from version 1.9 and removes it |
| `resources/` | Icons, translations, and the assistant's knowledge base |
| `installer/` | NSIS installer |
| `scripts/release/` | Builds, signs, and prepares a release |
| `scripts/smoke/` | Drives the interface against a simulated UNETI portal |
| `scripts/ai-gateway.js` | Default AI server, runs on Node.js |

### Run from source

You need Node.js 22.12.0 or newer, [Rust](https://rustup.rs), and Visual Studio Build Tools with "Desktop development with C++". The Rust version is pinned in `rust-toolchain.toml`. Building the installer also requires [NSIS](https://nsis.sourceforge.io) 3.

```bash
git clone https://github.com/hoaug-tran/uneti-schedule-app.git
cd uneti-schedule-app
npm run dev
```

### Build

```bash
npm run build
```

The installer is written to `dist/`.

### Checks

```bash
npm run lint
npm test
```

Check the interface, sign-in, and AI assistant against a simulated UNETI portal and model on your machine:

```bash
cargo build --features ui-test
npm run test:smoke
```

The files in `tests/golden/` are results from the JavaScript version 1.9.6 and ensure that the Rust version computes the same values.

### Documentation

These documents are in Vietnamese.

- [App architecture](docs/ARCHITECTURE.md): modules, window lifecycle, local data, upgrading from 1.9
- [AI assistant architecture](docs/ai/ARCHITECTURE.md): tools, knowledge sources, running your own gateway
- [Releasing](docs/RELEASE.md): signing key, GitHub Actions, steps for a new version
- [Testing updates locally](docs/TEST_UPDATE_SERVER.md)

## License

MIT License - see [LICENSE](LICENSE) file.
