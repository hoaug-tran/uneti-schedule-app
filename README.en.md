<div align="center">
  <img src="app/assets/uneti.webp" alt="UNETI Schedule Widget" width="64" />
  <h1>UNETI Schedule Widget</h1>
  <p>Windows desktop widget for UNETI students: quick weekly schedules &amp; exam lookup, detailed per-course grades &amp; GPA planner, and a built-in AI Study Assistant for schedules, transcripts, and Decision 832 rules.</p>

  <p>
    <img src="https://img.shields.io/github/package-json/v/hoaug-tran/uneti-schedule-app?label=Version&style=for-the-badge&color=16a34a" alt="Version" />
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-2563eb?style=for-the-badge" alt="Platform" />
    <img src="https://img.shields.io/badge/Language-Vietnamese%20%7C%20English-7c3aed?style=for-the-badge" alt="Language" />
  </p>

  <p>
    <a href="#features">Features</a> |
    <a href="#screenshots">Screenshots</a> |
    <a href="#installation">Install</a> |
    <a href="#quick-guide">Guide</a> |
    <a href="#faq--troubleshooting">FAQ &amp; Fixes</a> |
    <a href="README.md">Tiếng Việt</a>
  </p>
</div>

> [!CAUTION]
> **DISCLAIMER**
>
> This is an independent open-source project and is **NOT** affiliated with, endorsed by, or connected to **UNETI** (University of Economics - Technology for Industries).
>
> The app accesses the student portal using the signed-in user's own session to fetch schedule and grade data. Use it at your own risk; the author is not responsible for display discrepancies, missed classes/exams, or other issues.

---

## Introduction

I built this widget so checking UNETI schedules and grades takes one click from the system tray instead of opening a browser, signing into the portal, and waiting on slow pages.

Alongside offline weekly schedules and exams, the app includes **detailed per-course grade breakdowns** (automatically handling `40/60` theory/combined formulas and equal-weight practice averages) plus a **built-in AI Study Assistant**. You can ask the assistant about tomorrow's classes, check training points, inspect remaining curriculum credits for your exact major and cohort, simulate improving multiple courses at once, or look up UNETI Decision 832 regulations with article and page citations.

## Features

| Area | Details |
| --- | --- |
| **Schedule & Exams** | Weekly view, Vietnam-timezone reminders, background refresh (current week every 1h, next week every 6h), offline cache up to 30 days. |
| **Transcript & GPA** | Official 4.0 and 10.0 GPA per semester and cumulative; deduplicates retaken/improved attempts by highest score (Decision 832 Art. 11); separates non-GPA subjects (PE, Defense Education...); tracks debt credits and Art. 25 retake ratio. |
| **Course Details** | Click any course to inspect attendance, weight-1/weight-2 scores, lab scores, exam scores, previous attempts, and minimum required exam/lab scores for `D`, `C`, `B`, `B+`, and `A`. |
| **GPA Planner** | Pick a target rank (**Excellent ≥ 3.60**, **Good ≥ 3.20**, **Fair ≥ 2.50**), auto-suggest the fewest courses to improve, or simulate individual courses in real time. |
| **AI Study Assistant** | Ask about schedules, exams, grades, training points, major curriculum progress, multi-course GPA simulations, and Decision 832 rules. Works with the default server or custom APIs (OpenAI-compatible, Gemini, Groq, 9router, local Ollama). |
| **Privacy & UI** | OS-encrypted local chat history per account, opt-in academic data sharing toggle, no password storage; Dark/Light themes, Vietnamese/English UI, auto-update checks every 6 hours. |

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/img/regular.png" alt="Weekly class schedule" /><br />
      <sub>Weekly class schedule</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/img/exam.png" alt="Exam schedule" /><br />
      <sub>Exam schedule</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/img/gpa.png" alt="Transcript and GPA" /><br />
      <sub>Transcript and GPA summary</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/img/course-detail.png" alt="Course details and score calculator" /><br />
      <sub>Course breakdown &amp; score calculator</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/img/aim.png" alt="GPA simulation" /><br />
      <sub>GPA simulation &amp; rank projection</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/img/suggest.png" alt="Course suggestions" /><br />
      <sub>Course improvement suggestions</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/img/ai-assistant.png" alt="AI Study Assistant" /><br />
      <sub>AI Study Assistant &amp; chat history</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/img/ai-settings.png" alt="AI settings" /><br />
      <sub>AI connection settings &amp; data consent</sub>
    </td>
  </tr>
</table>

## Installation

Requires **Windows 10/11 (64-bit)** and internet access for the initial sign-in.

1. Download the latest `.exe` installer from [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases).
2. Run the installer and open the app.
3. Sign in directly on the UNETI login page to load your schedule and grades.

> [!NOTE]
> The installer is unsigned, so Windows may display "Unknown Publisher". Only download from this repository's Releases page and check the version before installing.

## Quick Guide

### 1. Schedule & System Tray
- After sign-in, the current week loads automatically. Use **Previous** / **Next** to browse weeks and click **Refresh** before exam days or registration.
- Right-click the tray icon to toggle **Start with Windows**, **Clear Schedule Data**, **Logout** (clears cookies, schedule, grades, and chat history), **View Logs**, **Auto Check Update**, or **Exit**.

### 2. Transcript, Course Details & GPA Planner
- Open the **GPA** tab for cumulative/semester GPAs and pending courses. Retaken and improved courses automatically resolve to the highest score.
- Click any course name to view full component scores, previous attempts, and the interactive calculator (`0.4 × Process + 0.6 × Exam` for theory/combined courses; equal-weight average for practice courses).
- Select a target rank and click **Auto Suggest**, or enter projected scores / letter grades on individual courses for live GPA updates.

### 3. AI Study Assistant
- Click the chat icon next to **GPA** to open the assistant. Ask naturally: *"What classes do I have tomorrow?"*, *"How many credits does my major require?"*, *"If I improve Course X and Course Y to B+, what is my GPA?"*, *"Does retaking PE count toward degree downgrade?"*, or *"What was my training score last semester?"*.
- Open AI Settings to switch between the **Default server** and a **Custom API** (OpenAI, Gemini, Groq, 9router, or local Ollama). **Test connection** checks availability and shows ping (`ms`) inline before saving.
- Use the **Allow AI to read academic records** switch to control data sharing; turning it off restricts AI to local regulation lookup. Passwords, cookies, and personal identifiers (name, student ID, national ID, phone, email...) are never transmitted.

> [!TIP]
> The default AI server runs on shared GPU hardware with a queue, so responses can slow down under load. Switch to a **Custom API** in AI Settings for 1-3s replies.

## FAQ & Troubleshooting

<details>
<summary><strong>Frequently Asked Questions (FAQ)</strong></summary>

- **Is it free?** Yes, free and open-source under the MIT License.
- **Does it store my password?** No. Only encrypted session cookies are stored via Windows Credential Manager / Electron `safeStorage`.
- **Does the AI send personal details?** No. Only your question and relevant schedule/grade facts are sent when sharing is enabled; passwords, cookies, student IDs, and PII are never sent.
- **Why do I have to sign in again sometimes?** UNETI session cookies expire periodically; sign in again once expired.
- **Does it work offline?** Yes. Cached schedules remain usable for up to 30 days (with a staleness notice after 6 hours).
- **Where is data stored?** `%APPDATA%/uneti-schedule-widget/`. Cookies, API keys, and chat history are OS-encrypted.

</details>

<details>
<summary><strong>Common Troubleshooting</strong></summary>

- **Login window does not open**: Check internet access, verify the UNETI portal works in your browser, restart the app, or right-click tray -> **Logout** -> try again.
- **Schedule or grades look outdated**: Click **Refresh** in the matching tab. For schedules: right-click tray -> **Clear Schedule Data** -> refresh again, or check **View Logs**.
- **Navigating weeks redirects to login**: Session cookie expired; sign in again.
- **"You are Offline" banner stays visible**: Wait 5-10 seconds and click **Refresh**, or right-click tray -> **Exit** and reopen.
- **Auto-update fails**: Exit the app completely, download the latest installer from [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases), and install over the existing version.
- **Does not start with Windows**: Right-click tray -> disable **Start with Windows**, wait 2 seconds, and re-enable it.

If the issue persists, open an [issue](https://github.com/hoaug-tran/uneti-schedule-app/issues) on GitHub or send an email.

</details>

## Development

Stack: Electron 44.x, JavaScript (ES Modules), JSON local store, Keytar + Electron `safeStorage`, Lucide Icons, Vanilla CSS.

```bash
git clone https://github.com/hoaug-tran/uneti-schedule-app.git
cd uneti-schedule-app
npm ci
npm run dev
```

Check, test, and build installer (output in `dist/`):

```bash
npm run check
npm test
npm run build -- --publish never
```

More docs (Vietnamese): [CHANGELOG.md](CHANGELOG.md) | [AI Assistant Architecture](docs/ai/ARCHITECTURE.md) | [Local Update Server Testing](docs/TEST_UPDATE_SERVER.md).

## License & Contact

Released under the [MIT License](LICENSE).

**Trần Kính Hoàng (hoaug)** - GitHub: [@hoaug-tran](https://github.com/hoaug-tran) | Facebook: [hoaugtr](https://facebook.com/hoaugtr) | Email: hi@trkhoang.com

---

Made with ❤️ by Trần Kính Hoàng - Student of the University of Economics - Technology for Industries (UNETI).
