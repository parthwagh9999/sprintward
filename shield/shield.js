const params = new URLSearchParams(location.search);
const origUrl = params.get("u") || "";
document.getElementById("blockedUrl").textContent = origUrl ? `Shielded during sprint: ${origUrl}` : "";

function fmt(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}

async function tick() {
  const { swState = {} } = await chrome.storage.local.get("swState");
  const goalEl = document.getElementById("goalTitle");
  const pillEl = document.getElementById("shieldPill");
  const leftEl = document.getElementById("leftTime");
  const peekBtn = document.getElementById("peekBtn");

  goalEl.textContent = swState.intention
    ? `You're working on: "${swState.intention}"`
    : "Stay in your flow!";

  const peekActive = Date.now() < (swState.peekUntil || 0);
  const shieldOn = (swState.running || swState.paused) && swState.phase === "focus";

  if (!shieldOn || peekActive) {
    if (origUrl && /^https?:/i.test(origUrl)) location.href = origUrl;
    return;
  }

  if (swState.paused) {
    pillEl.textContent = swState.idlePaused ? "SprintWard — Idle Auto-Paused" : "SprintWard — Sprint Paused";
    leftEl.textContent = fmt(swState.remMs || 0);
  } else {
    pillEl.textContent = "SprintWard Focus Shield Active";
    const left = Math.max(0, (swState.endAt || 0) - Date.now());
    leftEl.textContent = fmt(left);
  }

  peekBtn.disabled = !!swState.peekUsed;
  peekBtn.textContent = swState.peekUsed ? "2-Min Peek Used" : "2-Min Emergency Peek";
}

document.getElementById("backBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "CLOSE_SHIELD" }).catch(() => { location.href = "about:blank"; });
});
document.getElementById("peekBtn").addEventListener("click", async () => {
  const res = await chrome.runtime.sendMessage({ type: "PEEK_2M" });
  if (res?.ok && /^https?:/i.test(origUrl)) location.href = origUrl;
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.swState) tick();
});
setInterval(tick, 1000);
tick();
