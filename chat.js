import { firebaseConfig } from "./firebase-config.js";

const SDK = "https://www.gstatic.com/firebasejs/13.4.0/";
const $ = id => document.getElementById(id);
// Every [data-sign] button (top bar, menu drawer, three-dot menu) works together
const signButton = {
    set onclick(fn) { document.querySelectorAll("[data-sign]").forEach(b => b.onclick = fn); },
    set textContent(text) { document.querySelectorAll("[data-sign]").forEach(b => b.textContent = text); }
};
const input = $("chatInput"), send = $("chatSend");

function status(text) { $("chatStatus").textContent = text; }

async function start() {
    if (Object.values(firebaseConfig).includes("PASTE_HERE")) {
        status("Add your Firebase config in firebase-config.js.");
        return;
    }

    const { initializeApp } = await import(SDK + "firebase-app.js");
    const { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } =
        await import(SDK + "firebase-auth.js");
    const { getFirestore, collection, addDoc, deleteDoc, doc, getDoc, query, orderBy, limit,
            onSnapshot, serverTimestamp } = await import(SDK + "firebase-firestore.js");

    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const db = getFirestore(app);
    let user = null, isAdmin = false, stopListening = null;

    signButton.onclick = async () => {
        try {
            if (!user) await signInWithPopup(auth, new GoogleAuthProvider());
            else if (confirm("Sign out?")) await signOut(auth);
        } catch (e) {
            if (e.code !== "auth/popup-closed-by-user") alert("Sign-in failed: " + e.code);
        }
    };

    function showMessages(snapshot) {
        const nodes = snapshot.docs.slice().reverse().map(d => {
            const m = d.data();
            const node = document.createElement("div");
            node.className = "chat-message" + (m.uid === user.uid ? " mine" : "");
            const head = document.createElement("small");
            const time = m.createdAt ? m.createdAt.toDate().toLocaleString("en-IN",
                { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "sending...";
            head.textContent = m.name + " • " + time;
            const body = document.createElement("p");
            body.textContent = m.text;
            node.append(head, body);
            if (m.uid === user.uid || isAdmin) {
                const del = document.createElement("button");
                del.type = "button";
                del.textContent = "Delete";
                del.onclick = () => {
                    if (confirm("Delete this message?"))
                        deleteDoc(d.ref).catch(() => alert("Could not delete."));
                };
                node.append(del);
            }
            return node;
        });
        $("chatMessages").replaceChildren(...nodes);
        $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
        status(nodes.length ? "" : "No messages yet. Say hello!");
    }

    onAuthStateChanged(auth, async current => {
        user = current;
        if (stopListening) stopListening();
        stopListening = null;
        isAdmin = false;
        $("chatMessages").replaceChildren();
        input.disabled = send.disabled = !user;
        signButton.textContent = user ? "👤 " + user.displayName + " (sign out)" : "👤 Sign in with Google";
        if (!user) return status("Sign in with Google to join the chat.");

        document.querySelector(".welcome h2").textContent =
            "Welcome back, " + user.displayName.split(" ")[0] + "! 👋";
        status("Loading...");
        try { isAdmin = (await getDoc(doc(db, "admins", current.uid))).exists(); } catch (e) {}
        if (user !== current) return;
        stopListening = onSnapshot(
            query(collection(db, "messages"), orderBy("createdAt", "desc"), limit(100)),
            showMessages,
            () => status("Could not load chat. Check your Firestore rules."));
    });

    $("chatForm").addEventListener("submit", async e => {
        e.preventDefault();
        const text = input.value.trim();
        if (!user || !text) return;
        input.value = "";
        try {
            await addDoc(collection(db, "messages"),
                { uid: user.uid, name: user.displayName, text, createdAt: serverTimestamp() });
        } catch (err) {
            input.value = text;
            alert("Message not sent.");
        }
    });
}

start().catch(() => status("Chat could not load. Check your internet and config."));