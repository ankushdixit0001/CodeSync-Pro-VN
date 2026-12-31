<div align="center">

<img src="icons/icon128.png" width="112" alt="CodeSync Pro logo">

# CodeSync Pro

**Solve it once. It lands on GitHub by itself.**

A Chrome extension that saves your accepted solutions from six coding platforms to your own GitHub repository.

[![Version](https://img.shields.io/badge/version-6.1.1-4f46e5?style=for-the-badge)](https://codesync-pro-bzog.onrender.com/download)
[![Manifest V3](https://img.shields.io/badge/manifest-v3-10b981?style=for-the-badge&logo=googlechrome&logoColor=white)](manifest.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-f59e0b?style=for-the-badge)](LICENSE)
[![Stars](https://img.shields.io/github/stars/ankushdixit0001/CodeSync-Pro-VN?style=for-the-badge&color=8b5cf6)](https://github.com/ankushdixit0001/CodeSync-Pro-VN/stargazers)

### [⬇️ Download the latest ZIP](https://codesync-pro-bzog.onrender.com/download)

[Features](#-features) · [Screenshots](#-screenshots) · [Plans](#-plans) · [Install](#-install) · [Update](#-update) · [How it works](#️-how-it-works) · [Privacy](#-privacy-and-permissions)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png">
  <img src="docs/images/dashboard-light.png" alt="CodeSync Pro dashboard: solved breakdown, platform progress and a 365-day consistency heatmap" width="900">
</picture>

<br>

<sub>Screenshots use demo data. A soft, layered “glass” interface in light and dark.</sub>

</div>

## 🧩 Supported platforms

<div align="center">

| <img src="icons/platforms/leetcode.svg" width="30" alt=""><br>LeetCode | <img src="icons/platforms/gfg.svg" width="30" alt=""><br>GeeksforGeeks | <img src="icons/platforms/codeforces.svg" width="30" alt=""><br>Codeforces | <img src="icons/platforms/codechef.svg" width="30" alt=""><br>CodeChef | <img src="icons/platforms/hackerrank.svg" width="30" alt=""><br>HackerRank | <b>CS</b><br>CSES |
| :---: | :---: | :---: | :---: | :---: | :---: |
| Auto-sync<br>+ import | Auto-sync<br>+ import | Auto-sync<br>+ import | Auto-sync<br>+ import | Auto-sync<br>+ import | Auto-sync<br>+ import |

</div>

## ✨ Features

| Feature | What it does |
| :--- | :--- |
| ⚡ **Auto-sync** | An accepted submission is committed with its code, problem statement and tags. If something fails, it is saved and sent again. |
| 📥 **History import** | Brings solutions you wrote earlier into your repository, without duplicates. Pause and resume any time. |
| 📚 **Practice sheets** | DSA A2Z, GFG 160 Days, GFG 450, DSA 185, Codeforces 90 Days and HackerRank Roadmap, each with article and video links. Solved problems are ticked from your repository; ticks and stars are saved on every device. |
| 📊 **Dashboard** | Solved breakdown, streak, 365-day commit heatmap, LeetCode rank, language stats and progress on each platform. |
| 🏆 **Leaderboard** | See where you rank against other public users — all-time, this month and this week. Your stats stay private until you switch it on. |
| 🎁 **Referrals** | Share your code; when a friend joins, you both get Premium days. Set your own custom code. |
| 🏷️ **Promo codes** | Redeem a code for Premium — handy for giveaways and festive drops. |
| 🔥 **Streak revive** | Missed a few days? Premium members can win the streak back by solving as many problems as the days missed. |
| 📝 **README stats** | Your solutions repository gets a summary with totals, streak and badges that updates itself. Anything you wrote there stays. |
| ♻️ **Better solutions** | Solve a problem again with different code and choose whether to replace the old one. |
| ⌨️ **Codeforces editor** | Write on the problem page; your code is attached to Codeforces' own Submit box. |
| 🪪 **Profile card** | A shareable image of your stats, or a live card for your GitHub profile README. |
| 💻 **Two devices** | One account works on two computers. |
| 🌗 **Layered glass UI** | A soft, frosted interface shared by the dashboard and the popup, in light and dark. |

## 📸 Screenshots

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/images/sheets.png" alt="Practice sheets"><br><b>Practice sheets</b></td>
    <td width="50%" align="center"><img src="docs/images/leaderboard.png" alt="Leaderboard"><br><b>Leaderboard</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/images/premium.png" alt="Premium, referrals and promo codes"><br><b>Premium &amp; referrals</b></td>
    <td width="50%" align="center"><img src="docs/images/dashboard-dark.png" alt="Dashboard in dark theme"><br><b>Dark theme</b></td>
  </tr>
</table>

## 💎 Plans

| | Free | Premium |
| :--- | :--- | :--- |
| LeetCode and GeeksforGeeks sync | Unlimited | Unlimited |
| Codeforces, CodeChef, HackerRank, CSES sync | 2 a day on each | Unlimited |
| History import | Latest 10 LeetCode solutions, once | Full history, all 6 platforms |
| Practice sheets | Not included | All 6 sheets, saved on every device |
| Leaderboard | View only | Full access + streak revive |

A submission over the daily limit is not lost. It waits in **Sync Logs** until you push it on another day or upgrade. The current price is shown in the extension's **Premium** tab; payment is by UPI and is checked by hand, so it can take some hours to activate. A **referral or promo code** can unlock or extend Premium straight away.

## 🚀 Install

1. [Download the ZIP](https://codesync-pro-bzog.onrender.com/download) and extract it. Keep the folder `codesync-pro-v6` in a permanent place.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose the `codesync-pro-v6` folder.
4. Log in with your email and the code you receive.
5. In **Settings**, press **Connect GitHub**, allow one repository, and choose it from the list.
6. Solve a problem. The accepted solution appears in your repository.

Needs Chrome 116 or newer. The server can take about a minute to answer the first request after a quiet period — the dashboard wakes it as soon as you open it.

## 🔄 Update

The extension looks for a new version by itself and shows a banner when there is one.

1. Press **Download ZIP** in the banner.
2. Extract it over your current `codesync-pro-v6` folder and replace the files.
3. Press **Reload**.

Your login, settings and waiting submissions stay.

## ⚙️ How it works

```mermaid
flowchart LR
    A[Accepted submission] --> B[Extension saves it]
    B --> C[CodeSync Pro server]
    C --> D{Already in your repo?}
    D -- No --> E[Commit to your GitHub]
    D -- Same code --> F[Skip]
    D -- Different code --> G[You decide]
    G -- Update --> E
```

Each problem gets its own folder:

```text
CP-Solutions/
├── leetcode/medium/0072-edit-distance/
│   ├── solution.cpp
│   └── README.md
├── geeksforgeeks/easy/largest-element-in-array4009/
├── codeforces/800/4A-Watermelon/
├── stats.json
└── README.md
```

This repository holds the extension. The server that does the login, limits, leaderboard and GitHub commits is a separate, private project, so the extension needs it to work.

<details>
<summary><b>Project structure</b></summary>

<br>

| Path | Role |
| :--- | :--- |
| `background.js` | Service worker: messages and alarms |
| `adapters/`, `content/`, `inject/`, `gfg-scout.js` | Capture of accepted submissions |
| `importers/` | Reading past solutions from each platform |
| `ranks/` | Rank badge assets |
| `lib/` | Server connection, waiting submissions, settings, updates |
| `dashboard/`, `popup/`, `ui/` | Interface |
| `vendor/` | [CodeMirror](https://codemirror.net) editor (MIT) |

</details>

## 🔐 Privacy and permissions

- Your code passes through the CodeSync Pro server, which commits it to your GitHub and then deletes it.
- Passwords and cookies of coding sites are never sent to the server.
- GitHub access is limited to the repositories you select, and you can remove it on GitHub at any time.
- Your name appears on the leaderboard only if you turn it on. There is no analytics and no advertising.

Read the full [privacy notice](https://codesync-pro-bzog.onrender.com/privacy).

| Permission | Used for |
| :--- | :--- |
| `storage`, `unlimitedStorage` | Settings, logs and submissions waiting to be sent |
| `tabs`, `scripting` | Reading your accepted code from GeeksforGeeks during an import |
| `cookies` | LeetCode's CSRF token, used only on LeetCode |
| `identity` | The GitHub connection window |
| `alarms`, `notifications` | Retries, update checks and streak reminders |

## 🤝 Contributing

Issues and pull requests are welcome. Coding sites change their pages from time to time, so if a platform stops syncing, please [open an issue](https://github.com/ankushdixit0001/CodeSync-Pro-VN/issues) with the platform name and the error shown in **Sync Logs**. Never post login codes, tokens or payment details in an issue.

## 📄 License

The code in this repository is released under the [MIT License](LICENSE). The server is not part of it.

- Platform names and logos belong to their owners. Icons come from [Simple Icons](https://simpleicons.org) (CC0) and [Devicon](https://devicon.dev) (MIT).
- Practice sheets were curated by their original authors: takeUforward (Striver), Love Babbar and GeeksforGeeks.
- This project is not affiliated with any of these platforms or authors.

<div align="center">

## 📬 Report a bug or request a feature

<img src="icons/social/gmail.svg" width="16" alt=""> **[ankushdixit29@gmail.com](mailto:ankushdixit29@gmail.com)**

[🐞 Report a bug](mailto:ankushdixit29@gmail.com?subject=CodeSync%20Pro%3A%20Bug%20report&body=Platform%3A%0AWhat%20happened%3A%0AWhat%20you%20expected%3A%0AError%20in%20Sync%20Logs%3A%0AExtension%20version%3A%20) &nbsp;·&nbsp; [💡 Request a feature](mailto:ankushdixit29@gmail.com?subject=CodeSync%20Pro%3A%20Feature%20request&body=Feature%3A%0AWhy%20it%20would%20help%3A%0A) &nbsp;·&nbsp; [GitHub Issues](https://github.com/ankushdixit0001/CodeSync-Pro-VN/issues)

## 🌐 Connect with me

**@ankushdixit0001**

<a href="https://github.com/ankushdixit0001"><img src="icons/social/github.svg" width="28" height="28" alt="GitHub" title="GitHub"></a>&nbsp;&nbsp;
<a href="https://www.linkedin.com/in/ankushdixit0001"><img src="icons/social/linkedin.svg" width="28" height="28" alt="LinkedIn" title="LinkedIn"></a>&nbsp;&nbsp;
<a href="https://www.instagram.com/ankushdixit0001/"><img src="icons/social/instagram.svg" width="28" height="28" alt="Instagram" title="Instagram"></a>&nbsp;&nbsp;
<a href="https://x.com/ankushdixit0001"><img src="icons/social/x.svg" width="28" height="28" alt="X" title="X"></a>&nbsp;&nbsp;

<br>

**If CodeSync Pro saves you time, consider giving it a ⭐**

</div>
