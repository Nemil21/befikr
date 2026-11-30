// The family app's top bar (Figma: AppBar), shared by every family page:
//   import { appBar } from "/appbar.js";
//   document.querySelector("header").innerHTML = appBar("report", state);
import { esc } from "/common.js";

const TABS = [
  ["dashboard", "Dashboard", "/family", "icon-home.svg"],
  ["ask", "Ask", "/ask", "icon-ask.svg"],
  ["messages", "Messages", "/messages", "icon-msg.svg"],
  ["medicines", "Medicines", "/medicines", "icon-pill.svg"],
  ["report", "Report", "/report", "icon-report.svg"],
];
const DOT = { green: "dot8-ok.svg", amber: "dot8-warn.svg", red: "dot8-danger.svg" };

export const logo = `<a class="logo" href="/family" aria-label="Befikr home"><span class="word">bkfr</span>
  <img class="heart" src="/assets/logo-heart.svg" alt=""><img class="ekg" src="/assets/logo-ekg.svg" alt=""></a>`;

// `s` is /api/state; without it the parent chip waits for the next call.
export function appBar(active, s) {
  const p = s?.parent;
  const me = p?.family?.[0]?.name?.[0] || "";
  return `${logo}
  <nav class="tabs" aria-label="Family app">${TABS.map(([key, label, href, icon]) =>
    `<a class="tab" href="${href}"${key === active ? ' aria-current="page"' : ""}><img src="/assets/${icon}" alt="">${label}</a>`).join("")}</nav>
  <div class="right">
    ${p ? `<a class="who" href="/family" title="${esc(p.name)}, ${esc(p.city)}">
      <img class="avatar" src="/assets/avatar-hansaben.png" alt="" width="28" height="28">
      <span><span class="name">${esc(p.name)} · ${esc(p.callName)}</span><br><span class="place">${esc(p.city)}</span></span>
      <img class="status" src="/assets/${DOT[s.status] || DOT.green}" alt="${esc(s.status)}"></a>` : ""}
    <a class="round" href="/report" title="Past reports"><img src="/assets/icon-clock.svg" alt="Past reports"></a>
    <a class="round" href="/family#attention" title="Alerts"><img src="/assets/icon-bell.svg" alt="Alerts"></a>
    ${me ? `<span class="me" title="${esc(p.family[0].name)}">${esc(me)}</span>` : ""}
  </div>`;
}
