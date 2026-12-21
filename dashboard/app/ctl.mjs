#!/usr/bin/env node
// Start, stop or check the maintainer dashboard.
//
//   node ctl.mjs start    start it if it isn't running (idempotent); prints the URL
//   node ctl.mjs stop
//   node ctl.mjs restart
//   node ctl.mjs status
//   node ctl.mjs hook     SessionStart hook: reads the hook JSON on stdin and starts the
//                         dashboard only when the session's cwd is in a configured repo
//                         (or one of its worktrees). Prints one line of context or nothing.

import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../shared/ledger.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_FILE = path.join(ROOT, 'config.json');
const PID_FILE = path.join(ROOT, '.cache', 'dashboard.pid');
const LOG_FILE = path.join(ROOT, 'dashboard.log');

function config() {
	try {
		return { port: 4317, repos: [], ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
	} catch {
		return { port: 4317, repos: [] };
	}
}

const url = () => `http://localhost:${config().port}`;

async function health() {
	try {
		const res = await fetch(`${url()}/health`, { signal: AbortSignal.timeout(800) });
		return res.ok ? await res.json() : null;
	} catch {
		return null;
	}
}

async function start() {
	const h = await health();
	if (h) return { started: false, pid: h.pid };
	fs.mkdirSync(path.dirname(PID_FILE), { recursive: true });
	const log = fs.openSync(LOG_FILE, 'a');
	const child = spawn(process.execPath, [path.join(HERE, 'server.mjs')], {
		detached: true,
		stdio: ['ignore', log, log],
		env: process.env
	});
	child.unref();
	fs.writeFileSync(PID_FILE, String(child.pid));
	for (let i = 0; i < 30; i++) {
		await new Promise((r) => setTimeout(r, 100));
		if (await health()) return { started: true, pid: child.pid };
	}
	return { started: true, pid: child.pid, slow: true };
}

async function stop() {
	const h = await health();
	const pid = h?.pid ?? Number(fs.existsSync(PID_FILE) ? fs.readFileSync(PID_FILE, 'utf8') : 0);
	if (!pid) return false;
	try {
		process.kill(pid);
	} catch {
		/* already gone */
	}
	fs.rmSync(PID_FILE, { force: true });
	return true;
}

// Is `dir` inside a configured repo, or inside a worktree of one?
function inConfiguredRepo(dir) {
	const repos = config().repos.map((r) => path.resolve(r.path));
	if (!dir || !repos.length) return null;
	let common;
	try {
		common = execFileSync('git', ['-C', dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
	} catch {
		return null;
	}
	const top = path.dirname(common); // <repo>/.git -> <repo>
	return config().repos.find((r) => path.resolve(r.path) === top) || null;
}

async function readStdin() {
	if (process.stdin.isTTY) return '';
	let data = '';
	for await (const chunk of process.stdin) data += chunk;
	return data;
}

const cmd = process.argv[2];
switch (cmd) {
	case 'start': {
		const r = await start();
		console.log(`${r.started ? 'started' : 'already running'} (pid ${r.pid}) — ${url()}`);
		break;
	}
	case 'stop':
		console.log((await stop()) ? 'stopped' : 'not running');
		break;
	case 'restart':
		await stop();
		await new Promise((r) => setTimeout(r, 300));
		console.log(`restarted (pid ${(await start()).pid}) — ${url()}`);
		break;
	case 'status': {
		const h = await health();
		console.log(h ? `running (pid ${h.pid}, since ${h.started}) — ${url()}` : 'not running');
		break;
	}
	case 'hook': {
		// Never fail the session over the dashboard: swallow every error.
		try {
			const input = JSON.parse((await readStdin()) || '{}');
			const repo = inConfiguredRepo(input.cwd || process.cwd());
			if (repo) {
				const r = await start();
				console.log(
					`Maintainer dashboard ${r.started ? 'started' : 'running'} at ${url()} for ${repo.repo} ` +
						`(open it with "Simple Browser: Show" in VS Code).`
				);
			}
		} catch {
			/* ignore */
		}
		break;
	}
	default:
		console.error('usage: ctl.mjs start|stop|restart|status|hook');
		process.exit(2);
}
