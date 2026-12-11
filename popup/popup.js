const $ = (id) => document.getElementById(id);
const CIRC = 364.4;
const DEFAULT_DOMAINS = ["reddit.com", "x.com", "twitter.com", "instagram.com"];

let toastTimer = null;
function toast(m) {
  const t = $("toast");
  t.textContent = m;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
}

function localDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fmt(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}

function normalizeDomain(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0]
    .split(":")[0];
}

let cachedState = null;
let lastDomSig = "";
let lastHistSig = "";

async function getState() {
  const { swState = {} } = await chrome.storage.local.get("swState");
  return {
    phase: "focus",
    running: false,
    paused: false,
    idlePaused: false,
    endAt: 0,
    remMs: 1500000,
    focusMin: 25,
    breakMin: 5,
    intention: "",
    chimeEnabled: true,
    blockedDomains: [...DEFAULT_DOMAINS],
    history: {},
    ...swState
  };
}

function renderTimerOnly(s) {
  const totalMs = (s.phase === "focus" ? s.focusMin : s.breakMin) * 60000;
  const leftMs = s.running ? Math.max(0, s.endAt - Date.now()) : s.remMs;

  $("timeDisplay").textContent = fmt(leftMs);
  if (s.running) {
    $("phaseLbl").textContent = s.phase === "focus" ? "Shield Active" : "Resting";
  } else if (s.paused) {
    $("phaseLbl").textContent = s.idlePaused ? "Idle Paused" : "Paused";
  } else {
    $("phaseLbl").textContent = "Ready";
  }

  $("startBtn").textContent = s.running
    ? "Pause"
    : (s.paused ? (s.phase === "focus" ? "Resume Sprint" : "Resume Break") : (s.phase === "focus" ? "Start Sprint" : "Start Break"));

  $("skipBreakBtn").style.display = s.phase === "break" ? "inline-flex" : "none";
  $("idleNotice").style.display = s.idlePaused ? "flex" : "none";

  $("focusTab").classList.toggle("active", s.phase === "focus");
  $("breakTab").classList.toggle("active", s.phase === "break");

  const frac = Math.min(1, Math.max(0, leftMs / Math.max(1, totalMs)));
  $("ringArc").style.strokeDashoffset = String(CIRC * (1 - frac));
  $("ringArc").style.stroke = s.phase === "focus" ? "var(--primary)" : "var(--accent)";
}

function renderDomains(s) {
  const sig = JSON.stringify(s.blockedDomains);
  if (sig === lastDomSig) return;
  lastDomSig = sig;
  const chips = $("domChips");
  chips.textContent = "";
  if (!s.blockedDomains.length) {
    const empty = document.createElement("span");
    empty.style.cssText = "font-size:11.5px;color:var(--muted)";
    empty.textContent = "No domains shielded.";
    chips.appendChild(empty);
    return;
  }
  s.blockedDomains.forEach((dom) => {
    const p = document.createElement("span");
    p.className = "pill muted";
    p.style.cursor = "pointer";
    p.title = `Remove ${dom}`;
    p.textContent = dom + " ×";
    p.addEventListener("click", async () => {
      const cur = await getState();
      cur.blockedDomains = cur.blockedDomains.filter((d) => d !== dom);
      await chrome.storage.local.set({ swState: cur });
      toast(`Removed ${dom}`);
      await renderAll();
    });
    chips.appendChild(p);
  });
}

function renderHistory(s) {
  const today = localDateKey();
  $("todayMins").textContent = `${s.history[today] || 0}m focused`;

  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({ k: localDateKey(d), lbl: d.toLocaleDateString([], { weekday: "narrow" }) });
  }
  const sig = JSON.stringify(days.map((d) => [d.k, s.history[d.k] || 0]));
  if (sig === lastHistSig) return;
  lastHistSig = sig;

  const hb = $("histBars");
  hb.textContent = "";
  const maxM = Math.max(25, ...days.map((d) => s.history[d.k] || 0));
  days.forEach((d) => {
    const mins = s.history[d.k] || 0;
    const col = document.createElement("div");
    col.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:3px;height:100%;justify-content:flex-end";
    col.title = `${d.k}: ${mins}m`;
    const bar = document.createElement("div");
    bar.style.cssText = `width:100%;border-radius:4px;background:${mins ? "var(--primary)" : "var(--border)"};height:${Math.max(4, Math.round((mins / maxM) * 34))}px;`;
    const lb = document.createElement("span");
    lb.style.cssText = "font-size:10px;color:var(--muted)";
    lb.textContent = d.lbl;
    col.append(bar, lb);
    hb.appendChild(col);
  });
}

async function renderAll() {
  const s = await getState();
  cachedState = s;
  renderTimerOnly(s);
  if (document.activeElement !== $("intentInput")) $("intentInput").value = s.intention || "";
  if (document.activeElement !== $("customFocus")) $("customFocus").value = String(s.focusMin);
  if (document.activeElement !== $("customBreak")) $("customBreak").value = String(s.breakMin);
  $("chimeToggle").checked = s.chimeEnabled !== false;
  renderDomains(s);
  renderHistory(s);
}

$("startBtn").addEventListener("click", async () => {
  const s = await getState();
  await chrome.runtime.sendMessage({ type: s.running ? "PAUSE" : "START" });
  await renderAll();
});

$("resetBtn").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "RESET" });
  toast("Timer reset");
  await renderAll();
});

$("skipBreakBtn").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "SKIP_BREAK" });
  toast("Skipped to Focus");
  await renderAll();
});

$("focusTab").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "SWITCH_PHASE", phase: "focus" });
  await renderAll();
});

$("breakTab").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "SWITCH_PHASE", phase: "break" });
  await renderAll();
});

$("dismissIdleBtn").addEventListener("click", async () => {
  const s = await getState();
  s.idlePaused = false;
  await chrome.storage.local.set({ swState: s });
  await renderAll();
});

let intentTimer = null;
$("intentInput").addEventListener("input", (e) => {
  const val = e.target.value;
  clearTimeout(intentTimer);
  intentTimer = setTimeout(async () => {
    const s = await getState();
    s.intention = val.trim();
    await chrome.storage.local.set({ swState: s });
  }, 220);
});

$("intentInput").addEventListener("keydown", async (e) => {
  if (e.key === "Enter") {
    clearTimeout(intentTimer);
    const s = await getState();
    s.intention = e.target.value.trim();
    await chrome.storage.local.set({ swState: s });
    toast("Intention locked in");
    e.target.blur();
  }
});

$("clearIntentBtn").addEventListener("click", async () => {
  clearTimeout(intentTimer);
  $("intentInput").value = "";
  const s = await getState();
  s.intention = "";
  await chrome.storage.local.set({ swState: s });
  toast("Intention cleared");
  await renderAll();
});

document.querySelectorAll("[data-preset]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const [f, b] = btn.dataset.preset.split(",").map(Number);
    await chrome.runtime.sendMessage({ type: "SET_DURATIONS", focusMin: f, breakMin: b, resetTimer: true });
    toast(`Preset: ${f}m / ${b}m`);
    await renderAll();
  });
});

async function applyCustomDurations() {
  const f = Number($("customFocus").value);
  const b = Number($("customBreak").value);
  if (!Number.isFinite(f) || f < 1 || f > 180 || !Number.isFinite(b) || b < 1 || b > 60) {
    toast("Enter Focus 1–180m & Break 1–60m");
    return;
  }
  await chrome.runtime.sendMessage({ type: "SET_DURATIONS", focusMin: f, breakMin: b, resetTimer: true });
  toast(`Set: ${Math.round(f)}m / ${Math.round(b)}m`);
  await renderAll();
}

$("applyCustomBtn").addEventListener("click", applyCustomDurations);
[$("customFocus"), $("customBreak")].forEach((inp) => {
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") applyCustomDurations(); });
});

$("chimeToggle").addEventListener("change", async (e) => {
  const s = await getState();
  s.chimeEnabled = e.target.checked;
  await chrome.storage.local.set({ swState: s });
  toast(s.chimeEnabled ? "Chime enabled" : "Chime muted");
});

function playLocalFallbackChime() {
  try {
    const ctx = new AudioContext();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  } catch {}
}

$("testChimeBtn").addEventListener("click", async () => {
  const res = await chrome.runtime.sendMessage({ type: "TEST_CHIME" }).catch(() => ({ ok: false }));
  if (!res?.ok) playLocalFallbackChime();
  toast("Chime played");
});

async function addDomain(raw) {
  const val = normalizeDomain(raw);
  if (!val || !val.includes(".")) {
    toast("Enter a valid domain (e.g. youtube.com)");
    return false;
  }
  const s = await getState();
  if (s.blockedDomains.includes(val)) {
    toast(`${val} is already shielded`);
    return false;
  }
  s.blockedDomains = [...s.blockedDomains, val];
  await chrome.storage.local.set({ swState: s });
  await chrome.runtime.sendMessage({ type: "ENFORCE_SHIELD" }).catch(() => {});
  toast(`Shielded ${val}`);
  await renderAll();
  return true;
}

$("addDomBtn").addEventListener("click", async () => {
  if (await addDomain($("domInput").value)) $("domInput").value = "";
});

$("domInput").addEventListener("keydown", async (e) => {
  if (e.key === "Enter") {
    if (await addDomain($("domInput").value)) $("domInput").value = "";
  }
});

$("blockCurrentBtn").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url || !tab.url.startsWith("http")) {
    toast("Open a website tab to shield it");
    return;
  }
  await addDomain(tab.url);
});

$("restoreDomBtn").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "RESTORE_DEFAULT_DOMAINS" });
  toast("Default domains restored");
  await renderAll();
});

let histClearConfirm = false;
let histClearTimer = null;
$("clearHistBtn").addEventListener("click", async () => {
  if (!histClearConfirm) {
    histClearConfirm = true;
    $("clearHistBtn").textContent = "Confirm Clear?";
    clearTimeout(histClearTimer);
    histClearTimer = setTimeout(() => {
      histClearConfirm = false;
      $("clearHistBtn").textContent = "Clear History";
    }, 3000);
    return;
  }
  histClearConfirm = false;
  clearTimeout(histClearTimer);
  $("clearHistBtn").textContent = "Clear History";
  await chrome.runtime.sendMessage({ type: "CLEAR_HISTORY" });
  toast("7-day history cleared");
  await renderAll();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.swState) renderAll();
});

setInterval(() => {
  if (cachedState) renderTimerOnly(cachedState);
}, 500);

renderAll();
