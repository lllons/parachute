// Smoke test of the whole chain: MCP shim -> daemon -> browser -> /game (test/game.html).
// Run: node test.mjs   (uses your browser via the extension; PARACHUTE_OWN=1 node test.mjs launches a separate Edge instead)
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
// the run records values and changes settings: put your files back afterwards
const kept = ['data/log.csv', 'data/settings.json'].map(f => path.join(DIR, f)).map(f => [f, fs.existsSync(f) ? fs.readFileSync(f) : null]);
process.on('exit', () => { for (const [f, b] of kept) b ? fs.writeFileSync(f, b) : fs.rmSync(f, { force: true }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const p = spawn(process.execPath, [path.join(DIR, 'mcp.mjs')], { stdio: ['pipe', 'pipe', 'inherit'] });
const pend = new Map(); let id = 0, bad = 0;
readline.createInterface({ input: p.stdout }).on('line', l => { const m = JSON.parse(l); pend.get(m.id)?.(m.result); });
const rpc = (method, params) => new Promise(r => { pend.set(++id, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const call = async s => (await rpc('tools/call', { name: 'do', arguments: { s } })).content[0].text;
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) bad++; };

await rpc('initialize', { protocolVersion: '2025-06-18' });
ok((await rpc('tools/list')).tools[0].name === 'do', 'tools/list');
await call('cursor on'); // a daemon left with the overlay off would fail the overlay checks
await call('new 127.0.0.1:' + (process.env.PARACHUTE_UI || 7788) + '/game'); // its own tab: never navigates one of yours
ok(await call('js game.score') === '0', 'go + js');
const red = await call('px {await js("T()")}'); // real browsers colour-shift saturated red a little (wide-gamut display)
const [r, g, b] = [1, 3, 5].map(i => parseInt(red.slice(i, i + 2), 16));
ok(r > 235 && g < 16 && b < 16, 'px reads target colour via {expr} (' + red + ')');
const two = (await call('px {await js("T()")} 1 1')).split(' ');
ok(two.length === 2 && two[0] === red && two[1] !== red, 'px reads each point, not one for all (' + two.join(' ') + ')');
await call('click {await js("T()")}');
ok(await call('js game.score') === '1', 'click');
await call('js window.k=0,addEventListener("keydown",()=>k++)');
await call('key space;key w+d 50');
ok(await call('js k') === '3', 'keys + chord');
ok(/^shot \d+x\d+ img \d+x\d+$/.test(await call('shot')), 'shot reports viewport + image size');
await call('def tap : key q 0; key r 0');
const t0 = Date.now(); await call('gap 60; run tap; run tap; run tap');
ok(await call('js k') === '9', 'def + run x3 in order');
ok(Date.now() - t0 >= 300, 'gap pauses between commands (' + (Date.now() - t0) + ' ms)');
ok((await call('run tap nope')).startsWith('!run: no such script'), 'run unknown script errors');
await call('rm tap');
ok((await call('nope')).startsWith('!nope: unknown'), 'error reported');
await call('loop aim every=5 max=19 : click {await js("T()")}');
for (let i = 0; i < 100 && await call('js game.done') !== 'true'; i++) await sleep(50);
ok(await call('js game.done') === 'true' && await call('js game.misses') === '0', 'loop finished the game with 0 misses');
console.log('20 hits in-page ms:', await call('js game.ms'));
ok((await call('loops')).includes('aim'), 'loops lists');
// cursor overlay: label, white on a dark page, black on a light one (after the game is done, so its clicks are unaffected)
const OV = 'document.querySelector(".__pl")';
await call('move 100 100'); await sleep(500);
ok((await call(`js ${OV}.querySelector(".__pl_c").style.transform`)).startsWith('translate(100px, 100px)') && await call(`js ${OV}.querySelector(".__pl_p span").textContent`) === 'js' && await call(`js ${OV}.dataset.t`) === 'w', 'overlay follows the pointer, hides js bodies, white on a dark page');
await call('js document.body.style.background="#fff"; document.getElementById("t").style.display="none"'); await sleep(100);
await call('move 400 400'); await sleep(500);
ok(await call(`js ${OV}.dataset.t`) === 'k', 'overlay turns black on a white page');
ok(!(await call('shot 0.3; px 400 400')).includes('undefined') && await call(`js ${OV}.style.visibility`) === 'visible', 'shot/px hide the overlay only while capturing');
ok((await call('cursor size 1.5')).includes('1.5') && (await call(`js ${OV}.querySelector(".__pl_c").style.transform`)).endsWith('scale(1.5)'), 'overlay size setting applies live');
await call('cursor size 1');
await call('js setTimeout(()=>window.w=1,200)');
ok(/ms$/.test(await call(`waitfor 3000 await js('window.w===1')`)) && (await call('waitfor 100 false')).startsWith('!waitfor: timed out'), 'waitfor');
await call(`log score {await js('game.score')}`);
ok((await call('log')).includes('score='), 'log records a value');
await call('def d : key a; when false');
const keys = await call('js k');
ok((await call('dry d')).includes('when false => false') && await call('js k') === keys, 'dry run sends nothing');
await call('rm d');
await call('js setTimeout(()=>alert("hi"),50)'); await sleep(500);
const t1 = Date.now(), blocked = await call('js 1');
ok(blocked.includes('dialog') && Date.now() - t1 < 2000, 'a dialog fails fast (' + blocked.slice(0, 40) + ')');
ok((await call('dialog')) === 'alert: hi' && (await call('dialog accept')) === 'accept' && await call('js 1') === '1', 'dialog is reported and dismissed');
const self = await call('selftest');
ok(!self.includes('FAIL'), 'selftest\n' + self);
// a cross-origin iframe (where most web games live) gets the click and the keys
const UIP = process.env.PARACHUTE_UI || 7788;
await call(`js window.got=[],addEventListener("message",e=>got.push(e.data)),document.body.innerHTML='<iframe src="http://localhost:${UIP}/game" style="position:absolute;left:100px;top:100px;width:600px;height:400px"></iframe>'; 1`); await sleep(1000);
await call('click 400 450; key q'); await sleep(200);
const got = await call('js got.join()');
ok(got === 'mousedown:true,keydown:q', 'input reaches a cross-origin iframe (' + got + ')');
await call('cursor off');
ok(await call(`js !${OV}`) === 'true', 'cursor off removes the overlay');
await call('rm aim');
await call('close');
ok(await call('panic') === 'STOPPED' && (await call('tabs')).startsWith('!tabs: halted'), 'STOP blocks the agent');
ok(await call('resume') === 'resumed' && !(await call('tabs')).startsWith('!'), 'resume unblocks');
// screenshots are cut here, not in Chrome: a clipped capture shrinks the page the user sees to the clip
ok(['parachute.mjs', 'ext/bg.js'].every(f => !fs.readFileSync(path.join(DIR, f), 'utf8').includes('clip:')), 'no capture asks Chrome to crop');
await call('new 127.0.0.1:' + UIP + '/game');
const full = (await call('shot 1')).split(' ').at(-1), part = (await call('shot 1 300 200 200 100')).split(' ').at(-1);
const k = +(await call('js devicePixelRatio'));
ok(part === `${Math.round(200 * k)}x${Math.round(100 * k)}`, 'a cropped shot has the asked size (' + part + ' of ' + full + ')');
const [, vw, vh, iw, ih] = (await call('shot .5')).match(/shot (\d+)x(\d+) img (\d+)x(\d+)/).map(Number); // against the same reply: Edge's debugging bar can resize the page between two
ok(Math.abs(iw - vw * k / 2) <= 2 && Math.abs(ih - vh * k / 2) <= 2, 'scale applies to width and height (' + [iw, ih] + ' for ' + [vw, vh] + ')');
await call('close');
// regressions
const GAME = `127.0.0.1:${UIP}/game`, state = () => fetch(`http://127.0.0.1:${UIP}/state`).then(r => r.json());
const open = async () => (await call('new ' + GAME)).split(' ')[0];
await call('cursor on');
const tid = await open();
ok((await call('tabs')).split('\n').some(l => l.startsWith(tid + '* ')), '`new` returns the id that `tabs` shows (' + tid + ')');
if (!process.env.PARACHUTE_OWN) ok((await call('tab ' + tid.slice(0, -1))).startsWith('!tab: no such tab'), 'part of a numeric tab id picks nothing');
await call('js target.x');
ok(await call('js location.pathname') === '/game', 'a page error that mentions "target" keeps the current tab');
await call('js 1'); await call('cursor size 1'); await call('def z');
ok((await call('loops')).includes('z  n=0 every=50 :: js 1'), 'a settings command does not become "the last script"');
await call('cursor size 1.5'); await call('js location.reload()'); await sleep(1500);
ok((await call(`js ${OV}.querySelector(".__pl_c").style.transform`)).endsWith('scale(1.5)'), 'overlay settings survive a reload');
await call('cursor size 1');
await call('loop c every=1 : wait 300; js window.c=(window.c||0)+1'); await sleep(100); await call('stop c'); await call('start c'); await sleep(500); await call('js window.c=0'); await sleep(1500);
const beats = +(await call('js window.c'));
ok(beats <= 6, 'stop + start leaves one loop running (' + beats + ' beats in 1.5 s)');
await call('rm c'); await call('rm z'); await call('close');
let n = (await state()).tabs.length;
await open(); await call('move 200 200; close'); await sleep(900);
let now = await state();
ok(now.tabs.length === n && !now.tabs.some(t => t.cur), 'closing a tab does not open another behind your back (' + n + ' -> ' + now.tabs.length + ')');
const t2 = await open(); n = (await state()).tabs.length;
const running = call(`waitfor 3000 await js('false')`); await sleep(400); await call('panic');
const stopped = await running; await sleep(600); now = await state();
ok(stopped.startsWith('!waitfor: halted') && now.tabs.length === n && !now.tabs.some(t => t.cur), 'STOP during a running command stays stopped (' + stopped.slice(0, 30) + ')');
await call('resume'); await call('tab ' + t2); await call('close');
await open();
const frame = (id, x) => `<iframe id=${id} src="http://localhost:${UIP}/game" style="position:absolute;left:${x}px;top:0;width:300px;height:300px"></iframe>`;
await call(`js document.body.innerHTML='${frame('a', 0)}${frame('b', 320)}'; 1`); await sleep(1000);
await call('click 150 200'); await call(`js document.getElementById('a').src='about:blank'; 1`); await sleep(800);
const late = await call('key q');
ok(!late.startsWith('!'), 'keys still work after the clicked iframe goes away ' + late.slice(0, 60));
await call('close');
// found while playing Leek Factory
await call('new ' + GAME);
await call('js window.c=0,window.d=0,addEventListener("mousedown",()=>c++),addEventListener("dblclick",()=>d++); 1');
await call('click 5 5 left 3'); await call('click 5 5 2');
ok(await call('js c+" "+d') === '5 2', 'click X Y [button] n presses n times');
await call('js window.u=0,window.at=0,addEventListener("mousemove",e=>{if(e.clientX!==at)at=e.clientX,u=e.timeStamp}),addEventListener("mouseup",e=>window.rest=e.timeStamp-u); 1'); // time since the pointer last changed position
await call('drag 100 100 400 100 6');
ok(await call('js rest>=40') === 'true', 'drag rests before letting go (no fling)');
let started = Date.now(); await call('go ' + GAME + '#x');
ok(Date.now() - started < 3000, 'go to a #hash does not wait for a page load (' + (Date.now() - started) + ' ms)');
ok((await call('go http://no-such-host.invalid/')).startsWith('!go: net::ERR_'), 'go reports a page that cannot be reached');
ok((await call('wait abc')).startsWith('!wait:'), 'wait needs a number');
ok((await fetch(`http://127.0.0.1:${UIP}/do`, { method: 'POST', headers: { 'x-parachute': '1' }, body: '{}' })).status === 200, 'a request without a script is not a server error');
await call('close');
// read text, colour checks, live frame, triggers, waiting
await call('new ' + GAME);
await call(`js document.body.innerHTML='<div id=s style="position:absolute;left:100px;top:100px;font:40px Arial;color:#fff">COINS 7.49M</div><div id=b style="position:absolute;left:100px;top:250px;width:200px;height:100px;background:#dea014"></div>'; 1`);
const words = await call('read 90 90 320 70');
ok(/COINS\s*7\.49\s*M/i.test(words), 'read returns the text in a box (' + words + ')');
ok((await call(`waitfor 2000 num(await read(90,90,320,70)) === 7490000`)).endsWith('ms'), 'num() turns read text into a number');
ok((await call(`waitfor 500 await near(150,300,'#dea014', 290,340,'#dea014')`)).endsWith('ms') && (await call(`waitfor 100 await near(150,300,'#00ff00')`)).startsWith('!waitfor'), 'near matches a colour and rejects another');
await call('move 150 300');
ok((await call(`waitfor 1000 await near(150,300,'#dea014')`)).endsWith('ms'), 'the agent cursor on top of a point does not change what near sees');
await call('js document.getElementById("b").style.background="#2040c0"');
ok((await call(`waitfor 2000 await near(250,300,'#2040c0')`)).endsWith('ms') && (await call(`waitfor 300 await near(250,300,'#dea014')`)).startsWith('!waitfor'), 'near sees a change made just before');
ok((await call('waitfor 3000 await still(400)')).endsWith('ms'), 'still() returns on a quiet page');
await call('js let h=0; window.an=setInterval(()=>document.body.style.background=`hsl(${h=(h+47)%360},80%,50%)`,60); 1'); // never the same colour twice in a row
ok((await call('waitfor 1200 await still(500)')).startsWith('!waitfor: timed out'), 'still() waits while the page keeps changing');
await call('js clearInterval(window.an), document.body.style.background="#111"');
await call('js window.go=0,window.hits=[]; 1');
await call(`on low pri=1 every=50 await js('window.go') :: js hits.push("low"), window.go=0`);
await call(`on high pri=5 every=50 await js('window.go') :: js hits.push("high")`);
await call('js window.go=1'); await sleep(900);
ok(await call('js hits.join()') === 'high,low', 'triggers fire when true, highest priority first');
ok((await call('on')).includes('on high pri=5 fired=1'), 'on lists triggers with their counts');
await call('off'); await call('js hits.length=0, window.go=1'); await sleep(500);
ok(await call('js hits.length') === '0', 'off stops them');
await call(`js window.go=0, window.answer=0; 1`);
await call(`on mk every=50 await js('window.ask') :: js window.answer=1, window.ask=0`);
ok((await call(`js window.ask=1\nwaitfor 4000 await js('window.answer')`)).endsWith('ms 1') , 'a waiting script lets a trigger act');
ok((await call(`waitfor 2000 fired('mk') >= 1`)).includes('ms'), 'fired() counts');
const own = (await call('tabs')).split('\n').find(l => l.includes('* ')).split('*')[0];
const other = (await call('new ' + GAME)).split(' ')[0];
await call('js window.ask=1'); await sleep(500);
ok(await call('js window.answer||0') === '0' && await call('js window.ask') === '1', 'a trigger never acts on another tab');
await call('close'); await call('tab ' + own);
await call('panic'); await call('resume');
ok(await call('on') === 'none', 'STOP removes triggers');
await call('tab ' + own); await call('close');
await call('quit');
process.exit(bad ? 1 : 0);
