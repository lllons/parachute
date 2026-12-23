// The agent harnesses on this PC: how each is told about Parachute (`setup`), and which already know it (`doctor`).
// Only files are touched (Claude Code's own `mcp add` aside), so it takes no time and opens no windows.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
export const ME = path.join(DIR, 'mcp.mjs').replace(/\\/g, '/');
const MAC = process.platform === 'darwin';
const home = os.homedir(), at = (...p) => path.join(home, ...p), cfg = (...p) => at('.config', ...p);
const appdata = MAC ? at('Library', 'Application Support') : process.env.APPDATA || at('AppData', 'Roaming');
const app = (...p) => path.join(appdata, ...p), local = (...p) => path.join(process.env.LOCALAPPDATA || at('AppData', 'Local'), ...p);
// apps started from the Dock on macOS do not get the shell's PATH: name node in full there
const NODE = MAC ? ['/opt/homebrew/bin/node', '/usr/local/bin/node'].find(f => fs.existsSync(f)) || process.execPath : 'node';

const read = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
const write = (f, s) => { // someone else's file: keep the previous version beside it
  if (read(f) === s) return;
  if (fs.existsSync(f)) fs.copyFileSync(f, f + '.parachute-bak');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, s);
};
const PATHS = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
// a full path, or the name of a command looked up on PATH (without running anything)
const there = x => path.isAbsolute(x) ? fs.existsSync(x) : PATHS.some(d => ['', '.exe', '.cmd'].some(e => fs.existsSync(path.join(d, x + e))));

// ---------- editing their files ----------
// JSON and JSONC: comments blanked to spaces, so positions still match the real text
const blank = s => s.replace(/("(?:[^"\\\n]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str || m.replace(/[^\n]/g, ' '));
const parse = s => JSON.parse(blank(s).replace(/("(?:[^"\\\n]|\\.)*")|,(?=\s*[}\]])/g, (m, str) => str || ''));
// where the value of `name` sits in the object that opens at `open`: [start, end], or null
function member(b, open, name) {
  const tokens = /"(?:[^"\\\n]|\\.)*"|[{}[\]:,]/g;
  let depth = 0, key = false, start = -1;
  tokens.lastIndex = open;
  for (let m; (m = tokens.exec(b));) {
    const t = m[0];
    if (t === '{' || t === '[') depth++;
    else if (t === '}' || t === ']') depth--;
    if (start >= 0) {
      if (depth === 1 && (t === '}' || t === ']')) return [start, tokens.lastIndex];
      if (depth === 0 || (depth === 1 && t === ',')) return [start, m.index];
    } else {
      if (depth === 1 && key && t === ':') start = tokens.lastIndex;
      else if (depth === 0) return null;
      key = t === JSON.stringify(name);
    }
  }
  return null;
}
// set text[keys...] = value, touching only that spot (their comments and layout stay)
export function put(text, keys, value) {
  const wrap = from => keys.slice(from).reduceRight((v, k) => ({ [k]: v }), value);
  const b = blank(text);
  let open = b.indexOf('{');
  if (b.trim() && b.trim()[0] !== '{') throw new Error('not a JSON object');
  if (open < 0) return JSON.stringify(wrap(0), null, 2) + '\n';
  for (let i = 0; i < keys.length; i++) {
    const hit = member(b, open, keys[i]), pad = '  '.repeat(i + 1), pretty = v => JSON.stringify(v, null, 2).replace(/\n/g, '\n' + pad);
    if (!hit) return text.slice(0, open + 1) + `\n${pad}${JSON.stringify(keys[i])}: ${pretty(wrap(i + 1))}${b.slice(open + 1).trimStart().startsWith('}') ? '\n' + pad.slice(2) : ','}` + text.slice(open + 1);
    const [s, e] = hit, old = b.slice(s, e).trim();
    if (i === keys.length - 1 || old === 'null') return text.slice(0, s) + ' ' + pretty(wrap(i + 1)) + text.slice(e);
    if (old[0] !== '{') throw new Error(keys[i] + ' is not an object');
    open = b.indexOf('{', s);
  }
}
// a file that does not read as JSON(C), or an edit that would not read back, throws: nothing is written
const json = (f, keys, value) => {
  const had = read(f).replace(/^\uFEFF/, ''), get = s => JSON.stringify(keys.reduce((o, k) => o?.[k], parse(s)));
  if (had.trim() && get(had) === JSON.stringify(value)) return;
  const next = put(had.trim() ? had : '', keys, value);
  if (get(next) !== JSON.stringify(value)) throw new Error('could not edit it safely');
  write(f, next);
};
// YAML has no parser in Node: our lines go between markers as the first item under `section:`, so a re-run replaces just them
export function putYaml(had, section, lines) {
  const rest = had.replace(/^[ \t]*# parachute>[\s\S]*?# <parachute[^\n]*(\n|$)/m, '');
  if (/^[ \t]+parachute:|name:[ \t]*["']?parachute\b/m.test(rest)) return had; // added by hand or by the app: leave it
  const nl = had.includes('\r\n') ? '\r\n' : '\n', head = new RegExp(`^${section}:([^\\r\\n]*)`, 'm').exec(rest);
  if (head && !/^\s*(\{\}|\[\])?\s*(#.*)?$/.test(head[1])) throw new Error(`"${section}" is written on one line`);
  const child = head && rest.slice(head.index + head[0].length).split('\n').find(l => l.trim() && !l.trim().startsWith('#'));
  const pad = child && /^(\s+|-)/.test(child) ? child.match(/^[ \t]*/)[0] : '  ';
  const block = (head ? head[0].replace(/[ \t]*(\{\}|\[\])/, '') : section + ':') + nl + ['# parachute>', ...lines, '# <parachute'].map(l => pad + l).join(nl);
  return head ? rest.slice(0, head.index) + block + rest.slice(head.index + head[0].length) : (rest && rest.replace(/\n*$/, '\n')) + block + nl;
}
// agents without @imports get the preference text between markers, replaced on every setup
const rules = f => {
  const block = `<!-- parachute -->\n${read(path.join(DIR, 'parachute.md')).trim()}\n<!-- /parachute -->`, had = read(f), old = /<!-- parachute -->[\s\S]*?<!-- \/parachute -->/;
  write(f, old.test(had) ? had.replace(old, () => block) : (had ? had.replace(/\n*$/, '\n\n') : '') + block + '\n');
};
const mentions = f => read(f).replace(/\\+/g, '/').toLowerCase().includes(ME.toLowerCase());

// ---------- the agents ----------
// each: name, installed if any of `signs` exists (a path or a command), its MCP file, and how to write it
const agent = (name, signs, file, add) => ({ name, file, found: () => signs.some(there), has: () => mentions(file), add: () => add(file) });
const stdio = { command: NODE, args: [ME] }, typed = type => ({ type, ...stdio }), listed = { type: 'local', command: [NODE, ME], enabled: true };
const inJson = (name, signs, file, { key = ['mcpServers'], entry = stdio, also } = {}) => agent(name, signs, file, f => { json(f, [...key, 'parachute'], entry); also?.(); });
const inYaml = (name, signs, file, section, lines) => agent(name, signs, file, f => write(f, putYaml(read(f), section, lines)));
const q = JSON.stringify;
const inToml = (name, signs, file, also) => agent(name, signs, file, f => {
  const entry = `[mcp_servers.parachute]\ncommand = ${q(NODE)}\nargs = [${q(ME)}]\n`, had = read(f), old = /^\[mcp_servers\.parachute\][^\n]*\n(?:(?!\[)[^\n]*(?:\n|$))*/m;
  write(f, old.test(had) ? had.replace(old, () => entry) : (had ? had.replace(/\n*$/, '\n\n') : '') + entry);
  also?.();
});

const claudeHome = process.env.CLAUDE_CONFIG_DIR || at('.claude');
const claudeJson = process.env.CLAUDE_CONFIG_DIR ? path.join(claudeHome, '.claude.json') : at('.claude.json');
const claudeEntry = () => { try { return parse(read(claudeJson)).mcpServers?.parachute; } catch {} };
const claude = c => spawnSync('claude ' + c, { shell: true, windowsHide: true, encoding: 'utf8', timeout: 30000, cwd: home });
const codexHome = process.env.CODEX_HOME || at('.codex'), grokHome = process.env.GROK_HOME || at('.grok');
const gemini = at('.gemini', 'GEMINI.md');
// Freebuff reads only the first of these dot-files in the home folder, so write into the one it already reads
const freebuffRules = () => at(['.AGENTS.md', '.CLAUDE.md'].find(f => fs.existsSync(at(f))) || '.AGENTS.md');
const goose = MAC ? cfg('goose') : app('Block', 'goose', 'config');
const hermes = [process.env.HERMES_HOME, !MAC && local('hermes'), at('.hermes')].filter(Boolean);
const hermesCfg = path.join(hermes.find(d => fs.existsSync(path.join(d, 'config.yaml'))) || hermes.at(-1), 'config.yaml');
const opencode = [cfg('opencode', 'opencode.jsonc'), cfg('opencode', 'opencode.json')].find(f => fs.existsSync(f)) || cfg('opencode', 'opencode.json');
const devin = MAC ? cfg('devin') : app('devin');
const EDITORS = ['Code', 'Code - Insiders', 'VSCodium'];
const vsName = e => e === 'Code' ? 'VS Code' : e === 'Code - Insiders' ? 'VS Code Insiders' : e;

const AGENTS = [
  { name: 'Claude Code', file: claudeJson, found: () => [claudeJson, claudeHome, 'claude'].some(there), has: () => !!claudeEntry()?.args?.some(a => a.replace(/\\/g, '/').toLowerCase() === ME.toLowerCase()), add() {
    if (!this.has()) {
      if (claudeEntry()) claude('mcp remove -s user parachute'); // it points at an old folder
      if (claude(`mcp add -s user parachute -- node "${ME}"`).status !== 0) json(claudeJson, ['mcpServers', 'parachute'], typed('stdio')); // no runnable `claude`
    }
    // a copy next to CLAUDE.md: read at every start, and moving this folder cannot break it
    const memory = path.join(claudeHome, 'CLAUDE.md'), had = read(memory);
    fs.mkdirSync(claudeHome, { recursive: true });
    fs.copyFileSync(path.join(DIR, 'parachute.md'), path.join(claudeHome, 'parachute.md'));
    if (!/^@parachute\.md\s*$/m.test(had)) write(memory, (had ? had.replace(/\n*$/, '\n\n') : '') + '@parachute.md\n');
  } },
  inJson('Claude Desktop', [app('Claude')], app('Claude', 'claude_desktop_config.json')),
  inToml('Codex', [codexHome, 'codex'], path.join(codexHome, 'config.toml'), () => rules(path.join(codexHome, 'AGENTS.md'))),
  inToml('Grok Build', [grokHome, 'grok'], path.join(grokHome, 'config.toml')),
  inJson('Gemini CLI', [at('.gemini'), 'gemini'], at('.gemini', 'settings.json'), { also: () => rules(gemini) }),
  inJson('Antigravity', [at('.gemini', 'antigravity'), at('.gemini', 'antigravity-cli'), app('Antigravity'), 'agy'], at('.gemini', 'config', 'mcp_config.json'), { also: () => rules(gemini) }),
  inJson('Copilot CLI', [at('.copilot'), 'copilot'], at('.copilot', 'mcp-config.json'), { entry: { ...typed('local'), tools: ['*'] } }),
  inJson('Cursor', [at('.cursor'), 'cursor'], at('.cursor', 'mcp.json')),
  inJson('Windsurf', [at('.codeium', 'windsurf'), 'windsurf'], at('.codeium', 'windsurf', 'mcp_config.json')),
  inJson('Devin', [devin, 'devin'], path.join(devin, 'mcp_config.json')),
  ...EDITORS.map(e => inJson(vsName(e), [app(e, 'User')], app(e, 'User', 'mcp.json'), { key: ['servers'], entry: typed('stdio') })),
  // editor extensions that keep their own MCP file, in whichever editor has them
  ...[...EDITORS, 'Cursor', 'Windsurf'].flatMap(e => [['Cline', 'saoudrizwan.claude-dev', 'cline_mcp_settings.json'], ['Roo Code', 'rooveterinaryinc.roo-cline', 'mcp_settings.json'], ['Kilo Code', 'kilocode.kilo-code', 'mcp_settings.json']]
    .map(([name, id, file]) => inJson(`${name} (${vsName(e)})`, [app(e, 'User', 'globalStorage', id)], app(e, 'User', 'globalStorage', id, 'settings', file)))),
  inJson('Cline CLI', [at('.cline'), 'cline'], at('.cline', 'data', 'settings', 'cline_mcp_settings.json')),
  inJson('Kilo CLI', [cfg('kilo'), 'kilo'], cfg('kilo', fs.existsSync(cfg('kilo', 'kilo.json')) ? 'kilo.json' : 'kilo.jsonc'), { key: ['mcp'], entry: listed }),
  agent('OpenCode', [cfg('opencode'), 'opencode'], opencode, f => {
    let v2; try { v2 = parse(read(f)).mcp?.servers; } catch {}
    json(f, ['mcp', ...v2 ? ['servers'] : [], 'parachute'], listed); // the flat form is what every version reads
  }),
  inJson('Crush', [cfg('crush'), local('crush'), 'crush'], cfg('crush', 'crush.json'), { key: ['mcp'], entry: typed('stdio') }),
  inJson('Amp', [cfg('amp')], cfg('amp', 'settings.json'), { key: ['amp.mcpServers'] }),
  inJson('Zed', [MAC ? cfg('zed') : app('Zed'), 'zed'], MAC ? cfg('zed', 'settings.json') : app('Zed', 'settings.json'), { key: ['context_servers'] }),
  inJson('Kiro', [at('.kiro'), 'kiro'], at('.kiro', 'settings', 'mcp.json')),
  inJson('Amazon Q', [at('.aws', 'amazonq')], at('.aws', 'amazonq', 'mcp.json')),
  inJson('Qwen Code', [at('.qwen'), 'qwen'], at('.qwen', 'settings.json')),
  inJson('Factory Droid', [at('.factory'), 'droid'], at('.factory', 'mcp.json'), { entry: typed('stdio') }),
  inJson('Junie', [at('.junie'), 'junie'], at('.junie', 'mcp', 'mcp.json')),
  inJson('Kimi CLI', [at('.kimi'), 'kimi'], at('.kimi', 'mcp.json')),
  inJson('Auggie', [at('.augment'), 'auggie'], at('.augment', 'settings.json')),
  inJson('Warp', [at('.warp'), local('warp')], at('.warp', '.mcp.json')),
  inJson('Trae', [app('Trae')], app('Trae', 'User', 'mcp.json')),
  inJson('LM Studio', [at('.lmstudio'), 'lms'], at('.lmstudio', 'mcp.json')),
  inJson('OpenClaw', [at('.openclaw'), 'openclaw'], at('.openclaw', 'openclaw.json'), { key: ['mcp', 'servers'] }),
  inJson('Freebuff', [cfg('manicode'), app('Freebuff'), 'freebuff'], at('.agents', 'mcp.json'), { also: () => rules(freebuffRules()) }),
  inYaml('Goose', [goose, 'goose'], path.join(goose, 'config.yaml'), 'extensions', ['parachute:', '  name: parachute', '  type: stdio', `  cmd: ${q(NODE)}`, `  args: [${q(ME)}]`, '  enabled: true', '  timeout: 300']),
  inYaml('Hermes', [hermesCfg, 'hermes'], hermesCfg, 'mcp_servers', ['parachute:', `  command: ${q(NODE)}`, `  args: [${q(ME)}]`]),
  // only into an existing config: a new one holding nothing but this would replace Continue's defaults
  inYaml('Continue', [at('.continue', 'config.yaml')], at('.continue', 'config.yaml'), 'mcpServers', ['- name: parachute', `  command: ${q(NODE)}`, `  args: [${q(ME)}]`]),
];
export const MANUAL = `Any other agent: add an MCP stdio server { "command": "${NODE}", "args": ["${ME}"] }. No MCP? It can run: node "${ME}" "tabs"`;

export function register() {
  const done = [], failed = [];
  for (const a of AGENTS) {
    if (!a.found()) continue;
    try { a.add(); done.push(a.name); } catch (e) { failed.push(`could NOT add to ${a.name} (${e.message.split('\n')[0]}); add it by hand in ${a.file}`); }
  }
  return [done.length ? `Registered with ${done.length}: ${done.join(', ')}` : 'No agent found on this computer.', ...failed, MANUAL];
}
// names of the agents whose config points at this folder
export const registered = () => AGENTS.filter(a => a.has()).map(a => a.name);
