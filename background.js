// SprintWard — MV3 Focus Timer & Session Site Shield
const DEFAULT_DOMAINS = ["reddit.com", "x.com", "twitter.com", "instagram.com"];

const DEF_STATE = {
  phase: "focus",
  running: false,
  paused: false,
  idlePaused: false,
  endAt: 0,
  remMs: 25 * 60000,
  focusMin: 25,
  breakMin: 5,
  intention: "",
  peekUntil: 0,
  peekUsed: false,
  chimeEnabled: true,
  blockedDomains: [...DEFAULT_DOMAINS],
  history: {},
  theme: "auto"
};

function localDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function getState() {
  const { swState } = await chrome.storage.local.get("swState");
  const merged = { ...DEF_STATE, ...(swState || {}) };
  if (!Array.isArray(merged.blockedDomains)) merged.blockedDomains = [...DEFAULT_DOMAINS];
  if (!merged.history || typeof merged.history !== "object") merged.history = {};
  return merged;
}

async function saveState(s) {
  await chrome.storage.local.set({ swState: s });
  await updateBadge(s);
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

let chimePlaySeq = 0;
async function playChime(isBreak, force = false) {
  const s = await getState();
  if (!force && s.chimeEnabled === false) return { ok: false, skipped: true };
  const mySeq = ++chimePlaySeq;
  try {
    const existing = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
    if (!existing.length) {
      await chrome.offscreen.createDocument({
        url: "offscreen/offscreen.html",
        reasons: ["AUDIO_PLAYBACK"],
        justification: "Play gentle focus sprint completion chime"
      });
    }
    let ready = false;
    for (let i = 0; i < 12; i++) {
      try {
        const pong = await chrome.runtime.sendMessage({ type: "PING_OFFSCREEN" });
        if (pong?.ok) { ready = true; break; }
      } catch {}
      await delay(50);
    }
    if (!ready) return { ok: false };
    const res = await Promise.race([
      chrome.runtime.sendMessage({ type: "PLAY_CHIME", isBreak }),
      delay(2500).then(() => ({ ok: false }))
    ]);
    setTimeout(() => {
      if (mySeq === chimePlaySeq) {
        chrome.offscreen.closeDocument().catch(() => {});
      }
    }, 1800);
    return res || { ok: false };
  } catch {
    return { ok: false };
  }
}

async function updateBadge(s) {
  if (!s.running) {
    if (s.paused && s.phase === "focus") {
      await chrome.action.setBadgeText({ text: "||" });
      await chrome.action.setBadgeBackgroundColor({ color: "#F59E0B" });
    } else {
      await chrome.action.setBadgeText({ text: "" });
    }
    return;
  }
  const leftMs = Math.max(0, s.endAt - Date.now());
  const mins = Math.max(1, Math.ceil(leftMs / 60000));
  await chrome.action.setBadgeText({ text: `${mins}m` });
  await chrome.action.setBadgeBackgroundColor({ color: s.phase === "focus" ? "#F43F5E" : "#10B981" });
}

function isBlocked(url, domains) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    return domains.some((d) => {
      const clean = String(d).toLowerCase().trim();
      return clean && (h === clean || h.endsWith("." + clean));
    });
  } catch { return false; }
}

function isShieldEnforced(s) {
  return (s.running || s.paused) && s.phase === "focus";
}

async function enforceShield(tabId, url, stateOpt = null) {
  const s = stateOpt || await getState();
  if (!isShieldEnforced(s)) return;
  if (Date.now() < (s.peekUntil || 0)) return;
  if (!url || !url.startsWith("http")) return;
  if (isBlocked(url, s.blockedDomains)) {
    const shieldUrl = chrome.runtime.getURL(`shield/shield.html?u=${encodeURIComponent(url)}`);
    await chrome.tabs.update(tabId, { url: shieldUrl }).catch(() => {});
  }
}

async function enforceShieldAllTabs(stateOpt = null) {
  const s = stateOpt || await getState();
  if (!isShieldEnforced(s) || Date.now() < (s.peekUntil || 0)) return;
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (t.id && t.url) await enforceShield(t.id, t.url, s);
  }
}

async function clearTimerAlarms() {
  await chrome.alarms.clear("sw_tick");
  await chrome.alarms.clear("sw_done");
}

async function completeCurrentPhase(s, notify = true) {
  const finishedFocus = s.phase === "focus";
  if (finishedFocus) {
    const endDate = s.endAt ? new Date(s.endAt) : new Date();
    const k = localDateKey(endDate);
    s.history[k] = (s.history[k] || 0) + s.focusMin;
  }
  s.running = false;
  s.paused = false;
  s.idlePaused = false;
  s.phase = finishedFocus ? "break" : "focus";
  s.remMs = (s.phase === "focus" ? s.focusMin : s.breakMin) * 60000;
  s.endAt = 0;
  s.peekUsed = false;
  s.peekUntil = 0;
  await clearTimerAlarms();
  await chrome.alarms.clear("sw_peek_end");
  await saveState(s);
  if (notify) {
    await playChime(!finishedFocus);
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: finishedFocus ? "Sprint Complete! 🎉" : "Break Finished — Ready to Focus",
      message: finishedFocus
        ? `Great work${s.intention ? ` on "${s.intention}"` : ""}! Enjoy a ${s.breakMin}m break.`
        : "Start your next SprintWard focus session."
    });
  }
  return s;
}

async function reconcileState() {
  chrome.idle.setDetectionInterval(120);
  let s = await getState();
  if (s.running && s.endAt > 0) {
    if (Date.now() >= s.endAt) {
      s = await completeCurrentPhase(s, true);
    } else {
      await chrome.alarms.create("sw_tick", { periodInMinutes: 0.5 });
      await chrome.alarms.create("sw_done", { when: s.endAt });
      await updateBadge(s);
    }
  } else {
    await clearTimerAlarms();
    await updateBadge(s);
  }
  if (s.peekUntil && Date.now() >= s.peekUntil) {
    s.peekUntil = 0;
    await saveState(s);
    await enforceShieldAllTabs(s);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const s = await getState();
  await saveState(s);
  await reconcileState();
});

chrome.runtime.onStartup.addListener(async () => {
  await reconcileState();
});

chrome.idle.onStateChanged.addListener(async (newState) => {
  if (newState === "idle" || newState === "locked") {
    const s = await getState();
    if (s.running && s.phase === "focus") {
      s.remMs = Math.max(1000, s.endAt - Date.now());
      s.running = false;
      s.paused = true;
      s.idlePaused = true;
      s.endAt = 0;
      await clearTimerAlarms();
      await saveState(s);
    }
  }
});

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.url) enforceShield(tabId, info.url);
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab?.url) await enforceShield(tabId, tab.url);
  } catch {}
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  const s = await getState();
  if (alarm.name === "sw_peek_end") {
    if (s.peekUntil && Date.now() >= s.peekUntil) {
      s.peekUntil = 0;
      await saveState(s);
    }
    await enforceShieldAllTabs(s);
    return;
  }
  if (alarm.name === "sw_tick" || alarm.name === "sw_done") {
    if (!s.running) return;
    if (s.peekUntil && Date.now() >= s.peekUntil) {
      s.peekUntil = 0;
      await saveState(s);
      await enforceShieldAllTabs(s);
    }
    if (Date.now() >= s.endAt || alarm.name === "sw_done") {
      await completeCurrentPhase(s, true);
    } else {
      await updateBadge(s);
    }
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    let s = await getState();
    if (msg.type === "START") {
      s.running = true;
      s.paused = false;
      s.idlePaused = false;
      const fallbackMs = (s.phase === "focus" ? s.focusMin : s.breakMin) * 60000;
      s.endAt = Date.now() + (s.remMs > 0 ? s.remMs : fallbackMs);
      await saveState(s);
      await chrome.alarms.create("sw_tick", { periodInMinutes: 0.5 });
      await chrome.alarms.create("sw_done", { when: s.endAt });
      await enforceShieldAllTabs(s);
      sendResponse({ state: s });
    } else if (msg.type === "PAUSE") {
      if (s.running) {
        s.remMs = Math.max(1000, s.endAt - Date.now());
        s.running = false;
        s.paused = true;
        s.idlePaused = false;
        s.endAt = 0;
        await clearTimerAlarms();
        await saveState(s);
      }
      sendResponse({ state: s });
    } else if (msg.type === "RESET") {
      s.running = false;
      s.paused = false;
      s.idlePaused = false;
      s.endAt = 0;
      s.remMs = (s.phase === "focus" ? s.focusMin : s.breakMin) * 60000;
      s.peekUsed = false;
      s.peekUntil = 0;
      await clearTimerAlarms();
      await chrome.alarms.clear("sw_peek_end");
      await saveState(s);
      sendResponse({ state: s });
    } else if (msg.type === "SWITCH_PHASE") {
      s.running = false;
      s.paused = false;
      s.idlePaused = false;
      s.phase = msg.phase === "break" ? "break" : "focus";
      s.remMs = (s.phase === "focus" ? s.focusMin : s.breakMin) * 60000;
      s.endAt = 0;
      s.peekUsed = false;
      s.peekUntil = 0;
      await clearTimerAlarms();
      await chrome.alarms.clear("sw_peek_end");
      await saveState(s);
      sendResponse({ state: s });
    } else if (msg.type === "SKIP_BREAK") {
      s.running = false;
      s.paused = false;
      s.idlePaused = false;
      s.phase = "focus";
      s.remMs = s.focusMin * 60000;
      s.endAt = 0;
      s.peekUsed = false;
      s.peekUntil = 0;
      await clearTimerAlarms();
      await chrome.alarms.clear("sw_peek_end");
      await saveState(s);
      sendResponse({ state: s });
    } else if (msg.type === "SET_DURATIONS") {
      const f = Math.min(180, Math.max(1, Math.round(Number(msg.focusMin) || s.focusMin)));
      const b = Math.min(60, Math.max(1, Math.round(Number(msg.breakMin) || s.breakMin)));
      s.focusMin = f;
      s.breakMin = b;
      if (msg.resetTimer !== false) {
        s.running = false;
        s.paused = false;
        s.idlePaused = false;
        s.phase = "focus";
        s.endAt = 0;
        s.remMs = f * 60000;
        s.peekUsed = false;
        s.peekUntil = 0;
        await clearTimerAlarms();
        await chrome.alarms.clear("sw_peek_end");
      } else if (!s.running && !s.paused) {
        s.remMs = (s.phase === "focus" ? f : b) * 60000;
      }
      await saveState(s);
      sendResponse({ state: s });
    } else if (msg.type === "PEEK_2M") {
      if (!s.peekUsed) {
        s.peekUsed = true;
        s.peekUntil = Date.now() + 2 * 60000;
        await saveState(s);
        await chrome.alarms.create("sw_peek_end", { when: s.peekUntil });
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false });
      }
    } else if (msg.type === "ENFORCE_SHIELD") {
      await enforceShieldAllTabs(s);
      sendResponse({ ok: true });
    } else if (msg.type === "TEST_CHIME") {
      const res = await playChime(false, true);
      sendResponse(res);
    } else if (msg.type === "RESTORE_DEFAULT_DOMAINS") {
      s.blockedDomains = [...DEFAULT_DOMAINS];
      await saveState(s);
      await enforceShieldAllTabs(s);
      sendResponse({ state: s });
    } else if (msg.type === "CLEAR_HISTORY") {
      s.history = {};
      await saveState(s);
      sendResponse({ state: s });
    } else if (msg.type === "CLOSE_SHIELD" && _sender.tab?.id) {
      const tabs = await chrome.tabs.query({ windowId: _sender.tab.windowId });
      if (tabs.length > 1) await chrome.tabs.remove(_sender.tab.id).catch(() => {});
      else await chrome.tabs.update(_sender.tab.id, { url: "chrome://newtab/" }).catch(() => {});
      sendResponse({ ok: true });
    }
  })();
  return true;
});
