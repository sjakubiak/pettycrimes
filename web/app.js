// Petty Crimes front end. Plain JS: the server holds all game truth.
const $ = (id) => document.getElementById(id);
const COLORS = ["#fbbf24", "#60a5fa", "#f472b6", "#34d399", "#a78bfa"];
const MOOD_LABEL = { calm: "calm", annoyed: "annoyed", panicking: "panicking!" };

let session = null;
let activeSuspect = null;
let selectedEvidence = null;
let busy = false;
let seenEvidence = new Set();

// ---------------------------------------------------------------- storage

function saveId(id) { try { localStorage.setItem("pettySession", id); } catch (_) {} }
function loadId() { try { return localStorage.getItem("pettySession"); } catch (_) { return null; } }
function clearId() { try { localStorage.removeItem("pettySession"); } catch (_) {} }

// ---------------------------------------------------------------- api

async function api(path, body) {
  const res = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Something went wrong.");
  return data;
}

// ---------------------------------------------------------------- render

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function avatar(suspect, index) {
  const a = el("div", `avatar ${suspect.mood}`, suspect.name.replace(/"[^"]*"\s*/, "").charAt(0));
  a.style.background = COLORS[index % COLORS.length];
  return a;
}

function renderSuspects() {
  const list = $("suspect-list");
  list.replaceChildren();
  session.suspects.forEach((s, i) => {
    const li = el("li", "suspect" + (s.id === activeSuspect ? " active" : ""));
    li.tabIndex = 0;
    const text = el("div");
    text.append(el("div", "name", s.name), el("div", "role", s.role), el("div", `mood ${s.mood}`, MOOD_LABEL[s.mood]));
    li.append(avatar(s, i), text);
    li.onclick = () => selectSuspect(s.id);
    li.onkeydown = (e) => { if (e.key === "Enter") selectSuspect(s.id); };
    list.append(li);
  });
}

function renderChat() {
  const log = $("chat-log");
  const header = $("chat-header");
  log.replaceChildren();
  header.replaceChildren();
  const idx = session.suspects.findIndex((s) => s.id === activeSuspect);
  if (idx < 0) {
    log.append(el("p", "empty", "Pick a suspect to start the interrogation."));
    return;
  }
  const s = session.suspects[idx];
  const info = el("div");
  info.append(el("div", "name", s.name), el("div", `mood ${s.mood}`, `Mood: ${MOOD_LABEL[s.mood]}`));
  header.append(avatar(s, idx), info);
  if (!s.history.length) log.append(el("p", "empty", `${s.name} is waiting. Ask anything.`));
  s.history.forEach((t) => log.append(el("div", `bubble ${t.role}`, t.content)));
  log.scrollTop = log.scrollHeight;
}

function renderEvidence() {
  const list = $("evidence-list");
  list.replaceChildren();
  session.evidence.forEach((c) => {
    const li = el("li", "card" + (c.id === selectedEvidence ? " selected" : "") + (seenEvidence.has(c.id) ? "" : " new"));
    li.append(el("div", "name", c.name), el("div", "desc", c.description));
    li.onclick = () => toggleEvidence(c.id);
    list.append(li);
    seenEvidence.add(c.id);
  });
  const chosen = session.evidence.find((c) => c.id === selectedEvidence);
  $("showing").hidden = !chosen;
  if (chosen) $("showing-name").textContent = chosen.name;
}

function render() {
  $("game-title").textContent = session.case.title;
  $("case-brief").textContent = session.case.intro;
  $("msgs-left").textContent = session.messages_left;
  const out = session.messages_left <= 0;
  $("chat-input").disabled = out || session.finished;
  $("send-btn").disabled = out || session.finished || busy;
  $("chat-input").placeholder = session.finished
    ? "Case closed. Scroll back through your interrogations, or play again."
    : out ? "Out of questions. Time to accuse!" : "Ask a question, accuse, bluff…";
  $("accuse-btn").textContent = session.finished ? "Play again" : "Accuse";
  $("accuse-btn").className = session.finished ? "btn primary" : "btn danger";
  renderSuspects();
  renderChat();
  renderEvidence();
}

// ---------------------------------------------------------------- actions

function selectSuspect(id) {
  activeSuspect = id;
  render();
  $("chat-input").focus();
}

function toggleEvidence(id) {
  selectedEvidence = selectedEvidence === id ? null : id;
  renderEvidence();
}

async function startGame() {
  $("intro-error").hidden = true;
  try {
    session = await api("/api/session", { case_id: "gorbo" });
    saveId(session.session_id);
    seenEvidence = new Set();
    activeSuspect = session.suspects[0].id;
    $("intro").hidden = true;
    $("game").hidden = false;
    render();
  } catch (err) {
    $("intro-error").textContent = err.message;
    $("intro-error").hidden = false;
  }
}

async function send(event) {
  event.preventDefault();
  if (busy || !activeSuspect) return;
  const input = $("chat-input");
  const message = input.value.trim();
  if (!message && !selectedEvidence) return;

  busy = true;
  input.value = "";
  const log = $("chat-log");
  log.querySelector(".empty")?.remove();
  log.append(el("div", "bubble user", message || "(shows evidence)"));
  const typing = el("div", "bubble assistant typing", "typing…");
  log.append(typing);
  log.scrollTop = log.scrollHeight;
  $("send-btn").disabled = true;

  try {
    const data = await api("/api/chat", {
      session_id: session.session_id,
      suspect_id: activeSuspect,
      message,
      evidence_id: selectedEvidence,
    });
    session = data.session;
    selectedEvidence = null;
    busy = false;
    render();
    const r = data.reply;
    if (r.new_clue) {
      const clue = session.evidence.find((c) => c.id === r.new_clue);
      $("chat-log").append(el("div", "bubble system", `New evidence: ${clue ? clue.name : r.new_clue}`));
    }
    if (r.confessed) {
      $("chat-log").append(el("div", "bubble system", "They cracked! Make your accusation."));
    }
    $("chat-log").scrollTop = $("chat-log").scrollHeight;
  } catch (err) {
    busy = false;
    render();
    $("chat-log").append(el("div", "bubble system", err.message));
  }
  input.focus();
}

function openAccuse() {
  const box = $("accuse-options");
  box.replaceChildren();
  session.suspects.forEach((s) => {
    const b = el("button", "btn", `It was ${s.name}`);
    b.type = "button";
    b.onclick = () => accuse(s.id);
    box.append(b);
  });
  $("accuse-dialog").showModal();
}

async function accuse(id) {
  $("accuse-dialog").close();
  try {
    const data = await api("/api/accuse", { session_id: session.session_id, suspect_id: id });
    session = data.session;
    render();
    const r = data.result;
    $("ending-title").textContent = r.won ? "Case closed! Gorbo is safe." : "Wrong suspect…";
    $("ending-text").textContent = r.ending;
    $("ending-rank").textContent = r.won ? `Rank: ${r.rank} (${r.messages_used} questions)` : "";
    $("ending-truth").textContent = r.truth;
    $("ending-dialog").showModal();
    clearId();
  } catch (err) {
    $("chat-log").append(el("div", "bubble system", err.message));
  }
}

async function boot() {
  $("case-intro").textContent =
    "It's 1:07 a.m. after your housewarming party. Gorbo, your one-eyed, three-toothed purple plush, is missing. Three people are still in the apartment. One of them is a doll-napper.";
  const saved = loadId();
  if (saved) {
    try {
      session = await api(`/api/session/${saved}`);
      if (!session.finished) {
        session.evidence.forEach((c) => seenEvidence.add(c.id));
        activeSuspect = session.suspects[0].id;
        $("intro").hidden = true;
        $("game").hidden = false;
        render();
        return;
      }
    } catch (_) { clearId(); }
  }
}

$("start-btn").onclick = startGame;
$("chat-form").onsubmit = send;
$("cancel-show").onclick = () => { selectedEvidence = null; renderEvidence(); };
$("accuse-btn").onclick = () => (session && session.finished ? playAgain() : openAccuse());
$("play-again").onclick = playAgain;
$("close-ending").onclick = () => $("ending-dialog").close();

function playAgain() {
  if ($("ending-dialog").open) $("ending-dialog").close();
  clearId();
  startGame();
}
boot();
