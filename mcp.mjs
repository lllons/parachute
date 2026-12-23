// MCP stdio shim + CLI. Forwards the single `do` tool to the Parachute daemon (parachute.mjs), starting it if needed.
//   MCP:  node mcp.mjs            CLI:  node mcp.mjs "key space; shot"   (images are written to temp files)
//   First time:  node mcp.mjs setup       Something wrong:  node mcp.mjs doctor
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const BASE = `http://127.0.0.1:${process.env.PARACHUTE_UI || 7788}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// node:http, not fetch: a long `waitfor` must not be cut off after fetch's 5 minutes
const post = s => new Promise((res, rej) => {
  const q = http.request(BASE + '/do', { method: 'POST', headers: { 'x-parachute': '1' } }, r => { let b = ''; r.setEncoding('utf8'); r.on('data', d => b += d); r.on('error', rej); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); });
  q.on('error', rej).end(JSON.stringify({ s }));
});
async function api(s) {
  try { return await post(s); } catch (e) { if (e.code !== 'ECONNREFUSED') return { text: '!' + e.message, imgs: [] }; } // never send a script twice
  spawn(process.execPath, [path.join(DIR, 'parachute.mjs')], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let i = 0; i < 30; i++) { await sleep(200); try { return await post(s); } catch {} }
  return { text: '!daemon did not start', imgs: [] };
}

async function setup() {
  const me = path.join(DIR, 'mcp.mjs').replace(/\\/g, '/'), claude = c => spawnSync('claude ' + c, { shell: true, encoding: 'utf8', timeout: 30000 });
  console.log('\nSTEP 1 of 3  Connect your agent');
  if (claude('mcp get parachute').status === 0) console.log('Claude Code already has a "parachute" tool (step 3 checks that it is this one).');
  else if (claude(`mcp add --scope user parachute -- node "${me}"`).status === 0) console.log('Added "parachute" to Claude Code.');
  else console.log(`Claude Code was not found. Add this MCP server to your agent:\n  { "command": "node", "args": ["${me}"] }`);
  // a copy next to the user's CLAUDE.md: Claude Code reads it at every start, and moving this folder cannot break it
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), memory = path.join(home, 'CLAUDE.md');
  const had = fs.existsSync(memory) ? fs.readFileSync(memory, 'utf8') : '';
  fs.mkdirSync(home, { recursive: true });
  fs.copyFileSync(path.join(DIR, 'parachute.md'), path.join(home, 'parachute.md'));
  if (!/^@parachute\.md\s*$/m.test(had)) fs.appendFileSync(memory, (had && !had.endsWith('\n') ? '\n' : '') + '\n@parachute.md\n');
  console.log(`Claude Code now prefers Parachute over Claude in Chrome (${path.join(home, 'parachute.md')}; to undo, remove "@parachute.md" from CLAUDE.md).`);
  console.log('\nSTEP 2 of 3  Add the browser extension');
  const connected = async () => /^ok +extension/m.test((await api('doctor')).text);
  if (await connected()) console.log('Already installed and connected.');
  else {
    console.log((await api('setup')).text + '\n\nWaiting for the extension (up to 5 minutes, Ctrl+C to stop)...');
    const end = Date.now() + 300000;
    while (!await connected()) { if (Date.now() > end) { console.log('Not connected yet. Run setup again when the extension is loaded.'); process.exit(1); } await sleep(2000); }
    console.log('Connected.');
  }
  console.log('\nSTEP 3 of 3  Check');
  const r = (await api('doctor')).text;
  console.log(r + (r.includes('FIX') ? '\n\nFix the lines marked FIX, then run setup again.' : '\n\nReady. Restart your agent and say: "use parachute to open <a game> and play it"'));
}

if (process.argv[2] === 'setup' && process.argv.length === 3) {
  await setup();
  process.exit();
} else if (process.argv[2]) {
  const r = await api(process.argv.slice(2).join(' '));
  r.imgs.forEach((b, i) => { const f = path.join(os.tmpdir(), `parachute-${i}.${b.startsWith('/9j/') ? 'jpg' : 'png'}`); fs.writeFileSync(f, Buffer.from(b, 'base64')); r.text += `\nimg ${f}`; });
  console.log(r.text || 'ok');
  process.exit();
}

const TOOL = { name: 'do', description: fs.readFileSync(path.join(DIR, 'ref.txt'), 'utf8'),
  inputSchema: { type: 'object', properties: { s: { type: 'string', description: 'script' } }, required: ['s'] } };
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
readline.createInterface({ input: process.stdin }).on('line', async l => {
  const m = JSON.parse(l);
  if (m.id === undefined) return; // notifications
  if (m.method === 'initialize') reply(m.id, { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'parachute', version: '1' } });
  else if (m.method === 'tools/list') reply(m.id, { tools: [TOOL] });
  else if (m.method === 'tools/call') {
    const r = await api(m.params.arguments.s).catch(e => ({ text: '!' + e.message, imgs: [] }));
    reply(m.id, { content: [{ type: 'text', text: r.text || 'ok' }, ...r.imgs.map(data => ({ type: 'image', data, mimeType: data.startsWith('/9j/') ? 'image/jpeg' : 'image/png' }))], isError: r.text.startsWith('!') });
  } else reply(m.id, {});
});
