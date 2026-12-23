// BotArena UI controller — 5 tabs driven by the deterministic engine.

import { DUEL_RULES, describeBidReason, explainOrder, normalizeSeed, runDuel } from './duel-engine.js';
import { BOT_INTERFACE, BUILT_IN_BOTS, getBotById, sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot } from './bots.js';
import { runRoundRobin } from './leaderboard.js';
import { compareBotVersions } from './compare-versions.js';
import { exportDuelLogJson, importDuelLogJson } from './duel-log-io.js';

const OPPS = [sprintBot, margeBot, zufallFixBot];
const STEPS = DUEL_RULES.ordersPerPlaying * DUEL_RULES.playings;
const st = {
  tab: 'arena',
  aA: sprintBot.id, aB: taktikV2Bot.id, aSeed: 42, aLog: null, aStep: 0, aRev: false, play: false, tm: null,
  rA: sprintBot.id, rB: taktikV2Bot.id, rSeed: 42, rLog: null, rStep: 0, rCustom: false,
  lbN: 12, lb: null,
  cX: taktikV1Bot.id, cY: taktikV2Bot.id, cN: 12, cmp: null,
  dMsg: '', dKind: '', dTxt: '',
};

const app = document.getElementById('app');
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const sgn = (n) => (n > 0 ? `+${n}` : `${n}`);
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const opts = (sel) => BUILT_IN_BOTS.map((b) => `<option value="${esc(b.id)}"${b.id === sel ? ' selected' : ''}>${esc(b.name)} (${esc(b.style)})</option>`).join('');
const bdg = (r) => `<span class="bdg ${r === 'self' ? 'w' : r === 'opponent' ? 'l' : 'n'}">${r}</span>`;
const entryAt = (log, step) => {
  const pIdx = Math.floor(step / DUEL_RULES.ordersPerPlaying);
  const oIdx = step % DUEL_RULES.ordersPerPlaying;
  return { pIdx, oIdx, pl: log.playings[pIdx], e: log.playings[pIdx].entries[oIdx] };
};

const syncArena = () => { st.aLog = runDuel(getBotById(st.aA), getBotById(st.aB), st.aSeed); };
const syncReplay = () => {
  if (!st.rCustom || !st.rLog) { st.rLog = runDuel(getBotById(st.rA), getBotById(st.rB), st.rSeed); st.rCustom = false; }
};
const syncLb = () => { st.lb = runRoundRobin(BUILT_IN_BOTS, seeds(st.lbN)); };
const syncCmp = () => {
  const x = getBotById(st.cX), y = getBotById(st.cY);
  const f = OPPS.filter((o) => o.id !== x.id && o.id !== y.id);
  const pool = f.length >= 3 ? f.slice(0, 3) : BUILT_IN_BOTS.filter((b) => b.id !== x.id && b.id !== y.id).slice(0, 3);
  st.cmp = compareBotVersions(x, y, pool, seeds(st.cN));
};
const stopPlay = () => { st.play = false; if (st.tm) { clearInterval(st.tm); st.tm = null; } };
const tick = () => {
  if (!st.aRev) { st.aRev = true; render(); return; }
  if (st.aStep < STEPS - 1) { st.aStep++; st.aRev = false; render(); return; }
  stopPlay(); render();
};

function topbar() {
  const log = st.tab === 'replay' ? st.rLog : st.aLog;
  const tabs = [['arena','Arena'],['replay','Replay'],['leaderboard','Leaderboard'],['compare','Compare'],['developer','Developer']];
  return `<header class="top"><div class="brand"><div class="logo">BA</div><div><h1>BotArena</h1><div class="sub">Sealed-Bid Duel Arena</div></div></div>
<nav class="tabs">${tabs.map(([id,t])=>`<button class="tab${st.tab===id?' on':''}" data-t="${id}">${t}</button>`).join('')}</nav>
<div class="stamp"><div><span class="lbl">Seed</span><b class="am">${esc(log?log.seed:st.aSeed)}</b></div><div><span class="lbl">Hash</span><b class="cy">${esc(log?log.hash:'--------')}</b></div></div></header>`;
}

const rulesStrip = () => `<div class="rules"><span class="tag">Exact Rules</span>
  <span><strong>30</strong> orders (size <strong>1–5</strong>, ceil <strong>8–28</strong>)</span>
  <span>Cap <strong>24</strong></span><span>Cost <strong>3×size</strong></span>
  <span>Valid: <strong>&gt; cost</strong>, <strong>≤ ceil</strong>, <strong>cap ≥ size</strong></span>
  <span><strong>Lowest valid wins</strong> (+bid−cost)</span><span>Tie: <strong>Seat A</strong></span><span><strong>2×</strong> swapped</span></div>`;

function sideCard(side, seat, col, e, rev, win, pl) {
  const cap = rev ? side.capacityAfter : side.capacityBefore;
  const pct = Math.max(0, Math.min(100, (cap / DUEL_RULES.initialCapacity) * 100));
  const sc = rev ? side.scoreAfter : side.scoreAfter - side.delta;
  const cc = col === 'amber' ? 'am' : 'cy';
  let bt = 'SEALED', bc = 's', pt = 'Hidden', pc = 'l', dh = '';
  if (rev) {
    if (side.valid) {
      bt = side.bid; bc = '';
      if (win) { pt = e.outcome === 'tie-seat-a' ? 'Tie · Seat A' : 'Winner'; pc = 'w'; dh = `<span class="dl">+${e.payout} pts · −${e.size} cap</span>`; }
      else { pt = 'Outbid'; }
    } else if (side.reason === 'pass') {
      bt = 'PASS'; bc = 'p'; pt = side.capacityBefore < e.size ? `Cap ${side.capacityBefore} < ${e.size}` : 'Passed';
    } else {
      bt = side.rawBid ?? '—'; bc = 'x'; pc = 'b'; pt = describeBidReason(side.reason, e.size, e.cost, e.ceiling);
    }
  }
  const style = BUILT_IN_BOTS.find((b) => b.id === side.botId)?.style ?? '';
  return `<section class="card ${col}${rev && win ? ' win' : ''}">
    <div class="chd">
      <div><span class="seat ${col}">Seat ${seat}</span>${seat === 'A' ? '<span class="prio">Tie priority</span>' : ''}
        <h2 class="bname">${esc(side.botName)}</h2><div class="mu" style="font-size:12px">${esc(style)}</div></div>
      <div class="scb"><div class="lbl">Playing ${pl.playing} Score</div><div class="snum ${cc}">${sc}</div>
        <div class="mu mo" style="font-size:11px">Prev cap: ${side.capacityBefore}/24</div></div>
    </div>
    <div class="bslot"><div><div class="lbl">${rev ? 'Revealed Bid' : 'Sealed Bid'}</div><div class="bval ${bc}">${esc(bt)}</div></div>
      <div class="bm"><span class="pill ${pc}">${esc(pt)}</span>${dh}</div></div>
    <div><div class="ctop"><span class="mu">Capacity Left</span><span class="mo">${cap} / 24</span></div>
      <div class="cbar"><div class="cfill ${col}" style="width:${pct}%"></div></div></div>
  </section>`;
}

function midCard(e, pl, rev) {
  const maxG = e.ceiling - e.cost;
  let vc = 'vd', vt = 'Bids sealed — Reveal / Step';
  if (rev) {
    if (e.winner === 'A') { vc += ' amber'; vt = e.outcome === 'tie-seat-a' ? `TIE → ${e.seatA.botName} (Seat A)` : `${e.seatA.botName} won (+${e.payout})`; }
    else if (e.winner === 'B') { vc += ' cyan'; vt = `${e.seatB.botName} won (+${e.payout})`; }
    else vt = 'No valid bid — nobody';
  }
  return `<section class="mid">
    <div class="pp${pl.playing === 2 ? ' sw' : ''}">Playing ${pl.playing}/2${pl.playing === 2 ? ' · Swapped' : ''}</div>
    <div><div class="lbl">Delivery Order</div><div class="oidx">#${e.orderIndex + 1}<span> / 30</span></div></div>
    <div class="specs">
      <div class="sp"><div class="lbl">Size</div><div class="sv">${e.size}</div></div>
      <div class="sp"><div class="lbl">Cost</div><div class="sv rd">${e.cost}</div></div>
      <div class="sp"><div class="lbl">Ceil</div><div class="sv gn">${e.ceiling}</div></div>
    </div>
    <div class="mu mo" style="font-size:12px">${maxG > 0 ? `Max profit: ${maxG} (bid ${e.cost + 1}–${e.ceiling})` : 'No profitable bid'}</div>
    <div class="${vc}">${esc(vt)}</div>
  </section>`;
}

function dotsPanel(pl, oIdx, rev, pfx) {
  const d = pl.entries.map((x, i) => {
    let c = 'dot';
    if (i < oIdx || (i === oIdx && rev)) c += x.winner === 'A' ? ' a' : x.winner === 'B' ? ' b' : ' n';
    if (i === oIdx) c += ' cur';
    return `<button class="${c}" data-${pfx}="${i}" title="Order ${i + 1}: sz ${x.size}, ceil ${x.ceiling}">${i + 1}</button>`;
  }).join('');
  return `<div class="dp"><div class="dh"><span>Playing ${pl.playing}/2 — 30-Order Progress${pl.playing === 2 ? ' (Swapped)' : ''}</span>
    <div class="grp"><span class="lg"><i class="sw" style="background:var(--am)"></i>${esc(pl.seatAName)} (A)</span>
      <span class="lg"><i class="sw" style="background:var(--cy)"></i>${esc(pl.seatBName)} (B)</span>
      <span class="lg"><i class="sw" style="background:#3a4b68"></i>Nobody</span></div></div><div class="dots">${d}</div></div>`;
}

function viewArena() {
  syncArena();
  const log = st.aLog, { pIdx, oIdx, pl, e } = entryAt(log, st.aStep);
  const end = st.aStep === STEPS - 1 && st.aRev;
  const wn = log.winner === 'draw' ? 'Match Draw' : `${log.winner === log.botA.id ? log.botA.name : log.botB.name} wins the duel`;
  const foot = end
    ? `<div class="ban"><div><strong style="font-size:22px">${esc(wn)}</strong><div class="mu" style="font-size:12px">Combined 2× totals · Hash <span class="mo">${esc(log.hash)}</span></div></div>
        <div class="mo" style="font-size:16px;font-weight:700"><span class="am">${esc(log.botA.name)} ${log.totals.botA}</span> vs <span class="cy">${esc(log.botB.name)} ${log.totals.botB}</span></div></div>`
    : `<div class="ban"><div class="mu" style="font-size:13px"><strong>Why:</strong> ${st.aRev ? esc(explainOrder(e)) : 'Bids sealed. Reveal to inspect both bids and update scores.'}</div>
        <div class="mo mu" style="font-size:12px">Step ${st.aStep + 1}/${STEPS} · 2× Total: ${esc(log.botA.name)} ${log.totals.botA} – ${log.totals.botB} ${esc(log.botB.name)}</div></div>`;
  return `${rulesStrip()}
    <div class="bar"><div class="grp">
      <label class="f">Bot A <select id="a-a">${opts(st.aA)}</select></label>
      <label class="f">Bot B <select id="a-b">${opts(st.aB)}</select></label>
      <label class="f">Seed <input id="a-s" type="number" min="0" value="${esc(st.aSeed)}"></label></div>
      <div class="grp">
        <button class="btn" id="a-bk"${st.aStep === 0 && !st.aRev ? ' disabled' : ''}>◀ Back</button>
        <button class="btn bp" id="a-pl">${st.play ? '❚❚ Pause' : end ? '↻ Replay' : '▶ Play'}</button>
        <button class="btn" id="a-nx"${end ? ' disabled' : ''}>${st.aRev ? 'Next ▶' : 'Reveal ▶'}</button>
        <button class="btn bc" id="a-sw">Playing ${pIdx === 0 ? 2 : 1}</button></div></div>
    <div class="grid">${sideCard(e.seatA, 'A', 'amber', e, st.aRev, e.winner === 'A', pl)}${midCard(e, pl, st.aRev)}${sideCard(e.seatB, 'B', 'cyan', e, st.aRev, e.winner === 'B', pl)}</div>
    ${dotsPanel(pl, oIdx, st.aRev, 'aj')}${foot}`;
}

function viewReplay() {
  syncReplay();
  const log = st.rLog, { pIdx, oIdx, pl, e } = entryAt(log, st.rStep);
  return `<div class="hero">
      <div class="hb"><span class="lbl">Seed</span><span class="hn am">${esc(log.seed)}</span></div>
      <div class="hb"><span class="lbl">Log Hash</span><span class="hn cy">${esc(log.hash)}</span></div>
      <div style="text-align:right"><div class="lbl">Deterministic Match</div><div style="font-size:15px;font-weight:800">${esc(log.botA.name)} ${log.totals.botA} — ${log.totals.botB} ${esc(log.botB.name)}</div></div>
    </div>
    <div class="bar"><div class="grp">
      <label class="f">Bot A <select id="r-a">${opts(st.rA)}</select></label>
      <label class="f">Bot B <select id="r-b">${opts(st.rB)}</select></label>
      <label class="f">Seed <input id="r-s" type="number" min="0" value="${esc(st.rSeed)}"></label>
      <button class="btn bp" id="r-ld">Open</button></div>
      <div class="grp">
        <button class="btn" id="r-bk"${st.rStep === 0 ? ' disabled' : ''}>◀ Prev</button>
        <button class="btn" id="r-nx"${st.rStep >= STEPS - 1 ? ' disabled' : ''}>Next ▶</button>
        <button class="btn bc" id="r-p1"${pIdx === 0 ? ' disabled' : ''}>Playing 1</button>
        <button class="btn bc" id="r-p2"${pIdx === 1 ? ' disabled' : ''}>Playing 2</button></div></div>
    <div class="why"><span class="wt">Why · ${esc(e.outcome)}</span><div class="wx">${esc(explainOrder(e))}</div></div>
    <div class="grid">${sideCard(e.seatA, 'A', 'amber', e, true, e.winner === 'A', pl)}${midCard(e, pl, true)}${sideCard(e.seatB, 'B', 'cyan', e, true, e.winner === 'B', pl)}</div>
    ${dotsPanel(pl, oIdx, true, 'rj')}`;
}

function viewLeaderboard() {
  syncLb();
  const r = st.lb, mx = Math.max(1, r.rows[0]?.leaguePoints ?? 1);
  return `<div class="bar"><div><strong>Round-Robin Tournament</strong>
      <div class="mu" style="font-size:12px">${r.botCount} built-in bots · Both seat orders · Seeds 1–${r.seeds.length} · ${r.duelCount} duels · League pts: 3 / 1 / 0</div></div>
      <label class="f">Seeds <select id="lb-n">${[6, 12, 20, 30].map((n) => `<option value="${n}"${n === st.lbN ? ' selected' : ''}>1–${n}</option>`).join('')}</select></label></div>
    <div class="pnl"><table><thead><tr><th>#</th><th>Bot</th><th>Style</th><th class="num">W / D / L</th><th class="num">League Pts</th><th class="num">Avg Score</th><th class="num">Avg Diff</th><th>Bar</th></tr></thead>
      <tbody>${r.rows.map((x, i) => `<tr class="${i === 0 ? 'lead' : ''}"><td class="mo">${i + 1}</td>
        <td>${esc(x.name)}${i === 0 ? '<span class="bdg ld">Leader</span>' : ''}</td><td class="mu">${esc(x.style)}</td>
        <td class="num">${x.wins} / ${x.draws} / ${x.losses}</td><td class="num ${i === 0 ? 'am' : ''}" style="font-size:16px">${x.leaguePoints}</td>
        <td class="num">${x.avgScore.toFixed(1)}</td><td class="num ${x.avgDiff >= 0 ? 'gn' : 'rd'}">${x.avgDiff >= 0 ? '+' : ''}${x.avgDiff.toFixed(1)}</td>
        <td><span class="bi"><span style="width:${Math.round((x.leaguePoints / mx) * 100)}%"></span></span></td></tr>`).join('')}</tbody></table></div>`;
}

function viewCompare() {
  syncCmp();
  const r = st.cmp, shown = r.changedOrders.slice(0, 40), t = r.totals;
  const kpi = (l, v, c, s) => `<div class="kpi"><div class="lbl">${l}</div><div class="kv ${c}">${v}</div><div class="mu" style="font-size:12px">${s}</div></div>`;
  return `<div class="bar"><div class="grp">
      <label class="f">Version X <select id="c-x">${opts(st.cX)}</select></label>
      <label class="f">Version Y <select id="c-y">${opts(st.cY)}</select></label>
      <label class="f">Seeds <select id="c-n">${[6, 12, 20].map((n) => `<option value="${n}"${n === st.cN ? ' selected' : ''}>1–${n}</option>`).join('')}</select></label></div>
      <div class="mu" style="font-size:12px">Same 3 opponents: <strong>${esc(r.opponents.map((o) => o.name).join(', '))}</strong> · ${t.duels} paired duels</div></div>
    <div class="kpis">
      ${kpi(`${esc(r.botX.name)} Total`, t.scoreX.toLocaleString('en-US'), 'am', `${t.winsX}/${t.duels} wins`)}
      ${kpi(`${esc(r.botY.name)} Total`, t.scoreY.toLocaleString('en-US'), 'cy', `${t.winsY}/${t.duels} wins`)}
      ${kpi('Diff (Y − X)', sgn(t.diff), t.diff >= 0 ? 'gn' : 'rd', `Seeds 1–${r.seeds.length}`)}
      ${kpi('Changed Orders', t.changedOrders, '', 'Result flipped X → Y')}</div>
    <div class="pnl"><div class="phd"><h3>Per-Opponent Breakdown</h3><span class="mu" style="font-size:12px">${esc(r.botX.name)} vs ${esc(r.botY.name)}</span></div>
      <table><thead><tr><th>Opponent</th><th class="num">${esc(r.botX.name)}</th><th class="num">${esc(r.botY.name)}</th><th class="num">Diff (Y−X)</th><th class="num">Avg/Duel</th><th class="num">Wins (X→Y)</th><th class="num">Flipped</th></tr></thead>
      <tbody>${r.byOpponent.map((o) => `<tr><td><strong>${esc(o.opponentName)}</strong> <span class="mu">${esc(o.opponentStyle)}</span></td>
        <td class="num">${o.scoreX}</td><td class="num">${o.scoreY}</td><td class="num ${o.diff >= 0 ? 'gn' : 'rd'}">${sgn(o.diff)}</td>
        <td class="num ${o.avgDiff >= 0 ? 'gn' : 'rd'}">${o.avgDiff >= 0 ? '+' : ''}${o.avgDiff.toFixed(1)}</td>
        <td class="num">${o.winsX} → ${o.winsY}</td><td class="num">${o.changedCount}</td></tr>`).join('')}</tbody></table></div>
    <div class="pnl"><div class="phd"><h3>Orders Where Result Changed</h3><span class="mu" style="font-size:12px">Top ${shown.length} of ${r.changedOrders.length}</span></div>
      <div class="scr"><table><thead><tr><th>Opponent</th><th class="num">Seed</th><th class="num">Order</th><th class="num">Sz/C/Ceil</th><th class="num">${esc(r.botX.name)}</th><th class="num">${esc(r.botY.name)}</th><th>Result (X→Y)</th><th class="num">Δ Pts</th></tr></thead>
      <tbody>${shown.map((c) => `<tr><td>${esc(c.opponentName)}</td><td class="num">${c.seed}</td><td class="num">P${c.playing} #${c.orderIndex + 1}</td>
        <td class="num mu">${c.size}/${c.cost}/${c.ceiling}</td><td class="num">${c.bidX ?? 'pass'}</td><td class="num">${c.bidY ?? 'pass'}</td>
        <td>${bdg(c.resultX)} → ${bdg(c.resultY)}</td><td class="num ${c.scoreDelta >= 0 ? 'gn' : 'rd'}">${sgn(c.scoreDelta)}</td></tr>`).join('')}</tbody></table></div></div>`;
}

function viewDev() {
  syncArena();
  const ex = `import { defineBot } from './bots.js';
export const myBot = defineBot({
  id:'my-bot', name:'MyBot', style:'Custom',
  decide({ order, capacityLeft }) {
    const c = order.size * 3, m = order.ceiling - c;
    if (capacityLeft < order.size || m <= 0) return null;
    return Math.min(order.ceiling, Math.max(c + 1, c + Math.round(m * 0.45)));
  },
});`;
  return `<div class="dev">
    <div class="pnl" style="display:flex;flex-direction:column;gap:11px">
      <h3 style="margin:0">Bot Interface</h3>
      <p class="mu" style="margin:0;font-size:13px">Pure deterministic function (no random/network). Return integer bid (&gt; <span class="mo">3*size</span>, ≤ <span class="mo">ceiling</span>) or <span class="mo">null</span> to pass.</p>
      <pre class="code">${esc(BOT_INTERFACE)}</pre><h3 style="margin:0">Example Bot</h3><pre class="code">${esc(ex)}</pre>
      <div class="mu mo" style="font-size:11px">duel-engine.js · bots.js · leaderboard.js · compare-versions.js · duel-log-io.js</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="pnl" style="display:flex;flex-direction:column;gap:8px">
        <div class="phd" style="margin:0"><h3>Export Duel Log (JSON)</h3><div class="grp"><button class="btn" id="d-cp">Copy</button><button class="btn bp" id="d-dl">Download</button></div></div>
        <div class="mu" style="font-size:12px">Seed ${esc(st.aLog.seed)} · Hash <span class="mo">${esc(st.aLog.hash)}</span></div>
        <textarea class="jb" id="d-ex" readonly>${esc(exportDuelLogJson(st.aLog))}</textarea>
      </div>
      <div class="pnl" style="display:flex;flex-direction:column;gap:8px">
        <div class="phd" style="margin:0"><h3>Import Duel Log → Replay</h3><label class="btn" style="cursor:pointer">File<input id="d-fi" type="file" accept=".json" class="hi"></label></div>
        <textarea class="jb" id="d-im" placeholder="Paste BotArena JSON log...">${esc(st.dTxt)}</textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <div class="${st.dKind === 'ok' ? 'gn' : 'rd'}" style="font-size:12px;font-weight:700">${esc(st.dMsg)}</div>
          <button class="btn bc" id="d-go">Validate &amp; Load</button></div>
      </div>
    </div></div>`;
}

function bind() {
  app.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { stopPlay(); st.tab = b.dataset.t; render(); }));
  const on = (id, ev, fn) => $(id)?.addEventListener(ev, fn);
  if (st.tab === 'arena') {
    const rst = () => { stopPlay(); st.aStep = 0; st.aRev = false; syncArena(); render(); };
    on('a-a', 'change', (e) => { st.aA = e.target.value; rst(); });
    on('a-b', 'change', (e) => { st.aB = e.target.value; rst(); });
    on('a-s', 'change', (e) => { st.aSeed = normalizeSeed(e.target.value); rst(); });
    on('a-pl', 'click', () => {
      if (st.play) { stopPlay(); render(); return; }
      if (st.aStep >= STEPS - 1 && st.aRev) { st.aStep = 0; st.aRev = false; }
      st.play = true; st.tm = setInterval(tick, 700); render();
    });
    on('a-nx', 'click', () => { stopPlay(); tick(); });
    on('a-bk', 'click', () => { stopPlay(); if (st.aRev) st.aRev = false; else if (st.aStep > 0) { st.aStep--; st.aRev = true; } render(); });
    on('a-sw', 'click', () => {
      stopPlay(); const p = Math.floor(st.aStep / DUEL_RULES.ordersPerPlaying) ? 0 : 1;
      st.aStep = p * DUEL_RULES.ordersPerPlaying + (st.aStep % DUEL_RULES.ordersPerPlaying); st.aRev = true; render();
    });
    app.querySelectorAll('[data-aj]').forEach((d) => d.addEventListener('click', () => {
      stopPlay(); st.aStep = Math.floor(st.aStep / DUEL_RULES.ordersPerPlaying) * DUEL_RULES.ordersPerPlaying + Number(d.dataset.aj); st.aRev = true; render();
    }));
  } else if (st.tab === 'replay') {
    on('r-ld', 'click', () => { st.rA = $('r-a').value; st.rB = $('r-b').value; st.rSeed = normalizeSeed($('r-s').value); st.rCustom = false; st.rStep = 0; syncReplay(); render(); });
    on('r-bk', 'click', () => { if (st.rStep > 0) { st.rStep--; render(); } });
    on('r-nx', 'click', () => { if (st.rStep < STEPS - 1) { st.rStep++; render(); } });
    on('r-p1', 'click', () => { st.rStep %= DUEL_RULES.ordersPerPlaying; render(); });
    on('r-p2', 'click', () => { st.rStep = DUEL_RULES.ordersPerPlaying + (st.rStep % DUEL_RULES.ordersPerPlaying); render(); });
    app.querySelectorAll('[data-rj]').forEach((d) => d.addEventListener('click', () => {
      st.rStep = Math.floor(st.rStep / DUEL_RULES.ordersPerPlaying) * DUEL_RULES.ordersPerPlaying + Number(d.dataset.rj); render();
    }));
  } else if (st.tab === 'leaderboard') {
    on('lb-n', 'change', (e) => { st.lbN = Number(e.target.value); syncLb(); render(); });
  } else if (st.tab === 'compare') {
    on('c-x', 'change', (e) => { st.cX = e.target.value; syncCmp(); render(); });
    on('c-y', 'change', (e) => { st.cY = e.target.value; syncCmp(); render(); });
    on('c-n', 'change', (e) => { st.cN = Number(e.target.value); syncCmp(); render(); });
  } else {
    on('d-im', 'input', (e) => { st.dTxt = e.target.value; });
    on('d-cp', 'click', async () => {
      const bx = $('d-ex');
      try { await navigator.clipboard.writeText(bx.value); st.dMsg = 'Copied JSON.'; } catch { bx.select(); st.dMsg = 'Selected — Ctrl/Cmd+C.'; }
      st.dKind = 'ok'; render();
    });
    on('d-dl', 'click', () => {
      const u = URL.createObjectURL(new Blob([exportDuelLogJson(st.aLog)], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = u; a.download = `botarena-seed-${st.aLog.seed}-${st.aLog.hash}.json`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(u);
      st.dMsg = `Downloaded ${a.download}.`; st.dKind = 'ok'; render();
    });
    on('d-fi', 'change', (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const fr = new FileReader(); fr.onload = () => { st.dTxt = String(fr.result ?? ''); st.dMsg = `Loaded ${f.name}.`; st.dKind = 'ok'; render(); };
      fr.readAsText(f);
    });
    on('d-go', 'click', () => {
      try {
        const log = importDuelLogJson(st.dTxt);
        st.rLog = log; st.rSeed = log.seed; st.rA = log.botA.id; st.rB = log.botB.id; st.rCustom = true; st.rStep = 0; st.tab = 'replay';
        st.dMsg = `Verified ${log.hash}.`; st.dKind = 'ok';
      } catch (err) { st.dMsg = err.message; st.dKind = 'err'; }
      render();
    });
  }
}

function render() {
  const b = st.tab === 'arena' ? viewArena() : st.tab === 'replay' ? viewReplay() : st.tab === 'leaderboard' ? viewLeaderboard() : st.tab === 'compare' ? viewCompare() : viewDev();
  app.innerHTML = topbar() + b;
  bind();
}

const shot = new URLSearchParams(location.search).get('shot');
syncArena();
if (shot === 'arena') { st.tab = 'arena'; st.aA = sprintBot.id; st.aB = taktikV2Bot.id; st.aSeed = 42; syncArena(); st.aStep = 7; st.aRev = true; }
else if (shot === 'replay') { st.tab = 'replay'; st.rA = sprintBot.id; st.rB = taktikV2Bot.id; st.rSeed = 42; syncReplay(); st.rStep = 6; }
else if (shot === 'leaderboard') { st.tab = 'leaderboard'; st.lbN = 12; syncLb(); }
else if (shot === 'compare') { st.tab = 'compare'; st.cX = taktikV1Bot.id; st.cY = taktikV2Bot.id; st.cN = 12; syncCmp(); }
render();
