// Parachute daemon: drives Chrome over CDP, runs a tiny command language, keeps background loops. Agent-only: no web UI.
// Zero dependencies (Node 22+). Docs: README.md. Tool cheat-sheet: ref.txt.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'node:url';
import { MANUAL, ME, registered } from './agents.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const UI = +process.env.PARACHUTE_UI || 7788, DBG = +process.env.PARACHUTE_PORT || 9333;
const PROFILE = process.env.PARACHUTE_PROFILE || path.join(DIR, 'profile');
const OWN = process.env.PARACHUTE_OWN === '1'; // default: drive tabs of your own browser through the ext/ extension. 1 = launch a separate Chrome/Edge instead.
const MAC = process.platform === 'darwin'; // otherwise Windows
const inApps = app => ['', os.homedir()].map(d => `${d}/Applications/${app}.app/Contents/MacOS/${app}`);
const EDGE_PATHS = MAC ? inApps('Microsoft Edge') : ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'];
const CHROME_PATHS = MAC ? inApps('Google Chrome') : ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe'];
const BROWSERS = [process.env.PARACHUTE_BROWSER, ...EDGE_PATHS, ...CHROME_PATHS];
// Game flags: no background throttling, no occlusion pause, DPR 1 (cheaper frames, css px == device px).
const FLAGS = ['--remote-debugging-port=' + DBG, '--user-data-dir=' + PROFILE, '--no-first-run', '--no-default-browser-check', '--force-device-scale-factor=1', '--force-color-profile=srgb',
  '--window-size=1280,800', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling',
  '--disable-features=CalculateNativeWinOcclusion', '--autoplay-policy=no-user-gesture-required', 'about:blank'];

let CURSOR = process.env.PARACHUTE_CURSOR !== '0'; // in-page overlay showing the agent's pointer + action (cursor.js); `cursor off` or PARACHUTE_CURSOR=0 disables
const OVERLAY = fs.readFileSync(path.join(DIR, 'cursor.js'), 'utf8');
const SET = path.join(DIR, 'data', 'settings.json'), CSV = path.join(DIR, 'data', 'log.csv');
const CFG = { size: 1, label: 'full', border: true, ...(fs.existsSync(SET) ? JSON.parse(fs.readFileSync(SET, 'utf8')) : {}) }; // overlay look, kept across restarts
const overlay = () => `window.__plc=${JSON.stringify(CFG)};window.__pl&&__pl({cfg:window.__plc});` + OVERLAY;
fs.mkdirSync(path.join(DIR, 'data'), { recursive: true });
const TO = +process.env.PARACHUTE_TIMEOUT || 8000; // no CDP call may hang longer than this (a "Leave site?" dialog or a frozen tab used to hang it forever)
const installed = (paths, re) => [re.test(process.env.PARACHUTE_BROWSER || '') && process.env.PARACHUTE_BROWSER, ...paths].find(p => p && fs.existsSync(p)), EXT_DIR = path.join(DIR, 'ext');
const EDGE = installed(EDGE_PATHS, /msedge|Microsoft Edge/), CHROME = installed(CHROME_PATHS, /chrome(\.exe)?$/i);
const APPS = { edge: { name: 'Edge', exe: EDGE, proc: MAC ? 'Microsoft Edge' : 'msedge.exe', page: 'edge://extensions' }, chrome: { name: 'Chrome', exe: CHROME, proc: MAC ? 'Google Chrome' : 'chrome.exe', page: 'chrome://extensions' } };
// the daemon has no console, so every console program it starts needs windowsHide or Windows opens a window for it
const out1 = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true }).stdout || '';
const running = app => MAC ? spawnSync('pgrep', ['-x', app.proc]).status === 0 : out1('tasklist', ['/NH']).toLowerCase().includes(app.proc);
const browserUp = () => Object.values(APPS).some(running);
// start the everyday browser (or bring it forward), with none of Parachute's flags
const startApp = app => spawn(...(MAC ? ['open', ['-a', app.exe.split('/Contents/')[0]]] : [app.exe, []]), { detached: true, stdio: 'ignore' }).unref();
const defaultApp = () => MAC
  ? (/LSHandlerRoleAll = "com\.microsoft\.edgemac";\s*LSHandlerURLScheme = https;/i.test(out1('defaults', ['read', os.homedir() + '/Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure', 'LSHandlers'])) ? 'edge' : 'chrome')
  : (/ChromeHTML/i.test(out1('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice', '/v', 'ProgId'])) ? 'chrome' : 'edge');
// `setup chrome|edge`, else the default browser, else whichever is installed
const pickApp = want => {
  if (want && !APPS[want]) throw new Error('setup [chrome|edge]');
  const def = defaultApp(), app = APPS[want || (APPS[def].exe ? def : def === 'edge' ? 'chrome' : 'edge')];
  if (!app.exe) throw new Error(app.name + ' not found: set PARACHUTE_BROWSER to its executable');
  return app;
};
const SEEN = path.join(DIR, 'data', 'browser'); // which browser the extension last connected from
// what `launch` starts Edge with: the bridge extension + flags that keep a covered window running (otherwise the game tab goes `hidden` and freezes)
const EDGE_ARGS = ['--profile-directory=Default', '--load-extension=' + EXT_DIR, '--disable-features=DisableLoadExtensionCommandLineSwitch,CalculateNativeWinOcclusion',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const AsyncFn = (async () => {}).constructor;
const fmt = v => v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v);
const SKIP = Symbol('skip');

// ---------- CDP ----------
let extApp = '', ws, ext = null, rdy, nid = 0, main = null, waiters = [], LIVE = true, halted = false; // main: the tab a script starts on; LIVE: looks may use the live frame; halted: the user pressed STOP
const pend = new Map(), tabs = new Map(), dlgs = new Map(); // tabs: targetId -> attached tab; dlgs: sessionId -> open JS/beforeunload dialog
// every script, `@ID` block, loop and trigger has its own current tab, so several tabs are worked on at once
const als = new AsyncLocalStorage(); // { tab, main: may move `main`, pinned: never falls back to another tab }
const newTab = id => ({ id, url: '', sid: '', pos: [0, 0], held: new Map(), heldBtn: new Set(), sampT: 0, sampP: [-99, -99], light: false, actedT: 0, capQ: Promise.resolve(), routed: Promise.resolve(), busy: 0, acting: null }); // busy: scripts at work here; acting: a trigger's action in progress
const alive = t => t && tabs.get(t.id) === t ? t : null;
const cur = () => alive(als.getStore() ? als.getStore().tab : main);
const pick = t => { const c = als.getStore(); if (c) c.tab = t; if (!c || c.main) { main = t; parked = null; } };
const drop = id => { const t = tabs.get(id); if (t) { clearTimeout(t.sampT); dlgs.delete(t.sid); tabs.delete(id); } };
let lost = null; // the tab to go back to after the browser or extension restarts
let parked = null; // the agent's tab while it is let go (see letGo)
const notes = []; // things that happened between calls (a loop died, a tab closed): told to the agent once, with its next reply
const note = s => { notes.push(s); if (notes.length > 10) notes.shift(); };
// cross-origin iframes (where most web games live) do not get input sent to the page: each has its own session
const kids = new Map(), focus = new Map(); // iframe session -> {frameId, parent session}; tab session -> session last clicked (keys go there)
const AUTO = { autoAttach: true, waitForDebuggerOnStart: false, flatten: true };
const rootOf = s => kids.has(s) ? rootOf(kids.get(s).parent) : s;
const forget = root => { for (const id of [...kids.keys()].filter(id => rootOf(id) === root)) kids.delete(id); focus.delete(root); };
const dlgMsg = dlg => `the tab shows a dialog ("${dlg.message || dlg.type}"): run "dialog dismiss" to stay on the page or "dialog accept" to leave`;
const raw = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const dlg = dlgs.get(rootOf(sessionId));
  if (dlg && method !== 'Page.handleJavaScriptDialog') return rej(new Error(dlgMsg(dlg))); // a modal dialog blocks everything: fail at once instead of hanging
  const id = ++nid, t = setTimeout(() => { pend.delete(id); rej(new Error(`${method} timed out after ${TO / 1000}s: ${dlgs.has(rootOf(sessionId)) ? dlgMsg(dlgs.get(rootOf(sessionId))) : 'the tab is frozen or blocked (a covered tab stops rendering: start Edge with "launch" for the anti-freeze flags)'}`)); }, TO);
  pend.set(id, { res: v => (clearTimeout(t), res(v)), rej: e => (clearTimeout(t), rej(e)) });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

function onMsg(data) {
  const m = JSON.parse(data);
  if (m.panic) return C.panic(); // the extension's toolbar button
  if (m.id) { const p = pend.get(m.id); pend.delete(m.id); if (p) m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); return; }
  if (m.method === 'Parachute.detached') return detached(m.params);
  if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) { for (const t of tabs.values()) if (t.sid === m.sessionId) t.url = m.params.frame.url; }
  if (m.method === 'Page.javascriptDialogOpening') dlgs.set(m.sessionId, { sid: m.sessionId, type: m.params.type, message: (m.params.message || '').slice(0, 120) });
  else if (m.method === 'Page.javascriptDialogClosed') dlgs.delete(m.sessionId);
  else if (m.method === 'Target.attachedToTarget' && m.params.targetInfo.type === 'iframe') {
    kids.set(m.params.sessionId, { frameId: m.params.targetInfo.targetId, parent: m.sessionId });
    raw('Target.setAutoAttach', AUTO, m.params.sessionId).catch(() => {}); // nested iframes
  } else if (m.method === 'Target.detachedFromTarget') {
    kids.delete(m.params.sessionId);
    for (const [tab, at] of focus) if (at === m.params.sessionId) focus.delete(tab); // keys would go to a frame that is gone
  }
  waiters = waiters.filter(w => !(w.m === m.method && w.sid === m.sessionId) || (w.res(), false));
}
function detached({ targetId, reason }) { // from the extension: a tab closed, or the user cancelled the debugging bar
  const t = tabs.get(targetId);
  if (!t) return;
  injId.delete(t.sid);
  if (reason !== 'target_closed') return note(`[debugger-detached] the debugging bar on tab ${targetId} was cancelled: the next command re-attaches (to stop the agent the user clicks the Parachute icon)`);
  if (t === main) lost = { id: t.id, url: t.url, closed: Date.now() };
  drop(targetId);
  note(`[tab-closed] tab ${targetId} ${t.url} was closed`);
}
const HALTED = 'halted: the user pressed STOP. Ask them before going on, then run "resume"';
const halt = () => { if (halted) throw new Error(HALTED); };
function onClose() {
  const at = alive(main) || parked; parked = null;
  if (at) lost = { id: at.id, url: at.url };
  else if (lost?.closed && Date.now() - lost.closed < 5000) delete lost.closed; // its tabs closed because the browser did
  for (const p of pend.values()) p.rej(new Error('browser closed')); pend.clear(); tabs.clear(); injId.clear(); kids.clear(); focus.clear(); dlgs.clear(); main = null;
}

async function connect() {
  if (ws?.readyState === 1) return;
  if (!OWN) { // wait for the extension (its service worker reconnects within ~30 s if it was asleep)
    if (!ext && !browserUp()) { // closed since it was set up: start it again
      const app = APPS[fs.existsSync(SEEN) ? fs.readFileSync(SEEN, 'utf8') : ''];
      if (!app?.exe) throw new Error(`Edge/Chrome is not running: open it (or run "launch" for Edge with anti-freeze flags); "doctor" says what is wrong`);
      startApp(app);
      note(`${app.name} was closed: started it again`);
    }
    for (let i = 0; i < 175 && !ext; i++) await sleep(200);
    if (!ext) throw new Error(`the browser is running but the Parachute extension is not connected: run "setup" (one-time install); "doctor" says what is wrong`);
    ws = ext; return;
  }
  const ver = () => fetch(`http://127.0.0.1:${DBG}/json/version`).then(r => r.json()).catch(() => null);
  let v = await ver();
  if (!v) {
    const exe = BROWSERS.find(p => p && fs.existsSync(p));
    if (!exe) throw new Error('no Chrome/Edge found; set PARACHUTE_BROWSER');
    spawn(exe, FLAGS, { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 50 && !v; i++) { await sleep(200); v = await ver(); }
    if (!v) throw new Error('browser did not start');
  }
  ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('cdp connect failed')); });
  ws.onmessage = e => onMsg(e.data);
  ws.onclose = onClose;
}
const bsend = async (m, p) => { await connect(); return raw(m, p); };            // browser-level
const send = async (m, p) => { // current tab; re-attach once if the user dismissed the debugger bar
  await ready();
  const t = cur();
  try { return await raw(m, p, t.sid); }
  catch (e) { if (!/not attached/i.test(e.message)) throw e; injId.delete(t.sid); await enable(t); await overlayOn(t); return raw(m, p, t.sid); }
};
// overlay: fire-and-forget updates, pipelined with the input events on the same socket (so they stay in order)
const ov = (o, t = cur()) => CURSOR && t ? raw('Runtime.evaluate', { expression: `window.__pl&&__pl(${JSON.stringify(o)})` }, t.sid).catch(() => {}) : 0;
const ovOff = () => Promise.all([...tabs.values()].map(t => ov({ s: 'off' }, t)));
const injId = new Map(); // sid -> new-document script id, so `cursor off` can stop it coming back after a reload
const inject = async sid => { injId.set(sid, (await raw('Page.addScriptToEvaluateOnNewDocument', { source: overlay() }, sid)).identifier); await raw('Runtime.evaluate', { expression: overlay() }, sid); };
const overlayOn = async t => { if (CURSOR && !injId.has(t.sid)) await inject(t.sid).catch(() => {}); };
const uninject = async () => { await Promise.all([...injId].map(([s, identifier]) => raw('Page.removeScriptToEvaluateOnNewDocument', { identifier }, s).catch(() => {}))); injId.clear(); };
const bare = async f => { await ov({ s: 'hide' }); try { return await f(); } finally { ov({ s: 'show' }); } }; // the agent's own px/shot never see the overlay
function sample(x, y, force) { // white overlay, black on a light page: read two pixels beside the pointer (outside its ring and label) once it has rested 250 ms, so moves cost nothing
  const t = cur();
  if (!t) return;
  clearTimeout(t.sampT);
  t.sampT = setTimeout(() => als.run({ tab: t, pinned: true }, async () => {
    if (!cur() || halted) return; // px would attach a tab again after `close` or STOP
    if (CFG.theme && CFG.theme !== 'auto') return ov({ th: CFG.theme === 'white' ? 'w' : 'k' });
    if (!CURSOR || (!force && Math.hypot(x - t.sampP[0], y - t.sampP[1]) < 24)) return;
    t.sampP = [x, y];
    try {
      const c = (await px(Math.max(2, x - 28), Math.max(2, y - 28), x, Math.max(2, y - 36))).split(' ').map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
      const L = c.reduce((s, [r, g, b]) => s + .299 * r + .587 * g + .114 * b, 0) / c.length;
      t.light = t.light ? L > 130 : L > 170; // hysteresis so mid-greys do not flicker
      ov({ th: t.light ? 'k' : 'w' });
    } catch {}
  }), 250);
}
const once = (m, ms) => new Promise(res => { const t = setTimeout(res, ms); waiters.push({ m, sid: cur().sid, res: () => { clearTimeout(t); res(); } }); });
const pages = async () => (await bsend('Target.getTargets')).targetInfos.filter(t => t.type === 'page');
const liveOff = async () => { if (ws && ws === ext) await Promise.all([...tabs.values()].map(t => raw('Parachute.live', {}, t.sid).catch(() => {}))); };
async function enable(t) {
  t.sid = (await bsend('Target.attachToTarget', { targetId: t.id, flatten: true })).sessionId;
  await raw('Page.enable', {}, t.sid); forget(t.sid);
  await raw('Target.setAutoAttach', AUTO, t.sid).catch(() => {});
  await raw('Emulation.setFocusEmulationEnabled', { enabled: true }, t.sid).catch(() => {}); // a tab behind another keeps rendering and taking input
}
const attaching = new Map();
async function attach(id, front) { // front: show it to the user (`tab`, `new`); working on a tab does not need that
  halt();
  if (!tabs.has(id)) {
    if (!attaching.has(id)) attaching.set(id, (async () => { const t = newTab(id); await enable(t); tabs.set(id, t); })().finally(() => attaching.delete(id)));
    await attaching.get(id);
  }
  const t = tabs.get(id), changed = cur() !== t;
  await overlayOn(t);
  pick(t);
  if (front && changed) await raw('Page.bringToFront', {}, t.sid);
  if (changed && CURSOR) sample(t.pos[0] || 40, t.pos[1] || 40, true);
}
const blank = async () => (await bsend('Target.createTarget', { url: 'about:blank' })).targetId;
const init = () => als.run({ tab: null, main: true }, async () => {
  await connect();
  if (alive(main)) return;
  // let go earlier and since closed by the user: not to be opened again
  const was = lost || (parked && { ...parked, closed: true }), p = await pages(), back = parked && p.find(t => t.targetId === parked.id), pos = parked?.pos;
  lost = parked = null;
  if (back) { await attach(back.targetId); cur().url = back.url; cur().pos = pos; return sleep(300); } // the debugging bar coming back resizes the page
  if (was && !was.closed && /^https?:/.test(was.url)) { // the browser or extension restarted: back to the page the agent was on
    const same = p.filter(t => t.url === was.url), t = same.find(t => t.targetId === was.id) || (same.length === 1 && same[0]);
    if (t) { await attach(t.targetId, true); cur().url = was.url; }
    else { await attach(await blank(), true); await C.go([], was.url); }
    return note(`reconnected: back on ${was.url}${t ? '' : ' (opened again, so anything typed or scrolled there is gone)'}`);
  }
  const first = OWN && p[0]; // extension mode never hijacks one of your tabs: no tab picked => open a new blank one
  await attach(first ? first.targetId : await blank(), true);
  if (was) note(`your tab ${was.url || was.id} is gone: now on ${first ? 'another tab' : 'a new blank tab'}`);
});
const ready = async () => {
  if (cur() && ws?.readyState === 1) return;
  halt();
  if (als.getStore()?.pinned) throw new Error('the tab this ran on is gone');
  if (!alive(main)) await (rdy ??= init().finally(() => rdy = null));
  pick(main);
};

async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, replMode: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] || r.exceptionDetails.text);
  return r.result.value;
}

// ---------- input ----------
async function frameAt(x, y) { // the innermost cross-origin iframe under the point, and its offset in the page
  let s = cur().sid, ox = 0, oy = 0;
  for (let depth = 0; depth < 5; depth++) {
    const under = [...kids].filter(([, k]) => k.parent === s);
    if (!under.length) break;
    const { backendNodeId: at } = await raw('DOM.getNodeForLocation', { x: Math.round(x - ox), y: Math.round(y - oy) }, s); // respects whatever covers the iframe
    let hit;
    for (const [id, k] of under) if ((await raw('DOM.getFrameOwner', { frameId: k.frameId }, s).catch(() => ({}))).backendNodeId === at) { hit = id; break; }
    if (!hit) break;
    const [x0, y0] = (await raw('DOM.getBoxModel', { backendNodeId: at }, s)).model.content;
    s = hit; ox += x0; oy += y0;
  }
  return { s, ox, oy };
}
// shortcut: each mouse event is routed by its own position, so a drag that leaves an iframe loses its tail; pin the frame on mousePressed if a game needs that.
async function input(method, p) {
  await ready();
  if (!kids.size) return send(method, p);
  const t = cur(), tab = t.sid, mouse = method === 'Input.dispatchMouseEvent';
  // routed one after another so events leave in order without waiting for each to be handled; routing gives up after 1 s
  const f = await (t.routed = t.routed.catch(() => {}).then(() => mouse ? Promise.race([frameAt(p.x, p.y).catch(() => null), sleep(1000).then(() => null)]) : null));
  if (f) { if (p.type === 'mousePressed') focus.set(tab, f.s); return raw(method, { ...p, x: p.x - f.ox, y: p.y - f.oy }, f.s); }
  return raw(method, p, mouse ? tab : focus.get(tab) || tab);
}
const MOD = { Alt: 1, Control: 2, Meta: 4, Shift: 8 }, BTN = { left: 1, right: 2, middle: 4 };
const mods = () => [...cur().held.values()].reduce((m, d) => m | (MOD[d.key] || 0), 0);
const NAMED = { space: [' ', 'Space', 32, ' '], enter: ['Enter', 'Enter', 13, '\r'], esc: ['Escape', 'Escape', 27], tab: ['Tab', 'Tab', 9], backspace: ['Backspace', 'Backspace', 8],
  delete: ['Delete', 'Delete', 46], left: ['ArrowLeft', 'ArrowLeft', 37], up: ['ArrowUp', 'ArrowUp', 38], right: ['ArrowRight', 'ArrowRight', 39], down: ['ArrowDown', 'ArrowDown', 40],
  shift: ['Shift', 'ShiftLeft', 16], ctrl: ['Control', 'ControlLeft', 17], alt: ['Alt', 'AltLeft', 18], cmd: ['Meta', 'MetaLeft', 91], meta: ['Meta', 'MetaLeft', 91] };
function K(n) { // shortcut: punctuation is sent with no vk code (its char code would be another key: ' = right arrow, . = delete)
  const l = n.toLowerCase(); let a = NAMED[l];
  if (!a && n.length === 1) a = [n, /[a-z]/i.test(n) ? 'Key' + n.toUpperCase() : /\d/.test(n) ? 'Digit' + n : '', /[a-z0-9]/i.test(n) ? n.toUpperCase().charCodeAt(0) : 0, n];
  if (!a && /^f\d\d?$/.test(l)) a = [l.toUpperCase(), l.toUpperCase(), 111 + +l.slice(1)];
  if (!a) throw new Error('unknown key ' + n);
  return { key: a[0], code: a[1], windowsVirtualKeyCode: a[2], text: a[3] };
}
const kev = (down, d) => input('Input.dispatchKeyEvent', { ...d, type: down ? (d.text ? 'keyDown' : 'rawKeyDown') : 'keyUp', text: down ? d.text : undefined, modifiers: mods() });
const kdown = n => { const d = K(n); cur().held.set(n.toLowerCase(), d); return kev(true, d); };
const kup = n => { const { held } = cur(), d = held.get(n.toLowerCase()) || K(n); held.delete(n.toLowerCase()); return kev(false, d); };
const OVS = { mousePressed: 'down', mouseReleased: 'up', mouseWheel: 'wheel' };
const mev = (type, x, y, o = {}) => (ov({ s: OVS[type] || (cur().heldBtn.size ? 'drag' : 'move'), x: +x, y: +y }), CURSOR && sample(+x, +y), input('Input.dispatchMouseEvent', { type, x: +x, y: +y, modifiers: mods(), buttons: [...cur().heldBtn].reduce((s, b) => s | BTN[b], 0), ...o }));
const mdown = (b = 'left', n = 1) => { cur().heldBtn.add(b); return mev('mousePressed', ...cur().pos, { button: b, clickCount: +n }); };
const mup = (b = 'left', n = 1) => { cur().heldBtn.delete(b); return mev('mouseReleased', ...cur().pos, { button: b, clickCount: +n }); };
const release = () => Promise.all([...tabs.values()].filter(t => t.held.size || t.heldBtn.size).map(t => als.run({ tab: t, pinned: true }, async () => {
  try { await Promise.all([...[...t.held.keys()].map(kup), ...[...t.heldBtn].map(b => mup(b))]); } catch {}
  t.held.clear(); t.heldBtn.clear();
})));

// ---------- pixels ----------
// Never give captureScreenshot a `clip`: to take it Chrome shrinks the page you see to that rectangle (a blank window with a
// corner of the page in it, and it can stick). So grab the whole view and cut and scale it here.
const unpng = (b64, rows) => { // 8-bit RGB/RGBA PNG -> raw pixels; `rows` = stop after that many
  const b = Buffer.from(b64, 'base64'), z = []; let o = 8, w, h, n = 3;
  while (o < b.length) { const len = b.readUInt32BE(o), type = b.toString('latin1', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + len); if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); n = d[9] === 6 ? 4 : 3; } else if (type === 'IDAT') z.push(d); o += 12 + len; }
  const r = zlib.inflateSync(Buffer.concat(z)), line = w * n, H = Math.min(h, rows ?? h), px = Buffer.allocUnsafe(line * H);
  for (let y = 0; y < H; y++) {
    const f = r[y * (line + 1)], from = y * (line + 1) + 1, to = y * line;
    if (!f) { r.copy(px, to, from, from + line); continue; }
    for (let i = 0; i < line; i++) {
      const left = i < n ? 0 : px[to + i - n], up = y ? px[to + i - line] : 0;
      let p = f === 1 ? left : f === 2 ? up : (left + up) >> 1;
      if (f === 4) { const ul = y && i >= n ? px[to + i - line - n] : 0, a = Math.abs(up - ul), c = Math.abs(left - ul), d = Math.abs(left + up - 2 * ul); p = a <= c && a <= d ? left : c <= d ? up : ul; }
      px[to + i] = r[from + i] + p;
    }
  }
  return { w, h: H, n, px };
};
const chunk = (type, d) => { const head = Buffer.alloc(8), crc = Buffer.alloc(4); head.writeUInt32BE(d.length); head.write(type, 4, 'latin1'); crc.writeUInt32BE(zlib.crc32(d, zlib.crc32(Buffer.from(type)))); return Buffer.concat([head, d, crc]); };
const cut = (img, [x, y, w, h], s) => { // rectangle of `img` (its pixels) scaled by s, as an RGB PNG; shrinking averages so text stays readable
  x = Math.min(img.w - 1, Math.max(0, Math.round(x))); y = Math.min(img.h - 1, Math.max(0, Math.round(y)));
  w = Math.min(img.w - x, Math.round(w)); h = Math.min(img.h - y, Math.round(h));
  const W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(h * s)), out = Buffer.alloc((W * 3 + 1) * H); // each row starts with filter byte 0
  const edges = (len, size) => Array.from({ length: len + 1 }, (_, i) => Math.floor(i * size / len)), xs = edges(W, w), ys = edges(H, h);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x1 = Math.max(xs[i] + 1, xs[i + 1]), y1 = Math.max(ys[j] + 1, ys[j + 1]); let r = 0, g = 0, b = 0;
    for (let v = ys[j]; v < y1; v++) for (let u = xs[i]; u < x1; u++) { const k = ((y + v) * img.w + x + u) * img.n; r += img.px[k]; g += img.px[k + 1]; b += img.px[k + 2]; }
    const area = (x1 - xs[i]) * (y1 - ys[j]), o = j * (W * 3 + 1) + 1 + i * 3;
    out[o] = r / area; out[o + 1] = g / area; out[o + 2] = b / area;
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  return { data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(out, { level: 1 })), chunk('IEND', Buffer.alloc(0))]).toString('base64'), size: `${W}x${H}` };
};
const view = async () => { // width/height = picture pixels, k = per css px, boxes = what the cursor overlay covers (fetched alongside: one wait, not two)
  await ready();
  const [m, o] = await Promise.all([send('Page.getLayoutMetrics'), CURSOR ? raw('Runtime.evaluate', { expression: 'window.__pl&&__pl({s:"boxes"})', returnByValue: true }, cur().sid).catch(() => null) : null]);
  const v = m.cssVisualViewport, { clientWidth: width, clientHeight: height } = m.visualViewport;
  return { v, width, height, k: width / v.clientWidth, at: cur()?.sid, boxes: CURSOR ? o?.result.value : [] };
};
// the extension cuts its pictures itself (native code, little to transfer: see ext/bg.js); own mode cuts them here
const picture = async (at, o) => { // `at`: stay on this tab, never open another if it closes meanwhile
  if (ws === ext) return raw('Parachute.picture', o, at);
  const png = (await raw('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true }, at)).data;
  if (!o.points) return cut(unpng(png), o.rect, o.scale);
  const img = unpng(png, Math.max(...o.points.map(p => p[1])) + 1);
  return { px: o.points.map(([x, y]) => { const i = (Math.min(y, img.h - 1) * img.w + Math.min(x, img.w - 1)) * img.n; return '#' + img.px.toString('hex', i, i + 3); }) };
};
// one capture at a time per tab, so one command's hide/show of the overlay cannot leak into another's picture
const locked = f => { const t = cur(), p = t.capQ.then(f); t.capQ = p.catch(() => {}); return p; };
const toPicture = (points, k) => points.map(([x, y]) => [Math.round(x * k), Math.round(y * k)]);
async function px(...a) { // exact colours: always a fresh capture
  const { k, at, width, height } = await view(), points = [];
  for (let i = 0; i + 1 < a.length; i += 2) points.push([+a[i], +a[i + 1]]);
  return (await locked(() => picture(at, { points: toPicture(points, k), width, height }))).px.join(' ');
}
// a live frame has the cursor overlay painted in, so a read under it needs a capture with it hidden
const covered = (boxes, rects) => !boxes || rects.some(([x, y, w, h]) => boxes.some(([X, Y, W, H]) => x < X + W && x + w > X && y < Y + H && y + h > Y));
const liveOn = () => LIVE && ws === ext; // own mode has no live frames
async function look({ at, boxes }, rects, o) { // for script reads (near, still, read): the live frame when it is current and uncovered, else a capture without the cursor
  const hide = covered(boxes, rects), job = () => picture(at, { ...o, stream: liveOn(), after: liveOn() && !hide ? cur().actedT + 150 : 0 });
  return locked(() => hide ? bare(job) : job());
}
async function shot(s = .4, x = 0, y = 0, w, h) { // with the live frame on, the agent's cursor may be in the picture
  const { v, k, at, width, height } = await view();
  const o = { rect: [+x * k, +y * k, (+w || v.clientWidth) * k, (+h || v.clientHeight) * k], scale: +s, width, height, stream: liveOn(), after: liveOn() ? cur().actedT + 150 : 0 };
  const r = await locked(() => o.stream ? picture(at, o) : bare(() => picture(at, o)));
  return { img: r.data, size: r.size, vp: `${Math.round(v.clientWidth)}x${Math.round(v.clientHeight)}`, live: r.live };
}

// ---------- reading the screen ----------
let reader = null; const reads = []; // one long-lived OCR process (ocr.ps1 on Windows, ocr.jxa on macOS), answering in order
function ocr(png) {
  if (!reader) {
    reader = spawn(...(MAC ? ['osascript', ['-l', 'JavaScript', path.join(DIR, 'ocr.jxa')]] : ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', fs.readFileSync(path.join(DIR, 'ocr.ps1'), 'utf8')]]), { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    readline.createInterface({ input: reader.stdout }).on('line', line => { const r = reads.shift(); if (!r) return; try { const m = JSON.parse(line); m.e ? r.rej(new Error('ocr: ' + m.e)) : r.res(m.t); } catch (e) { r.rej(e); } });
    const gone = () => { reader = null; for (const r of reads.splice(0)) r.rej(new Error('ocr stopped (needs Windows 10 or later with an OCR language, or macOS 10.15 or later)')); };
    reader.on('exit', gone).on('error', gone);
  }
  return new Promise((res, rej) => {
    const t = setTimeout(() => reader?.kill(), 15000);
    reads.push({ res: v => (clearTimeout(t), res(v)), rej: e => (clearTimeout(t), rej(e)) });
    reader.stdin.write(png + '\n');
  });
}
async function readText(x = 0, y = 0, w, h) { // text in a box (css px), no box = the whole view
  const seen = await view(), { v, k, width, height } = seen;
  w = +w || v.clientWidth; h = +h || v.clientHeight;
  const up = Math.min(2, 2500 / Math.max(w, h)); // 2x css px: small game text reads worse both smaller and larger (at most ~2600 px a side)
  return ocr((await look(seen, [[+x, +y, w, h]], { rect: [x * k, y * k, w * k, h * k], scale: up / k, width, height, png: true })).data);
}
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const differs = (a, b, by) => rgb(a).some((v, i) => Math.abs(v - rgb(b)[i]) > by);
async function near(...a) { // near(x, y, '#rrggbb', x2, y2, '#...'): every point looks that colour (live frames are JPEG, so within 16)
  const points = [], want = [];
  for (let i = 0; i + 2 < a.length; i += 3) { points.push([+a[i], +a[i + 1]]); want.push(a[i + 2]); }
  if (!points.length) throw new Error("near(x, y, '#rrggbb')");
  const seen = await view(), { k, width, height } = seen, got = (await look(seen, points.map(p => [...p, 1, 1]), { points: toPicture(points, k), width, height })).px;
  return got.every((c, i) => !differs(c, want[i], 16));
}
const stills = new Map(); // box -> { px, since, at }
async function still(ms, x = 0, y = 0, w, h) { // true once the box has looked the same for ms (sampled on a 16x10 grid)
  const seen = await view(), { v, k, width, height } = seen, points = [];
  w = +w || v.clientWidth; h = +h || v.clientHeight;
  for (let j = 0; j < 10; j++) for (let i = 0; i < 16; i++) points.push([+x + (i + .5) * w / 16, +y + (j + .5) * h / 10]);
  const got = (await look(seen, points.map(p => [...p, 1, 1]), { points: toPicture(points, k), width, height })).px, key = [cur().id, ms, x, y, w, h].join(), now = Date.now();
  let s = stills.get(key);
  if (!s || now - s.at > 2000 || got.some((c, i) => differs(c, s.px[i], 24))) s = { px: got, since: now };
  s.at = now; stills.set(key, s);
  return now - s.since >= ms;
}
const num = s => { // "93.5M", "1,234", "7,49 M" -> number (NaN when there is none)
  const m = String(s).replace(/\s/g, '').replace(/,(?=\d{3}(?!\d))/g, '').replace(/,/g, '.').match(/-?\d+(?:\.\d+)?([KMBT])?/i);
  return m ? parseFloat(m[0]) * ({ K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[1]?.toUpperCase()] || 1) : NaN;
};

// ---------- triggers: `on NAME EXPR :: cmds` runs cmds by itself whenever EXPR turns true ----------
const TR = new Map(), ticking = new Set();
// a trigger acts only between its tab's scripts and during their `waitfor`; scripts do not block each other. busy rises before `acting` is looked at, so no new action slips in between
const enter = async t => { if (!t) return () => {}; t.busy++; while (t.acting) await t.acting; return () => t.busy--; };
const nap = async (ctx, ms) => { const h = ctx.hold; h?.free(); await sleep(ms); if (h) h.free = await enter(h.tab); };
const showTrigger = t => `on ${t.name} pri=${t.pri} fired=${t.n} @${sid(t.tab.id)}${t.err ? ' !' + t.err : ''} :: ${t.cond} :: ${t.body}`;
function watch(r) {
  const m = r.match(/^(\S+)((?:\s+(?:pri|every|cooldown)=\d+)*)\s+([^]+?)\s*::\s*([^]+)$/);
  if (!m) throw new Error('on NAME [pri=0] [every=200] [cooldown=1000] EXPR :: cmd; cmd');
  const o = Object.fromEntries([...m[2].matchAll(/(\w+)=(\d+)/g)].map(x => [x[1], +x[2]]));
  TR.set(m[1], { name: m[1], cond: m[3], body: m[4], pri: o.pri ?? 0, every: o.every ?? 200, cooldown: o.cooldown ?? 1000, tab: cur(), n: 0, next: 0, err: '' });
  tick();
  return 'on ' + m[1];
}
const tick = () => { for (const t of new Set([...TR.values()].map(r => r.tab))) if (!ticking.has(t)) serve(t); };
async function serve(tab) { // one per tab with triggers, so tabs do not wait for each other
  ticking.add(tab);
  while (!halted && alive(tab)) {
    const mine = [...TR.values()].filter(r => r.tab === tab).sort((a, b) => b.pri - a.pri);
    if (!mine.length) break;
    let ran = false;
    for (const t of mine) {
      if (tab.busy || Date.now() < t.next) continue;
      let done; tab.acting = new Promise(r => done = r); const start = Date.now();
      try {
        t.next = start + t.every;
        if (halted || TR.get(t.name) !== t) continue;
        await als.run({ tab, pinned: true }, async () => {
          if (!(await expr(t.cond, {}))) return;
          await play(t.body, { bg: true });
          t.n++; t.err = ''; t.next = Date.now() + t.cooldown; ran = true;
        });
      } catch (e) { t.err = e.message.slice(0, 150); t.next = Date.now() + 2000; }
      finally { tab.acting = null; done(); }
      if (ran) break; // after an action start again from the highest priority
    }
    if (!ran) await sleep(50);
  }
  ticking.delete(tab);
}

// ---------- why it stopped ----------
const KINDS = [ // [code, pattern in the message, what to do]; the first match wins
  ['stopped-by-user', /halted:/, 'the user pressed STOP: ask them before running "resume"'],
  ['tab-closed', /no tab with|no target with|target closed|ran on is gone|no such tab/i, 'run "tabs" then "tab ID", or "new URL"'],
  ['debugger-detached', /not attached|detached while|session with given id/i, 'the debugging bar was cancelled or DevTools opened: run the script again to re-attach'],
  ['dialog-open', /shows a dialog/, 'run "dialog accept" or "dialog dismiss"'],
  ['waitfor-timeout', /waitfor: timed out/, 'it never became true: check the expression with "js", or give it longer: waitfor 30000 EXPR'],
  ['browser-timeout', /timed out after \d+s/, 'the tab is frozen or hidden: bring it forward with "tab ID", or "go" to the page again'],
  ['not-connected', /not running|not connected|browser closed|did not start/i, 'run "doctor"'],
  ['cross-origin-iframe', /cross-origin/i, 'js/waitfor see the top page only: use shot, px, read and click'],
  ['page-load', /net::ERR_/, 'the page did not load: check the address and the network'],
  ['bad-command', /unknown command|unknown key|no such (script|loop|pack)|needs an argument/, 'see the command list in the tool description'],
  ['page-code', /Error\b/, 'the code threw in the page: try the expression alone with "js"'],
];
function explain(msg, session) {
  const [code, , hint] = KINDS.find(k => k[1].test(msg)) || ['error', 0, 'run "why" to see what led up to it'];
  const framed = /^(page-code|waitfor-timeout)$/.test(code) && [...kids.keys()].some(k => rootOf(k) === session);
  return `[${code}] ${hint}` + (framed ? '\n[cross-origin-iframe] this page holds a frame from another site that js/waitfor cannot see into: use shot, px, read and click' : '');
}
const timeline = trace => trace.map(s => `+${s.at}ms ${s.err ? 'FAIL' : 'ok'} ${s.line} (${s.ms}ms)`).join('\n');
let failure = null; // the last script that failed, for `why`

// ---------- commands ----------
const url = u => /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : (/^(localhost|127\.)/.test(u) ? 'http://' : 'https://') + u;
const expr = (code, ctx) => new AsyncFn('js', 'px', 'S', 'n', 'read', 'near', 'still', 'num', 'fired', 'return (' + code + ')')(ev, px, S, ctx?.loop?.n ?? 0, readText, near, still, num, name => TR.get(name)?.n ?? 0);
const S = {}, L = new Map(), DATA = []; let last = '';
const PACKS = path.join(DIR, 'packs');
const sid = id => /^\d+$/.test(id) ? id : id.slice(0, 4); // extension tab ids are numeric and share prefixes: show them whole
const find = (p, id) => { // numeric tab ids must match whole; a hex id may be shortened as long as it names one tab
  id = String(id).toLowerCase();
  const exact = p.find(t => t.targetId.toLowerCase() === id);
  if (exact) return exact;
  const m = p.filter(t => !/^\d+$/.test(t.targetId) && t.targetId.toLowerCase().startsWith(id));
  if (m.length > 1) throw new Error('several tabs start with ' + id);
  return m[0];
};

// `tab` also takes `viewing` (the tab the user is looking at) or words from a title or URL, for tabs they opened themselves
const seek = (p, words) => {
  const w = words.toLowerCase(), m = !w || /^\d+$/.test(w) ? [] : p.filter(t => w === 'viewing' ? t.viewing : `${t.title} ${t.url}`.toLowerCase().includes(w));
  if (m.length > 1) throw new Error(`several tabs match "${words}": ` + m.map(t => sid(t.targetId)).join(' '));
  return m[0];
};

// loop = saved script that repeats; def = same, saved but not started (a premade tool: `run NAME`).
function define(r, go) {
  const m = r.match(/^(\S+)((?:\s+\w+=\S+)*)\s*(?::\s*([^]*))?$/);
  if (!m) throw new Error('loop|def NAME [every=ms] [max=N] : cmd; cmd');
  const o = Object.fromEntries([...m[2].matchAll(/(\w+)=(\S+)/g)].map(x => [x[1], +x[2]])), body = m[3] || last;
  if (!body) throw new Error('empty: give ": cmds" or run a script first');
  if (L.get(m[1])) L.get(m[1]).on = false;
  const l = { name: m[1], body, every: o.every ?? 50, max: o.max ?? 0, n: 0, on: false, err: '', last: '' };
  L.set(l.name, l); saveLoops(); if (go) spin(l);
  return go ? `loop ${l.name} on` : `def ${l.name} saved`;
}

const C = {
  tabs: async () => (await pages()).map(t => `${sid(t.targetId)}${t.targetId === (cur() || parked)?.id ? '*' : ' '} ${t.title.slice(0, 60)} | ${t.url.slice(0, 120)}${t.attached ?? tabs.has(t.targetId) ? ' [debugger]' : ''}${t.group ? ` [${t.group}]` : ''}${t.viewing ? ' [viewing]' : ''}`).join('\n'),
  tab: async (a, r) => { const p = await pages(), t = find(p, a[0]) || seek(p, r); if (!t) throw new Error('no such tab'); await attach(t.targetId, true); cur().url = t.url; },
  new: async (a, rawArg) => { const { targetId } = await bsend('Target.createTarget', { url: 'about:blank' }); await attach(targetId, true); return sid(targetId) + ' ' + (rawArg ? await C.go(a, rawArg) : ''); },
  close: async a => { const p = await pages(), t = a[0] ? find(p, a[0]) : p.find(t => t.targetId === cur()?.id); if (!t) throw new Error('no such tab'); drop(t.targetId); if (main?.id === t.targetId) lost = null; await bsend('Target.closeTarget', { targetId: t.targetId }); },
  go: async (a, r) => {
    await ready(); const w = once('Page.loadEventFired', 10000), nav = await send('Page.navigate', { url: url(r) });
    if (nav.errorText) throw new Error(nav.errorText);
    if (nav.loaderId) await w; // a #hash or history change stays in the same document: no load event follows
    return ev('document.title');
  },
  js: (a, r) => ev(r),
  px: a => bare(() => px(...a)),
  cursor: async ([a, v]) => { // on|off, or a look setting: size N | label full|short|off | border on|off | theme auto|white|black
    const set = { size: () => +v > 0 ? Math.min(3, +v) : 1, label: () => ['short', 'off'].includes(v) ? v : 'full', border: () => v !== 'off', theme: () => ['white', 'black'].includes(v) ? v : 'auto' }[a];
    if (set) {
      CFG[a] = set(); fs.writeFileSync(SET, JSON.stringify(CFG));
      await uninject(); for (const t of tabs.values()) await overlayOn(t); // the new-document script carries the settings: register it again
      if (a === 'theme') sample(cur()?.pos[0] || 40, cur()?.pos[1] || 40, true);
      return JSON.stringify(CFG);
    }
    const on = a !== 'off';
    if (!on) { await ovOff(); await uninject(); }
    CURSOR = on;
    if (on) for (const t of tabs.values()) { await overlayOn(t); await ov({ k: 'cursor', c: 'idle', s: '', x: t.pos[0], y: t.pos[1] }, t); }
    return 'cursor ' + (on ? 'on' : 'off');
  },
  shot: async a => { const r = await shot(a[0], a[1], a[2], a[3], a[4]); return { imgs: [r.img], text: `shot ${r.vp} img ${r.size}` }; }, // css = img * vp/img (DPR-proof)
  stream: async a => { LIVE = a[0] !== 'off'; if (!LIVE) await liveOff(); return 'stream ' + (LIVE ? 'on' : 'off'); }, // the live frame behind shot, near, still and read (on by default)
  read: a => readText(...a),
  on: async (a, r) => { if (!r) return [...TR.values()].map(showTrigger).join('\n') || 'none'; await ready(); return watch(r); },
  off: a => { a[0] ? TR.delete(a[0]) : TR.clear(); return 'off'; },
  waitfor: async (a, r, ctx) => { // waitfor [MS] EXPR: sleeps until EXPR is truthy instead of guessing a `wait` (default limit 10 s, any length is fine)
    const m = r.match(/^(\d+)\s+([^]*)$/), ms = m ? +m[1] : 10000, code = m ? m[2] : r, t = Date.now();
    for (;;) {
      halt();
      const s = Date.now(), v = await expr(code, ctx);
      if (v) return `${Date.now() - t}ms${v === true ? '' : ' ' + fmt(v).slice(0, 200)}`;
      if (Date.now() - t > ms) throw new Error(`timed out after ${ms}ms`);
      await nap(ctx, Math.max(40, Date.now() - s));
    }
  },
  dialog: async ([a, ...t]) => {
    const dlg = dlgs.get(cur()?.sid);
    if (!dlg) return 'no dialog';
    if (a !== 'accept' && a !== 'dismiss') return `${dlg.type}: ${dlg.message}`;
    try { await raw('Page.handleJavaScriptDialog', { accept: a === 'accept', promptText: t.join(' ') }, dlg.sid); } finally { dlgs.delete(dlg.sid); }
    return a;
  },
  log: ([n, ...v]) => { // data capture: `log coins {await js('...')}`; `log` alone = latest value of each name
    if (!n) return Object.entries(Object.fromEntries(DATA.map(d => [d.n, d.v]))).map(e => e.join('=')).join(' ') || 'no data';
    const d = { t: Date.now(), n, v: v.join(' ') }; DATA.push(d); if (DATA.length > 5000) DATA.shift();
    fs.appendFileSync(CSV, (fs.existsSync(CSV) ? '' : 't,name,value\n') + [d.t, n, d.v].map(x => /[",]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : x).join(',') + '\n');
  },
  dry: async (a, r) => { // what a saved script, or `dry : cmds`, would do; sends nothing
    const inline = r.match(/^:\s*([^]*)$/), l = !inline && L.get(a[0]);
    if (!inline && !l) throw new Error('no such script (for commands write: dry : cmd; cmd)');
    return (await play(inline ? inline[1] : l.body, { loop: l || undefined, dry: true })).text;
  },
  verbose: (a, r, ctx) => { if (ctx.trace) ctx.trace.verbose = true; }, // add the timeline of this script to the reply
  why: ([name]) => { // the last failure and what led to it, or why one loop/trigger stopped
    if (name) {
      const l = L.get(name), t = TR.get(name);
      if (l) return `loop ${name}: ${l.on ? 'running' : 'stopped'}, ${l.n} runs${l.err ? ', died: ' + l.err : ''}\n:: ${l.body}`;
      if (t) return `trigger ${name}: fired ${t.n} times${t.err ? ', last error: ' + t.err : ''}\n:: ${t.cond} :: ${t.body}`;
      throw new Error('no such loop');
    }
    const out = [];
    if (failure) out.push(`last failure, ${Math.round((Date.now() - failure.at) / 1000)}s ago:`, failure.error, `script: ${failure.script}`, ...(failure.trace.length ? ['what ran:', timeline(failure.trace)] : []), ...(failure.url ? [`page: ${failure.url}`] : []));
    for (const l of L.values()) if (l.err) out.push(`loop ${l.name} died after ${l.n} runs: ${l.err}`);
    for (const t of TR.values()) if (t.err) out.push(`trigger ${t.name}: ${t.err}`);
    if (halted) out.push(HALTED);
    return out.length ? out.concat('to check a fix without sending anything: dry : cmd; cmd').join('\n') : 'nothing has failed';
  },
  panic: async () => { // STOP: loops off, inputs released, overlay gone, debugger detached; nothing runs again until `resume`
    halted = true; for (const l of L.values()) l.on = false; TR.clear();
    await detachAll(); lost = parked = null;
    return 'STOPPED';
  },
  reload: async () => { await connect(); if (ws !== ext) return 'no extension to reload'; await raw('Parachute.reload'); return 'extension reloading'; }, // after an update
  resume: () => { halted = false; return 'resumed'; },
  launch: async a => {
    if (OWN) return 'PARACHUTE_OWN=1: the browser starts by itself';
    if (ext) return 'extension already connected';
    if (!EDGE) throw new Error('launch is Edge only (Chrome ignores extensions given on the command line): run "setup chrome"');
    if (running(APPS.edge)) for (let i = 0; i < 175 && !ext; i++) await sleep(200); // an installed extension takes up to 30 s to find a fresh daemon
    if (ext) return 'extension already connected';
    if (running(APPS.edge)) throw new Error('Edge is already running, so it would ignore the extension. Close every Edge window, turn off Edge Settings > System and performance > "Startup boost" and "Continue running background extensions and apps", then launch again. Or run "setup" to install the extension permanently.');
    spawn(EDGE, [...EDGE_ARGS, ...(a[0] ? [url(a[0])] : [])], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 100 && !ext; i++) await sleep(200);
    if (!ext) throw new Error('Edge started but the extension did not connect within 20s: run "setup"');
    return 'Edge started, extension connected';
  },
  setup: async ([want]) => { // the permanent install needs the user's own clicks: browsers do not let a program load an extension into a running profile
    const app = pickApp(want);
    spawnSync(MAC ? 'pbcopy' : 'clip', [], { input: EXT_DIR, windowsHide: true });
    // edge:// and chrome:// addresses given on the command line are ignored: only the connected extension can open that page
    const here = ext && APPS[extApp] === app;
    if (here) await bsend('Target.createTarget', { url: app.page + '/' });
    else startApp(app);
    return `${here ? 'The extensions page is open.' : `${app.name} is open: type ${app.page} in the address bar.`}
  a) Turn on "Developer mode".
  b) Click "Load unpacked".
  c) ${MAC ? 'In the folder window press Cmd+Shift+G, paste' : 'Paste'} (the folder path is on your clipboard: ${EXT_DIR}) and press "${MAC ? 'Select' : 'Select Folder'}".
It stays installed. Only a person can do these clicks.
While the agent works, a "started debugging this browser" bar appears: that is expected.`;
  },
  doctor: async ([now]) => { // every check, and for each one that fails the single thing to do; `doctor now` does not wait
    const out = [], check = (ok, name, fix) => out.push(ok ? `ok   ${name}` : `FIX  ${name}: ${fix}`);
    check(+process.versions.node.split('.')[0] >= 22, 'Node ' + process.versions.node, 'install Node 22 or newer from nodejs.org');
    check(BROWSERS.some(p => p && fs.existsSync(p)), 'Edge or Chrome installed', 'install one, or set PARACHUTE_BROWSER to its .exe');
    if (!OWN) {
      if (!ext && !now && browserUp()) for (let i = 0; i < 160 && !ext; i++) await sleep(200); // a sleeping extension takes up to 30 s to reconnect
      check(!!ext, 'extension connected' + (ext ? ` (${APPS[extApp].name})` : ''), browserUp() ? `ask the user to run: node "${ME}" setup` : 'open Edge or Chrome');
    }
    const who = registered();
    check(who.length, who.length ? 'registered in ' + who.join(', ') : 'registered with an agent', `run: node "${ME}" setup. ${MANUAL}`);
    return out.join('\n');
  },
  selftest: async () => {
    const out = [], t = async (n, f) => { try { out.push(`ok    ${n}: ${await f()}`); } catch (e) { out.push(`FAIL  ${n}: ${e.message}`); } };
    await t('browser connected', async () => { await ready(); return OWN ? 'own browser' : 'extension'; });
    await t('page script runs', () => ev('1+1'));
    await t('screenshot', async () => (await shot(.2)).size);
    await t('tab visible', async () => { const v = await ev('document.visibilityState'); if (v !== 'visible') throw new Error(v + ': a hidden tab freezes games, keep it in front'); return v; });
    return out.join('\n');
  },
  wait: a => { if (!(+a[0] >= 0)) throw new Error('wait MS'); return sleep(+a[0]); },
  gap: (a, r, ctx) => { ctx.gap = +a[0]; }, // pause this long between the following commands of this script
  key: async ([n, ms], r) => { const ks = n === '+' ? ['+'] : n.split('+'), ps = ks.map(kdown); await Promise.all(ps); await sleep(ms === undefined ? 30 : +ms); await Promise.all([...ks].reverse().map(kup)); },
  down: async a => { await kdown(a[0]); },
  up: async a => { await kup(a[0]); },
  click: async ([x, y, b = 'left', n = 1]) => {
    if (/^\d+$/.test(b)) [b, n] = ['left', b];
    const t = cur(), { heldBtn } = t; t.pos = [x, y]; const ps = [mev('mouseMoved', x, y)];
    for (let i = 1; i <= +n; i++) { heldBtn.add(b); ps.push(mev('mousePressed', x, y, { button: b, clickCount: i })); heldBtn.delete(b); ps.push(mev('mouseReleased', x, y, { button: b, clickCount: i })); }
    await Promise.all(ps);
  },
  move: async ([x, y]) => { cur().pos = [x, y]; await mev('mouseMoved', x, y); },
  mdown: async a => { await mdown(a[0]); },
  mup: async a => { await mup(a[0]); },
  drag: async ([x1, y1, x2, y2, steps = 8]) => { const t = cur(); t.pos = [x1, y1]; await mev('mouseMoved', x1, y1); await mdown(); for (let i = 1; i <= +steps; i++) { t.pos = [+x1 + (x2 - x1) * i / steps, +y1 + (y2 - y1) * i / steps]; await mev('mouseMoved', ...t.pos); } await sleep(60); await mev('mouseMoved', ...t.pos); await mup(); }, // rest before letting go, or games read a flick
  wheel: async ([dy, x = cur().pos[0], y = cur().pos[1]]) => { await mev('mouseWheel', x, y, { deltaX: 0, deltaY: +dy }); },
  type: async (a, r) => { // real key presses, so games that listen for keydown see the text
    const cs = [...r.replace(/\r\n?/g, '\n')];
    for (let i = 0; i < cs.length; i += 50) { // in batches: thousands of queued calls would hit the CDP timeout
      halt();
      await Promise.all(cs.slice(i, i + 50).flatMap(c => {
        if (c.length > 1) return input('Input.insertText', { text: c }); // emoji have no key
        const d = K(c === ' ' ? 'space' : c === '\n' ? 'enter' : c === '\t' ? 'tab' : c);
        return [kev(true, d), kev(false, d)];
      }));
    }
  },
  // flow control: usable in scripts and loop bodies
  when: async (a, r, ctx) => { if (!(await expr(r, ctx))) throw SKIP; },
  until: async (a, r, ctx) => { if (await expr(r, ctx)) { if (ctx.loop) ctx.loop.on = false; throw SKIP; } },
  // loops
  loop: (a, r) => define(r, true),
  def: (a, r) => define(r, false),
  loops: () => [...L.values()].map(l => `${l.name}${l.on ? '*' + (l.tab ? ' @' + sid(l.tab.id) : '') : ' '} n=${l.n} every=${l.every}${l.max ? ' max=' + l.max : ''}${l.err ? ' !' + l.err : ''}${l.last ? ' last=' + l.last : ''} :: ${l.body}`).concat([...TR.values()].map(showTrigger)).join('\n') || 'none',
  start: a => { const l = L.get(a[0]); if (!l) throw new Error('no such loop'); spin(l); return 'on'; },
  run: async (a, r, ctx) => { // run saved scripts/loops once each, in order; they inherit gap and the enclosing loop
    if ((ctx.depth || 0) > 8) throw new Error('run nested too deep');
    const o = { imgs: [], text: '' };
    for (const n of a) {
      const l = L.get(n); if (!l) throw new Error('no such script: ' + n);
      const p = await play(l.body, { loop: ctx.loop || { n: 0 }, gap: ctx.gap, bg: ctx.bg, hold: ctx.hold, trace: ctx.trace, t0: ctx.t0, depth: (ctx.depth || 0) + 1 });
      o.imgs.push(...p.imgs); o.text += (o.text && p.text ? '\n' : '') + p.text;
    }
    return o;
  },
  examples: () => fs.readFileSync(path.join(DIR, 'docs/examples.md'), 'utf8'),
  packs: () => fs.readdirSync(PACKS).filter(f => f.endsWith('.txt')).map(f => `${f.slice(0, -4)}: ${fs.readFileSync(path.join(PACKS, f), 'utf8').split(/\r?\n/)[0].slice(2)}`).join('\n'),
  use: (a, r, ctx) => { // run a ready-made script from packs/; `$ARG` in it becomes the argument (JSON, or else a string)
    const [, name, arg] = r.match(/^([\w-]+)\s*([^]*)$/) || [], file = path.join(PACKS, `${name}.txt`);
    if (!name || !fs.existsSync(file)) throw new Error('no such pack: ' + (name || r) + ' ("packs" lists them)');
    const [about, ...lines] = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    if (!arg && lines.some(l => l.includes('$ARG'))) throw new Error(name + ' needs an argument: ' + about.slice(2));
    let value; try { value = JSON.stringify(JSON.parse(arg)); } catch { value = JSON.stringify(arg); }
    return play(lines.join('\n').replaceAll('$ARG', () => value), { ...ctx, depth: (ctx.depth || 0) + 1 });
  },
  stop: async a => { for (const l of a[0] ? [L.get(a[0])] : L.values()) if (l) l.on = false; C.off(a); if (!a[0]) await release(); return 'stopped'; },
  rm: a => { const l = L.get(a[0]); if (l) l.on = false; L.delete(a[0]); saveLoops(); },
  quit: async () => { await ovOff(); if (OWN) try { await bsend('Browser.close'); } catch {} setTimeout(() => process.exit(), 100); return 'bye'; },
};

// script = commands split by newline or ';' (js/loop lines are taken whole). Any "{expr}" in args is replaced by its value.
const split = s => s.split('\n').flatMap(l => /^\s*(@\S+\s+)?((js|loop|def|on|use)\s|dry\s*:)/.test(l) ? [l.trim()] : l.split(';').map(x => x.trim())).filter(Boolean);
const interp = async (s, ctx) => { let r = s; for (const m of [...s.matchAll(/\{([^{}]*)\}/g)]) { const v = fmt(await expr(m[1], ctx)); r = r.replace(m[0], () => v); } return r; };
const SEE = { key: 'key', down: 'key', up: 'key', type: 'key', shot: 'look', px: 'look', read: 'look', wait: 'wait', waitfor: 'wait' }; // overlay state a command sets by itself (mouse commands set theirs through mev)
const INPUT = /^(key|down|up|click|move|mdown|mup|drag|wheel|type)$/;
const PAGE = /^(js|px|shot|read|key|down|up|click|move|mdown|mup|drag|wheel|type|when|until|waitfor|close|on)$/; // commands that need a tab
const CODE = /^(js|when|until|waitfor|loop|def|on|dry|use)$/; // argument is code: never {…}-interpolated, never shown in the page
const GONE = /no tab with|not attached|no target with|session with given id|target closed|detached while/i;
// `@ID cmds` sections run on their tabs at the same time (`@new`: a fresh tab each); commands before the first one run first
async function play(script, ctx = {}) {
  const lines = split(script), i = lines.findIndex(l => l.startsWith('@'));
  if (i < 0) return steps(lines, ctx);
  const head = await steps(lines.slice(0, i), ctx);
  if (head.skipped) return head;
  const blocks = new Map(); let at, fresh = 0;
  for (const line of lines.slice(i)) {
    const m = line.match(/^@([^\s:]+):?\s*([^]*)$/), cmd = m ? m[2] : line;
    if (m) at = m[1] === 'new' ? `new${++fresh}` : m[1];
    if (!blocks.has(at)) blocks.set(at, []);
    if (cmd) blocks.get(at).push(cmd);
  }
  ctx.hold?.free(); // each block holds its own tab
  const done = await Promise.allSettled([...blocks].map(([id, cmds]) => als.run({ tab: null, pinned: true }, async () => {
    const t = /^new\d+$/.test(id) ? { targetId: await blank(), url: 'about:blank' } : find(await pages(), id);
    if (!t) throw new Error('no such tab');
    await attach(t.targetId);
    cur().url = t.url;
    const hold = ctx.hold && { tab: cur(), free: await enter(cur()) };
    try { return await steps(cmds, { ...ctx, hold, at: id }); } finally { hold?.free(); }
  })));
  if (ctx.hold) ctx.hold.free = await enter(ctx.hold.tab);
  const ids = [...blocks.keys()], text = [head.text], imgs = [...head.imgs], failed = [];
  done.forEach((r, n) => {
    if (r.status === 'rejected') return failed.push(`@${ids[n]} ${r.reason.message}`);
    imgs.push(...r.value.imgs); if (r.value.text) text.push(`@${ids[n]} ${r.value.text}`);
  });
  if (failed.length) throw new Error([...failed, ...text].filter(Boolean).join('\n'));
  return { text: text.filter(Boolean).join('\n'), imgs };
}
async function steps(lines, ctx) {
  const out = [], imgs = [];
  let first = true, skipped = false;
  for (const line of lines) {
    if (ctx.gap && !first) { ov({ k: 'gap', c: 'gap ' + ctx.gap, s: 'wait', t: ctx.gap }); await sleep(ctx.gap); }
    first = false;
    const [, name, rest] = line.match(/^(\S+)\s*([^]*)$/), began = Date.now();
    const trace = err => ctx.trace?.length < 200 && name !== 'verbose' && ctx.trace.push({ at: began - ctx.t0, ms: Date.now() - began, line: (ctx.at ? `@${ctx.at} ` : '') + line.slice(0, 80), err });
    try {
      if (!Object.hasOwn(C, name)) throw new Error('unknown command');
      if (!/^(panic|resume|why)$/.test(name)) halt();
      if (ctx.bg && !cur() && PAGE.test(name)) throw new Error('the tab this loop ran on is gone'); // a background loop never opens one
      if ((INPUT.test(name) || (parked && (PAGE.test(name) || /^(loop|start)$/.test(name)))) && !ctx.dry) await ready(); // the pointer and held keys belong to a tab
      if (ctx.hold && cur() && ctx.hold.tab !== cur()) { ctx.hold.free(); ctx.hold.tab = cur(); ctx.hold.free = await enter(cur()); }
      const r0 = CODE.test(name) ? rest : await interp(rest, ctx);
      if (ctx.dry) { out.push(`${name} ${r0}`.trim() + (/^(when|until)$/.test(name) ? ' => ' + fmt(await expr(rest, ctx)) : '')); continue; }
      if (CURSOR) ov({ k: name, c: (ctx.loop ? `${ctx.loop.name} #${ctx.loop.n + 1} · ` : '') + (name === 'type' ? `type (${r0.length} chars)` : CODE.test(name) ? name : `${name} ${r0}`.trim()), s: SEE[name], t: name === 'wait' ? +r0 || 0 : undefined }); // code bodies and typed text stay out of the page
      let r = await C[name](r0.split(/\s+/).filter(Boolean), r0, ctx);
      const t = cur();
      if (t && !/^(shot|px|read|wait|waitfor|when|until|gap|log|tabs|loops|run|dry|on|off|stream|doctor|why|verbose)$/.test(name)) t.actedT = Date.now();
      if (r?.imgs) { imgs.push(...r.imgs); r = r.text; }
      if (r !== undefined && r !== '') out.push(fmt(r));
      trace();
    } catch (e) {
      if (e === SKIP) { trace(); skipped = true; break; }
      const session = cur()?.sid;
      if (GONE.test(e.message) && cur()) drop(cur().id);
      const err = new Error(`${name}: ${e.message}`);
      err.why = e.why || explain(err.message, session);
      trace(e.message);
      throw err;
    }
  }
  return { text: out.join('\n'), imgs, skipped };
}
const handle = script => als.run({ tab: alive(main), main: true }, async () => {
  let r;
  const trace = [], hold = /^\s*(panic|resume|stop|off|quit|why)\b/.test(script) ? null : { tab: cur(), free: await enter(cur()) }; // STOP never waits for a trigger's action
  try { r = await play(script, { hold, trace, t0: Date.now() }); }
  catch (e) {
    r = { text: `!${e.message}\n${e.why || explain(e.message)}`, imgs: [] };
    failure = { at: Date.now(), script: script.slice(0, 500), error: r.text.slice(1), trace, url: cur()?.url || main?.url };
  }
  finally { hold?.free(); }
  if (trace.verbose) r.text += `${r.text && '\n'}timeline:\n${timeline(trace)}`;
  if (!/^\s*(loop|loops|def|start|stop|rm|run|on|off|stream|read|dry|why|panic|resume|reload|launch|setup|doctor|selftest|dialog|cursor|tabs|quit|packs|examples)\b/.test(script) && !r.text.startsWith('!')) last = script; // what `loop NAME` repeats
  if (notes.length) r.text = [r.text, ...notes.splice(0).map(n => 'note: ' + n)].filter(Boolean).join('\n');
  return r;
});

// ---------- letting go ----------
async function detachAll() { // inputs released, overlay gone, debugger detached (which takes the browser's debugging bar with it)
  await Promise.race([Promise.all([release(), ovOff()]), sleep(600)]);
  if (ws && ws === ext) ext.send(JSON.stringify({ detach: 1 }));
  else for (const t of tabs.values()) bsend('Target.detachFromTarget', { sessionId: t.sid }).catch(() => {});
  tabs.clear(); injId.clear(); kids.clear(); focus.clear(); dlgs.clear(); main = null;
}
// the border and the debugging bar are up only while the agent is at work: IDLE ms after its last script the tabs are let go
const IDLE = +process.env.PARACHUTE_IDLE || 30000;
let scripts = 0, idle, going;
const arm = () => { clearTimeout(idle); idle = setTimeout(() => going = letGo(), IDLE); };
async function letGo() {
  if (TR.size || [...L.values()].some(l => l.on)) return arm(); // loops and triggers are still the agent at work
  if (!tabs.size) return;
  parked = alive(main) || parked;
  await detachAll();
}
const exec = async script => {
  scripts++; clearTimeout(idle);
  try { await going; return await handle(script); } finally { if (!--scripts) arm(); }
};

// ---------- loops ----------
async function spin(l) {
  if (l.on) return;
  l.on = true; l.n = 0; l.err = ''; l.tab = cur(); // a loop stays on the tab it was started on
  const store = { tab: l.tab, pinned: !!l.tab };
  const gen = l.gen = (l.gen || 0) + 1, live = () => l.on && l.gen === gen;
  try {
    while (live()) {
      const t = Date.now(), r = await als.run(store, () => play(l.body, { loop: l, bg: true }));
      if (r.text) l.last = r.text.slice(0, 100);
      if (++l.n >= l.max && l.max) break;
      await sleep(Math.max(0, l.every - (Date.now() - t)));
    }
  } catch (e) {
    if (live()) { // not one that was just stopped or removed
      l.err = `${e.message} ${(e.why || explain(e.message)).split('\n')[0]}`;
      if (!halted) note(`loop ${l.name} died after ${l.n} runs: ${l.err} ("why ${l.name}" for more, "start ${l.name}" to run it again)`);
    }
  }
  if (l.gen === gen) l.on = false;
}
const LF = path.join(DIR, 'loops.json');
const saveLoops = () => fs.writeFileSync(LF, JSON.stringify([...L.values()].map(({ name, body, every, max }) => ({ name, body, every, max })), null, 1));
if (fs.existsSync(LF)) for (const l of JSON.parse(fs.readFileSync(LF, 'utf8'))) L.set(l.name, { ...l, n: 0, on: false, err: '', last: '' });

// ---------- extension bridge: ext/ connects to ws://127.0.0.1:UI/ext and relays CDP over chrome.debugger. Only an extension Origin is accepted, so web pages cannot connect. ----------
function bridge(q, sock) {
  if (OWN || q.url !== '/ext' || !/^chrome-extension:\/\//.test(q.headers.origin || '') || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(q.headers.host || '')) return sock.destroy();
  const acc = crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
  const me = { readyState: 1, send(s) {
    const b = Buffer.from(s), n = b.length, h = Buffer.alloc(n < 126 ? 2 : n < 65536 ? 4 : 10);
    h[0] = 0x81;
    if (n < 126) h[1] = n; else if (n < 65536) { h[1] = 126; h.writeUInt16BE(n, 2); } else { h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
    sock.write(Buffer.concat([h, b]));
  } };
  onClose(); ext = ws = me;
  extApp = /Edg\//.test(q.headers['user-agent'] || '') ? 'edge' : 'chrome';
  fs.writeFileSync(SEEN, extApp);
  let buf = Buffer.alloc(0), parts = [];
  sock.on('data', d => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 2) return;
      let n = buf[1] & 127, o = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; }
      else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); o = 10; }
      if (buf.length < o + 4 + n) return;
      const mask = buf.subarray(o, o + 4), p = Buffer.from(buf.subarray(o + 4, o + 4 + n)), op = buf[0] & 15, fin = buf[0] & 128;
      buf = buf.subarray(o + 4 + n);
      for (let i = 0; i < n; i++) p[i] ^= mask[i & 3];
      if (op === 8) return sock.end();
      if (op === 9) sock.write(Buffer.concat([Buffer.from([0x8a, n]), p]));
      else if (op < 2) { parts.push(p); if (fin) { const s = Buffer.concat(parts).toString(); parts = []; try { onMsg(s); } catch {} } }
    }
  });
  sock.on('error', () => {});
  sock.on('close', () => { me.readyState = 3; if (ext === me) ext = null; if (ws === me) onClose(); });
}

// ---------- http: /do (agents) and /game (the test page). Localhost only; /do needs a custom header so web pages cannot CSRF it. ----------
http.createServer(async (q, r) => {
  try {
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(q.headers.host || '')) return r.writeHead(403).end(); // DNS-rebinding guard
    const { pathname } = new URL(q.url, 'http://x');
    if (q.method === 'POST' && pathname === '/do') {
      if (!q.headers['x-parachute']) return r.writeHead(403).end();
      let b = ''; for await (const c of q) b += c;
      const { s = '' } = JSON.parse(b);
      return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(await exec(s)));
    }
    if (pathname === '/game') return r.writeHead(200, { 'content-type': 'text/html' }).end(fs.readFileSync(path.join(DIR, 'test/game.html'))); // practice target
    r.writeHead(404).end();
  } catch (e) { r.writeHead(500).end(String(e.message)); }
}).on('upgrade', bridge).listen(UI, '127.0.0.1', () => console.log(`parachute on 127.0.0.1:${UI}`));
process.on('unhandledRejection', e => console.error(e));
