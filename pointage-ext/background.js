importScripts("calc.js");
const C = self.PointageCalc;

async function getSettings() {
  const o = await chrome.storage.sync.get("settings");
  return Object.assign({}, C.DEFAULT_SETTINGS, o.settings);
}

function badgeFor(r) {
  if (r.warnings && r.warnings.length) return { text: "!", color: "#e06000" };
  if (r.state === "done") return { text: "OK", color: "#1a8a3a" };
  if (r.finTs == null) return { text: "", color: "#c2006b" };
  const left = Math.round((r.finTs - Date.now()) / 60000);
  if (left <= 0) return { text: "OK", color: "#1a8a3a" };
  const text = left >= 60 ? Math.floor(left / 60) + "h" + String(left % 60).padStart(2, "0") : left + "m";
  return { text, color: "#c2006b" };
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== "pointage-result") return;
  (async () => {
    const prev = (await chrome.storage.local.get("last")).last;
    await chrome.storage.local.set({ last: Object.assign({ updatedAt: Date.now() }, msg) });

    const b = badgeFor(msg);
    chrome.action.setBadgeText({ text: b.text });
    chrome.action.setBadgeBackgroundColor({ color: b.color });
    chrome.action.setTitle({
      title: msg.fin != null
        ? `Sortie théorique : ${C.fmtClock(msg.fin)}\nAu plus tôt : ${C.fmtClock(msg.finPossible)}`
        : "Heure de sortie"
    });

    // Notifications programmées (seulement si l'heure a changé)
    const s = await getSettings();
    if (!s.notify || msg.state !== "in") { chrome.alarms.clearAll(); return; }
    if (prev && prev.finTs === msg.finTs && prev.finPossibleTs === msg.finPossibleTs) return;
    await chrome.alarms.clearAll();
    const before = (s.notifyBefore || 0) * 60000;
    const plan = [
      ["sortie-tot", msg.finPossibleTs - before],
      ["sortie", msg.finTs - before]
    ];
    for (const [name, when] of plan) {
      if (when && when > Date.now() && !(name === "sortie-tot" && msg.finPossibleTs === msg.finTs)) {
        chrome.alarms.create(name, { when });
      }
    }
  })();
});

chrome.alarms.onAlarm.addListener(async (a) => {
  const last = (await chrome.storage.local.get("last")).last;
  if (!last) return;
  const s = await getSettings();
  const pre = s.notifyBefore ? ` (dans ${s.notifyBefore} min)` : "";
  const msg = a.name === "sortie"
    ? `Heure de sortie théorique : ${C.fmtClock(last.fin)}${pre}`
    : `Vous pouvez sortir au plus tôt à ${C.fmtClock(last.finPossible)} en consommant votre écart${pre}`;
  chrome.notifications.create(a.name + Date.now(), {
    type: "basic", iconUrl: "icons/icon128.png", title: "Pointage", message: msg, priority: 2
  });
});
