const C = window.PointageCalc;
const NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const IDX = [1, 2, 3, 4, 5, 6, 0]; // affichage lundi -> dimanche
const $ = (id) => document.getElementById(id);

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

async function load() {
  const s = Object.assign({}, C.DEFAULT_SETTINGS, (await chrome.storage.sync.get("settings")).settings);
  $("days").innerHTML = IDX.map((d, i) =>
    `<tr><td>${NAMES[i]}</td><td style="text-align:center"><input type="text" data-day="${d}" value="${s.days[d] ? C.fmtDur(s.days[d]) : "0h00"}"></td></tr>`
  ).join("");
  $("warnAfter").value = C.fmtClock(s.warnAfter);
  $("notify").checked = !!s.notify;
  $("notifyBefore").value = s.notifyBefore;
  $("pauseMin").value = s.pauseMin;
  $("lunchFrom").value = C.fmtClock(s.lunchFrom);
  $("lunchTo").value = C.fmtClock(s.lunchTo);
  $("pauseIfOver").value = C.fmtDur(s.pauseIfOver);

  const last = (await chrome.storage.local.get("last")).last;
  const today = new Date().toLocaleDateString("fr-CA");
  if (last && last.today === today && last.fin != null) {
    let h = `<div class="big">
      <div><small>Sortie théorique</small><b>${C.fmtClock(last.fin)}</b></div>
      <div><small>Au plus tôt</small><b>${C.fmtClock(last.finPossible)}</b></div></div>
      <div class="muted">Pointages : ${last.punches.map(C.fmtClock).join(" · ")} — Écart ${C.fmtDur(last.ecart, true)}</div>`;
    (last.warnings || []).forEach((w) => (h += `<div class="warn">⚠️ ${esc(w)}</div>`));
    $("summary").outerHTML = h;
  } else if (last && last.today === today && last.state === "off") {
    $("summary").textContent = "Jour non travaillé selon vos réglages.";
  }
}

$("save").addEventListener("click", async () => {
  const days = C.DEFAULT_SETTINGS.days.slice();
  let ok = true;
  document.querySelectorAll("[data-day]").forEach((inp) => {
    const v = C.parseHM(inp.value);
    const bad = v == null || v < 0 || v > 24 * 60;
    inp.classList.toggle("bad", bad);
    if (bad) ok = false; else days[+inp.dataset.day] = v;
  });
  const warnAfter = C.parseHM($("warnAfter").value);
  $("warnAfter").classList.toggle("bad", warnAfter == null);
  const pauseMin = Math.max(0, parseInt($("pauseMin").value, 10) || 0);
  const pauseIfOver = C.parseHM($("pauseIfOver").value);
  $("pauseIfOver").classList.toggle("bad", pauseIfOver == null);
  const lunchFrom = C.parseHM($("lunchFrom").value), lunchTo = C.parseHM($("lunchTo").value);
  $("lunchFrom").classList.toggle("bad", lunchFrom == null);
  $("lunchTo").classList.toggle("bad", lunchTo == null);
  if (pauseIfOver == null || lunchFrom == null || lunchTo == null) return;
  const notifyBefore = Math.max(0, parseInt($("notifyBefore").value, 10) || 0);
  if (!ok || warnAfter == null) return;
  await chrome.storage.sync.set({ settings: { days, warnAfter, notify: $("notify").checked, notifyBefore, pauseMin, pauseIfOver, lunchFrom, lunchTo } });
  $("saved").style.opacity = 1;
  setTimeout(() => ($("saved").style.opacity = 0), 1500);
});

load();
