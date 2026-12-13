// Draws the real workflow.json and replays the recorded test run (run-log.json). No n8n needed.
const [wf, run] = await Promise.all([fetch("./workflow.json").then((r) => r.json()), fetch("./run-log.json").then((r) => r.json())]);
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = (s) => esc(s).replace(/\*([^*\n]+)\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
const W = 190, H = 62, PAD = 40;

// ---------- Canvas
const minX = Math.min(...wf.nodes.map((n) => n.position[0])), minY = Math.min(...wf.nodes.map((n) => n.position[1]));
const pos = (n) => ({ x: n.position[0] - minX + PAD, y: n.position[1] - minY + PAD });
let maxX = 0, maxY = 0;
const canvas = $("#canvas"), els = {};
for (const n of wf.nodes) {
  const p = pos(n);
  if (n.type.endsWith("stickyNote")) {
    const w = n.parameters.width || 300, h = n.parameters.height || 160;
    canvas.insertAdjacentHTML("beforeend", `<div class="sticky" style="left:${p.x}px;top:${p.y}px;width:${w}px;height:${h}px">${esc(n.parameters.content.replace(/^## /, ""))}</div>`);
    maxX = Math.max(maxX, p.x + w); maxY = Math.max(maxY, p.y + h);
    continue;
  }
  const el = document.createElement("div");
  el.className = "node" + (n.disabled ? " off" : "");
  el.style.left = p.x + "px"; el.style.top = p.y + "px";
  el.innerHTML = `${esc(n.name)}<small>${esc(n.type.replace("n8n-nodes-base.", ""))}${n.disabled ? " (off in download)" : ""}</small>`;
  el.onclick = () => inspect(n);
  canvas.append(el);
  els[n.name] = el;
  maxX = Math.max(maxX, p.x + W); maxY = Math.max(maxY, p.y + H);
}
const byName = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));
const svgNS = "http://www.w3.org/2000/svg";
const svg = document.createElementNS(svgNS, "svg");
svg.classList.add("edges");
svg.setAttribute("width", maxX + PAD); svg.setAttribute("height", maxY + PAD);
const edges = {};
for (const [src, c] of Object.entries(wf.connections)) {
  (c.main || []).forEach((outs, i) => (outs || []).forEach((t) => {
    const a = pos(byName[src]), b = pos(byName[t.node]);
    const x1 = a.x + W, y1 = a.y + H / 2 + (c.main.length > 1 ? (i ? 12 : -12) : 0), x2 = b.x, y2 = b.y + H / 2;
    const path = document.createElementNS(svgNS, "path");
    const dx = Math.max(40, Math.abs(x2 - x1) / 2);
    path.setAttribute("d", `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`);
    svg.append(path);
    edges[src + ">" + t.node] = path;
  }));
}
canvas.prepend(svg);
canvas.style.width = maxX + PAD + "px"; canvas.style.height = maxY + PAD + "px";

let zoomed = false;
function fit() {
  const s = zoomed ? 0.85 : Math.max(0.42, Math.min(1, $("#wrap").clientWidth / (maxX + PAD)));
  canvas.style.transform = `scale(${s})`;
  $("#fit").textContent = zoomed ? "Fit to screen" : "Zoom in";
}
$("#fit").onclick = () => { zoomed = !zoomed; fit(); };
addEventListener("resize", fit);
fit();

// ---------- Node inspector
function inspect(n) {
  document.querySelectorAll(".node.sel").forEach((e) => e.classList.remove("sel"));
  els[n.name]?.classList.add("sel");
  const { jsCode, ...rest } = n.parameters || {};
  $("#insp").innerHTML = `<h2>${esc(n.name)} <small>${esc(n.type.replace("n8n-nodes-base.", ""))}</small></h2>
    ${n.disabled ? `<p class="note">Switched off in the download. It wrote the Sheet rows in the local test run.</p>` : ""}
    ${jsCode ? `<p class="note">Code node (JavaScript):</p><pre>${esc(jsCode)}</pre>` : ""}
    <p class="note">Parameters:</p><pre>${esc(JSON.stringify(rest, null, 2))}</pre>`;
  showPane("p-node");
}

// ---------- Tabs, checks, sheet
function showPane(id) {
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.pane === id));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("on", p.id === id));
}
document.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => showPane(b.dataset.pane)));
$("#ran").textContent = `Run on ${new Date(run.ranAt).toUTCString()}, n8n ${run.n8nVersion}: ${run.checks.filter((c) => c.ok).length} of ${run.checks.length} checks passed.`;
$("#checks").innerHTML = run.checks.map((c) => `<li>${c.ok ? "&#9989;" : "&#10060;"} ${esc(c.name)}</li>`).join("");
$("#sheet").innerHTML = run.sheetRows.map((r, i) => `<tr><td class="n">${i + 1}</td>${r.map((c) => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join("")}</tr>`).join("");

// ---------- Replay
const leads = [...new Set(run.log.map((x) => x.lead))];
const tierOf = (name) => run.sheetRows.find((r) => name.startsWith(r[1]))?.[8] || "";
$("#lead").innerHTML = leads.map((l) => `<option>${esc(l)}${tierOf(l) ? " (" + tierOf(l) + ")" : ""}</option>`).join("");

const IN_PATH = ["WhatsApp webhook (POST)", "Settings", "Meta handshake?", "Check signature", "Signature OK?", "OK to Meta (200)", "Read messages", "Load chat state", "Next step", "Save chat state", "Messages to send"];
const chat = $("#chat");
function bubble(side, html) {
  chat.insertAdjacentHTML("beforeend", `<div class="bubble ${side}">${html}</div>`);
  chat.scrollTop = chat.scrollHeight;
}
function outHtml(p, ms) {
  const t = `<span class="ms">n8n replied in ${ms} ms</span>`;
  if (p.type === "text") return fmt(p.text.body) + "<br>" + t;
  if (p.type === "interactive" && p.interactive.type === "button")
    return fmt(p.interactive.body.text) + `<div class="btns">${p.interactive.action.buttons.map((b) => `<span>${esc(b.reply.title)}</span>`).join("")}</div>` + t;
  if (p.type === "interactive" && p.interactive.type === "list")
    return fmt(p.interactive.body.text) + `<div class="btns"><span>&#9776; ${esc(p.interactive.action.button)}</span>${p.interactive.action.sections[0].rows.map((r) => `<span>${esc(r.title)}</span>`).join("")}</div>` + t;
  return `<pre>${esc(JSON.stringify(p, null, 1))}</pre>`;
}

let queue = [], timer = null;
function light(names, edgeTrail = true) {
  document.querySelectorAll(".node.lit").forEach((e) => { e.classList.remove("lit"); e.classList.add("ran"); });
  document.querySelectorAll("path.lit").forEach((e) => e.classList.remove("lit"));
  names.forEach((nm, i) => {
    els[nm]?.classList.add("lit");
    if (edgeTrail && i) edges[names[i - 1] + ">" + nm]?.classList.add("lit");
  });
}
function build(lead) {
  const entries = run.log.filter((x) => x.lead === lead && x.payload?.type !== "template"); // owner alert is shown at the end
  const lastIn = entries.map((x) => x.dir).lastIndexOf("in");
  const q = [];
  entries.forEach((e, i) => {
    if (e.dir === "in") {
      q.push(() => { bubble("me", fmt(e.text)); $("#status").textContent = `Webhook in. n8n answered Meta 200 in ${e.ackMs} ms, then worked.`; });
      for (let k = 1; k <= IN_PATH.length; k++) q.push(() => light(IN_PATH.slice(Math.max(0, k - 3), k)));
    } else {
      q.push(() => { light(["Messages to send", "Send WhatsApp message"]); bubble("them", outHtml(e.payload, e.ms)); });
    }
    if (i === entries.length - 1 && i > lastIn) {
      const hot = (run.alerts || []).some((a) => lead.startsWith(a.template.components[0].parameters[0].text));
      const tail = ["Next step", "Lead finished?", "Save lead (gws CLI, local test)", "Hot lead?"];
      q.push(() => light(tail.slice(0, 2)));
      q.push(() => { light(tail.slice(1, 3)); $("#status").textContent = "Lead finished: one row written to the Google Sheet."; });
      q.push(() => light(tail.slice(2, 4)));
      if (hot) q.push(() => {
        light(["Hot lead?", "Alert owner on WhatsApp"]);
        const a = run.alerts.find((x) => lead.startsWith(x.template.components[0].parameters[0].text));
        bubble("them", `<i>Owner alert sent (template ${esc(a.template.name)}): ${esc(a.template.components[0].parameters.map((p) => p.text).join(" · "))}</i>`);
        $("#status").textContent = "Hot lead: the owner got a WhatsApp template alert.";
      });
      else q.push(() => { light(["Hot lead?"]); $("#status").textContent = "Not hot: no owner alert. Done."; });
    }
  });
  return q;
}
function reset() {
  clearInterval(timer); timer = null;
  chat.innerHTML = "";
  document.querySelectorAll(".node").forEach((e) => e.classList.remove("lit", "ran"));
  document.querySelectorAll("path.lit").forEach((e) => e.classList.remove("lit"));
  const lead = $("#lead").value.replace(/ \(.*\)$/, "");
  $("#who").textContent = `Recorded chat: ${lead}`;
  queue = build(lead);
}
$("#lead").onchange = reset;
$("#step").onclick = () => { if (!queue.length) reset(); queue.shift()?.(); };
$("#play").onclick = () => {
  reset();
  timer = setInterval(() => { const f = queue.shift(); if (f) f(); else { clearInterval(timer); timer = null; } }, 260);
};
reset();
bubble("them", "<i>Press Replay to play the recorded run for this lead.</i>");
