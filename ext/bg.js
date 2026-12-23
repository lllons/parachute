// Parachute bridge: relays CDP between the local Parachute daemon (ws://127.0.0.1:7788/ext) and tabs of this browser via chrome.debugger.
// The daemon speaks browser-level CDP (Target.*) with tab sessions; here a tab's id is its targetId and sessionId.
const PORT = 7788; // must match the daemon's PARACHUTE_UI port
const attached = new Set();
// a session is "tab" (the tab itself) or "tab:child" (a cross-origin iframe in it, a chrome.debugger flat session)
const cmd = (tabId, sessionId, method, p) => chrome.debugger.sendCommand(sessionId ? { tabId, sessionId } : { tabId }, method, p);
let ws;
const send = o => ws?.readyState === 1 && ws.send(JSON.stringify(o));
// Tabs the agent opens sit in one group per window: green AGENTWORKING while the agent is at work, grey AGENTDONE once it
// has let go. A tab of yours that it only attaches to is left where it is.
const WORKING = { title: 'AGENTWORKING', color: 'green' }, DONE = { title: 'AGENTDONE', color: 'grey' };
const groups = async q => (await chrome.tabGroups.query(q)).filter(g => g.title === WORKING.title || g.title === DONE.title);
const paint = async () => { for (const g of await groups({})) await chrome.tabGroups.update(g.id, attached.size ? WORKING : DONE).catch(() => {}); };
async function join(tabId) {
  const { windowId } = await chrome.tabs.get(tabId), [g] = await groups({ windowId });
  const groupId = await chrome.tabs.group(g ? { groupId: g.id, tabIds: tabId } : { tabIds: tabId, createProperties: { windowId } });
  await chrome.tabGroups.update(groupId, WORKING);
}

async function attach(tabId) {
  if (attached.has(tabId)) return;
  try { await chrome.debugger.attach({ tabId }, '1.3'); } catch (e) { if (!/already attached/i.test(e.message)) throw e; }
  attached.add(tabId);
  paint();
}
// Screenshots are cut and scaled here, never with a CDP `clip`: to take a clipped one Chrome shrinks the page you see to
// that rectangle. While someone is looking, a screencast keeps the newest frame here, so a look is a crop, not a capture.
const live = new Map(); // tabId -> { data, t, bmp, of, idle }
function unlive(tabId) { const f = live.get(tabId); if (!f) return; clearTimeout(f.idle); live.delete(tabId); cmd(tabId, undefined, 'Page.stopScreencast').catch(() => {}); }
function keepLive(tabId) {
  let f = live.get(tabId);
  if (!f) {
    live.set(tabId, f = {});
    cmd(tabId, undefined, 'Page.startScreencast', { format: 'jpeg', quality: 92 }).catch(() => live.delete(tabId));
  }
  clearTimeout(f.idle); f.idle = setTimeout(unlive, 20000, tabId); // stop encoding frames nobody reads
}
const decode = async (data, type) => createImageBitmap(await (await fetch(`data:image/${type};base64,${data}`)).blob(), { colorSpaceConversion: 'none' });

// rect and points are in the pixels of a full capture `width` wide. `after`: a live frame newer than this will do (0 = capture now).
async function picture(tabId, { rect, scale, points, width, height, after, stream, png }) {
  if (stream) keepLive(tabId);
  const f = live.get(tabId);
  let usable = !!(after && f?.t > after && Date.now() - f.t < 400), img;
  if (usable) {
    if (f.of !== f.data) { const data = f.data; f.bmp = await decode(data, 'jpeg'); f.of = data; }
    img = f.bmp;
    usable = Math.abs(img.height - height * img.width / width) <= 3; // a frame from before the page was resized is useless
  }
  if (!usable) {
    const format = points || png ? 'png' : 'jpeg'; // exact colours for points and text, speed for pictures
    img = await decode((await cmd(tabId, undefined, 'Page.captureScreenshot', { format, ...(format === 'jpeg' && { quality: 70 }), optimizeForSpeed: true })).data, format);
  }
  const k = img.width / width, inside = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
  if (points) {
    const row = new OffscreenCanvas(points.length, 1).getContext('2d', { willReadFrequently: true });
    points.forEach(([x, y], i) => row.drawImage(img, inside(x * k, img.width - 1), inside(y * k, img.height - 1), 1, 1, i, 0, 1, 1));
    const d = row.getImageData(0, 0, points.length, 1).data;
    return { px: points.map((_, i) => '#' + [0, 1, 2].map(j => d[i * 4 + j].toString(16).padStart(2, '0')).join('')), live: usable };
  }
  const x = inside(rect[0] * k, img.width - 1), y = inside(rect[1] * k, img.height - 1), w = Math.min(img.width - x, Math.round(rect[2] * k)), h = Math.min(img.height - y, Math.round(rect[3] * k));
  const cw = Math.max(1, Math.round(w * scale / k)), ch = Math.max(1, Math.round(h * scale / k)), pad = png ? 24 : 0; // png = for text reading, which needs a margin
  const out = new OffscreenCanvas(cw + 2 * pad, ch + 2 * pad), g = out.getContext('2d');
  g.imageSmoothingQuality = 'high';
  if (pad) g.fillRect(0, 0, out.width, out.height);
  g.drawImage(img, x, y, w, h, pad, pad, cw, ch);
  const bytes = new Uint8Array(await (await out.convertToBlob(png ? { type: 'image/png' } : { type: 'image/jpeg', quality: .6 })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { data: btoa(s), size: `${out.width}x${out.height}`, live: usable };
}
async function run(method, p, sid) {
  if (method === 'Target.getTargets') {
    const front = await chrome.windows.getLastFocused().catch(() => null), ours = new Map((await groups({})).map(g => [g.id, `${g.title} ${g.color}`]));
    return { targetInfos: (await chrome.tabs.query({})).map(t => ({ targetId: String(t.id), type: 'page', title: t.title || '', url: t.url || '', attached: attached.has(t.id),
      viewing: t.active && t.windowId === front?.id, group: ours.get(t.groupId) || '' })) };
  }
  if (method === 'Target.attachToTarget') { await attach(+p.targetId); return { sessionId: p.targetId }; }
  if (method === 'Target.createTarget') {
    const { id } = await chrome.tabs.create({ url: p.url, active: true });
    await join(id).catch(() => {}); // a window that cannot group still gets its tab
    return { targetId: String(id) };
  }
  if (method === 'Target.closeTarget') { await chrome.tabs.remove(+p.targetId); return { success: true }; }
  if (method === 'Browser.close') return {}; // never close the user's browser
  if (method === 'Parachute.reload') { setTimeout(() => chrome.runtime.reload(), 300); return {}; } // loads the updated files from disk
  const [tab, child] = String(sid).split(':');
  if (method === 'Page.bringToFront') { const t = await chrome.tabs.update(+tab, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); return {}; }
  if (method === 'Parachute.picture') return picture(+tab, p);
  if (method === 'Parachute.live') { unlive(+tab); return {}; }
  return cmd(+tab, child, method, p);
}
async function detachAll() { // daemon gone: release every tab so the "is debugging this browser" bar disappears
  for (const t of await chrome.debugger.getTargets()) if (t.attached && t.tabId) chrome.debugger.detach({ tabId: t.tabId }).catch(() => {});
  attached.clear();
  paint();
  for (const f of live.values()) clearTimeout(f.idle);
  live.clear();
}
function connect() {
  if (ws && ws.readyState < 2) return;
  ws = new WebSocket(`ws://127.0.0.1:${PORT}/ext`);
  ws.onmessage = async e => {
    const { id, method, params = {}, sessionId, detach } = JSON.parse(e.data);
    if (detach) return detachAll();
    try { send({ id, result: await run(method, params, sessionId) }); }
    catch (err) { send({ id, error: { message: String(err?.message || err) } }); }
  };
  ws.onclose = () => { detachAll(); setTimeout(connect, 2000); };
}
// emergency stop (toolbar button or Alt+Shift+X): the daemon halts and detaches; detach here too in case it is stuck
function stop() { send({ panic: 1 }); setTimeout(detachAll, 1500); }
chrome.action.onClicked.addListener(stop);
chrome.commands.onCommand.addListener(stop);
chrome.debugger.onEvent.addListener((s, method, params) => {
  if (method === 'Page.screencastFrame') { // kept here: only what is asked for goes to the daemon
    const f = live.get(s.tabId);
    if (f) { f.data = params.data; f.t = Date.now(); }
    return void setTimeout(() => cmd(s.tabId, undefined, 'Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {}), 60); // at most ~15 frames a second: encoding them all costs CPU the game needs
  }
  const tab = String(s.tabId);
  if (method.startsWith('Target.') && params.sessionId) params = { ...params, sessionId: tab + ':' + params.sessionId };
  send({ method, params, sessionId: s.sessionId ? tab + ':' + s.sessionId : tab });
});
chrome.debugger.onDetach.addListener((s, reason) => { // the tab closed, or the user cancelled the debugging bar
  attached.delete(s.tabId); clearTimeout(live.get(s.tabId)?.idle); live.delete(s.tabId);
  paint();
  send({ method: 'Parachute.detached', params: { targetId: String(s.tabId), reason } });
});
chrome.runtime.onStartup.addListener(connect); // after a browser restart: reconnect at once, not at the next alarm
chrome.runtime.onStartup.addListener(paint); // a restored group is not being worked on
chrome.runtime.onInstalled.addListener(paint); // nor is one left over from before an update
chrome.alarms.create('wake', { periodInMinutes: 0.5 }); // revives the service worker so it reconnects after the daemon restarts
chrome.alarms.onAlarm.addListener(connect);
// traffic keeps the service worker alive; with no daemon an API call does, so the 2 s retry goes on and a new daemon is found at once
setInterval(() => ws?.readyState === 1 ? send({ ka: 1 }) : chrome.runtime.getPlatformInfo(), 20000);
connect();
