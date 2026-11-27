// Petty Crimes front end. Plain JS; the Worker holds all game truth.
"use strict";

const $ = (id) => document.getElementById(id);
const COLORS = ["#b91c1c", "#166534", "#1d4ed8", "#7c3aed", "#b45309", "#be185d", "#0f766e", "#4d7c0f"];
const MOODS = { calm: "😌 calm", annoyed: "😤 annoyed", panicking: "😱 panicking!" };
const WRITING_LINES = [
  "Interviewing the reindeer…", "Dusting the cookie jar for prints…", "Untangling the fairy lights…",
  "Bribing an elf for gossip…", "Checking Grandpa's alibi (he was asleep)…", "Hiding clues in the stockings…",
  "Planting a red herring next to the sprouts…", "Teaching the suspects to lie badly…",
];

let session = null;     // current session view from the server
let active = null;      // suspect id being questioned
let selected = null;    // evidence id armed to show
let busy = false;
let seen = new Set();   // evidence already animated

// ---------------------------------------------------------------- storage (best effort)
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  del(k) { try { localStorage.removeItem(k); } catch (_) {} },
};
const sessionKey = (code) => `petty:session:${code}`;

// ---------------------------------------------------------------- helpers
async function api(path, body) {
  const res = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Something went wrong. Try again.");
  return data;
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function show(screenId) {
  for (const s of document.querySelectorAll(".screen")) s.hidden = s.id !== screenId;
  window.scrollTo(0, 0);
}

function showError(id, err) {
  const p = $(id);
  p.textContent = err ? err.message || String(err) : "";
  p.hidden = !err;
}

function avatar(name, index, mood) {
  const a = el("div", `avatar ${mood || "calm"}`, (name.trim()[0] || "?").toUpperCase());
  a.style.background = COLORS[index % COLORS.length];
  return a;
}

function setPath(path) {
  if (location.pathname !== path) history.pushState({}, "", path);
}

// ---------------------------------------------------------------- text size (for older eyes)
function applyTextSize() {
  const large = store.get("petty:large") === "1";
  document.documentElement.classList.toggle("large", large);
  $("text-size").textContent = large ? "A−" : "A+";
}
$("text-size").onclick = () => {
  store.set("petty:large", store.get("petty:large") === "1" ? "0" : "1");
  applyTextSize();
};

// ---------------------------------------------------------------- home
$("join-code-form").onsubmit = (e) => {
  e.preventDefault();
  const code = $("code-input").value.trim().toUpperCase();
  if (code) openJoin(code);
};
$("host-btn").onclick = () => { setPath("/host"); openHost(); };
$("demo-btn").onclick = () => openJoin("GORBO");
for (const b of document.querySelectorAll("[data-go=home]")) b.onclick = () => { setPath("/"); show("home"); };

// ---------------------------------------------------------------- host setup
function memberRow(name = "", about = "") {
  const row = el("div", "member");
  const n = el("input", "name");
  n.placeholder = "Name";
  n.maxLength = 30;
  n.value = name;
  n.setAttribute("aria-label", "Family member name");
  const a = el("input", "about");
  a.placeholder = "Fun fact: always late, hides the chocolate…";
  a.maxLength = 120;
  a.value = about;
  a.setAttribute("aria-label", "Fun fact");
  const x = el("button", "remove", "✕");
  x.type = "button";
  x.setAttribute("aria-label", "Remove");
  x.onclick = () => { if ($("members").children.length > 3) row.remove(); updateAdd(); };
  row.append(n, a, x);
  return row;
}
function updateAdd() { $("add-member").disabled = $("members").children.length >= 8; }
function openHost() {
  if (!$("members").children.length) for (let i = 0; i < 4; i++) $("members").append(memberRow());
  updateAdd();
  show("host");
}
$("add-member").onclick = () => { $("members").append(memberRow()); updateAdd(); };

$("host-form").onsubmit = async (e) => {
  e.preventDefault();
  showError("host-error", null);
  const members = [...$("members").children]
    .map((r) => ({ name: r.querySelector(".name").value.trim(), about: r.querySelector(".about").value.trim() }))
    .filter((m) => m.name);
  if (members.length < 3) return showError("host-error", new Error("Add at least 3 family members."));
  const setup = {
    members,
    scene: $("scene").value.trim(),
    theme: $("theme").value,
    difficulty: document.querySelector("input[name=difficulty]:checked").value,
    humour: $("humour").value,
  };
  show("writing");
  let i = 0;
  const timer = setInterval(() => { $("writing-line").textContent = WRITING_LINES[++i % WRITING_LINES.length]; }, 2500);
  try {
    const { code } = await api("/api/mysteries", { pin: $("pin").value, setup });
    store.set("petty:hosted", code);
    await openShare(code);
  } catch (err) {
    show("host");
    showError("host-error", err);
  } finally {
    clearInterval(timer);
  }
};

// ---------------------------------------------------------------- share
async function openShare(code) {
  const info = await api(`/api/mysteries/${code}`);
  const link = `${location.origin}/m/${code}`;
  $("share-title").textContent = info.title;
  $("share-code").textContent = code;
  $("share-link").textContent = link;
  $("share-note").textContent = "";
  $("share-btn").onclick = async () => {
    const text = `🕵️ Christmas mystery time! "${info.title}". Join with code ${code}: ${link}`;
    try {
      if (navigator.share) await navigator.share({ title: info.title, text, url: link });
      else { await navigator.clipboard.writeText(text); $("share-note").textContent = "Copied! Paste it into your family chat."; }
    } catch (_) { /* user cancelled */ }
  };
  $("share-play").onclick = () => openJoin(code);
  setPath(`/m/${code}`);
  show("share");
}

// ---------------------------------------------------------------- join
async function openJoin(code) {
  showError("home-error", null);
  showError("join-error", null);
  setPath(`/m/${code}`);
  const saved = store.get(sessionKey(code));
  if (saved) {
    try {
      session = await api(`/api/sessions/${saved}`);
      return startGame();
    } catch (_) { store.del(sessionKey(code)); }
  }
  try {
    const info = await api(`/api/mysteries/${code}`);
    $("join-kicker").textContent = code === "GORBO" ? "Demo case" : `Case ${code}`;
    $("join-title").textContent = info.title;
    $("join-intro").textContent = info.intro;
    $("join-suspects").textContent = `Suspects: ${info.suspects.map((s) => s.name).join(", ")}`;
    $("join-form").onsubmit = async (e) => {
      e.preventDefault();
      showError("join-error", null);
      try {
        session = await api(`/api/mysteries/${code}/join`, { player: $("player-name").value });
        store.set(sessionKey(code), session.session_id);
        seen = new Set(session.evidence.map((c) => c.id));
        startGame();
      } catch (err) { showError("join-error", err); }
    };
    $("join-board").onclick = () => openBoard(code);
    show("join");
  } catch (err) {
    setPath("/");
    show("home");
    showError("home-error", err);
  }
}

// ---------------------------------------------------------------- game
function startGame() {
  active = active && session.suspects.some((s) => s.id === active) ? active : session.suspects[0].id;
  session.evidence.forEach((c) => seen.add(c.id));
  show("game");
  switchTab("chat");
  render();
  if (session.finished) noteInChat("This case is closed. Reread your chats or check the leaderboard.");
}

function switchTab(name) {
  for (const b of document.querySelectorAll(".tabbar button")) b.classList.toggle("active", b.dataset.tab === name);
  for (const p of document.querySelectorAll(".panel")) p.classList.toggle("active", p.id === `tab-${name}`);
}
for (const b of document.querySelectorAll(".tabbar button")) b.onclick = () => switchTab(b.dataset.tab);

function render() {
  $("game-title").textContent = session.case.title;
  $("msgs-left").textContent = session.messages_left;
  $("case-brief").textContent = session.case.intro;
  $("evidence-count").textContent = session.evidence.length || "";
  const out = session.messages_left <= 0;
  $("chat-input").disabled = out || session.finished;
  $("send-btn").disabled = out || session.finished || busy;
  $("chat-input").placeholder = session.finished ? "Case closed." : out ? "Out of questions. Time to accuse!" : "Ask a question…";
  $("accuse-btn").textContent = session.finished ? "Results" : "Accuse";
  $("accuse-btn").className = session.finished ? "btn small primary" : "btn small danger";
  renderStrip();
  renderChat();
  renderEvidence();
  renderPeople();
}

function renderStrip() {
  const strip = $("suspect-strip");
  strip.replaceChildren();
  session.suspects.forEach((s, i) => {
    const b = el("button");
    b.type = "button";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(s.id === active));
    if (s.id === active) b.classList.add("active");
    b.append(avatar(s.name, i, s.mood), el("span", "", s.name));
    b.onclick = () => { active = s.id; render(); };
    strip.append(b);
  });
}

function renderChat() {
  const i = session.suspects.findIndex((s) => s.id === active);
  const s = session.suspects[i];
  const who = $("chat-who");
  who.replaceChildren();
  const name = el("strong", "", s.name);
  who.append(name, document.createTextNode(` · ${s.role} · `), el("span", `mood-${s.mood}`, MOODS[s.mood]));
  const log = $("chat-log");
  log.replaceChildren();
  if (!s.history.length) log.append(el("p", "empty", `${s.name} is waiting. Ask anything — where were they, what did they see, who's acting weird?`));
  for (const t of s.history) log.append(bubble(t));
  log.scrollTop = log.scrollHeight;
}

function bubble(turn) {
  const b = el("div", `bubble ${turn.role}`);
  const m = turn.role === "user" && turn.content.match(/^\[The detective shows you evidence: (.+?) - .*?\]\s*(.*)$/s);
  if (m) {
    b.append(el("span", "evidence-tag", `📎 Showed: ${m[1]}`), document.createTextNode(m[2]));
  } else b.textContent = turn.content;
  return b;
}

function noteInChat(text) {
  const log = $("chat-log");
  log.querySelector(".empty")?.remove();
  log.append(el("div", "bubble note", text));
  log.scrollTop = log.scrollHeight;
}

function renderEvidence() {
  const list = $("evidence-list");
  list.replaceChildren();
  for (const c of session.evidence) {
    const li = el("li", "card-ev" + (c.id === selected ? " selected" : "") + (seen.has(c.id) ? "" : " new"));
    li.append(el("strong", "", `🔎 ${c.name}`), el("span", "", c.description));
    li.tabIndex = 0;
    li.onclick = () => {
      if (session.finished) return;
      selected = selected === c.id ? null : c.id;
      renderEvidence();
      if (selected) switchTab("chat");
    };
    list.append(li);
    seen.add(c.id);
  }
  const chosen = session.evidence.find((c) => c.id === selected);
  $("showing").hidden = !chosen;
  if (chosen) $("showing-name").textContent = `${chosen.name} to ${session.suspects.find((s) => s.id === active).name}`;
}
$("cancel-show").onclick = () => { selected = null; renderEvidence(); };

function renderPeople() {
  const list = $("suspect-list");
  list.replaceChildren();
  session.suspects.forEach((s, i) => {
    const li = el("li", "person");
    const text = el("div");
    text.append(el("strong", "", s.name), el("small", "", s.role));
    li.append(avatar(s.name, i, s.mood), text);
    list.append(li);
  });
}

$("chat-form").onsubmit = async (e) => {
  e.preventDefault();
  if (busy || session.finished) return;
  const input = $("chat-input");
  const message = input.value.trim();
  if (!message && !selected) return;
  busy = true;
  $("send-btn").disabled = true;
  input.value = "";
  const log = $("chat-log");
  log.querySelector(".empty")?.remove();
  const showing = session.evidence.find((c) => c.id === selected);
  log.append(bubble({ role: "user", content: showing ? `[The detective shows you evidence: ${showing.name} - ] ${message}` : message }));
  const typing = el("div", "bubble assistant typing", "typing…");
  log.append(typing);
  log.scrollTop = log.scrollHeight;
  try {
    const data = await api(`/api/sessions/${session.session_id}/chat`, {
      suspect_id: active, message, evidence_id: selected,
    });
    session = data.session;
    selected = null;
    busy = false;
    render();
    const r = data.reply;
    if (r.new_clue) {
      const clue = session.evidence.find((c) => c.id === r.new_clue);
      noteInChat(`🔎 New evidence: ${clue ? clue.name : r.new_clue} — check the Evidence tab`);
    }
    if (r.confessed) noteInChat("💥 They cracked! Tap Accuse.");
    if (session.messages_left === 0) noteInChat("That was your last question. Time to accuse someone!");
  } catch (err) {
    busy = false;
    typing.remove();
    render();
    noteInChat(err.message);
  }
};

// ---------------------------------------------------------------- accuse + ending
$("accuse-btn").onclick = () => (session.finished ? showEnding(lastResult) : openAccuse());

function openAccuse() {
  const box = $("accuse-options");
  box.replaceChildren();
  session.suspects.forEach((s, i) => {
    const b = el("button", "btn accuse-pick");
    b.type = "button";
    b.append(avatar(s.name, i, s.mood), el("span", "", `It was ${s.name}!`));
    b.onclick = () => accuse(s);
    box.append(b);
  });
  $("accuse-dialog").showModal();
}

let lastResult = null;
async function accuse(s) {
  if (!confirm(`Final answer: ${s.name}? You can't change it.`)) return;
  $("accuse-dialog").close();
  try {
    const data = await api(`/api/sessions/${session.session_id}/accuse`, { suspect_id: s.id });
    session = data.session;
    lastResult = data.result;
    render();
    showEnding(lastResult);
  } catch (err) { noteInChat(err.message); }
}

function showEnding(r) {
  if (!r) {
    // reloaded after finishing: rebuild from the session view
    r = { won: session.won, ending: "", rank: null, culprit: session.culprit, truth: session.truth, messages_used: session.message_budget - session.messages_left };
  }
  $("ending-emoji").textContent = r.won ? "🎉🕵️🎉" : "🙈";
  $("ending-title").textContent = r.won ? "Case closed!" : `Wrong! It was ${r.culprit}.`;
  $("ending-text").textContent = r.ending;
  $("ending-rank").textContent = r.won ? `${r.rank} · ${r.messages_used} questions` : "";
  $("ending-truth").textContent = r.truth;
  $("ending-dialog").showModal();
}
$("ending-close").onclick = () => $("ending-dialog").close();
$("ending-board").onclick = () => { $("ending-dialog").close(); openBoard(session.case.code); };
$("board-btn").onclick = () => openBoard(session.case.code);

// ---------------------------------------------------------------- leaderboard
async function openBoard(code) {
  const list = $("board-list");
  list.replaceChildren(el("li", "muted", "Loading…"));
  $("board-dialog").showModal();
  try {
    const { entries } = await api(`/api/mysteries/${code}/leaderboard`);
    list.replaceChildren();
    if (!entries.length) list.append(el("li", "muted", "Nobody has played yet."));
    for (const e of entries) {
      const li = el("li");
      const status = e.won ? `✅ solved in ${e.messages_used}` : e.finished ? "❌ accused the wrong person" : `🔍 investigating (${e.messages_used} asked)`;
      li.append(el("strong", "", e.player), el("span", "muted", status));
      list.append(li);
    }
  } catch (err) { list.replaceChildren(el("li", "error", err.message)); }
}
$("board-close").onclick = () => $("board-dialog").close();

// ---------------------------------------------------------------- routing
function route() {
  applyTextSize();
  const m = location.pathname.match(/^\/m\/([A-Za-z0-9]{4,8})\/?$/);
  if (m) return openJoin(m[1].toUpperCase());
  if (location.pathname === "/host") return openHost();
  show("home");
}
window.onpopstate = route;
route();
