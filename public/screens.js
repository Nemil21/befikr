// The family app bar (Figma AppBar 7:287) and small helpers shared by the
// Ask, Messages and Medicines screens.
import { esc } from "/common.js";

const TABS = [
  ["Dashboard", "/family", "icon-home"],
  ["Ask", "/ask", "icon-ask"],
  ["Messages", "/messages", "icon-msg"],
  ["Medicines", "/medicines", "icon-pill"],
  ["Report", "/report", "icon-report"],
];

export function appBar(state, current) {
  const p = state?.parent || {};
  const me = (p.family?.[0]?.name || "F")[0];
  const place = p.city || "";
  return `<header class="appbar">
    <a class="logo" href="/" aria-label="Befikr home">
      <span class="word">bkfr</span>
      <img class="heart" src="/assets/logo-heart.svg" alt="" width="11" height="11">
      <img class="ekg" src="/assets/logo-ekg.svg" alt="" width="72" height="15.3">
    </a>
    <nav class="appbar-tabs" aria-label="Family app">
      ${TABS.map(([label, href, icon]) => `<a class="appbar-tab" href="${href}"${label === current ? ' aria-current="page"' : ""}><img src="/assets/${icon}.svg" alt="" width="15" height="15">${label}</a>`).join("")}
    </nav>
    <div class="appbar-right">
      <div class="appbar-parent">
        <img class="avatar" src="/assets/avatar-hansaben.png" alt="" width="28" height="28">
        <div class="who"><b>${esc(p.name || "")}${p.callName ? ` · ${esc(p.callName)}` : ""}</b><small>${esc(place)}</small></div>
        <span class="appbar-dot ${esc(state?.status || "")}" title="Status: ${esc(state?.status || "")}"></span>
      </div>
      <a class="appbar-icon" href="/report" aria-label="Past reports"><img src="/assets/icon-clock.svg" alt="" width="16" height="16"></a>
      <a class="appbar-icon" href="/family" aria-label="Alerts"><img src="/assets/icon-bell.svg" alt="" width="16" height="16"></a>
      <span class="appbar-me" aria-label="You">${esc(me)}</span>
    </div>
  </header>`;
}

const TZ = "Asia/Kolkata";
export const time = (ts) => new Date(ts).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: TZ }).toLowerCase();
export const dayKey = (ts) => new Date(ts).toLocaleDateString("en-CA", { timeZone: TZ });
export const dayLabel = (ts, now = Date.now()) => {
  if (dayKey(ts) === dayKey(now)) return "Today";
  if (dayKey(ts) === dayKey(now - 86400000)) return "Yesterday";
  const d = new Date(ts);
  return `${d.toLocaleDateString("en-GB", { weekday: "long", timeZone: TZ })}, ${d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: TZ })}`;
};
export const shortDay = (ts) => new Date(ts).toLocaleDateString("en-GB", { weekday: "short", timeZone: TZ });
