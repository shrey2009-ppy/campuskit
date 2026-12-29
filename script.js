// CampusKit: clean simplified student workspace (all planner data in localStorage)
const KEY = "campuskit-data";
const lists = ["tasks", "classes", "notes", "syllabus", "studies", "exams", "hackathons", "attendance"];
let data = {};
try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { data = {}; }
lists.forEach(name => { if (!Array.isArray(data[name])) data[name] = []; });

let year = "1", sem = "1", taskFilter = "all";
const $ = id => document.getElementById(id);
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PAGE_SUBTITLES = {
    dashboard: "Everything important for your day in one place.",
    tasks: "Keep deadlines clear and effortless.",
    timetable: "Your weekly schedule at a glance.",
    attendance: "Stay safely above the 75% target.",
    studies: "Track what you are learning right now.",
    syllabus: "Four years of topics, neatly organized.",
    exams: "Orals, practicals, internals and exams.",
    notes: "Quick lecture notes and reminders.",
    hackathons: "Track events, teams and deadlines.",
    focus: "Calm single-task focus sessions.",
    chat: "Live chat powered by Firebase Firestore."
};

let noticeTimer = null;
function notify(message, ms = 2800) {
    const bar = $("noticeBar");
    if (!bar) return;
    $("noticeText").textContent = message;
    bar.hidden = false;
    clearTimeout(noticeTimer);
    if (ms > 0) noticeTimer = setTimeout(() => { bar.hidden = true; }, ms);
}
if ($("noticeClose")) $("noticeClose").onclick = () => { $("noticeBar").hidden = true; };

function save(toast) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) { notify("Could not save data in this browser.", 4000); }
    render();
    if (toast) notify(toast);
}

const today = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

function niceDate(value) {
    if (!value) return "";
    return new Date(value + "T00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function niceTime(value) {
    if (!value) return "";
    return new Date("2000-01-01T" + value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function button(label, className, action) {
    const b = el("button", className, label);
    b.type = "button";
    b.onclick = action;
    return b;
}

const remove = (list, item) => () => {
    if (!confirm("Delete this item?")) return;
    data[list] = data[list].filter(x => x.id !== item.id);
    save("Deleted.");
};

const toggle = item => () => { item.done = !item.done; save(); };

function row(title, detail, buttons = [], stateClass = "") {
    const node = el("div", "task-item" + (stateClass ? " " + stateClass : ""));
    const infoNode = el("div");
    infoNode.append(el("div", "task-name", title), el("div", "task-date", detail));
    const actions = el("div", "task-actions");
    actions.append(...buttons);
    node.append(infoNode, actions);
    return node;
}

function fill(id, nodes, emptyText) {
    const target = $(id);
    if (!target) return;
    target.replaceChildren(...(nodes.length ? nodes : [el("p", "empty-message", emptyText)]));
}

const byDate = (a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || ""));
const joinInfo = (...parts) => parts.filter(Boolean).join(" • ");

function render() {
    // Assignments
    const tasks = [...data.tasks].sort(byDate);
    const taskRow = t => {
        const overdue = !t.done && t.date < today();
        const cls = t.done ? "completed-task" : overdue ? "overdue" : "";
        return row(
            t.title,
            joinInfo("Due " + niceDate(t.date), overdue && "Overdue"),
            [button(t.done ? "Undo" : "Done", "complete-btn", toggle(t)),
             button("Delete", "delete-btn", remove("tasks", t))],
            cls
        );
    };
    fill("taskList", tasks.filter(t => !t.done).slice(0, 5).map(taskRow), "All caught up — no pending assignments.");

    const filtered = taskFilter === "pending" ? tasks.filter(t => !t.done)
                   : taskFilter === "done"    ? tasks.filter(t => t.done)
                   : tasks;
    fill("allTaskList", filtered.map(taskRow),
        taskFilter === "all" ? "No assignments yet. Add your first one above." : "No " + taskFilter + " assignments.");

    const done = tasks.filter(t => t.done).length;
    const percent = tasks.length ? Math.round(done / tasks.length * 100) : 0;
    $("totalTasks").textContent = tasks.length;
    $("completedTasks").textContent = done;
    $("pendingTasks").textContent = tasks.length - done;
    $("dashboardPercent").textContent = percent + "%";
    $("dashboardRing").style.setProperty("--progress", percent + "%");

    // Timetable
    const classes = [...data.classes].sort((a, b) =>
        DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.time.localeCompare(b.time));
    const classRow = c => row(c.name, joinInfo(c.day, niceTime(c.time), c.room),
        [button("Delete", "delete-btn", remove("classes", c))]);
    fill("scheduleList", classes.map(classRow), "No classes added yet.");
    fill("todayClasses", classes.filter(c => c.day === DAYS[new Date().getDay()])
        .map(c => row(c.name, joinInfo(niceTime(c.time), c.room))), "No classes scheduled today.");

    // Current studies
    const nextStage = { "Not started": "Studying", "Studying": "Revising", "Revising": "Done", "Done": "Not started" };
    fill("studyList", data.studies.map(s => row(s.subject + ": " + s.topic, s.status,
        [button(s.status === "Done" ? "Restart" : "Next stage", "complete-btn", () => { s.status = nextStage[s.status]; save(); }),
         button("Delete", "delete-btn", remove("studies", s))], s.status === "Done" ? "completed-task" : "")),
        "Add what you are studying now.");

    // Exams and orals
    const exams = [...data.exams].sort(byDate);
    fill("examList", exams.map(x => row(x.subject + " (" + x.type + ")",
        joinInfo(niceDate(x.date), niceTime(x.time), x.room, x.date < today() && "Completed"),
        [button("Delete", "delete-btn", remove("exams", x))], x.date < today() ? "completed-task" : "")),
        "No exams or orals added yet.");

    // Hackathons
    const hacks = [...data.hackathons].sort(byDate);
    fill("hackList", hacks.map(h => {
        const buttons = [button(h.done ? "Registered" : "Mark registered", "complete-btn", toggle(h)),
                         button("Delete", "delete-btn", remove("hackathons", h))];
        if (/^https?:\/\//i.test(h.link))
            buttons.unshift(button("Open link", "secondary-btn", () => window.open(h.link, "_blank", "noopener")));
        return row(h.name, joinInfo("Event " + niceDate(h.date),
            h.deadline && "Register by " + niceDate(h.deadline), h.team), buttons);
    }), "No hackathons added yet.");

    // Attendance (75% rule)
    fill("attendanceList", data.attendance.map(a => {
        const pct = a.total ? Math.round(a.present / a.total * 100) : 0;
        let tip = "No lectures marked yet";
        if (a.total) tip = a.present / a.total >= 0.75
            ? "Can miss " + Math.floor(a.present / 0.75 - a.total) + " more"
            : "Attend next " + (3 * a.total - 4 * a.present) + " for 75%";
        const mark = present => () => { a.total++; if (present) a.present++; save(); };
        return row(a.subject, joinInfo(a.present + "/" + a.total + " (" + pct + "%)", tip),
            [button("Present", "complete-btn", mark(true)),
             button("Absent", "secondary-btn", mark(false)),
             button("Delete", "delete-btn", remove("attendance", a))],
            a.total && pct < 75 ? "overdue" : "");
    }), "Add your subjects to track attendance.");

    // Notes
    const notesBox = $("notesList");
    if (notesBox) {
        if (!data.notes.length) {
            notesBox.replaceChildren(el("p", "empty-message", "No notes yet."));
        } else {
            notesBox.replaceChildren(...data.notes.map(n => {
                const card = el("div", "note-card");
                const actions = el("div", "task-actions");
                actions.append(button("Delete", "delete-btn", remove("notes", n)));
                card.append(el("h3", "", n.title), el("p", "", n.content), actions);
                return card;
            }));
        }
    }

    // Syllabus
    const topics = data.syllabus.filter(s => s.year === year && s.sem === sem)
        .sort((a, b) => a.subject.localeCompare(b.subject) || a.unit.localeCompare(b.unit, undefined, { numeric: true }));
    fill("syllabusList", topics.map(s => {
        const node = el("div", "syllabus-item" + (s.done ? " completed-task" : ""));
        const box = el("input");
        box.type = "checkbox";
        box.checked = !!s.done;
        box.onchange = toggle(s);
        const text = el("div", "topic-info");
        text.append(el("div", "task-name", s.topic), el("small", "", s.subject + " • " + s.unit));
        node.append(box, text, button("Delete", "delete-btn", remove("syllabus", s)));
        return node;
    }), "No topics added for this semester yet.");
    const covered = topics.length ? Math.round(topics.filter(s => s.done).length / topics.length * 100) : 0;
    $("syllabusPercent").textContent = covered + "%";
    $("syllabusBar").style.width = covered + "%";
}

// Forms
function onSubmit(formId, list, build, toast) {
    const form = $(formId);
    if (!form) return;
    form.addEventListener("submit", e => {
        e.preventDefault();
        data[list].push({ id: Date.now() + Math.random(), ...build() });
        e.target.reset();
        save(toast);
    });
}
const val = id => $(id).value.trim();

onSubmit("taskForm", "tasks", () => ({ title: val("taskInput"), date: val("taskDate") }), "Assignment added.");
onSubmit("tasksPageForm", "tasks", () => ({ title: val("tasksPageInput"), date: val("tasksPageDate") }), "Assignment added.");
onSubmit("scheduleForm", "classes", () => ({ name: val("className"), day: val("classDay"), time: val("classTime"), room: val("classRoom") }), "Class added.");
onSubmit("noteForm", "notes", () => ({ title: val("noteTitle"), content: val("noteContent") }), "Note saved.");
onSubmit("syllabusForm", "syllabus", () => ({ subject: val("subjectName"), unit: val("unitName"), topic: val("topicName"), year, sem }), "Topic added.");
onSubmit("studyForm", "studies", () => ({ subject: val("studySubject"), topic: val("studyTopic"), status: val("studyStatus") }), "Study topic added.");
onSubmit("examForm", "exams", () => ({ subject: val("examSubject"), type: val("examType"), date: val("examDate"), time: val("examTime"), room: val("examRoom") }), "Exam added.");
onSubmit("hackForm", "hackathons", () => ({ name: val("hackName"), date: val("hackDate"), deadline: val("hackDeadline"), team: val("hackTeam"), link: val("hackLink") }), "Hackathon added.");
onSubmit("attendanceForm", "attendance", () => ({ subject: val("attendanceSubject"), present: 0, total: 0 }), "Subject added.");

// Navigation helper (syncs sidebar + mobile bottom bar)
function navigate(pageId) {
    const link = document.querySelector('.nav-link[data-page="' + pageId + '"]');
    if (!link) return;
    document.querySelectorAll(".nav-link, .page, .bottom-tab").forEach(n => n.classList.remove("active"));
    link.classList.add("active");
    $(pageId).classList.add("active");
    const bt = document.querySelector('.bottom-tab[data-go="' + pageId + '"]');
    if (bt) bt.classList.add("active");
    $("pageTitle").textContent = link.dataset.title || link.textContent.trim();
    if ($("pageSubtitle")) $("pageSubtitle").textContent = PAGE_SUBTITLES[pageId] || "";
    window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll(".nav-link").forEach(link => link.onclick = () => navigate(link.dataset.page));
document.querySelectorAll("[data-go]").forEach(b => b.onclick = () => navigate(b.dataset.go));

// Filter & Tab helpers
function tabs(selector, pick) {
    const all = document.querySelectorAll(selector);
    all.forEach(b => b.onclick = () => {
        all.forEach(x => x.classList.remove("active"));
        b.classList.add("active");
        pick(b);
        render();
    });
}
tabs(".year-btn", b => year = b.dataset.year);
tabs(".semester-btn", b => sem = b.dataset.sem);
tabs(".filter-btn", b => taskFilter = b.dataset.filter);

// Focus timer with progress ring + presets
let focusMinutes = 25, totalSeconds = 25 * 60, secondsLeft = 25 * 60, timer = null, endTime = 0;
function showTime(stateText) {
    $("timerDisplay").textContent =
        String(Math.floor(secondsLeft / 60)).padStart(2, "0") + ":" + String(secondsLeft % 60).padStart(2, "0");
    if ($("focusRing")) {
        const pct = totalSeconds ? (secondsLeft / totalSeconds) * 100 : 0;
        $("focusRing").style.setProperty("--timer-progress", pct + "%");
    }
    if (stateText && $("timerLabel")) $("timerLabel").textContent = stateText;
}
function stopTimer() { clearInterval(timer); timer = null; }
$("startTimer").onclick = () => {
    if (timer) return;
    endTime = Date.now() + secondsLeft * 1000;
    showTime("Focusing");
    timer = setInterval(() => {
        secondsLeft = Math.max(0, Math.round((endTime - Date.now()) / 1000));
        showTime();
        if (secondsLeft === 0) {
            stopTimer();
            notify("Session complete! Take a quick breather.", 5000);
            secondsLeft = totalSeconds;
            showTime("Complete");
        }
    }, 500);
};
$("pauseTimer").onclick = () => { stopTimer(); showTime("Paused"); };
$("resetTimer").onclick = () => { stopTimer(); secondsLeft = totalSeconds; showTime("Ready"); };
document.querySelectorAll(".preset-btn").forEach(b => b.onclick = () => {
    document.querySelectorAll(".preset-btn").forEach(x => x.classList.remove("active"));
    b.classList.add("active");
    stopTimer();
    focusMinutes = Number(b.dataset.mins) || 25;
    totalSeconds = focusMinutes * 60;
    secondsLeft = totalSeconds;
    showTime("Ready");
});

// Pre-fill default date inputs with today so adding takes fewer taps
["taskDate", "tasksPageDate"].forEach(id => {
    const elDate = $(id);
    if (elDate && !elDate.value) elDate.value = today();
});

render();

// Mobile menu drawer and three-dot menu
const sidebar = document.querySelector(".sidebar");
const closeDrawer = () => { sidebar.classList.remove("open"); $("overlay").hidden = true; };
$("menuBtn").onclick = () => { sidebar.classList.add("open"); $("overlay").hidden = false; $("moreMenu").hidden = true; };
$("overlay").onclick = closeDrawer;
$("moreBtn").onclick = e => { e.stopPropagation(); $("moreMenu").hidden = !$("moreMenu").hidden; };
document.addEventListener("click", () => { $("moreMenu").hidden = true; });
document.addEventListener("keydown", e => { if (e.key === "Escape") { closeDrawer(); $("moreMenu").hidden = true; } });
document.querySelectorAll(".nav-link, [data-sign]").forEach(b => b.addEventListener("click", closeDrawer));

// ===== DASHBOARD ENHANCEMENTS & INSTALL =====
(() => {
    const STORE = "campuskit-data";
    const get = id => document.getElementById(id);
    const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const KIND = {
        class:    { label: "Class",        color: "#88bf9b" },
        task:     { label: "Assignment",   color: "#e0b87f" },
        exam:     { label: "Exam",         color: "#e88e7f" },
        hack:     { label: "Hackathon",    color: "#98c4d1" },
        deadline: { label: "Registration", color: "#98c4d1" }
    };

    const node = (tag, cls, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    };
    const pad = n => String(n).padStart(2, "0");
    const dayKey = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dayGap = (a, b) => Math.round((dayStart(a) - dayStart(b)) / 864e5);
    const clock = d => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    const short = d => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");

    function moment(dateText, timeText) {
        const [y, m, d] = String(dateText || "").split("-").map(Number);
        if (!y) return null;
        if (!timeText) return new Date(y, m - 1, d, 23, 59);
        const [hh, mm] = timeText.split(":").map(Number);
        return new Date(y, m - 1, d, hh, mm);
    }

    function load() {
        let d = {};
        try { d = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) {}
        ["tasks", "classes", "exams", "hackathons", "attendance", "syllabus"].forEach(k => {
            if (!Array.isArray(d[k])) d[k] = [];
        });
        return d;
    }

    function buildEvents(d, now) {
        const list = [];
        d.tasks.filter(t => !t.done).forEach(t =>
            list.push({ type: "task", title: t.title, when: moment(t.date), allDay: true, detail: "" }));
        d.exams.forEach(x =>
            list.push({ type: "exam", title: x.subject, when: moment(x.date, x.time), allDay: !x.time,
                        detail: [x.type, x.room].filter(Boolean).join(" • ") }));
        d.hackathons.forEach(h => {
            list.push({ type: "hack", title: h.name, when: moment(h.date), allDay: true, detail: h.team || "" });
            if (h.deadline && !h.done)
                list.push({ type: "deadline", title: h.name, when: moment(h.deadline), allDay: true, detail: "Closes" });
        });
        for (let i = 0; i < 14; i++) {
            const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
            d.classes.filter(c => c.day === WEEK[day.getDay()] && c.time).forEach(c => {
                const [hh, mm] = c.time.split(":").map(Number);
                list.push({ type: "class", title: c.name, allDay: false, detail: c.room || "",
                            when: new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, mm) });
            });
        }
        return list.filter(e => e.when && !isNaN(e.when)).sort((a, b) => a.when - b.when);
    }

    function soon(e, now) {
        const gap = dayGap(e.when, now);
        if (gap === 0) {
            if (e.allDay) return "Today";
            const mins = Math.round((e.when - now) / 6e4);
            if (mins < 1) return "Now";
            return mins < 60 ? "in " + mins + " min" : "in " + Math.floor(mins / 60) + "h " + (mins % 60) + "m";
        }
        return gap === 1 ? "Tomorrow" : "in " + gap + " days";
    }
    const describe = e => [KIND[e.type].label, e.detail, e.allDay ? "" : clock(e.when)].filter(Boolean).join(" • ");
    const hint = text => node("p", "hint", text);

    function barRow(name, value, percent, color, note) {
        const r = node("div", "bar-row");
        const top = node("div", "bar-top");
        top.append(node("span", "", name), node("b", "", value));
        const bar = node("div", "bar");
        const fillBar = node("span");
        fillBar.style.width = Math.max(0, Math.min(100, percent)) + "%";
        fillBar.style.background = color;
        bar.append(fillBar);
        r.append(top, bar, node("div", "bar-note", note));
        return r;
    }

    let picked = 0, snap = null, firstName = "";

    function paintHero(d, all, overdue, now) {
        get("heroDay").textContent = now.toLocaleDateString("en-IN", { weekday: "long" });
        get("heroDate").textContent = now.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
        const pending = d.tasks.filter(t => !t.done).length;
        const examsWeek = all.filter(e => e.type === "exam" && e.when >= now && dayGap(e.when, now) < 7).length;
        const classesToday = all.filter(e => e.type === "class" && dayGap(e.when, now) === 0).length;
        const bits = [];
        if (overdue.length) bits.push(overdue.length + " overdue");
        if (pending) bits.push(plural(pending, "pending task"));
        if (examsWeek) bits.push(plural(examsWeek, "exam") + " this week");
        if (classesToday) bits.push(plural(classesToday, "class") + " today");
        get("heroSummary").textContent = bits.length ? bits.join(" · ")
            : "Clear schedule ahead. Add an assignment or class above to start.";
    }

    function paintNext(ahead, overdue, now) {
        const box = get("nextUp"), list = get("upcomingList");
        box.replaceChildren();
        list.replaceChildren();
        if (overdue.length) {
            box.append(node("p", "overdue-note", overdue.length + " overdue: " + overdue[0].title +
                (overdue.length > 1 ? " +" + (overdue.length - 1) + " more" : "")));
        }
        const first = ahead[0];
        if (!first) {
            box.append(hint("Nothing urgent right now."));
            return;
        }
        const big = node("div", "next-big");
        big.style.setProperty("--c", KIND[first.type].color);
        big.append(
            node("span", "next-pill", KIND[first.type].label),
            node("div", "next-title", first.title),
            node("div", "next-when", soon(first, now)),
            node("div", "next-sub", [short(first.when), first.allDay ? "" : clock(first.when), first.detail].filter(Boolean).join(" • "))
        );
        box.append(big);
        ahead.slice(1, 5).forEach(e => {
            const r = node("div", "mini-row");
            const dot = node("i", "dot");
            dot.style.background = KIND[e.type].color;
            const text = node("div", "grow");
            text.append(node("div", "", e.title), node("small", "", describe(e)));
            r.append(dot, text, node("span", "when", soon(e, now)));
            list.append(r);
        });
    }

    function paintWeek() {
        const { all, now } = snap;
        const strip = get("weekStrip");
        strip.replaceChildren();
        let chosen = null;
        for (let i = 0; i < 7; i++) {
            const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
            const items = all.filter(e => dayKey(e.when) === dayKey(day));
            const btn = node("button", "day" + (i === picked ? " selected" : "") + (i === 0 ? " today" : ""));
            btn.type = "button";
            btn.append(node("span", "dow", day.toLocaleDateString("en-IN", { weekday: "short" })),
                       node("span", "dnum", String(day.getDate())));
            const dots = node("span", "dots");
            [...new Set(items.map(e => e.type === "deadline" ? "hack" : e.type))].slice(0, 4).forEach(t => {
                const dot = node("i");
                dot.style.background = KIND[t].color;
                dots.append(dot);
            });
            btn.append(dots);
            btn.onclick = () => { picked = i; paintWeek(); };
            strip.append(btn);
            if (i === picked) chosen = { day, items };
        }
        const box = get("dayDetail");
        box.replaceChildren(node("h3", "", chosen.day.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })));
        if (!chosen.items.length) box.append(hint("Nothing planned."));
        chosen.items.forEach(e => {
            const r = node("div", "mini-row");
            const dot = node("i", "dot");
            dot.style.background = KIND[e.type].color;
            const text = node("div", "grow");
            text.append(node("div", "", e.title), node("small", "", [KIND[e.type].label, e.detail].filter(Boolean).join(" • ")));
            r.append(dot, text, node("span", "when", e.allDay ? "All day" : clock(e.when)));
            box.append(r);
        });
    }

    function paintCountdowns(ahead, now) {
        const panel = get("countdownPanel"), box = get("countdowns");
        box.replaceChildren();
        const list = ahead.filter(e => e.type === "exam" || e.type === "hack" || e.type === "deadline").slice(0, 8);
        if (panel) panel.hidden = list.length === 0;
        list.forEach(e => {
            const gap = dayGap(e.when, now);
            const card = node("div", "cd");
            card.style.setProperty("--c", KIND[e.type].color);
            card.append(
                node("div", "cd-num", gap === 0 ? "Today" : String(gap)),
                node("div", "cd-unit", gap === 0 ? "" : gap === 1 ? "day left" : "days left"),
                node("div", "cd-title", e.title),
                node("div", "cd-sub", (e.type === "deadline" ? "Register by " : KIND[e.type].label + " • ") + short(e.when))
            );
            box.append(card);
        });
    }

    function paintAttendance(d) {
        const box = get("attendanceWatch");
        box.replaceChildren();
        if (!d.attendance.length) { box.append(hint("Add subjects under Attendance to watch the 75% rule.")); return; }
        d.attendance
            .map(a => ({ ...a, pct: a.total ? Math.round(a.present / a.total * 100) : null }))
            .sort((a, b) => (a.pct === null ? 101 : a.pct) - (b.pct === null ? 101 : b.pct))
            .slice(0, 4)
            .forEach(a => {
                const color = a.pct === null ? "#8aa190" : a.pct < 75 ? "#e88e7f" : a.pct < 80 ? "#e0b87f" : "#88bf9b";
                const note = a.pct === null ? "No lectures marked yet"
                    : a.pct < 75 ? "Attend next " + (3 * a.total - 4 * a.present) + " for 75%"
                    : "Can miss " + Math.floor(a.present / 0.75 - a.total) + " more";
                box.append(barRow(a.subject, a.pct === null ? "–" : a.pct + "%", a.pct || 0, color, note));
            });
    }

    function paintSyllabus(d) {
        const box = get("syllabusSummary");
        box.replaceChildren();
        const by = {};
        d.syllabus.forEach(s => {
            const k = s.subject || "Other";
            by[k] = by[k] || { done: 0, total: 0 };
            by[k].total++;
            if (s.done) by[k].done++;
        });
        const rows = Object.entries(by).sort((a, b) => b[1].total - a[1].total).slice(0, 4);
        if (!rows.length) { box.append(hint("Add topics under Syllabus to see progress here.")); return; }
        rows.forEach(([name, v]) => {
            const pct = Math.round(v.done / v.total * 100);
            box.append(barRow(name, pct + "%", pct, "#88bf9b", v.done + " of " + plural(v.total, "topic") + " done"));
        });
    }

    function paint() {
        if (!get("nextUp")) return;
        const now = new Date(), d = load();
        const all = buildEvents(d, now);
        const ahead = all.filter(e => e.when >= now);
        const overdue = d.tasks.filter(t => !t.done && t.date && t.date < dayKey(now));
        snap = { all, now };
        paintHero(d, all, overdue, now);
        paintNext(ahead, overdue, now);
        paintWeek();
        paintCountdowns(ahead, now);
        paintAttendance(d);
        paintSyllabus(d);
    }

    const welcome = document.querySelector(".welcome h2");
    function greet() {
        if (!welcome) return;
        const hour = new Date().getHours();
        welcome.textContent = (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening") +
            (firstName ? ", " + firstName : "");
    }
    if (welcome) {
        new MutationObserver(() => {
            const m = welcome.textContent.match(/^Welcome back, (.+?)!/);
            if (m) { firstName = m[1]; greet(); }
        }).observe(welcome, { childList: true, characterData: true, subtree: true });
    }

    const run = () => { try { paint(); greet(); } catch (e) { console.error("Dashboard:", e); } };
    if (typeof render === "function") {
        const base = render;
        render = function () { base(); run(); };
    }
    run();
    setInterval(run, 60000);

    // Install as PWA
    let offer = null;
    const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    const apple = /iphone|ipad|ipod/i.test(navigator.userAgent);
    function installUI() {
        const show = !standalone() && (offer || apple);
        document.querySelectorAll("[data-install]").forEach(b => { b.hidden = !show; });
    }
    const menu = document.querySelector(".more-menu");
    if (menu) {
        const b = node("button", "", "Install app");
        b.type = "button"; b.dataset.install = ""; b.hidden = true;
        menu.append(b);
    }
    const drawerSign = document.querySelector(".drawer-sign");
    if (drawerSign) {
        const b = node("button", "drawer-install", "Install app");
        b.type = "button"; b.dataset.install = ""; b.hidden = true;
        drawerSign.after(b);
    }
    window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); offer = e; installUI(); });
    window.addEventListener("appinstalled", () => { offer = null; installUI(); });
    document.addEventListener("click", async e => {
        if (!e.target.closest("[data-install]")) return;
        const shade = get("overlay");
        if (shade && !shade.hidden) shade.click();
        if (offer) {
            offer.prompt();
            try { await offer.userChoice; } catch (err) {}
            offer = null;
            installUI();
        } else {
            notify("To install: tap Share → Add to Home Screen.", 4500);
        }
    });
    installUI();

    if ("serviceWorker" in navigator) {
        window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
    }
})();
