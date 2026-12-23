// The agent harnesses on this PC: how each is told about Parachute (`setup`), and which already know it (`doctor`).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
export const ME = path.join(DIR, 'mcp.mjs').replace(/\\/g, '/');
const MAC = process.platform === 'darwin';
const home = os.homedir(), appdata = MAC ? path.join(home, 'Library', 'Application Support') : process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
// apps started from the Dock on macOS do not get the shell's PATH: name node in full there
const NODE = MAC ? ['/opt/homebrew/bin/node', '/usr/local/bin/node'].find(f => fs.existsSync(f)) || process.execPath : 'node';
const claudeHome = process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), codexHome = process.env.CODEX_HOME || path.join(home, '.codex');
const claude = c => spawnSync('claude ' + c, { shell: true, encoding: 'utf8', timeout: 30000, cwd: home });
const read = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
const write = (f, s) => { // someone else's file: keep the previous version beside it
  if (read(f) === s) return;
  if (fs.existsSync(f)) fs.copyFileSync(f, f + '.parachute-bak');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, s);
};
// a file that is not plain JSON (comments, a typo) throws here and is left alone
const json = (f, key, entry) => { const d = JSON.parse(read(f).trim() || '{}'); d[key] = { ...d[key], parachute: entry }; write(f, JSON.stringify(d, null, 2) + '\n'); };
// agents without @imports get the preference text between markers, replaced on every setup
const rules = f => {
  const block = `<!-- parachute -->\n${read(path.join(DIR, 'parachute.md')).trim()}\n<!-- /parachute -->`, had = read(f), old = /<!-- parachute -->[\s\S]*?<!-- \/parachute -->/;
  write(f, old.test(had) ? had.replace(old, () => block) : (had ? had.replace(/\n*$/, '\n\n') : '') + block + '\n');
};
const stdio = { command: NODE, args: [ME] };
// Freebuff reads only the first of these dot-files in the home folder, so write into the one it already reads
const freebuffRules = () => path.join(home, ['.AGENTS.md', '.CLAUDE.md'].find(f => fs.existsSync(path.join(home, f))) || '.AGENTS.md');
const jsonAgent = (name, dir, file, key = 'mcpServers', entry = stdio, extra) => ({ name, file, found: () => fs.existsSync(dir), add: () => { json(file, key, entry); extra?.(); } });

const AGENTS = [
  { name: 'Claude Code', found: () => claude('--version').status === 0, has: () => claude('mcp get parachute').stdout, add: () => {
    if (claude('mcp get parachute').status !== 0 && claude(`mcp add --scope user parachute -- node "${ME}"`).status !== 0) throw new Error('claude mcp add failed');
    // a copy next to CLAUDE.md: read at every start, and moving this folder cannot break it
    const memory = path.join(claudeHome, 'CLAUDE.md'), had = read(memory);
    fs.mkdirSync(claudeHome, { recursive: true });
    fs.copyFileSync(path.join(DIR, 'parachute.md'), path.join(claudeHome, 'parachute.md'));
    if (!/^@parachute\.md\s*$/m.test(had)) write(memory, (had ? had.replace(/\n*$/, '\n\n') : '') + '@parachute.md\n');
  } },
  { name: 'Codex', file: path.join(codexHome, 'config.toml'), found: () => fs.existsSync(codexHome), add() {
    const entry = `[mcp_servers.parachute]\ncommand = ${JSON.stringify(NODE)}\nargs = [${JSON.stringify(ME)}]\n`, had = read(this.file), old = /^\[mcp_servers\.parachute\][^\n]*\n(?:(?!\[)[^\n]*(?:\n|$))*/m;
    write(this.file, old.test(had) ? had.replace(old, () => entry) : (had ? had.replace(/\n*$/, '\n\n') : '') + entry);
    rules(path.join(codexHome, 'AGENTS.md'));
  } },
  jsonAgent('Gemini CLI', path.join(home, '.gemini'), path.join(home, '.gemini', 'settings.json'), 'mcpServers', stdio, () => rules(path.join(home, '.gemini', 'GEMINI.md'))),
  jsonAgent('Cursor', path.join(home, '.cursor'), path.join(home, '.cursor', 'mcp.json')),
  jsonAgent('VS Code', path.join(appdata, 'Code', 'User'), path.join(appdata, 'Code', 'User', 'mcp.json'), 'servers', { type: 'stdio', ...stdio }),
  { ...jsonAgent('Freebuff', '', path.join(home, '.agents', 'mcp.json'), 'mcpServers', stdio, () => rules(freebuffRules())),
    found: () => [path.join(home, '.config', 'manicode'), path.join(appdata, 'Freebuff')].some(d => fs.existsSync(d)) },
  jsonAgent('Claude Desktop', path.join(appdata, 'Claude'), path.join(appdata, 'Claude', 'claude_desktop_config.json')),
];
export const MANUAL = `Any other agent: add an MCP stdio server { "command": "${NODE}", "args": ["${ME}"] }. No MCP? It can run: node "${ME}" "tabs"`;

export function register() {
  const out = [];
  for (const a of AGENTS) {
    if (!a.found()) continue;
    try { a.add(); out.push(`added to ${a.name}`); } catch (e) { out.push(`could NOT add to ${a.name} (${e.message.split('\n')[0]}); add it by hand: ${a.file || ''}`); }
  }
  return [...out, MANUAL];
}
// names of the agents whose config points at this folder
export const registered = () => AGENTS.filter(a => (a.has ? a.has() || '' : read(a.file)).replace(/\\+/g, '/').toLowerCase().includes(ME.toLowerCase())).map(a => a.name);
