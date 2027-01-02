import { firebaseConfig } from "./firebase-config.js";

const SDK = "https://www.gstatic.com/firebasejs/13.4.0/";
const $ = id => document.getElementById(id);
const CHANNELS = ["general", "doubts", "hackathons", "announcements"];
const SEND_COOLDOWN_MS = 1200;

let activeChannel = "general";
let lastSentAt = 0;
let lastSnapshot = null;

// Every [data-sign] button (top bar, menu drawer, three-dot menu) works together
const signButton = {
    set onclick(fn) { document.querySelectorAll("[data-sign]").forEach(b => { b.onclick = fn; }); },
    set textContent(text) { document.querySelectorAll("[data-sign]").forEach(b => { b.textContent = text; }); }
};

const input = $("chatInput");
const send = $("chatSend");
const charCount = $("chatCharCount");

function status(text) {
    const el = $("chatStatus");
    if (el) el.textContent = text;
}

function toast(msg) {
    if (typeof window.campusNotify === "function") window.campusNotify(msg, 3500);
    else status(msg);
}

function updateCharCount() {
    if (!charCount || !input) return;
    charCount.textContent = input.value.length + " / 500";
}

function safeName(user) {
    const raw = (user && user.displayName ? user.displayName : "").trim();
    return raw ? raw.slice(0, 80) : "Student";
}

async function start() {
    if (Object.values(firebaseConfig).includes("PASTE_HERE")) {
        status("Add your Firebase config in firebase-config.js.");
        return;
    }

    const { initializeApp } = await import(SDK + "firebase-app.js");
    const { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } =
        await import(SDK + "firebase-auth.js");
    const {
        getFirestore, collection, addDoc, deleteDoc, doc, getDoc,
        query, orderBy, limit, onSnapshot, serverTimestamp
    } = await import(SDK + "firebase-firestore.js");

    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const db = getFirestore(app);
    let user = null;
    let isAdmin = false;
    let stopListening = null;

    if (input) {
        input.addEventListener("input", updateCharCount);
        updateCharCount();
    }

    // Channel tabs
    document.querySelectorAll(".channel-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const ch = btn.dataset.channel;
            if (!CHANNELS.includes(ch)) return;
            activeChannel = ch;
            document.querySelectorAll(".channel-btn").forEach(b => b.classList.toggle("active", b === btn));
            if (lastSnapshot && user) showMessages(lastSnapshot);
        });
    });

    signButton.onclick = async () => {
        try {
            if (!user) {
                await signInWithPopup(auth, new GoogleAuthProvider());
            } else {
                const ok = typeof window.campusConfirm === "function"
                    ? await window.campusConfirm("Sign out?", "You can sign back in anytime to view the campus chat.", "Sign out")
                    : confirm("Sign out?");
                if (ok) await signOut(auth);
            }
        } catch (e) {
            if (e && e.code !== "auth/popup-closed-by-user") {
                toast("Sign-in failed: " + (e.code || "unknown error"));
            }
        }
    };

    function showMessages(snapshot) {
        lastSnapshot = snapshot;
        if (!user) return;
        const docs = snapshot.docs.slice().reverse().filter(d => {
            const ch = d.data().channel || "general";
            return ch === activeChannel;
        });

        const nodes = docs.map(d => {
            const m = d.data();
            const node = document.createElement("div");
            node.className = "chat-message" + (m.uid === user.uid ? " mine" : "");

            const head = document.createElement("small");
            const time = m.createdAt && typeof m.createdAt.toDate === "function"
                ? m.createdAt.toDate().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
                : "sending...";
            head.textContent = (m.name || "Student") + " • " + time;

            const body = document.createElement("p");
            body.textContent = m.text || "";

            node.append(head, body);

            if (m.uid === user.uid || isAdmin) {
                const del = document.createElement("button");
                del.type = "button";
                del.textContent = "Delete";
                del.onclick = async () => {
                    const ok = typeof window.campusConfirm === "function"
                        ? await window.campusConfirm("Delete message?", "This removes the message for everyone.", "Delete")
                        : confirm("Delete this message?");
                    if (!ok) return;
                    deleteDoc(d.ref).catch(() => toast("Could not delete message."));
                };
                node.append(del);
            }
            return node;
        });

        const box = $("chatMessages");
        if (box) {
            box.replaceChildren(...nodes);
            box.scrollTop = box.scrollHeight;
        }
        status(nodes.length ? "" : "No messages in #" + activeChannel + " yet. Say hello!");
    }

    onAuthStateChanged(auth, async current => {
        user = current;
        if (stopListening) stopListening();
        stopListening = null;
        lastSnapshot = null;
        isAdmin = false;

        const box = $("chatMessages");
        if (box) box.replaceChildren();
        if (input && send) input.disabled = send.disabled = !user;

        const name = safeName(user);
        signButton.textContent = user ? name + " (sign out)" : "Sign in with Google";

        if (!user) {
            if (typeof window.campusSetFirstName === "function") window.campusSetFirstName("");
            return status("Sign in with Google to join the chat.");
        }

        const first = name.split(/\s+/)[0] || "Student";
        if (typeof window.campusSetFirstName === "function") window.campusSetFirstName(first);

        status("Loading...");
        try {
            isAdmin = (await getDoc(doc(db, "admins", current.uid))).exists();
        } catch (e) {
            isAdmin = false;
        }
        if (user !== current) return;

        stopListening = onSnapshot(
            query(collection(db, "messages"), orderBy("createdAt", "desc"), limit(150)),
            showMessages,
            () => status("Could not load chat. Check your Firestore rules.")
        );
    });

    const form = $("chatForm");
    if (form) {
        form.addEventListener("submit", async e => {
            e.preventDefault();
            if (!user || !input) return;
            const text = input.value.trim();
            if (!text) return;
            if (text.length > 500) {
                toast("Message must be 500 characters or fewer.");
                return;
            }
            const now = Date.now();
            if (now - lastSentAt < SEND_COOLDOWN_MS) {
                toast("Slow down a second before sending another message.");
                return;
            }
            lastSentAt = now;
            input.value = "";
            updateCharCount();
            try {
                await addDoc(collection(db, "messages"), {
                    uid: user.uid,
                    name: safeName(user),
                    text,
                    channel: activeChannel,
                    createdAt: serverTimestamp()
                });
            } catch (err) {
                input.value = text;
                updateCharCount();
                toast("Message not sent. Check your connection or rules.");
            }
        });
    }
}

start().catch(() => status("Chat could not load. Check your internet and config."));
