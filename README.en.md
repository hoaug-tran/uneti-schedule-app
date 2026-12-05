# UNETI Schedule Widget

[Tiếng Việt](README.md) | English

A Windows desktop app for UNETI students to check class schedules, inspect grades, plan GPA targets, and ask study questions quickly from the system tray.

![Version](https://img.shields.io/github/package-json/v/hoaug-tran/uneti-schedule-app?label=Version&style=for-the-badge&color=16a34a)
![Platform](https://img.shields.io/badge/platform-Windows-2563eb?label=Platform&style=for-the-badge)

---

## Introduction

I built this widget to make checking my UNETI schedule and grades faster. Instead of opening a browser, signing into the student portal, and clicking through several pages every time - especially when the portal is slow or down - everything is one click away in the system tray.

Schedules and transcripts are cached locally, so you can still view saved data offline. While the app is running with an active session and internet connection, it refreshes the current week every hour and next week every 6 hours. You can also refresh manually at any time.

## Screenshots

<p align="center">
  <img src="assets/img/regular.png" width="100%" />
</p>
<p align="center"><em>Weekly class schedule</em></p>

<p align="center">
  <img src="assets/img/exam.png" width="100%" />
</p>
<p align="center"><em>Exam schedule</em></p>

<p align="center">
  <img src="assets/img/gpa.png" width="100%" />
</p>
<p align="center"><em>Transcript and GPA summary</em></p>

<p align="center">
  <img src="assets/img/course-detail.png" width="100%" />
</p>
<p align="center"><em>Course grade breakdown and score calculator</em></p>

<p align="center">
  <img src="assets/img/aim.png" width="100%" />
</p>
<p align="center"><em>GPA simulation and rank projection</em></p>

<p align="center">
  <img src="assets/img/suggest.png" width="100%" />
</p>
<p align="center"><em>Course improvement suggestions for target GPA</em></p>

<p align="center">
  <img src="assets/img/ai-assistant.png" width="100%" />
</p>
<p align="center"><em>AI Study Assistant with local chat history</em></p>

<p align="center">
  <img src="assets/img/ai-settings.png" width="100%" />
</p>
<p align="center"><em>AI connection settings and data sharing controls</em></p>

## Main Features

- Weekly class and exam schedule with Vietnam-timezone class reminders
- Background refresh: current week every 1 hour, next week every 6 hours, plus offline cache support
- Official transcript sync with 4.0 and 10.0 GPA calculation; automatically merges retaken/improved attempts using the highest grade (Decision 832) and separates non-GPA courses (PE, Defense Education...)
- Click any course to inspect component scores, previous attempts, and use the built-in score calculator (40/60 formula for theory/combined courses, equal-weight average for practice courses)
- Two-way GPA simulator (letter grades or 10-point inputs) and minimum-course improvement planner for target ranks (Excellent, Good, Fair)
- Built-in AI Study Assistant for schedule/exam lookup, grades, training points, curriculum credit progress, multi-course GPA simulation, and UNETI Decision 832 regulations; works with the default server or custom APIs (OpenAI-compatible, Gemini, Groq, 9router, Ollama) with OS-encrypted local chat history
- Dark/Light themes, Vietnamese/English UI, system tray access, and automatic update checks every 6 hours

## Installation

### Requirements

- Windows 10/11 (64-bit)

### How to Install

1. Download the `.exe` installer from [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases)
2. Run the installer
3. Open the app and sign in with your UNETI student account

> [!IMPORTANT]
> An internet connection is required for the first login. After data is cached, the app works offline.

## Notice and Disclaimer

> [!IMPORTANT]
> **DISCLAIMER**
>
> This is an independent open-source project and is **NOT** affiliated with, endorsed by, or connected to **UNETI** (University of Economics - Technology for Industries).
>
> The app retrieves schedule and grade data from the student portal using the logged-in user's own session. Use it at your own risk. The author is not responsible for display discrepancies, missed classes/exams, or other issues.

> [!NOTE]
> The installer is currently unsigned, so Windows may show "Unknown Publisher". Download only from this repository's Releases page and verify the version before installing.

## Usage

### Login

Opening the app for the first time shows the UNETI login window. Sign in directly on the university's login page.

> [!NOTE]
> Passwords are never stored. Only encrypted session cookies are saved via Windows Credential Manager or OS-level encryption.

### View Schedule

After signing in, your current week loads automatically. Use **Previous** and **Next** to browse weeks, or **Current** to jump back.

### Grades, Course Details, and GPA Planning

1. Click **GPA** in the top bar.
2. The app syncs your official grades, semester summaries, and curriculum from the UNETI portal. Retaken and improved courses are deduplicated to keep the highest grade (Decision 832, Article 11), with a summary strip tracking debt credits, improved courses, and the Article 25 retake credit ratio.
3. **Course details**: Click any course name to view attendance, weight-1/weight-2 scores, practice scores, exam scores, and previous attempts (collapsed by default).
4. **Per-course score calculator**: Inside course details, test hypothetical scores to see the minimum exam score (`0.4 × Process + 0.6 × Exam` for theory/combined courses) or next lab score (equal-weight average for practice courses) needed for `D`, `C`, `B`, `B+`, or `A`.
5. **GPA simulation and planning**: Pick a target rank (**Excellent ≥ 3.60**, **Good ≥ 3.20**, **Fair ≥ 2.50**), click **Auto Suggest** to find the fewest courses to improve, or adjust individual course grades directly. Click **Reset** to restore actual grades.
6. Non-GPA subjects (PE, Defense Education, entrance English tests...) are separated automatically and excluded from cumulative GPA.

### AI Study Assistant

Click the chat icon next to **GPA** to open the Study Assistant inside the widget:

- **Academic lookup**: Ask about daily/weekly schedules, exam dates, course grades, training points, pending/failed courses, and graduation credit progress matched to your own major and cohort.
- **GPA simulation & regulations**: Simulate multiple course improvements at once, plan target GPA paths, and look up UNETI Decision 832 rules with article and page citations.
- **Flexible AI providers**: Use the built-in default server or configure a **Custom API** (OpenAI-compatible providers like OpenAI, Gemini, Groq, 9router, or local Ollama). **Test connection** checks availability and shows ping latency (ms) inline before saving.
- **Local history & privacy**: Conversations are stored locally, encrypted per account with OS storage, and cleared on logout or account switch. You can toggle academic data sharing anytime in AI Settings; passwords, cookies, and personal identifiers are never sent.

> [!TIP]
> The default server runs on shared GPU hardware with a request queue, so replies can take longer under load. Switch to a Custom API in AI Settings for instant 1-3s responses.

### Refresh Data

Click **Refresh** to fetch the latest schedule or grades from the portal. Manual refresh is recommended before exam days or course registration.

### Tray Menu

Right-click the tray icon to access:

- **Start with Windows**: Launch automatically at sign-in
- **Clear Schedule Data**: Remove cached schedules if something looks stale
- **Logout**: Sign out and delete cookies, schedules, grades, and chat history
- **View Logs**: Open log files for troubleshooting
- **About**: View version and developer info
- **Auto Check Update**: Toggle automatic update checks (on by default)
- **Exit**: Quit the app completely

## FAQ

**Q: Is the app free?**  
A: Yes, completely free and open-source under the MIT License.

**Q: Does the app store my password?**  
A: No. Only encrypted session cookies are stored locally on your machine.

**Q: Does the AI assistant send my password or personal information?**  
A: No. Only your question and the minimal schedule/grade facts needed are sent when academic data sharing is enabled. Passwords, cookies, student IDs, phone numbers, emails, and ID numbers are never transmitted.

**Q: Why do I need to sign in again sometimes?**  
A: UNETI session cookies expire periodically. Sign in again once expired to resume syncing.

**Q: The default AI server feels slow - what can I do?**  
A: The default server processes requests sequentially on shared GPU hardware. Open AI Settings and switch to a Custom API (OpenAI, Gemini, Groq, 9router, or your own Ollama instance) for faster responses.

**Q: Does it work offline?**  
A: Yes. Saved schedules remain usable for up to 30 days (with a staleness notice after 6 hours). Sync resumes once you are back online with a valid session.

**Q: Where is data stored?**  
A: `%APPDATA%/uneti-schedule-widget/`. Cookies, API keys, and chat history are protected using Windows Credential Manager or Electron `safeStorage`.

## Troubleshooting

### Cannot Login

1. Check your internet connection
2. Verify you can sign in to the UNETI student portal in your browser
3. Restart the app
4. Right-click tray → Logout → Try again

### Incorrect or Missing Schedule / Grades

1. Click **Refresh** in the Schedule or GPA tab
2. If still off: Right-click tray → Clear Schedule Data → Refresh
3. Check logs: Right-click tray → View Logs

### Week Navigation Redirects to Login

Your session cookie has expired. Sign in again.

### "You are Offline" Banner Does Not Clear

1. Wait 5-10 seconds for network detection to recover
2. Click **Refresh**
3. If it persists: Right-click tray → Exit → Reopen the app

### Auto-Update Fails

Possible causes include unstable internet, antivirus/Windows Defender blocking file writes, or interrupted downloads.

1. Exit the app completely
2. Download the latest installer from [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases)
3. Install over the existing version (no need to uninstall first)

### App Does Not Start with Windows

1. Right-click tray → Disable **Start with Windows**
2. Wait 2 seconds and enable it again
3. Restart Windows to verify

> [!WARNING]
> If the issue persists, open an [issue](https://github.com/hoaug-tran/uneti-schedule-app/issues) on GitHub or reach out via email.

## Development

### Tech Stack

- Electron 44.x
- JavaScript (ES Modules)
- JSON local storage for schedules, grades, and settings
- Keytar and Electron `safeStorage` for cookies, API keys, and chat history
- Lucide Icons & Vanilla CSS

### Setup

```bash
git clone https://github.com/hoaug-tran/uneti-schedule-app.git
cd uneti-schedule-app
npm ci
npm run dev
```

### Test and Build

```bash
npm run check
npm test
npm run build -- --publish never
```

Build artifacts are written to `dist/`. GitHub Release notes are generated from the matching version section in [CHANGELOG.md](CHANGELOG.md).

Additional docs (Vietnamese):
- AI Study Assistant architecture: [ARCHITECTURE.md](docs/ai/ARCHITECTURE.md)
- Local update server testing: [TEST_UPDATE_SERVER.md](docs/TEST_UPDATE_SERVER.md)

## License

MIT License - see [LICENSE](LICENSE).

## Contact

**Trần Kính Hoàng (hoaug)**

- GitHub: [@hoaug-tran](https://github.com/hoaug-tran)
- Facebook: [hoaugtr](https://facebook.com/hoaugtr)
- Email: hi@trkhoang.com

---

Made with ❤️ by Trần Kính Hoàng - Student of the University of Economics - Technology for Industries (UNETI).
