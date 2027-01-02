// CampusKit: clean, offline-first student workspace (planner data in localStorage)
(() => {
    "use strict";

    const KEY = "campuskit-data";
    const THEME_KEY = "campuskit-theme";
    const SOUND_KEY = "campuskit-sound";
    const LISTS = ["tasks", "classes", "notes", "syllabus", "studies", "exams", "hackathons", "attendance"];
    const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const STUDY_STAGES = ["Not started", "Studying", "Revising", "Done"];
    const NEXT_STAGE = { "Not started": "Studying", "Studying": "Revising", "Revising": "Done", "Done": "Not started" };
    const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
    const PRIORITY_LABEL = { high: "High", medium: "Medium", low: "Low" };
    const PAGE_SUBTITLES = {
        dashboard: "Everything important for your day in one place.",
        tasks: "Keep deadlines, subjects and priorities clear.",
        timetable: "Your weekly schedule at a glance.",
        attendance: "Stay safely above the 75% target.",
        studies: "Track what you are learning right now.",
        syllabus: "Four years of topics, neatly organized.",
        exams: "Orals, practicals, internals and exams.",
        notes: "Quick lecture notes, tags and reminders.",
        hackathons: "Track events, teams and deadlines.",
        focus: "Calm single-task focus sessions.",
        chat: "Live channels powered by Firebase Firestore."
    };
    const KIND = {
        class:    { label: "Class",        color: "#88bf9b" },
        task:     { label: "Assignment",   color: "#e0b87f" },
        exam:     { label: "Exam",         color: "#e88e7f" },
        hack:     { label: "Hackathon",    color: "#98c4d1" },
        deadline: { label: "Registration", color: "#98c4d1" }
    };

    // Load planner data safely
    let data = {};
    try {
        data = JSON.parse(localStorage.getItem(KEY)) || {};
    } catch (e) {
        data = {};
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) data = {};
    LISTS.forEach(name => {
        if (!Array.isArray(data[name])) data[name] = [];
    });

    // UI state
    let year = "1";
    let sem = "1";
    let taskFilter = "all";
    let taskQuery = "";
    let noteQuery = "";
    let pickedDay = 0;
    let firstName = "";
    let lastDeleted = null;
    let noticeTimer = null;
    let confirmResolver = null;
    let editSubmitHandler = null;
    let soundEnabled = localStorage.getItem(SOUND_KEY) !== "off";

    const $ = id => document.getElementById(id);
    const val = id => ($(id) ? $(id).value.trim() : "");
    const pad = n => String(n).padStart(2, "0");
    const dayKey = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dayGap = (a, b) => Math.round((dayStart(a) - dayStart(b)) / 864e5);
    const clock = d => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    const shortDate = d => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
    const today = () => dayKey(new Date());
    const isSafeUrl = url => /^https?:\/\//i.test(String(url || "").trim());

    function makeId() {
        return Date.now() + "-" + Math.random().toString(36).slice(2, 8);
    }

    function niceDate(value) {
        if (!value) return "";
        const [y, m, d] = String(value).split("-").map(Number);
        if (!y || !m || !d) return String(value);
        return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    }

    function niceTime(value) {
        if (!value) return "";
        const [hh, mm] = String(value).split(":").map(Number);
        if (isNaN(hh) || isNaN(mm)) return String(value);
        return new Date(2000, 0, 1, hh, mm).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    }

    function moment(dateText, timeText) {
        const [y, m, d] = String(dateText || "").split("-").map(Number);
        if (!y || !m || !d) return null;
        if (!timeText) return new Date(y, m - 1, d, 23, 59);
        const [hh, mm] = String(timeText).split(":").map(Number);
        return new Date(y, m - 1, d, hh || 0, mm || 0);
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function button(label, className, action, title) {
        const b = el("button", className, label);
        b.type = "button";
        if (title) b.title = title;
        b.onclick = action;
        return b;
    }

    // ===== NOTIFICATIONS & UNDO =====
    function notify(message, ms = 3200, undoFn = null) {
        const bar = $("noticeBar");
        const text = $("noticeText");
        const undoBtn = $("noticeUndo");
        if (!bar || !text) return;
        text.textContent = message;
        if (undoBtn) {
            undoBtn.hidden = !undoFn;
            undoBtn.onclick = undoFn ? () => {
                clearTimeout(noticeTimer);
                bar.hidden = true;
                undoBtn.hidden = true;
                undoFn();
            } : null;
        }
        bar.hidden = false;
        clearTimeout(noticeTimer);
        if (ms > 0) noticeTimer = setTimeout(() => { bar.hidden = true; }, ms);
    }
    window.campusNotify = notify;

    if ($("noticeClose")) {
        $("noticeClose").onclick = () => {
            clearTimeout(noticeTimer);
            $("noticeBar").hidden = true;
        };
    }

    // ===== CONFIRM MODAL (replaces native confirm()) =====
    function campusConfirm(title, message, okLabel = "Confirm") {
        const modal = $("confirmModal");
        if (!modal) return Promise.resolve(confirm(message));
        $("confirmTitle").textContent = title;
        $("confirmMessage").textContent = message;
        $("confirmOk").textContent = okLabel;
        modal.hidden = false;
        $("confirmOk").focus();
        return new Promise(resolve => {
            confirmResolver = resolve;
        });
    }
    window.campusConfirm = campusConfirm;

    function closeConfirm(result) {
        const modal = $("confirmModal");
        if (modal) modal.hidden = true;
        if (confirmResolver) {
            const fn = confirmResolver;
            confirmResolver = null;
            fn(result);
        }
    }
    if ($("confirmCancel")) $("confirmCancel").onclick = () => closeConfirm(false);
    if ($("confirmOk")) $("confirmOk").onclick = () => closeConfirm(true);
    if ($("confirmModal")) {
        $("confirmModal").addEventListener("click", e => {
            if (e.target === $("confirmModal")) closeConfirm(false);
        });
    }

    // ===== EDIT MODAL (replaces missing edit UI) =====
    function openEditModal(title, fields, onSave) {
        const modal = $("editModal");
        const container = $("editModalFields");
        if (!modal || !container) return;
        $("editModalTitle").textContent = title;
        container.replaceChildren();

        fields.forEach(f => {
            const label = el("label", "", f.label);
            let input;
            if (f.type === "textarea") {
                input = el("textarea");
                input.rows = f.rows || 4;
            } else if (f.type === "select") {
                input = el("select");
                (f.options || []).forEach(opt => {
                    const o = el("option", "", typeof opt === "string" ? opt : opt.label);
                    o.value = typeof opt === "string" ? opt : opt.value;
                    input.append(o);
                });
            } else {
                input = el("input");
                input.type = f.type || "text";
                if (f.min !== undefined) input.min = String(f.min);
                if (f.placeholder) input.placeholder = f.placeholder;
            }
            input.name = f.name;
            input.value = f.value !== undefined && f.value !== null ? String(f.value) : "";
            if (f.required) input.required = true;
            label.append(input);
            container.append(label);
        });

        editSubmitHandler = values => {
            const err = onSave(values);
            if (err) {
                notify(err, 4000);
                return;
            }
            closeEditModal();
        };
        modal.hidden = false;
        const firstInput = container.querySelector("input, textarea, select");
        if (firstInput) firstInput.focus();
    }

    function closeEditModal() {
        const modal = $("editModal");
        if (modal) modal.hidden = true;
        editSubmitHandler = null;
    }
    if ($("editModalClose")) $("editModalClose").onclick = closeEditModal;
    if ($("editModalCancel")) $("editModalCancel").onclick = closeEditModal;
    if ($("editModal")) {
        $("editModal").addEventListener("click", e => {
            if (e.target === $("editModal")) closeEditModal();
        });
    }
    if ($("editModalForm")) {
        $("editModalForm").addEventListener("submit", e => {
            e.preventDefault();
            if (!editSubmitHandler) return;
            const values = {};
            e.target.querySelectorAll("[name]").forEach(node => {
                values[node.name] = node.value.trim();
            });
            editSubmitHandler(values);
        });
    }

    // ===== STORAGE & MUTATIONS =====
    function save(toast, undoFn) {
        try {
            localStorage.setItem(KEY, JSON.stringify(data));
        } catch (e) {
            notify("Could not save data in this browser (storage may be full).", 4500);
        }
        render();
        if (toast) notify(toast, undoFn ? 5500 : 2800, undoFn);
    }

    function removeItem(listName, item, label = "item") {
        return () => {
            const idx = data[listName].findIndex(x => x.id === item.id);
            if (idx === -1) return;
            const copy = { ...item };
            lastDeleted = { listName, item: copy, idx };
            data[listName].splice(idx, 1);
            save("Deleted " + label + ".", () => {
                if (!lastDeleted) return;
                const d = lastDeleted;
                lastDeleted = null;
                data[d.listName].splice(Math.min(d.idx, data[d.listName].length), 0, d.item);
                save("Restored " + label + ".");
            });
        };
    }

    const toggleDone = item => () => {
        item.done = !item.done;
        save();
    };

    const byDate = (a, b) => String(a.date || "").concat(a.time || "").localeCompare(String(b.date || "").concat(b.time || ""));
    const joinInfo = (...parts) => parts.filter(Boolean).join(" • ");

    function makeRow(title, detail, buttons = [], stateClass = "", badge = null) {
        const node = el("div", "task-item" + (stateClass ? " " + stateClass : ""));
        const infoNode = el("div", "task-info");
        const titleLine = el("div", "task-title-line");
        titleLine.append(el("span", "task-name", title));
        if (badge) titleLine.append(el("span", "pill-badge " + badge.cls, badge.text));
        infoNode.append(titleLine, el("div", "task-date", detail));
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

    // ===== RENDER HELPERS FOR EACH SECTION =====
    function editTask(t) {
        openEditModal("Edit assignment", [
            { name: "title", label: "Assignment", value: t.title, required: true },
            { name: "subject", label: "Subject", value: t.subject || "", placeholder: "Optional" },
            { name: "priority", label: "Priority", type: "select", value: t.priority || "medium",
              options: [{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }] },
            { name: "date", label: "Due date", type: "date", value: t.date, required: true },
            { name: "link", label: "Link (optional)", type: "url", value: t.link || "", placeholder: "https://..." }
        ], v => {
            if (!v.title || !v.date) return "Title and due date are required.";
            t.title = v.title;
            t.subject = v.subject;
            t.priority = v.priority || "medium";
            t.date = v.date;
            t.link = v.link;
            save("Assignment updated.");
        });
    }

    function editClass(c) {
        openEditModal("Edit class", [
            { name: "name", label: "Subject", value: c.name, required: true },
            { name: "day", label: "Day", type: "select", value: c.day, options: DAYS.slice(1), required: true },
            { name: "time", label: "Time", type: "time", value: c.time, required: true },
            { name: "room", label: "Room / Lab", value: c.room || "", placeholder: "Optional" }
        ], v => {
            if (!v.name || !v.day || !v.time) return "Subject, day and time are required.";
            c.name = v.name;
            c.day = v.day;
            c.time = v.time;
            c.room = v.room;
            save("Class updated.");
        });
    }

    function editAttendance(a) {
        openEditModal("Edit attendance", [
            { name: "subject", label: "Subject", value: a.subject, required: true },
            { name: "present", label: "Lectures attended", type: "number", min: 0, value: a.present, required: true },
            { name: "total", label: "Total lectures held", type: "number", min: 0, value: a.total, required: true }
        ], v => {
            const p = Number(v.present);
            const tot = Number(v.total);
            if (!v.subject) return "Subject name is required.";
            if (isNaN(p) || isNaN(tot) || p < 0 || tot < 0) return "Counts must be 0 or higher.";
            if (p > tot) return "Attended lectures cannot exceed total lectures.";
            a.subject = v.subject;
            a.present = Math.round(p);
            a.total = Math.round(tot);
            save("Attendance updated.");
        });
    }

    function editStudy(s) {
        openEditModal("Edit study topic", [
            { name: "subject", label: "Subject", value: s.subject, required: true },
            { name: "topic", label: "Topic", value: s.topic, required: true },
            { name: "status", label: "Status", type: "select", value: s.status, options: STUDY_STAGES }
        ], v => {
            if (!v.subject || !v.topic) return "Subject and topic are required.";
            s.subject = v.subject;
            s.topic = v.topic;
            s.status = v.status;
            save("Study topic updated.");
        });
    }

    function editSyllabus(s) {
        openEditModal("Edit syllabus topic", [
            { name: "subject", label: "Subject", value: s.subject, required: true },
            { name: "unit", label: "Unit", value: s.unit, required: true },
            { name: "topic", label: "Topic", value: s.topic, required: true }
        ], v => {
            if (!v.subject || !v.unit || !v.topic) return "All fields are required.";
            s.subject = v.subject;
            s.unit = v.unit;
            s.topic = v.topic;
            save("Syllabus topic updated.");
        });
    }

    function editExam(x) {
        openEditModal("Edit exam / oral", [
            { name: "subject", label: "Subject", value: x.subject, required: true },
            { name: "type", label: "Type", type: "select", value: x.type,
              options: ["Oral", "Practical", "Internal Assessment", "End Sem", "Viva"] },
            { name: "date", label: "Date", type: "date", value: x.date, required: true },
            { name: "time", label: "Time", type: "time", value: x.time, required: true },
            { name: "room", label: "Room / Lab", value: x.room || "", placeholder: "Optional" }
        ], v => {
            if (!v.subject || !v.date || !v.time) return "Subject, date and time are required.";
            x.subject = v.subject;
            x.type = v.type;
            x.date = v.date;
            x.time = v.time;
            x.room = v.room;
            save("Exam updated.");
        });
    }

    function editHack(h) {
        openEditModal("Edit hackathon", [
            { name: "name", label: "Event name", value: h.name, required: true },
            { name: "date", label: "Event date", type: "date", value: h.date, required: true },
            { name: "deadline", label: "Register by", type: "date", value: h.deadline || "" },
            { name: "team", label: "Team", value: h.team || "" },
            { name: "link", label: "Link", type: "url", value: h.link || "", placeholder: "https://..." }
        ], v => {
            if (!v.name || !v.date) return "Event name and date are required.";
            h.name = v.name;
            h.date = v.date;
            h.deadline = v.deadline;
            h.team = v.team;
            h.link = v.link;
            save("Hackathon updated.");
        });
    }

    function editNote(n) {
        openEditModal("Edit note", [
            { name: "title", label: "Title", value: n.title, required: true },
            { name: "subject", label: "Subject", value: n.subject || "", placeholder: "Optional" },
            { name: "tag", label: "Tag", value: n.tag || "", placeholder: "e.g. exam, lab" },
            { name: "content", label: "Note", type: "textarea", rows: 5, value: n.content, required: true }
        ], v => {
            if (!v.title || !v.content) return "Title and content are required.";
            n.title = v.title;
            n.subject = v.subject;
            n.tag = v.tag;
            n.content = v.content;
            n.updatedAt = new Date().toISOString();
            save("Note updated.");
        });
    }

    // ===== DASHBOARD EVENTS & PAINT =====
    function buildEvents(now) {
        const list = [];
        data.tasks.filter(t => !t.done).forEach(t => {
            list.push({ type: "task", title: t.title, when: moment(t.date), allDay: true, detail: t.subject || "" });
        });
        data.exams.forEach(x => {
            list.push({
                type: "exam",
                title: x.subject,
                when: moment(x.date, x.time),
                allDay: !x.time,
                detail: [x.type, x.room].filter(Boolean).join(" • ")
            });
        });
        data.hackathons.forEach(h => {
            list.push({ type: "hack", title: h.name, when: moment(h.date), allDay: true, detail: h.team || "" });
            if (h.deadline && !h.done) {
                list.push({ type: "deadline", title: h.name, when: moment(h.deadline), allDay: true, detail: "Closes" });
            }
        });
        for (let i = 0; i < 14; i++) {
            const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
            data.classes.filter(c => c.day === DAYS[day.getDay()] && c.time).forEach(c => {
                const [hh, mm] = c.time.split(":").map(Number);
                list.push({
                    type: "class",
                    title: c.name,
                    allDay: false,
                    detail: c.room || "",
                    when: new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh || 0, mm || 0)
                });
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

    function barRow(name, value, percent, color, note) {
        const r = el("div", "bar-row");
        const top = el("div", "bar-top");
        top.append(el("span", "", name), el("b", "", value));
        const bar = el("div", "bar");
        const fillBar = el("span");
        fillBar.style.width = Math.max(0, Math.min(100, percent)) + "%";
        fillBar.style.background = color;
        bar.append(fillBar);
        r.append(top, bar, el("div", "bar-note", note));
        return r;
    }

    function greet() {
        const welcome = document.querySelector(".welcome h2");
        if (!welcome) return;
        const hour = new Date().getHours();
        welcome.textContent = (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening") +
            (firstName ? ", " + firstName : "");
    }
    window.campusSetFirstName = name => {
        firstName = name || "";
        greet();
    };

    function paintDashboard() {
        if (!$("nextUp")) return;
        const now = new Date();
        const all = buildEvents(now);
        const ahead = all.filter(e => e.when >= now);
        const overdue = data.tasks.filter(t => !t.done && t.date && t.date < dayKey(now));

        // Hero
        $("heroDay").textContent = now.toLocaleDateString("en-IN", { weekday: "long" });
        $("heroDate").textContent = now.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
        greet();
        const pending = data.tasks.filter(t => !t.done).length;
        const examsWeek = all.filter(e => e.type === "exam" && e.when >= now && dayGap(e.when, now) < 7).length;
        const classesToday = all.filter(e => e.type === "class" && dayGap(e.when, now) === 0).length;
        const bits = [];
        if (overdue.length) bits.push(overdue.length + " overdue");
        if (pending) bits.push(plural(pending, "pending task"));
        if (examsWeek) bits.push(plural(examsWeek, "exam") + " this week");
        if (classesToday) bits.push(plural(classesToday, "class") + " today");
        $("heroSummary").textContent = bits.length
            ? bits.join(" · ")
            : "Clear schedule ahead. Add an assignment or class above to start.";

        // Next up
        const box = $("nextUp");
        const list = $("upcomingList");
        box.replaceChildren();
        list.replaceChildren();
        if (overdue.length) {
            box.append(el("p", "overdue-note", overdue.length + " overdue: " + overdue[0].title +
                (overdue.length > 1 ? " +" + (overdue.length - 1) + " more" : "")));
        }
        const first = ahead[0];
        if (!first) {
            box.append(el("p", "hint", "Nothing urgent right now."));
        } else {
            const big = el("div", "next-big");
            big.style.setProperty("--c", KIND[first.type].color);
            big.append(
                el("span", "next-pill", KIND[first.type].label),
                el("div", "next-title", first.title),
                el("div", "next-when", soon(first, now)),
                el("div", "next-sub", [shortDate(first.when), first.allDay ? "" : clock(first.when), first.detail].filter(Boolean).join(" • "))
            );
            box.append(big);
            ahead.slice(1, 5).forEach(e => {
                const r = el("div", "mini-row");
                const dot = el("i", "dot");
                dot.style.background = KIND[e.type].color;
                const text = el("div", "grow");
                const desc = [KIND[e.type].label, e.detail, e.allDay ? "" : clock(e.when)].filter(Boolean).join(" • ");
                text.append(el("div", "", e.title), el("small", "", desc));
                r.append(dot, text, el("span", "when", soon(e, now)));
                list.append(r);
            });
        }

        // Week strip
        const strip = $("weekStrip");
        strip.replaceChildren();
        let chosen = null;
        for (let i = 0; i < 7; i++) {
            const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
            const items = all.filter(e => dayKey(e.when) === dayKey(day));
            const btn = el("button", "day" + (i === pickedDay ? " selected" : "") + (i === 0 ? " today" : ""));
            btn.type = "button";
            btn.append(
                el("span", "dow", day.toLocaleDateString("en-IN", { weekday: "short" })),
                el("span", "dnum", String(day.getDate()))
            );
            const dots = el("span", "dots");
            [...new Set(items.map(e => (e.type === "deadline" ? "hack" : e.type)))].slice(0, 4).forEach(t => {
                const dot = el("i");
                dot.style.background = KIND[t].color;
                dots.append(dot);
            });
            btn.append(dots);
            btn.onclick = () => { pickedDay = i; paintDashboard(); };
            strip.append(btn);
            if (i === pickedDay) chosen = { day, items };
        }
        const dayBox = $("dayDetail");
        dayBox.replaceChildren(el("h3", "", chosen.day.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })));
        if (!chosen.items.length) dayBox.append(el("p", "hint", "Nothing planned."));
        chosen.items.forEach(e => {
            const r = el("div", "mini-row");
            const dot = el("i", "dot");
            dot.style.background = KIND[e.type].color;
            const text = el("div", "grow");
            text.append(el("div", "", e.title), el("small", "", [KIND[e.type].label, e.detail].filter(Boolean).join(" • ")));
            r.append(dot, text, el("span", "when", e.allDay ? "All day" : clock(e.when)));
            dayBox.append(r);
        });

        // Countdowns
        const cdPanel = $("countdownPanel");
        const cdBox = $("countdowns");
        cdBox.replaceChildren();
        const cdList = ahead.filter(e => e.type === "exam" || e.type === "hack" || e.type === "deadline").slice(0, 8);
        if (cdPanel) cdPanel.hidden = cdList.length === 0;
        cdList.forEach(e => {
            const gap = dayGap(e.when, now);
            const card = el("div", "cd");
            card.style.setProperty("--c", KIND[e.type].color);
            card.append(
                el("div", "cd-num", gap === 0 ? "Today" : String(gap)),
                el("div", "cd-unit", gap === 0 ? "" : gap === 1 ? "day left" : "days left"),
                el("div", "cd-title", e.title),
                el("div", "cd-sub", (e.type === "deadline" ? "Register by " : KIND[e.type].label + " • ") + shortDate(e.when))
            );
            cdBox.append(card);
        });

        // Attendance watch
        const attBox = $("attendanceWatch");
        attBox.replaceChildren();
        if (!data.attendance.length) {
            attBox.append(el("p", "hint", "Add subjects under Attendance to watch the 75% rule."));
        } else {
            data.attendance
                .map(a => ({ ...a, pct: a.total ? Math.round((a.present / a.total) * 100) : null }))
                .sort((a, b) => (a.pct === null ? 101 : a.pct) - (b.pct === null ? 101 : b.pct))
                .slice(0, 4)
                .forEach(a => {
                    const color = a.pct === null ? "#8aa190" : a.pct < 75 ? "#e88e7f" : a.pct < 80 ? "#e0b87f" : "#88bf9b";
                    const note = a.pct === null ? "No lectures marked yet"
                        : a.pct < 75 ? "Attend next " + (3 * a.total - 4 * a.present) + " for 75%"
                        : "Can miss " + Math.floor(a.present / 0.75 - a.total) + " more";
                    attBox.append(barRow(a.subject, a.pct === null ? "–" : a.pct + "%", a.pct || 0, color, note));
                });
        }

        // Syllabus summary
        const sylBox = $("syllabusSummary");
        sylBox.replaceChildren();
        const bySub = {};
        data.syllabus.forEach(s => {
            const k = s.subject || "Other";
            bySub[k] = bySub[k] || { done: 0, total: 0 };
            bySub[k].total++;
            if (s.done) bySub[k].done++;
        });
        const rows = Object.entries(bySub).sort((a, b) => b[1].total - a[1].total).slice(0, 4);
        if (!rows.length) {
            sylBox.append(el("p", "hint", "Add topics under Syllabus to see progress here."));
        } else {
            rows.forEach(([name, v]) => {
                const pct = Math.round((v.done / v.total) * 100);
                sylBox.append(barRow(name, pct + "%", pct, "#88bf9b", v.done + " of " + plural(v.total, "topic") + " done"));
            });
        }
    }

    // ===== MAIN RENDER =====
    function render() {
        const currentToday = today();

        // Assignments
        const tasks = [...data.tasks].sort((a, b) =>
            String(a.date || "").localeCompare(String(b.date || "")) ||
            (PRIORITY_RANK[a.priority || "medium"] ?? 1) - (PRIORITY_RANK[b.priority || "medium"] ?? 1)
        );
        const taskRow = t => {
            const overdue = !t.done && t.date < currentToday;
            const cls = t.done ? "completed-task" : overdue ? "overdue" : "";
            const pri = t.priority || "medium";
            const badge = pri !== "medium" ? { cls: "pri-" + pri, text: PRIORITY_LABEL[pri] || pri } : null;
            const btns = [
                button(t.done ? "Undo" : "Done", "complete-btn", toggleDone(t)),
                button("Edit", "secondary-btn", () => editTask(t)),
                button("Delete", "delete-btn", removeItem("tasks", t, "assignment"))
            ];
            if (isSafeUrl(t.link)) {
                btns.unshift(button("Open", "secondary-btn", () => window.open(t.link, "_blank", "noopener,noreferrer")));
            }
            return makeRow(
                t.title,
                joinInfo(t.subject, "Due " + niceDate(t.date), overdue && "Overdue"),
                btns,
                cls,
                badge
            );
        };
        fill("taskList", tasks.filter(t => !t.done).slice(0, 5).map(taskRow), "All caught up — no pending assignments.");

        const tq = taskQuery.toLowerCase();
        const filteredTasks = tasks.filter(t => {
            if (taskFilter === "pending" && t.done) return false;
            if (taskFilter === "done" && !t.done) return false;
            if (tq) {
                const hay = (t.title + " " + (t.subject || "")).toLowerCase();
                if (!hay.includes(tq)) return false;
            }
            return true;
        });
        fill("allTaskList", filteredTasks.map(taskRow),
            tq ? "No assignments match \"" + taskQuery + "\"."
                : taskFilter === "all" ? "No assignments yet. Add your first one above."
                : "No " + taskFilter + " assignments.");

        const done = tasks.filter(t => t.done).length;
        const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
        $("totalTasks").textContent = tasks.length;
        $("completedTasks").textContent = done;
        $("pendingTasks").textContent = tasks.length - done;
        $("dashboardPercent").textContent = percent + "%";
        $("dashboardRing").style.setProperty("--progress", percent + "%");
        $("dashboardRing").setAttribute("aria-valuenow", String(percent));

        // Timetable
        const classes = [...data.classes].sort((a, b) =>
            DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || String(a.time || "").localeCompare(String(b.time || "")));
        fill("scheduleList", classes.map(c =>
            makeRow(c.name, joinInfo(c.day, niceTime(c.time), c.room), [
                button("Edit", "secondary-btn", () => editClass(c)),
                button("Delete", "delete-btn", removeItem("classes", c, "class"))
            ])
        ), "No classes added yet.");
        fill("todayClasses", classes.filter(c => c.day === DAYS[new Date().getDay()])
            .map(c => makeRow(c.name, joinInfo(niceTime(c.time), c.room))), "No classes scheduled today.");

        // Current studies
        fill("studyList", data.studies.map(s =>
            makeRow(s.subject + ": " + s.topic, s.status, [
                button(s.status === "Done" ? "Restart" : "Next stage", "complete-btn", () => {
                    s.status = NEXT_STAGE[s.status] || "Studying";
                    save();
                }),
                button("Edit", "secondary-btn", () => editStudy(s)),
                button("Delete", "delete-btn", removeItem("studies", s, "topic"))
            ], s.status === "Done" ? "completed-task" : "")
        ), "Add what you are studying now.");

        // Exams and orals
        const exams = [...data.exams].sort(byDate);
        fill("examList", exams.map(x =>
            makeRow(
                x.subject + " (" + x.type + ")",
                joinInfo(niceDate(x.date), niceTime(x.time), x.room, x.date < currentToday && "Completed"),
                [
                    button("Edit", "secondary-btn", () => editExam(x)),
                    button("Delete", "delete-btn", removeItem("exams", x, "exam"))
                ],
                x.date < currentToday ? "completed-task" : ""
            )
        ), "No exams or orals added yet.");

        // Hackathons
        const hacks = [...data.hackathons].sort(byDate);
        fill("hackList", hacks.map(h => {
            const buttons = [
                button(h.done ? "Registered" : "Mark registered", "complete-btn", toggleDone(h)),
                button("Edit", "secondary-btn", () => editHack(h)),
                button("Delete", "delete-btn", removeItem("hackathons", h, "hackathon"))
            ];
            if (isSafeUrl(h.link)) {
                buttons.unshift(button("Open link", "secondary-btn", () => window.open(h.link, "_blank", "noopener,noreferrer")));
            }
            return makeRow(h.name, joinInfo("Event " + niceDate(h.date),
                h.deadline && "Register by " + niceDate(h.deadline), h.team), buttons);
        }), "No hackathons added yet.");

        // Attendance (75% rule + Undo + 2x Lab + Edit)
        fill("attendanceList", data.attendance.map(a => {
            const pct = a.total ? Math.round((a.present / a.total) * 100) : 0;
            let tip = "No lectures marked yet";
            if (a.total) {
                tip = a.present / a.total >= 0.75
                    ? "Can miss " + Math.floor(a.present / 0.75 - a.total) + " more"
                    : "Attend next " + (3 * a.total - 4 * a.present) + " for 75%";
            }
            const mark = (presentDelta, totalDelta) => () => {
                a.present += presentDelta;
                a.total += totalDelta;
                a.history = Array.isArray(a.history) ? a.history : [];
                a.history.push([presentDelta, totalDelta]);
                if (a.history.length > 30) a.history.shift();
                save();
            };
            const undoLast = () => {
                if (!Array.isArray(a.history) || !a.history.length) return;
                const [dp, dt] = a.history.pop();
                a.present = Math.max(0, a.present - dp);
                a.total = Math.max(a.present, a.total - dt);
                save("Undid last attendance mark.");
            };
            const buttons = [
                button("Present", "complete-btn", mark(1, 1), "Add 1 attended lecture"),
                button("Absent", "secondary-btn", mark(0, 1), "Add 1 missed lecture"),
                button("+2 Lab", "secondary-btn", mark(2, 2), "Add a 2-hour attended lab"),
                button("Edit", "secondary-btn", () => editAttendance(a), "Edit attendance counts")
            ];
            if (Array.isArray(a.history) && a.history.length) {
                buttons.push(button("Undo", "secondary-btn", undoLast, "Undo last tap"));
            }
            buttons.push(button("Delete", "delete-btn", removeItem("attendance", a, "subject")));
            return makeRow(a.subject, joinInfo(a.present + "/" + a.total + " (" + pct + "%)", tip), buttons,
                a.total && pct < 75 ? "overdue" : "");
        }), "Add your subjects to track attendance.");

        // Notes with Search + Subject + Tag
        const notesBox = $("notesList");
        if (notesBox) {
            const nq = noteQuery.toLowerCase();
            const filteredNotes = data.notes.filter(n => {
                if (!nq) return true;
                return (n.title + " " + (n.subject || "") + " " + (n.tag || "") + " " + n.content).toLowerCase().includes(nq);
            });
            if (!filteredNotes.length) {
                notesBox.replaceChildren(el("p", "empty-message", nq ? "No notes match \"" + noteQuery + "\"." : "No notes yet."));
            } else {
                notesBox.replaceChildren(...filteredNotes.map(n => {
                    const card = el("div", "note-card");
                    const meta = joinInfo(n.subject, n.tag && "#" + n.tag.replace(/^#/, ""), n.updatedAt && niceDate(n.updatedAt.slice(0, 10)));
                    const actions = el("div", "task-actions");
                    actions.append(
                        button("Edit", "secondary-btn", () => editNote(n)),
                        button("Delete", "delete-btn", removeItem("notes", n, "note"))
                    );
                    card.append(el("h3", "", n.title));
                    if (meta) card.append(el("small", "note-meta", meta));
                    card.append(el("p", "", n.content), actions);
                    return card;
                }));
            }
        }

        // Syllabus
        const topics = data.syllabus
            .filter(s => String(s.year) === year && String(s.sem) === sem)
            .sort((a, b) => a.subject.localeCompare(b.subject) || a.unit.localeCompare(b.unit, undefined, { numeric: true }));
        fill("syllabusList", topics.map(s => {
            const node = el("div", "syllabus-item" + (s.done ? " completed-task" : ""));
            const box = el("input");
            box.type = "checkbox";
            box.checked = !!s.done;
            box.setAttribute("aria-label", "Mark " + s.topic + " completed");
            box.onchange = toggleDone(s);
            const text = el("div", "topic-info");
            text.append(el("div", "task-name", s.topic), el("small", "", s.subject + " • " + s.unit));
            const actions = el("div", "task-actions");
            actions.append(
                button("Edit", "secondary-btn", () => editSyllabus(s)),
                button("Delete", "delete-btn", removeItem("syllabus", s, "topic"))
            );
            node.append(box, text, actions);
            return node;
        }), "No topics added for this semester yet.");
        const covered = topics.length ? Math.round((topics.filter(s => s.done).length / topics.length) * 100) : 0;
        $("syllabusPercent").textContent = covered + "%";
        $("syllabusBar").style.width = covered + "%";

        paintDashboard();
    }

    // ===== FORMS =====
    function onSubmit(formId, list, build, toast) {
        const form = $(formId);
        if (!form) return;
        form.addEventListener("submit", e => {
            e.preventDefault();
            data[list].push({ id: makeId(), ...build() });
            e.target.reset();
            if (formId === "taskForm" && $("taskDate")) $("taskDate").value = today();
            if (formId === "tasksPageForm" && $("tasksPageDate")) $("tasksPageDate").value = today();
            save(toast);
        });
    }

    onSubmit("taskForm", "tasks", () => ({
        title: val("taskInput"), subject: val("taskSubject"), priority: "medium", date: val("taskDate"), link: ""
    }), "Assignment added.");
    onSubmit("tasksPageForm", "tasks", () => ({
        title: val("tasksPageInput"),
        subject: val("tasksPageSubject"),
        priority: val("tasksPagePriority") || "medium",
        date: val("tasksPageDate"),
        link: val("tasksPageLink")
    }), "Assignment added.");
    onSubmit("scheduleForm", "classes", () => ({
        name: val("className"), day: val("classDay"), time: val("classTime"), room: val("classRoom")
    }), "Class added.");
    onSubmit("noteForm", "notes", () => ({
        title: val("noteTitle"),
        subject: val("noteSubject"),
        tag: val("noteTag"),
        content: val("noteContent"),
        updatedAt: new Date().toISOString()
    }), "Note saved.");
    onSubmit("syllabusForm", "syllabus", () => ({
        subject: val("subjectName"), unit: val("unitName"), topic: val("topicName"), year, sem
    }), "Topic added.");
    onSubmit("studyForm", "studies", () => ({
        subject: val("studySubject"), topic: val("studyTopic"), status: val("studyStatus")
    }), "Study topic added.");
    onSubmit("examForm", "exams", () => ({
        subject: val("examSubject"), type: val("examType"), date: val("examDate"), time: val("examTime"), room: val("examRoom")
    }), "Exam added.");
    onSubmit("hackForm", "hackathons", () => ({
        name: val("hackName"), date: val("hackDate"), deadline: val("hackDeadline"), team: val("hackTeam"), link: val("hackLink")
    }), "Hackathon added.");
    onSubmit("attendanceForm", "attendance", () => ({
        subject: val("attendanceSubject"), present: 0, total: 0, history: []
    }), "Subject added.");

    if ($("taskSearch")) $("taskSearch").addEventListener("input", e => { taskQuery = e.target.value.trim(); render(); });
    if ($("noteSearch")) $("noteSearch").addEventListener("input", e => { noteQuery = e.target.value.trim(); render(); });

    // ===== NAVIGATION =====
    function navigate(pageId) {
        const link = document.querySelector('.nav-link[data-page="' + pageId + '"]');
        if (!link) return;
        document.querySelectorAll(".nav-link, .page, .bottom-tab").forEach(n => {
            n.classList.remove("active");
            n.removeAttribute("aria-current");
        });
        link.classList.add("active");
        link.setAttribute("aria-current", "page");
        $(pageId).classList.add("active");
        const bt = document.querySelector('.bottom-tab[data-go="' + pageId + '"]');
        if (bt) {
            bt.classList.add("active");
            bt.setAttribute("aria-current", "page");
        }
        $("pageTitle").textContent = link.dataset.title || link.textContent.trim();
        if ($("pageSubtitle")) $("pageSubtitle").textContent = PAGE_SUBTITLES[pageId] || "";
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    document.querySelectorAll(".nav-link").forEach(link => { link.onclick = () => navigate(link.dataset.page); });
    document.querySelectorAll("[data-go]").forEach(b => { b.onclick = () => navigate(b.dataset.go); });

    function tabs(selector, pick) {
        const all = document.querySelectorAll(selector);
        all.forEach(b => {
            b.onclick = () => {
                all.forEach(x => x.classList.remove("active"));
                b.classList.add("active");
                pick(b);
                render();
            };
        });
    }
    tabs(".year-btn", b => { year = b.dataset.year; });
    tabs(".semester-btn", b => { sem = b.dataset.sem; });
    tabs(".filter-btn", b => { taskFilter = b.dataset.filter; });

    // ===== THEME (DARK / LIGHT) =====
    function applyTheme(theme) {
        const mode = theme === "light" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", mode);
        try { localStorage.setItem(THEME_KEY, mode); } catch (e) {}
        const meta = $("themeMeta");
        if (meta) meta.setAttribute("content", mode === "light" ? "#f4f6f2" : "#0c1410");
        document.querySelectorAll("[data-theme-toggle]").forEach(b => {
            b.textContent = mode === "light" ? "Dark mode" : "Light mode";
        });
    }
    applyTheme(localStorage.getItem(THEME_KEY) || "dark");
    document.addEventListener("click", e => {
        if (!e.target.closest("[data-theme-toggle]")) return;
        const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        applyTheme(next);
        if ($("moreMenu")) $("moreMenu").hidden = true;
        closeDrawer();
    });

    // ===== BACKUP & DATA MODAL =====
    function openDataModal() {
        const modal = $("dataModal");
        const stats = $("dataStats");
        if (!modal || !stats) return;
        stats.replaceChildren(
            el("span", "stat-chip", data.tasks.length + " tasks"),
            el("span", "stat-chip", data.classes.length + " classes"),
            el("span", "stat-chip", data.attendance.length + " subjects"),
            el("span", "stat-chip", data.syllabus.length + " syllabus topics"),
            el("span", "stat-chip", data.exams.length + " exams"),
            el("span", "stat-chip", data.notes.length + " notes"),
            el("span", "stat-chip", data.hackathons.length + " hackathons")
        );
        modal.hidden = false;
        if ($("moreMenu")) $("moreMenu").hidden = true;
        closeDrawer();
    }
    function closeDataModal() {
        if ($("dataModal")) $("dataModal").hidden = true;
    }
    document.addEventListener("click", e => {
        if (e.target.closest("[data-open-data]")) openDataModal();
    });
    if ($("dataModalClose")) $("dataModalClose").onclick = closeDataModal;
    if ($("dataModal")) {
        $("dataModal").addEventListener("click", e => {
            if (e.target === $("dataModal")) closeDataModal();
        });
    }
    if ($("exportDataBtn")) {
        $("exportDataBtn").onclick = () => {
            const payload = JSON.stringify({ app: "CampusKit", exportedAt: new Date().toISOString(), data }, null, 2);
            const blob = new Blob([payload], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "campuskit-backup-" + today() + ".json";
            document.body.append(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            notify("Backup exported successfully.");
        };
    }
    if ($("importDataInput")) {
        $("importDataInput").onchange = async e => {
            const file = e.target.files && e.target.files[0];
            e.target.value = "";
            if (!file) return;
            try {
                const parsed = JSON.parse(await file.text());
                const src = parsed && parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
                if (!src || typeof src !== "object" || Array.isArray(src)) throw new Error("Invalid format");
                const ok = await campusConfirm("Import backup?", "This will replace your current local planner data with the backup file.", "Import");
                if (!ok) return;
                const next = {};
                LISTS.forEach(k => { next[k] = Array.isArray(src[k]) ? src[k] : []; });
                data = next;
                save("Backup imported!");
                closeDataModal();
            } catch (err) {
                notify("Could not import backup — make sure it is a valid CampusKit JSON file.", 4500);
            }
        };
    }
    if ($("clearDataBtn")) {
        $("clearDataBtn").onclick = async () => {
            const ok = await campusConfirm("Clear all local data?", "This permanently deletes all saved assignments, timetable, attendance, notes, exams and syllabus topics on this device.", "Clear all");
            if (!ok) return;
            LISTS.forEach(k => { data[k] = []; });
            save("All local data cleared.");
            closeDataModal();
        };
    }

    // ===== FOCUS TIMER + WEB AUDIO CHIME =====
    let focusMinutes = 25;
    let totalSeconds = 25 * 60;
    let secondsLeft = 25 * 60;
    let timer = null;
    let endTime = 0;

    function playChime() {
        if (!soundEnabled) return;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const now = ctx.currentTime;
            [523.25, 659.25, 783.99].forEach((freq, i) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = "sine";
                osc.frequency.setValueAtTime(freq, now + i * 0.14);
                gain.gain.setValueAtTime(0.0001, now + i * 0.14);
                gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.14 + 0.03);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.7);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + i * 0.14);
                osc.stop(now + i * 0.14 + 0.75);
            });
        } catch (e) {}
    }

    function showTime(stateText) {
        const display = pad(Math.floor(secondsLeft / 60)) + ":" + pad(secondsLeft % 60);
        $("timerDisplay").textContent = display;
        const pct = totalSeconds ? Math.round((secondsLeft / totalSeconds) * 100) : 0;
        if ($("focusRing")) {
            $("focusRing").style.setProperty("--timer-progress", pct + "%");
            $("focusRing").setAttribute("aria-valuenow", String(pct));
        }
        if (stateText && $("timerLabel")) $("timerLabel").textContent = stateText;
        document.title = timer ? "(" + display + ") CampusKit" : "CampusKit | Student Workspace";
    }

    function stopTimer() {
        clearInterval(timer);
        timer = null;
        document.title = "CampusKit | Student Workspace";
    }

    if ($("startTimer")) {
        $("startTimer").onclick = () => {
            if (timer) return;
            endTime = Date.now() + secondsLeft * 1000;
            showTime("Focusing");
            timer = setInterval(() => {
                secondsLeft = Math.max(0, Math.round((endTime - Date.now()) / 1000));
                showTime();
                if (secondsLeft === 0) {
                    stopTimer();
                    playChime();
                    notify("Session complete! Take a quick breather.", 5500);
                    secondsLeft = totalSeconds;
                    showTime("Complete");
                }
            }, 500);
        };
    }
    if ($("pauseTimer")) $("pauseTimer").onclick = () => { stopTimer(); showTime("Paused"); };
    if ($("resetTimer")) $("resetTimer").onclick = () => { stopTimer(); secondsLeft = totalSeconds; showTime("Ready"); };
    if ($("soundToggle")) {
        const syncSound = () => {
            $("soundToggle").textContent = "Sound: " + (soundEnabled ? "On" : "Off");
            $("soundToggle").setAttribute("aria-pressed", String(soundEnabled));
        };
        syncSound();
        $("soundToggle").onclick = () => {
            soundEnabled = !soundEnabled;
            try { localStorage.setItem(SOUND_KEY, soundEnabled ? "on" : "off"); } catch (e) {}
            syncSound();
            if (soundEnabled) playChime();
        };
    }
    document.querySelectorAll(".preset-btn").forEach(b => {
        b.onclick = () => {
            document.querySelectorAll(".preset-btn").forEach(x => x.classList.remove("active"));
            b.classList.add("active");
            stopTimer();
            focusMinutes = Number(b.dataset.mins) || 25;
            totalSeconds = focusMinutes * 60;
            secondsLeft = totalSeconds;
            showTime("Ready");
        };
    });

    // ===== MOBILE MENU DRAWER & GLOBAL KEYBOARD =====
    const sidebar = document.querySelector(".sidebar");
    function closeDrawer() {
        if (sidebar) sidebar.classList.remove("open");
        if ($("overlay")) $("overlay").hidden = true;
    }
    if ($("menuBtn")) {
        $("menuBtn").onclick = () => {
            sidebar.classList.add("open");
            $("overlay").hidden = false;
            if ($("moreMenu")) $("moreMenu").hidden = true;
        };
    }
    if ($("overlay")) $("overlay").onclick = closeDrawer;
    if ($("moreBtn")) {
        $("moreBtn").onclick = e => {
            e.stopPropagation();
            const open = $("moreMenu").hidden;
            $("moreMenu").hidden = !open;
            $("moreBtn").setAttribute("aria-expanded", String(open));
        };
    }
    document.addEventListener("click", () => {
        if ($("moreMenu")) $("moreMenu").hidden = true;
        if ($("moreBtn")) $("moreBtn").setAttribute("aria-expanded", "false");
    });
    document.addEventListener("keydown", e => {
        if (e.key === "Escape") {
            closeDrawer();
            closeEditModal();
            closeConfirm(false);
            closeDataModal();
            if ($("moreMenu")) $("moreMenu").hidden = true;
        }
    });
    document.querySelectorAll(".nav-link, [data-sign]").forEach(b => b.addEventListener("click", closeDrawer));

    // ===== PWA INSTALL =====
    let installOffer = null;
    const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    const isApple = /iphone|ipad|ipod/i.test(navigator.userAgent);
    function syncInstallUI() {
        const show = !isStandalone() && (installOffer || isApple);
        document.querySelectorAll("[data-install]").forEach(b => { b.hidden = !show; });
    }
    const menu = document.querySelector(".more-menu");
    if (menu) {
        const b = el("button", "", "Install app");
        b.type = "button";
        b.dataset.install = "";
        b.hidden = true;
        menu.append(b);
    }
    const drawerSign = document.querySelector(".drawer-sign");
    if (drawerSign) {
        const b = el("button", "drawer-install", "Install app");
        b.type = "button";
        b.dataset.install = "";
        b.hidden = true;
        drawerSign.after(b);
    }
    window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installOffer = e; syncInstallUI(); });
    window.addEventListener("appinstalled", () => { installOffer = null; syncInstallUI(); });
    document.addEventListener("click", async e => {
        if (!e.target.closest("[data-install]")) return;
        closeDrawer();
        if (installOffer) {
            installOffer.prompt();
            try { await installOffer.userChoice; } catch (err) {}
            installOffer = null;
            syncInstallUI();
        } else {
            notify("To install: tap Share → Add to Home Screen.", 4500);
        }
    });
    syncInstallUI();

    if ("serviceWorker" in navigator) {
        window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
    }

    // Default date inputs to today
    ["taskDate", "tasksPageDate"].forEach(id => {
        const d = $(id);
        if (d && !d.value) d.value = today();
    });

    // Initial render & minute tick for "in X min" labels
    render();
    setInterval(paintDashboard, 60000);
})();
