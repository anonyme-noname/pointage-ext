// Logique de calcul (sans dépendance au DOM, testable).
(function (root) {
  const DEFAULT_SETTINGS = {
    // index = jour JS : 0 dimanche … 6 samedi (en minutes)
    days: [0, 0, 510, 510, 510, 510, 240],
    warnAfter: 14 * 60,      // contrôle « oubli de pointage » après 14h00
    pauseMin: 45,            // pause méridienne minimale (minutes)
    pauseIfOver: 6 * 60,
    lunchFrom: 11 * 60 + 30, // h2 et h3 doivent être entre 11h30…
    lunchTo: 14 * 60,        // … et 14h00     // appliquée si la journée dépasse 6h00 (pas le samedi 4h)
    notify: true,            // notification à l'heure de sortie
    notifyBefore: 5          // minutes d'avance pour la notification
  };

  // "8h46", "08:46", "-0h15", "+1h05" -> minutes (signées)
  function parseHM(s) {
    if (s == null) return null;
    const m = /([+\-−])?\s*(\d{1,2})\s*[h:]\s*(\d{2})/i.exec(String(s));
    if (!m) return null;
    const v = parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
    return m[1] === "-" || m[1] === "−" ? -v : v;
  }

  // heure d'horloge : 1021 -> "17h01"
  function fmtClock(min) {
    min = ((Math.round(min) % 1440) + 1440) % 1440;
    return Math.floor(min / 60) + "h" + String(min % 60).padStart(2, "0");
  }

  // durée : 315 -> "5h15", signed -> "+5h15"
  function fmtDur(min, signed) {
    const neg = min < 0;
    min = Math.abs(Math.round(min));
    const s = Math.floor(min / 60) + "h" + String(min % 60).padStart(2, "0");
    return (neg ? "-" : signed ? "+" : "") + s;
  }

  /**
   * punches  : pointages du jour en minutes (ordre chronologique)
   * required : durée à faire aujourd'hui (minutes)
   * ecart    : écart cumulé (minutes, positif = avance)
   * now      : heure actuelle (minutes depuis minuit)
   */
  function compute({ punches, required, ecart, now, warnAfter, pauseMin, pauseIfOver, lunchFrom, lunchTo }) {
    const D = DEFAULT_SETTINGS;
    const p = (punches || []).slice().sort((a, b) => a - b);
    const n = p.length;
    ecart = ecart || 0;
    warnAfter = warnAfter == null ? D.warnAfter : warnAfter;
    pauseMin = pauseMin == null ? D.pauseMin : pauseMin;
    pauseIfOver = pauseIfOver == null ? D.pauseIfOver : pauseIfOver;
    lunchFrom = lunchFrom == null ? D.lunchFrom : lunchFrom;
    lunchTo = lunchTo == null ? D.lunchTo : lunchTo;
    const pauseReq = required > pauseIfOver ? pauseMin : 0;

    let pairs = 0, breaks = 0;
    for (let i = 0; i + 1 < n; i += 2) pairs += p[i + 1] - p[i];
    for (let i = 1; i + 1 < n; i += 2) breaks += p[i + 1] - p[i];
    const inside = n % 2 === 1;
    const ongoingBreak = !inside && n === 2 ? Math.max(0, now - p[n - 1]) : 0;
    // pause manquante : seulement une fois la pause commencée (n >= 2) ou à prévoir (n == 1)
    const missing = n === 0 ? 0 : Math.max(0, pauseReq - breaks - (inside ? 0 : ongoingBreak));
    const missingDone = n >= 3 ? Math.max(0, pauseReq - breaks) : 0; // pause déjà prise trop courte
    const rawWorked = pairs + (inside ? Math.max(0, now - p[n - 1]) : 0);
    const worked = Math.max(0, rawWorked - missingDone);
    const remaining = required - pairs;

    const r = {
      punches: p, n, required, ecart, now, worked, pairs, remaining,
      pauseReq, breaks, pauseShort: missingDone,
      morning: n >= 2 ? p[1] - p[0] : null,
      state: "none", fin: null, finPossible: null, warnings: [], notes: []
    };

    if (required <= 0) { r.state = "off"; return r; }
    if (n === 0) { r.state = "none"; return r; }

    if (inside) {
      r.state = "in";
      r.fin = p[n - 1] + remaining + missing;
      if (n === 1 && pauseReq) r.notes.push("Estimation incluant " + pauseReq + " min de pause méridienne.");
      if (missingDone) r.notes.push("Pause pointée de " + breaks + " min : " + missingDone + " min ajoutées pour atteindre le minimum de " + pauseReq + " min.");
    } else if (pairs - missingDone >= required) {
      r.state = "done";
      r.fin = p[n - 1];
    } else {
      r.state = "out";
      // estimation si l'on repointe maintenant (ou dès la fin des 45 min)
      r.fin = Math.max(now, p[n - 1]) + remaining + missing;
      if (missing && n === 2) r.notes.push("Pause en cours : retour possible au plus tôt à " + fmtClock(p[n - 1] + missing + ongoingBreak) + " (" + pauseReq + " min minimum).");
    }
    r.finPossible = r.fin - ecart;

    // Pause méridienne : h2 et h3 dans la plage autorisée
    if (pauseReq) {
      const plage = fmtClock(lunchFrom) + " et " + fmtClock(lunchTo);
      [[1, "sortie de midi (2e pointage)"], [2, "retour de pause (3e pointage)"]].forEach(([i, lib]) => {
        if (n > i && (p[i] < lunchFrom || p[i] > lunchTo)) {
          r.warnings.push("Anomalie : " + lib + " à " + fmtClock(p[i]) + ", hors de la plage autorisée (entre " + plage + ").");
        }
      });
      if (n === 1 && now > lunchTo) {
        r.warnings.push("Anomalie : aucun pointage de pause méridienne entre " + plage + ".");
      }
    }

    if (now >= warnAfter && n > 1 && n % 2 === 0 && pairs - missingDone < required) {
      r.warnings.push(
        "Oubli de pointage probable : " + n + " pointages (nombre pair) après " +
        fmtClock(warnAfter) + ". Vérifiez votre pointage de retour."
      );
    }
    return r;
  }

  const api = { DEFAULT_SETTINGS, parseHM, fmtClock, fmtDur, compute };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PointageCalc = api;
})(typeof self !== "undefined" ? self : this);
