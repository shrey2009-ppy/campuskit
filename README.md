# CampusKit

An offline-first, calm student workspace that helps college students manage academic life in one place.

**Live demo:** https://animated-tanuki-5a23b6.netlify.app/

## Features

- **Today Dashboard:** daily summary, progress ring, next up, today's classes, 7-day strip, attendance watch, syllabus progress, and exam/hackathon countdowns.
- **Assignments:** due dates, subjects, priorities (High / Medium / Low), optional links, filters, live search, inline editing, and undo delete.
- **Timetable:** weekly class schedule with times and rooms; today's classes update automatically.
- **Attendance (75% rule):** shows how many classes you can miss or must attend to reach 75%, plus **+2 Lab**, **Undo last tap**, and **Edit counts**.
- **Current Studies:** move topics through *Not started → Studying → Revising → Done*.
- **Syllabus:** 4 years × 2 semesters tracker with live semester progress bar.
- **Exams & Orals:** track orals, practicals, internals, vivas, and end-sem exams with countdowns.
- **Quick Notes:** lecture takeaways with optional subject, tags, updated date, editing, and live search.
- **Hackathons:** track events, registration deadlines, teams, and links.
- **Focus Timer:** 25m / 5m / 15m presets, live tab-title countdown, and optional Web Audio chime.
- **Campus Chat Room:** Google Sign-In powered real-time chat via Firebase Firestore with channels (`#general`, `#doubts`, `#hackathons`, `#announcements`), character counter, cooldown, and author/admin deletion.
- **Themes, Backup & PWA:** Dark / Light mode, **JSON Backup Export/Import**, local-only data transparency, offline service worker, and 192/512 PNG install icons.

## Tech Stack

- HTML, CSS, and vanilla JavaScript (no build step)
- Firebase Auth & Cloud Firestore (for chat)
- Netlify (`_headers` security headers) + Web App Manifest + Service Worker

## Privacy & Data Storage

- **Planner data** (assignments, timetable, attendance, syllabus, exams, hackathons, notes) is stored **locally in your browser's `localStorage`**. Use **Backup & Data → Export JSON backup** to save a copy or move devices.
- **Google Sign-In** is used only to identify users in the **Campus Chat Room**.

## Run Locally

1. Clone the repository:

   ```bash
   git clone https://github.com/shrey2009-ppy/campuskit.git
   ```

2. Open the `campuskit` folder in VS Code.
3. Start it with the **Live Server** extension (**Go Live**).

To use your own chat database:
1. Create a Firebase project with **Google Sign-In** and **Cloud Firestore**.
2. Replace the config in `firebase-config.js`.
3. Deploy the included `firestore.rules` to your Firebase project (`firebase deploy --only firestore:rules`).

## Author

Shrey Singh — Artificial Intelligence and Data Science student
