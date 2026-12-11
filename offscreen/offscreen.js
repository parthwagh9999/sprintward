let sharedCtx = null;

async function getAudioCtx() {
  if (!sharedCtx || sharedCtx.state === "closed") {
    sharedCtx = new AudioContext();
  }
  if (sharedCtx.state === "suspended") {
    await sharedCtx.resume();
  }
  return sharedCtx;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "PING_OFFSCREEN") {
    sendResponse({ ok: true });
    return false;
  }
  if (msg.type !== "PLAY_CHIME") return false;
  (async () => {
    try {
      const ctx = await getAudioCtx();
      const notes = msg.isBreak ? [523.25, 659.25] : [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const t = ctx.currentTime + i * 0.18;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.16, t + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.8);
      });
      setTimeout(() => {
        sendResponse({ ok: true });
      }, notes.length * 180 + 750);
    } catch {
      sendResponse({ ok: false });
    }
  })();
  return true;
});
