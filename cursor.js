// Page-side overlay: shows where the agent's pointer is and what it is doing. Injected by parachute.mjs (top frame only), fed with window.__pl({...}).
// White by default, black on a light background (parachute.mjs samples the pixels beside the pointer and sends {th:'w'|'k'}).
// pointer-events:none, DOM API only (no innerHTML / <style>), so strict CSP and Trusted Types pages work. Always visible: an AGENT tag marks it as the agent's, and the label reads "idle" between commands.
(() => {
  const V = 3;
  if (window.top !== window || window.__pl?.v === V) return;
  window.__pl?.({ s: 'off' }); // an overlay from an older Parachute: replace it
  const CSS = `
.__pl{--ink:#fff;--edge:#000;--plate:#000c;--acc:#3dffa2;position:fixed;inset:0;z-index:2147483647;pointer-events:none;overflow:hidden;color:var(--ink);transition:opacity .4s}
.__pl[data-t=k]{--ink:#000;--edge:#fff;--plate:#fffc;--acc:#007a50}
.__pl_b{position:absolute;inset:0;box-sizing:border-box;border:2px solid var(--acc)}
.__pl_n{position:absolute;top:0;left:50%;transform:translateX(-50%);font:700 10px/1 ui-monospace,Consolas,monospace;letter-spacing:.06em;white-space:nowrap;padding:3px 10px 4px;border-radius:0 0 8px 8px;background:var(--acc);color:var(--edge);opacity:.9}
.__pl[data-b=off] .__pl_b,.__pl[data-b=off] .__pl_n{display:none}.__pl[data-l=off] .__pl_p{display:none}.__pl[data-l=short] .__pl_p b{display:none}.__pl[data-l=short] .__pl_p span{max-width:80px}
.__pl_t{position:absolute;inset:0;width:100%;height:100%}.__pl_t line{stroke:var(--ink);stroke-width:3;stroke-dasharray:7 5;filter:drop-shadow(0 0 1px var(--edge))}
.__pl_c,.__pl_p{position:absolute;left:0;top:0;transition:transform var(--glide,.2s) cubic-bezier(.22,1,.36,1);will-change:transform}
@media (prefers-reduced-motion:reduce){.__pl_c,.__pl_p{transition:none}}
.__pl_c .a{position:absolute;left:0;top:0;width:15px;height:22px;filter:drop-shadow(0 1px 2px #0007)}.__pl_c .a path{fill:var(--ink);stroke:var(--edge);stroke-width:1.3}
.__pl_c .r{position:absolute;left:-15px;top:-15px;width:30px;height:30px;box-sizing:border-box;border-radius:50%;border:2px solid var(--ink);box-shadow:0 0 0 1px var(--edge);opacity:.45;transition:transform .18s cubic-bezier(.34,1.56,.64,1),opacity .18s}
.__pl_c .g{position:absolute;left:12px;top:14px;width:22px;height:22px;border-radius:50%;background:var(--plate);display:none;align-items:center;justify-content:center}
.__pl_c .g svg{width:15px;height:15px}
.__pl_c:not([data-s=""]) .g{display:flex}.__pl_c:not([data-s=""]) .r{opacity:1}
.__pl_c[data-s=down] .r{transform:scale(.55)}.__pl_c[data-s=drag] .r{transform:scale(.8);border-style:dashed}
.__pl_c[data-s=up] .r{transform:scale(1.3)}.__pl_c[data-s=key] .r{transform:scale(1.25)}.__pl_c[data-s=look] .r{transform:scale(1.6)}.__pl_c[data-s=wheel] .r{transform:scale(1.4)}
.__pl_c[data-s=wait] .r{border-style:dotted;animation:__pl_spin 1s linear infinite}.__pl_c[data-s=wait] .g svg{animation:__pl_spin 2s linear infinite}
.__pl_rip{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid var(--ink);box-shadow:0 0 0 1px var(--edge);animation:__pl_rip .6s cubic-bezier(.22,1,.36,1) var(--glide,0s) both}
.__pl_p{display:flex;align-items:center;gap:6px;font:12px/1.4 ui-monospace,Consolas,monospace;color:var(--ink);background:var(--plate);padding:3px 10px 3px 6px;border-radius:12px;white-space:nowrap;max-width:440px;box-shadow:0 2px 8px #0005}
.__pl_p svg{flex:none;width:16px;height:16px}.__pl_p span{overflow:hidden;text-overflow:ellipsis}
.__pl_p b{flex:none;font:700 10px/1 ui-monospace,Consolas,monospace;letter-spacing:.08em;padding:3px 5px;border-radius:7px;background:var(--ink);color:var(--edge)}
@keyframes __pl_spin{to{transform:rotate(360deg)}}@keyframes __pl_rip{from{transform:scale(.3);opacity:.95}to{transform:scale(2.1);opacity:0}}`;
  // 24x24 stroke icons, one per command / state
  const ICONS = {
    click: ['M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0', 'M12 3v3', 'M12 18v3', 'M3 12h3', 'M18 12h3', 'M6 6l2 2', 'M18 6l-2 2', 'M6 18l2-2', 'M18 18l-2-2'],
    move: ['M12 4v5', 'M12 15v5', 'M4 12h5', 'M15 12h5', 'M11 12h2'],
    mdown: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'],
    mup: ['M12 20V9', 'M7 13l5-5 5 5', 'M5 4h14'],
    drag: ['M12 3v18', 'M3 12h18', 'M9 6l3-3 3 3', 'M9 18l3 3 3-3', 'M6 9l-3 3 3 3', 'M18 9l3 3-3 3'],
    wheel: ['M8 9l4-4 4 4', 'M8 15l4 4 4-4'],
    wait: ['M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z', 'M12 7v5l3 2'],
    key: ['M4 7h16a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z', 'M7 11h.01', 'M11 11h.01', 'M15 11h.01', 'M8 14h8'],
    type: ['M3 19L7 6l4 13', 'M4.5 14h5', 'M16 6v13', 'M14 6h4', 'M14 19h4'],
    shot: ['M4 8V4h4', 'M16 4h4v4', 'M20 16v4h-4', 'M8 20H4v-4', 'M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0'],
    eyedropper: ['M15 5l4 4', 'M17 3l4 4-3 3-4-4z', 'M14 8l-9 9v3h3l9-9', 'M5 21h4'],
    code: ['M8 7l-5 5 5 5', 'M16 7l5 5-5 5', 'M14 4l-4 16'],
    globe: ['M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z', 'M3 12h18', 'M12 3c3 3 3 15 0 18', 'M12 3c-3 3-3 15 0 18'],
    tabs: ['M8 8h12v12H8z', 'M4 16V4h12'],
    close: ['M6 6l12 12', 'M18 6L6 18'],
    loop: ['M20 12a8 8 0 1 1-3-6.2', 'M20 4v5h-5'],
    play: ['M7 4l13 8-13 8z'],
    save: ['M6 3h12v18l-6-4-6 4z'],
    trash: ['M5 7h14', 'M9 7V4h6v3', 'M7 7l1 13h8l1-13'],
    stop: ['M6 6h12v12H6z'],
    power: ['M12 3v9', 'M6.3 7a8 8 0 1 0 11.4 0'],
    ask: ['M9 9a3 3 0 1 1 4 2.8c-1 .5-1 1.2-1 2.2', 'M12 18h.01'],
    flag: ['M5 21V4', 'M5 4h13l-3 4 3 4H5'],
    cursor: ['M5 3v15l4-3.5 3 6.5 3-1.5-3-6.5 5.5-.5z'],
    dots: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  };
  const FOR = { tab: 'tabs', tabs: 'tabs', new: 'tabs', go: 'globe', js: 'code', px: 'eyedropper', gap: 'wait', down: 'key', up: 'key', start: 'loop', loops: 'loop', def: 'save', run: 'play', rm: 'trash', quit: 'power', when: 'ask', until: 'flag' };
  const GLYPH = { down: 'mdown', drag: 'drag', up: 'click', wait: 'wait', key: 'key', look: 'shot', wheel: 'wheel' };
  const NS = 'http://www.w3.org/2000/svg', svgEl = (t, a = {}) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const icon = n => { const s = svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); for (const d of ICONS[n] || ICONS.dots) s.append(svgEl('path', { d })); return s; };
  const el = (t, c, p) => { const e = document.createElement(t); e.className = c; p && p.append(e); return e; };
  let root, cur, glyph, pill, pillIcon, txt, line, sheet, idleT, wt, theme = 'w', seq = 0, downT = 0, ox = 0, oy = 0, px = 0, py = 0, movedT = 0, glide = 0, cfg = window.__plc || {};
  const place = () => { cur.style.transform = `translate(${px}px,${py}px) scale(${cfg.size || 1})`; };
  const look = () => { root.dataset.l = cfg.label || 'full'; root.dataset.b = cfg.border === false ? 'off' : 'on'; place(); };
  const build = () => {
    if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; }
    root = el('div', '__pl'); root.dataset.t = theme;
    const svg = svgEl('svg', { class: '__pl_t' }); line = svgEl('line'); line.style.visibility = 'hidden'; svg.append(line); root.append(svg);
    cur = el('div', '__pl_c', root); cur.dataset.s = ''; el('i', 'r', cur);
    const a = svgEl('svg', { class: 'a', viewBox: '0 0 14 21' }); a.append(svgEl('path', { d: 'M0 0V17L4.5 13L7.5 20L10 19L7 12H13Z' })); cur.append(a);
    glyph = el('i', 'g', cur);
    pill = el('div', '__pl_p', root); el('b', '', pill).textContent = 'AGENT'; pillIcon = el('i', '', pill); txt = el('span', '', pill);
    el('div', '__pl_b', root); el('div', '__pl_n', root).textContent = 'PARACHUTE · an agent is controlling this tab';
    look();
    document.documentElement.append(root);
  };
  const set = s => { cur.dataset.s = s; seq++; if (GLYPH[s]) glyph.replaceChildren(icon(GLYPH[s])); };
  const back = ms => { const t = ++seq; setTimeout(() => { if (seq === t && cur) cur.dataset.s = ''; }, ms); };
  // never fades or goes away: after 1.5 s without news the label just reads "idle" (unless a button is still held)
  const keep = () => { root.style.opacity = 1; clearTimeout(idleT); idleT = setTimeout(() => { if (!root || cur.dataset.s === 'down' || cur.dataset.s === 'drag') return; pillIcon.replaceChildren(icon('cursor')); txt.textContent = 'idle'; set(''); }, 1500); };
  window.__pl = o => {
    if (o.s === 'boxes') return root ? [...root.querySelectorAll('.__pl_c>*,.__pl_p,.__pl_n,.__pl_rip')].map(e => e.getBoundingClientRect()).filter(r => r.width).map(r => [r.x, r.y, r.width, r.height]) : []; // what it covers on screen
    if (o.s === 'off') { clearInterval(wt); clearTimeout(idleT); root && root.remove(); root = null; return; }
    if (o.th) { theme = o.th; root && (root.dataset.t = theme); }
    if (o.cfg) { cfg = o.cfg; root && look(); return; }
    if (o.s === undefined && o.c === undefined) return; // theme-only update
    if (o.s === 'hide' || o.s === 'show') { root && (root.style.visibility = o.s === 'hide' ? 'hidden' : 'visible'); return; }
    if (!root || !root.isConnected) build();
    keep();
    if (o.c !== undefined) { clearInterval(wt); pillIcon.replaceChildren(icon(ICONS[o.k] ? o.k : FOR[o.k] || 'dots')); txt.textContent = o.c; }
    if (o.x !== undefined) {
      // longer trips take longer, but never longer than the gap since the last move, so a fast run of clicks does not leave it trailing
      const now = performance.now(), far = Math.hypot(o.x - px, o.y - py);
      if (far) { glide = o.s === 'drag' ? 60 : Math.round(Math.max(90, Math.min(150 + far * .45, 520, (now - movedT) * 1.5))); movedT = now; root.style.setProperty('--glide', glide + 'ms'); }
      px = o.x; py = o.y; place();
      try { sessionStorage.__pl = o.x + ',' + o.y; } catch {} // so a reload puts it back where it was
      const w = pill.offsetWidth;
      pill.style.transform = `translate(${o.x + 20 + w > innerWidth ? Math.max(4, o.x - 20 - w) : o.x + 20}px,${o.y + 50 > innerHeight ? o.y - 34 : o.y + 26}px)`;
    }
    switch (o.s) {
      case 'down': set('down'); downT = Date.now(); ox = o.x; oy = o.y; line.style.visibility = 'hidden'; break;
      case 'drag': set('drag'); line.setAttribute('x1', ox); line.setAttribute('y1', oy); line.setAttribute('x2', o.x); line.setAttribute('y2', o.y); line.style.visibility = 'visible'; break;
      case 'up': { // keep the pressed look long enough to see, ripple at once
        line.style.visibility = 'hidden'; set('up');
        const r = el('i', '__pl_rip', root); r.style.left = o.x + 'px'; r.style.top = o.y + 'px'; setTimeout(() => r.remove(), 700 + glide);
        back(Math.max(120, 180 - (Date.now() - downT))); break;
      }
      case 'move': if (cur.dataset.s !== 'drag' && cur.dataset.s !== 'down') set(''); break;
      case 'wheel': case 'key': case 'look': set(o.s); back(300); break;
      case 'wait': { // countdown in the label while the agent is pausing
        set('wait'); const end = Date.now() + o.t;
        if (o.t >= 250) wt = setInterval(() => { const left = end - Date.now(); if (!root || left <= 0) { clearInterval(wt); cur && cur.dataset.s === 'wait' && set(''); return; } txt.textContent = 'wait ' + left + 'ms'; keep(); }, 100);
        else back(o.t);
        break;
      }
    }
  };
  window.__pl.v = V;
  let bx = 40, by = 40; try { const p = sessionStorage.__pl; if (p) [bx, by] = p.split(',').map(Number); } catch {}
  const boot = () => window.__pl({ k: 'cursor', c: 'idle', s: '', x: bx, y: by }); // visible from the first moment, before any command
  document.documentElement ? boot() : addEventListener('DOMContentLoaded', boot);
})();
