(function () {
  "use strict";
  const C = self.PointageCalc;
  if (!C || window.__pointageSortieLoaded) return;
  window.__pointageSortieLoaded = true;

  const TITLE = "Pointages du jour";
  const STOP_LABEL = "Votre pointage";
  const TIME_RE = /(^|[^\d])(\d{1,2})\s*[h:]\s*(\d{2})(?!\d)/g;

  let settings = Object.assign({}, C.DEFAULT_SETTINGS);
  let host = null, shadow = null, collapsed = false, lastKey = "";

  // ---------- Lecture de la page ----------
  function norm(t) { return (t || "").replace(/\s+/g, " ").trim(); }

  function findHeading() {
    const els = document.body.querySelectorAll("h1,h2,h3,h4,h5,legend,div,span,p,td,th,b,strong");
    for (const el of els) {
      if (norm(el.textContent).toLowerCase() === TITLE.toLowerCase()) return el;
    }
    return null;
  }

  function findCard(heading) {
    let el = heading;
    while (el && el !== document.body) {
      const t = el.textContent || "";
      if (t.includes(STOP_LABEL) || /Valider/i.test(t)) return el;
      el = el.parentElement;
    }
    return heading.parentElement;
  }

  function readPunches(card, heading) {
    const out = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || /^(SCRIPT|STYLE|OPTION|TEXTAREA)$/.test(p.tagName)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let started = false, node;
    while ((node = walker.nextNode())) {
      const t = node.nodeValue;
      if (!started) {
        if (heading.contains(node)) started = true;
        continue;
      }
      if (heading.contains(node)) continue;
      if (t.includes(STOP_LABEL)) break; // tout ce qui suit = saisie / heure courante
      TIME_RE.lastIndex = 0;
      let m;
      while ((m = TIME_RE.exec(t))) {
        const v = parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
        if (v < 24 * 60) out.push(v);
      }
    }
    return out;
  }

  function readEcart() {
    const txt = document.body.innerText || "";
    const m = /[EÉ]cart\s+au\s+([\d\/.]+)\s*:\s*([+\-−]?\s*\d{1,3}\s*h\s*\d{2})/i.exec(txt);
    if (!m) return { value: 0, date: null, found: false };
    return { value: C.parseHM(m[2]) || 0, date: m[1], found: true };
  }

  // ---------- Rendu ----------
  const CSS = `
    :host { all: initial; display: block; font-family: "Trebuchet MS", "Lucida Grande", Verdana, Arial, sans-serif; }
    * { box-sizing: border-box; }
    .card { background: #fff; color: #444; box-shadow: 0 3px 8px rgba(0,0,0,.35); padding: 10px 18px 16px; }
    .head { display: flex; align-items: center; justify-content: space-between; cursor: pointer; user-select: none; }
    h2 { margin: 0; color: #c2006b; font-weight: normal; font-size: 20px; }
    .toggle { color: #c2006b; font-size: 13px; border: 1px solid #c2006b; border-radius: 3px; padding: 1px 8px; background: #fff; cursor: pointer; }
    .body { margin-top: 10px; }
    .collapsed .body { display: none; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .tile { border: 1px solid #ddd; border-top: 4px solid #c2006b; padding: 10px 12px; text-align: center; background: #fff; }
    .tile.alt { border-top-color: #2b2b2b; }
    .label { font-size: 12px; font-weight: bold; text-transform: uppercase; letter-spacing: .3px; color: #555; }
    .big { font-size: 34px; font-weight: bold; color: #c2006b; line-height: 1.15; margin: 4px 0 2px; }
    .tile.alt .big { color: #2b2b2b; }
    .sub { font-size: 13px; color: #666; }
    .sub b { color: #c2006b; }
    .neg { color: #e00000 !important; }
    .pos { color: #1a8a3a !important; }
    .bar { height: 10px; background: #ece9e2; border-radius: 5px; overflow: hidden; margin: 6px 0 2px; }
    .bar > i { display: block; height: 100%; background: #c2006b; transition: width .4s; }
    .bar.full > i { background: #1a8a3a; }
    .row { display: flex; justify-content: space-between; font-size: 13px; margin-top: 12px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; justify-content: center; margin-top: 12px; font-size: 13px; }
    .chip { border: 1px solid #333; padding: 1px 6px; background: #fff; color: #222; }
    .chip.in { border-color: #c2006b; color: #c2006b; }
    .sep { color: #aaa; }
    .warn { display: flex; gap: 8px; align-items: flex-start; background: #fff4e5; border: 1px solid #f0a020; border-left: 5px solid #e06000; color: #7a3a00; padding: 8px 10px; margin-bottom: 12px; font-size: 13px; }
    .warn b { color: #c04000; }
    .note { font-size: 12px; color: #777; text-align: center; margin-top: 8px; font-style: italic; }
    .info { text-align: center; font-size: 14px; padding: 8px 0; }
    .done { background: #eaf6ee; border: 1px solid #1a8a3a; color: #1a6a2e; padding: 8px 10px; text-align: center; margin-bottom: 12px; font-size: 14px; }
    .float { position: fixed; right: 16px; top: 90px; width: 380px; z-index: 2147483000; }
    @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
  `;

  function ensureHost(card) {
    if (host && host.isConnected) return;
    host = document.createElement("div");
    host.id = "pointage-sortie-ext";
    shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = CSS;
    shadow.appendChild(style);
    const root = document.createElement("div");
    root.className = "card";
    shadow.appendChild(root);

    if (card && card.parentElement) {
      const cs = getComputedStyle(card);
      host.style.marginTop = cs.marginBottom === "0px" ? "14px" : cs.marginBottom;
      host.style.marginLeft = cs.marginLeft;
      host.style.marginRight = cs.marginRight;
      host.style.marginBottom = cs.marginBottom;
      if (cs.width && cs.width !== "auto") { host.style.width = card.getBoundingClientRect().width + "px"; host.style.maxWidth = "100%"; }
      card.insertAdjacentElement("afterend", host);
    } else {
      root.classList.add("float");
      document.body.appendChild(host);
    }
    root.addEventListener("click", (e) => {
      if (e.target.closest(".head")) {
        collapsed = !collapsed;
        try { localStorage.setItem("pointageSortieCollapsed", collapsed ? "1" : "0"); } catch (_) {}
        lastKey = ""; update();
      }
    });
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

  function countdown(target, now) {
    const d = target - now;
    if (d <= 0) return '<span class="pos">vous pouvez sortir ✔</span>';
    return "dans <b>" + C.fmtDur(d) + "</b>";
  }

  function render(r, ecartInfo, dayLabel) {
    const root = shadow.querySelector(".card");
    root.classList.toggle("collapsed", collapsed);
    let html = `<div class="head"><h2>Votre heure de sortie</h2><span class="toggle">${collapsed ? "Afficher ▾" : "Masquer ▴"}</span></div><div class="body">`;

    r.warnings.forEach((w) => { html += `<div class="warn"><span>⚠️</span><div><b>${/^Anomalie/.test(w) ? "Anomalie" : "Attention"}</b> — ${esc(w.replace(/^Anomalie : /, ""))}</div></div>`; });

    if (r.state === "off") {
      html += `<div class="info">Pas de durée de travail prévue le ${esc(dayLabel)} (modifiable dans l'icône de l'extension).</div>`;
    } else if (r.state === "none") {
      html += `<div class="info">Aucun pointage aujourd'hui. Durée à effectuer : <b style="color:#c2006b">${C.fmtDur(r.required)}</b></div>`;
    } else {
      if (r.state === "done") {
        html += `<div class="done">✔ Journée complète : ${C.fmtDur(r.pairs)} effectuées (${C.fmtDur(r.pairs - r.required, true)}).</div>`;
      }
      const ec = r.ecart;
      const ecCls = ec < 0 ? "neg" : ec > 0 ? "pos" : "";
      const estim = r.state === "out" ? " <span class=\"sub\">(si retour maintenant)</span>" : "";
      html += `<div class="grid">
        <div class="tile">
          <div class="label">Sortie théorique${estim}</div>
          <div class="big">${C.fmtClock(r.fin)}</div>
          <div class="sub">${r.state === "done" ? "journée terminée" : countdown(r.fin, r.now)}</div>
        </div>
        <div class="tile alt">
          <div class="label">Sortie au plus tôt</div>
          <div class="big">${C.fmtClock(r.finPossible)}</div>
          <div class="sub">en consommant l'écart <b class="${ecCls}">${C.fmtDur(ec, true)}</b>${ecartInfo.date ? " (au " + esc(ecartInfo.date) + ")" : ""}<br>${r.state === "done" ? "" : countdown(r.finPossible, r.now)}</div>
        </div>
      </div>`;

      const pct = Math.min(100, Math.round((r.worked / r.required) * 100));
      html += `<div class="row"><span>Travaillé : <b>${C.fmtDur(r.worked)}</b> / ${C.fmtDur(r.required)}</span><span>Reste : <b>${C.fmtDur(Math.max(0, r.required - r.worked))}</b></span></div>
        <div class="bar ${pct >= 100 ? "full" : ""}"><i style="width:${pct}%"></i></div>`;

      // Pointages entrée/sortie
      html += `<div class="chips">`;
      r.punches.forEach((p, i) => {
        if (i) html += `<span class="sep">${i % 2 ? "→" : "·"}</span>`;
        html += `<span class="chip ${i % 2 ? "" : "in"}" title="${i % 2 ? "Sortie" : "Entrée"}">${C.fmtClock(p)}</span>`;
      });
      if (r.state === "in") html += `<span class="sep">→</span><span class="chip" style="border-style:dashed;color:#c2006b">${C.fmtClock(r.fin)} ?</span>`;
      html += `</div>`;
      if (r.morning != null) html += `<div class="note">Matin : ${C.fmtDur(r.morning)} · Reste à faire l'après-midi : ${C.fmtDur(Math.max(0, r.required - r.morning))}${r.pauseReq ? " · Pause min. " + r.pauseReq + " min" + (r.n >= 3 ? " (prise : " + r.breaks + " min)" : "") : ""}</div>`;
      r.notes.forEach((n) => { html += `<div class="note">${esc(n)}</div>`; });
    }
    html += `</div>`;
    root.innerHTML = html;
  }

  // ---------- Boucle ----------
  const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

  function update() {
    const heading = findHeading();
    if (!heading) return;
    const card = findCard(heading);
    const punches = readPunches(card, heading);
    const ecartInfo = readEcart();
    const d = new Date();
    const now = d.getHours() * 60 + d.getMinutes();
    const required = settings.days[d.getDay()] || 0;
    const r = C.compute({ punches, required, ecart: ecartInfo.value, now, warnAfter: settings.warnAfter, pauseMin: settings.pauseMin, pauseIfOver: settings.pauseIfOver, lunchFrom: settings.lunchFrom, lunchTo: settings.lunchTo });

    ensureHost(card);
    const key = JSON.stringify([punches, required, ecartInfo.value, now, collapsed, settings.warnAfter, settings.pauseMin, settings.pauseIfOver, settings.lunchFrom, settings.lunchTo]);
    if (key !== lastKey) { lastKey = key; render(r, ecartInfo, DAYS[d.getDay()]); }

    const today = d.toLocaleDateString("fr-CA");
    const toTs = (m) => (m == null ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, m).getTime());
    try {
      chrome.runtime.sendMessage({
        type: "pointage-result",
        today, state: r.state, warnings: r.warnings,
        fin: r.fin, finPossible: r.finPossible, finTs: toTs(r.fin), finPossibleTs: toTs(r.finPossible),
        worked: r.worked, required: r.required, ecart: r.ecart, punches: r.punches
      });
    } catch (_) { /* extension rechargée */ }
  }

  function start() {
    if (!findHeading()) return; // pas la page de pointage
    try { collapsed = localStorage.getItem("pointageSortieCollapsed") === "1"; } catch (_) {}
    update();
    setInterval(update, 20000);
    let t;
    new MutationObserver((muts) => {
      if (muts.every((m) => host && host.contains(m.target))) return;
      clearTimeout(t); t = setTimeout(update, 400);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  chrome.storage.sync.get("settings", (o) => {
    settings = Object.assign({}, C.DEFAULT_SETTINGS, o && o.settings);
    start();
  });
  chrome.storage.onChanged.addListener((ch) => {
    if (ch.settings) { settings = Object.assign({}, C.DEFAULT_SETTINGS, ch.settings.newValue); lastKey = ""; update(); }
  });
})();
