import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const DEFAULT_CATEGORIES = ["Sport", "Sommeil", "Travail", "Autre"];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

let me = null;
let sessions = [];
let openSession = null;
let customCats = [];
let selectedStopCat = null;
let editingId = null;
let statsPeriod = "week";

const $ = (id) => document.getElementById(id);

/* ---------- Formatage ---------- */

function fmtDur(ms) {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0 && totalMin < 1) return "moins d'une minute";
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

function fmtClock(ms) {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = String(m).padStart(2, "0"), ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const DAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

function fmtDate(ts) {
  const d = new Date(ts);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function fmtDateFull(ts) {
  const d = new Date(ts);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function fmtTime(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function fmtHours(ms) {
  const h = ms / 3600000;
  if (h < 1) return `${Math.round(ms / 60000)} min`;
  return `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
}

/* ---------- Écrans ---------- */

function showScreen(id) {
  ["screen-login", "screen-name", "screen-app"].forEach((s) =>
    $(s).classList.toggle("hidden", s !== id)
  );
}

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  setTimeout(() => t.classList.add("hidden"), 3500);
}

/* ---------- Authentification ---------- */

$("btn-login").addEventListener("click", async () => {
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    try {
      await signInWithRedirect(auth, provider);
    } catch (e2) {
      toast("Connexion impossible : " + (e2.message || e.message));
    }
  }
});

$("btn-logout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    me = null;
    showScreen("screen-login");
    return;
  }
  me = { uid: user.uid, email: user.email, name: null };
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && snap.data().name) {
      enterApp(snap.data().name);
    } else {
      showScreen("screen-name");
    }
  } catch (e) {
    toast("Impossible de lire ton profil : " + e.message);
  }
});

async function chooseName(name) {
  try {
    me.name = name;
    await setDoc(doc(db, "users", me.uid), { name, email: me.email }, { merge: true });
    enterApp(name);
  } catch (e) {
    toast("Erreur : " + e.message);
  }
}

$("name-lulu").addEventListener("click", () => chooseName("Lulu"));
$("name-je").addEventListener("click", () => chooseName("Jé"));

/* ---------- Démarrage de l'app ---------- */

let unsubSessions = null;
let unsubCats = null;

function enterApp(name) {
  showScreen("screen-app");
  const badge = $("whoami");
  badge.textContent = name;
  badge.style.background = name === "Lulu" ? "var(--lulu)" : "var(--je)";

  if (unsubSessions) unsubSessions();
  if (unsubCats) unsubCats();

  unsubSessions = onSnapshot(
    query(collection(db, "sessions"), orderBy("start", "desc"), limit(400)),
    (snap) => {
      sessions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      openSession = sessions.find((s) => !s.end) || null;
      renderAll();
    },
    (err) => console.warn("sessions:", err)
  );

  unsubCats = onSnapshot(
    doc(db, "meta", "categories"),
    (snap) => {
      customCats = snap.exists() ? snap.data().list || [] : [];
      renderAll();
    },
    (err) => console.warn("categories:", err)
  );

  getDoc(doc(db, "meta", "importOld"))
    .then((s) => $("btn-import-old").classList.toggle("hidden", s.exists()))
    .catch(() => {});
}

/* ---------- Actions chrono ---------- */

$("btn-start-lulu").addEventListener("click", () => startGarde("Lulu"));
$("btn-start-je").addEventListener("click", () => startGarde("Jé"));

async function startGarde(person) {
  try {
    if (openSession) {
      if (openSession.person === person) return;
      const ok = confirm(
        `${openSession.person} garde déjà le bébé depuis ${fmtDur(Date.now() - openSession.start)}.\n` +
        `On arrête ce chrono et on le donne à ${person} ?`
      );
      if (!ok) return;
      await updateDoc(doc(db, "sessions", openSession.id), { end: Date.now() });
    }
    await addDoc(collection(db, "sessions"), {
      person,
      start: Date.now(),
      end: null,
      activity: null,
      createdBy: me ? me.uid : null
    });
  } catch (e) {
    toast("Erreur : " + e.message);
  }
}

$("btn-stop").addEventListener("click", () => {
  if (!openSession) return;
  selectedStopCat = null;
  renderStopCats();
  $("stop-custom-row").classList.add("hidden");
  $("stop-custom-input").value = "";
  $("stop-dialog").classList.remove("hidden");
});

function renderStopCats() {
  const box = $("stop-cats");
  box.innerHTML = "";
  const all = DEFAULT_CATEGORIES.filter((c) => c !== "Autre").concat(customCats, ["Autre"]);
  all.forEach((cat) => {
    const b = document.createElement("button");
    b.className = "chip" + (selectedStopCat === cat ? " selected" : "");
    b.textContent = cat;
    b.addEventListener("click", () => {
      if (cat === "Autre") {
        selectedStopCat = null;
        $("stop-custom-row").classList.remove("hidden");
        $("stop-custom-input").focus();
      } else {
        selectedStopCat = cat;
        $("stop-custom-row").classList.add("hidden");
      }
      renderStopCats();
    });
    box.appendChild(b);
  });
}

$("btn-cat-create").addEventListener("click", async () => {
  const val = $("stop-custom-input").value.trim();
  if (!val) return;
  if (!customCats.includes(val)) {
    customCats.push(val);
    try {
      await setDoc(doc(db, "meta", "categories"), { list: customCats }, { merge: true });
    } catch (e) {
      toast("Erreur : " + e.message);
    }
  }
  selectedStopCat = val;
  $("stop-custom-row").classList.add("hidden");
  $("stop-custom-input").value = "";
  renderStopCats();
});

async function stopGarde(activity) {
  if (!openSession) return;
  const id = openSession.id;
  $("stop-dialog").classList.add("hidden");
  try {
    await updateDoc(doc(db, "sessions", id), { end: Date.now(), activity: activity || null });
  } catch (e) {
    toast("Erreur : " + e.message);
  }
}

$("btn-stop-save").addEventListener("click", () => {
  const val = $("stop-custom-row").classList.contains("hidden")
    ? selectedStopCat
    : ($("stop-custom-input").value.trim() || selectedStopCat);
  stopGarde(val);
});

$("btn-stop-skip").addEventListener("click", () => stopGarde(null));

/* ---------- Historique ---------- */

$("btn-add").addEventListener("click", () => openEditDialog(null));

const OLD_GUARDS = [
  { person: "Jé", start: "2026-12-09T06:45", end: "2026-12-09T07:30", activity: "Sommeil" },
  { person: "Lulu", start: "2026-12-10T17:45", end: "2026-12-10T19:40", activity: "Sport" },
  { person: "Lulu", start: "2026-12-10T19:40", end: "2026-12-11T01:10", activity: "Sport" },
  { person: "Lulu", start: "2026-12-11T20:31", end: "2026-12-12T00:55", activity: "Sport" },
  { person: "Jé", start: "2026-12-12T06:30", end: "2026-12-12T08:48", activity: "Sommeil" }
];

$("btn-import-old").addEventListener("click", async () => {
  if (!confirm("Ajouter les 5 gardes de l'ancienne application à l'historique ?")) return;
  const btn = $("btn-import-old");
  btn.disabled = true;
  try {
    for (const g of OLD_GUARDS) {
      await addDoc(collection(db, "sessions"), {
        person: g.person,
        start: new Date(g.start).getTime(),
        end: new Date(g.end).getTime(),
        activity: g.activity,
        createdBy: me ? me.uid : null
      });
    }
    await setDoc(doc(db, "meta", "importOld"), { done: true, at: Date.now() });
    btn.classList.add("hidden");
    toast("5 anciennes gardes importées ✅");
  } catch (e) {
    toast("Erreur d'import : " + e.message);
    btn.disabled = false;
  }
});

function openEditDialog(session) {
  editingId = session ? session.id : null;
  $("edit-title").textContent = session ? "Modifier la garde" : "Ajouter une garde";
  $("btn-edit-delete").classList.toggle("hidden", !session);

  const sel = $("edit-cat");
  sel.innerHTML = "";
  const optNone = document.createElement("option");
  optNone.value = "";
  optNone.textContent = "— (pas de note)";
  sel.appendChild(optNone);
  DEFAULT_CATEGORIES.concat(customCats).forEach((c) => {
    const o = document.createElement("option");
    o.value = c;
    o.textContent = c;
    sel.appendChild(o);
  });

  if (session) {
    $("edit-person").value = session.person;
    const d = new Date(session.start);
    $("edit-date").value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    $("edit-start").value = fmtTime(session.start);
    $("edit-end").value = session.end ? fmtTime(session.end) : "";
    sel.value = session.activity || "";
  } else {
    $("edit-person").value = "Lulu";
    const now = new Date();
    $("edit-date").value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    $("edit-start").value = "14:00";
    $("edit-end").value = "16:00";
    sel.value = "";
  }
  $("edit-dialog").classList.remove("hidden");
}

function readEditDialog() {
  const person = $("edit-person").value;
  const dateStr = $("edit-date").value;
  const startStr = $("edit-start").value;
  const endStr = $("edit-end").value;
  if (!dateStr || !startStr || !endStr) {
    toast("Il faut la date, l'heure de début et l'heure de fin.");
    return null;
  }
  const start = new Date(`${dateStr}T${startStr}:00`).getTime();
  let end = new Date(`${dateStr}T${endStr}:00`).getTime();
  if (end <= start) {
    toast("L'heure de fin doit être après l'heure de début.");
    return null;
  }
  return { person, start, end, activity: $("edit-cat").value || null };
}

$("btn-edit-save").addEventListener("click", async () => {
  const data = readEditDialog();
  if (!data) return;
  try {
    if (editingId) {
      await updateDoc(doc(db, "sessions", editingId), data);
    } else {
      await addDoc(collection(db, "sessions"), { ...data, createdBy: me ? me.uid : null });
    }
    $("edit-dialog").classList.add("hidden");
  } catch (e) {
    toast("Erreur : " + e.message);
  }
});

$("btn-edit-delete").addEventListener("click", async () => {
  if (!editingId) return;
  if (!confirm("Supprimer cette garde ?")) return;
  try {
    await deleteDoc(doc(db, "sessions", editingId));
    $("edit-dialog").classList.add("hidden");
  } catch (e) {
    toast("Erreur : " + e.message);
  }
});

$("btn-edit-cancel").addEventListener("click", () => $("edit-dialog").classList.add("hidden"));

/* ---------- Onglets ---------- */

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    ["chrono", "historique", "stats"].forEach((p) =>
      $(`page-${p}`).classList.toggle("hidden", p !== tab.dataset.tab)
    );
    renderAll();
  });
});

document.querySelectorAll(".chip[data-period]").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll(".chip[data-period]").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    statsPeriod = chip.dataset.period;
    renderStats();
  });
});

/* ---------- Rendu ---------- */

function renderAll() {
  renderChrono();
  renderHistory();
  renderStats();
}

function personTotals() {
  let lulu = 0, je = 0;
  for (const s of sessions) {
    const d = (s.end ? s.end : Date.now()) - s.start;
    if (s.person === "Lulu") lulu += d;
    else je += d;
  }
  return { lulu, je };
}

function renderChrono() {
  const status = $("status-line");
  const timer = $("timer-big");
  const btnLulu = $("btn-start-lulu");
  const btnJe = $("btn-start-je");
  const btnStop = $("btn-stop");

  if (openSession) {
    const elapsed = Date.now() - openSession.start;
    status.textContent = `${openSession.person} garde le bébé 💛`;
    timer.textContent = fmtClock(elapsed);
    timer.classList.remove("hidden");
    timer.classList.add("pulse");
    btnLulu.disabled = true;
    btnJe.disabled = true;
    btnStop.classList.remove("hidden");
  } else {
    status.textContent = "Personne ne garde le bébé";
    timer.classList.add("hidden");
    btnLulu.disabled = false;
    btnJe.disabled = false;
    btnStop.classList.add("hidden");
  }

  const { lulu, je } = personTotals();
  const bal = lulu - je;

  const scale = $("scale");
  const deg = Math.max(-14, Math.min(14, -(bal / 21600000) * 14));
  scale.style.setProperty("--angle", deg.toFixed(2) + "deg");
  $("pan-lulu-hours").textContent = fmtHours(lulu);
  $("pan-je-hours").textContent = fmtHours(je);

  const balanceEl = $("balance-line");
  if (Math.abs(bal) < 60000) {
    balanceEl.textContent = "🤝 Égalité parfaite !";
  } else {
    const who = bal > 0 ? "Lulu" : "Jé";
    balanceEl.textContent = `${who} a ${fmtDur(Math.abs(bal))} d'avance`;
  }
}

function renderHistory() {
  const list = $("history-list");
  list.innerHTML = "";
  if (sessions.length === 0) {
    const li = document.createElement("li");
    li.innerHTML = '<div class="h-main muted">Aucune garde pour l\'instant. Lance le chrono !</div>';
    list.appendChild(li);
    return;
  }
  sessions.forEach((s) => {
    const li = document.createElement("li");

    const main = document.createElement("div");
    main.className = "h-main";
    const person = document.createElement("div");
    person.className = `h-person ${s.person}`;
    person.textContent = s.person + (s.end ? "" : " (en cours)");
    const meta = document.createElement("div");
    meta.className = "h-meta";
    const dateTxt = s.end
      ? `${fmtDate(s.start)} · ${fmtTime(s.start)} → ${fmtTime(s.end)}`
      : `${fmtDate(s.start)} · depuis ${fmtTime(s.start)}`;
    meta.textContent = s.activity ? `${dateTxt} · ${s.activity}` : dateTxt;
    main.appendChild(person);
    main.appendChild(meta);

    const dur = document.createElement("div");
    dur.className = "h-dur";
    dur.textContent = s.end ? fmtDur(s.end - s.start) : fmtDur(Date.now() - s.start);

    const actions = document.createElement("div");
    actions.className = "h-actions";
    const edit = document.createElement("button");
    edit.className = "btn-icon";
    edit.textContent = "✏️";
    edit.addEventListener("click", () => openEditDialog(s));
    const del = document.createElement("button");
    del.className = "btn-icon";
    del.textContent = "🗑️";
    del.addEventListener("click", async () => {
      if (!confirm("Supprimer cette garde ?")) return;
      try {
        await deleteDoc(doc(db, "sessions", s.id));
      } catch (e) {
        toast("Erreur : " + e.message);
      }
    });
    actions.appendChild(edit);
    actions.appendChild(del);

    li.appendChild(main);
    li.appendChild(dur);
    li.appendChild(actions);
    list.appendChild(li);
  });
}

/* ---------- Statistiques ---------- */

function weekStart(ts) {
  const d = new Date(ts);
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function monthStart(ts) {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

function inPeriod(s, period) {
  if (period === "all") return true;
  const ref = period === "week" ? weekStart(Date.now()) : monthStart(Date.now());
  return weekStart(s.start) >= ref;
}

function sumFor(sessions_, person) {
  let total = 0;
  for (const s of sessions_) {
    if (!s.end || s.person !== person) continue;
    total += s.end - s.start;
  }
  return total;
}

function renderStats() {
  const done = sessions.filter((s) => s.end);

  const luluTotal = sumFor(done, "Lulu");
  const jeTotal = sumFor(done, "Jé");
  $("stat-total-lulu").textContent = fmtHours(luluTotal);
  $("stat-total-je").textContent = fmtHours(jeTotal);
  const bal = luluTotal - jeTotal;
  $("stat-total-balance").textContent =
    Math.abs(bal) < 60000 ? "🤝 Égalité parfaite !" : `${bal > 0 ? "Lulu" : "Jé"} a ${fmtDur(Math.abs(bal))} d'avance`;

  const filtered = done.filter((s) => inPeriod(s, statsPeriod));
  const byCat = new Map();
  for (const s of filtered) {
    const cat = s.activity || "Sans note";
    if (!byCat.has(cat)) byCat.set(cat, { Lulu: 0, "Jé": 0 });
    byCat.get(cat)[s.person] += s.end - s.start;
  }
  const rows = [...byCat.entries()].sort(
    (a, b) => (b[1].Lulu + b[1]["Jé"]) - (a[1].Lulu + a[1]["Jé"])
  );
  const table = $("cat-table");
  table.innerHTML =
    "<tr><th>Catégorie</th><th>Lulu</th><th>Jé</th></tr>";
  if (rows.length === 0) {
    table.innerHTML += '<tr><td colspan="3" class="muted">Pas de données sur cette période</td></tr>';
  }
  rows.forEach(([cat, v]) => {
    table.innerHTML += `<tr><td>${escapeHtml(cat)}</td><td>${fmtHours(v.Lulu)}</td><td>${fmtHours(v["Jé"])}</td></tr>`;
  });

  const weekList = $("weekly-list");
  weekList.innerHTML = "";
  const weeks = [];
  for (let i = 0; i < 8; i++) {
    const ws = weekStart(Date.now()) - i * 7 * 86400000;
    const inWeek = done.filter((s) => weekStart(s.start) === ws);
    if (inWeek.length || i < 2) {
      weeks.push({ label: `Sem. du ${new Date(ws).getDate()} ${MONTHS[new Date(ws).getMonth()]}`, lulu: sumFor(inWeek, "Lulu"), je: sumFor(inWeek, "Jé") });
    }
  }
  weeks.forEach((w) => {
    weekList.innerHTML += `<li><span>${w.label}</span><span>Lulu ${fmtHours(w.lulu)} · Jé ${fmtHours(w.je)}</span></li>`;
  });

  const monthList = $("monthly-list");
  monthList.innerHTML = "";
  for (let i = 0; i < 6; i++) {
    const now = new Date();
    const ms = new Date(now.getFullYear(), now.getMonth() - i, 1).getTime();
    const me_ = new Date(now.getFullYear(), now.getMonth() - i + 1, 1).getTime();
    const inMonth = done.filter((s) => s.start >= ms && s.start < me_);
    if (!inMonth.length && i > 1) continue;
    monthList.innerHTML += `<li><span>${MONTHS[new Date(ms).getMonth()]} ${new Date(ms).getFullYear()}</span><span>Lulu ${fmtHours(sumFor(inMonth, "Lulu"))} · Jé ${fmtHours(sumFor(inMonth, "Jé"))}</span></li>`;
  }
}

function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str;
  return d.innerHTML;
}

/* ---------- Hors ligne ---------- */

function updateNetBanner() {
  $("net-banner").classList.toggle("hidden", navigator.onLine);
}
window.addEventListener("online", updateNetBanner);
window.addEventListener("offline", updateNetBanner);
updateNetBanner();

setInterval(() => {
  if (openSession && !$("screen-app").classList.contains("hidden")) {
    renderChrono();
  }
}, 1000);

/* ---------- Service worker ---------- */

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW:", e));
}
