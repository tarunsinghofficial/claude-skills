#!/usr/bin/env node
// The maintainer ledger: durable reports and an activity log that the skills write and
// the dashboard reads. No dependencies.
//
//   node ledger.mjs start  --repo owner/name --skill pr-audit --target 865 [--kind audits]
//       → prints {"id": "...", "report": "/abs/path.md"}; creates the folder
//   node ledger.mjs end    --id <id> [--verdict "..."] [--summary "..."] [--report path] [--status done|failed]
//   node ledger.mjs note   --repo owner/name --skill triage --summary "..." [--target ...] [--url ...]
//   node ledger.mjs import --repo owner/name --skill pr-audit --target 851 --file <path> [--verdict ...]
//   node ledger.mjs root   → prints the ledger root
//
// Layout: $MAINTAINER_HOME (default ~/.claude/maintainer)/<owner>/<repo>/
//   events.jsonl, reviews/, audits/, triage/, scout/

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const ROOT = process.env.MAINTAINER_HOME || path.join(os.homedir(), '.claude', 'maintainer');

const KIND_FOR_SKILL = {
	'pr-review': 'reviews',
	'pr-audit': 'audits',
	triage: 'triage',
	scout: 'scout'
};

export function repoDir(repo) {
	if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) throw new Error(`bad --repo: ${repo}`);
	return path.join(ROOT, ...repo.split('/'));
}

function stamp(d = new Date()) {
	const p = (n) => String(n).padStart(2, '0');
	return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function slug(s) {
	return String(s || '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 40);
}

function append(repo, event) {
	const dir = repoDir(repo);
	fs.mkdirSync(dir, { recursive: true });
	const line = JSON.stringify({ ts: new Date().toISOString(), repo, ...event });
	fs.appendFileSync(path.join(dir, 'events.jsonl'), line + '\n');
	return line;
}

export function readEvents(repo) {
	const file = path.join(repoDir(repo), 'events.jsonl');
	if (!fs.existsSync(file)) return [];
	return fs
		.readFileSync(file, 'utf8')
		.split('\n')
		.filter(Boolean)
		.map((l) => {
			try {
				return JSON.parse(l);
			} catch {
				return null;
			}
		})
		.filter(Boolean);
}

function findStart(id) {
	if (!fs.existsSync(ROOT)) return null;
	for (const owner of fs.readdirSync(ROOT)) {
		const ownerDir = path.join(ROOT, owner);
		if (!fs.statSync(ownerDir).isDirectory()) continue;
		for (const name of fs.readdirSync(ownerDir)) {
			try {
				const ev = readEvents(`${owner}/${name}`).find((e) => e.id === id && e.type === 'start');
				if (ev) return ev;
			} catch {
				/* not a repo folder */
			}
		}
	}
	return null;
}

function parseArgs(argv) {
	const out = { _: [] };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a.startsWith('--')) {
			const key = a.slice(2);
			const next = argv[i + 1];
			if (next === undefined || next.startsWith('--')) out[key] = true;
			else {
				out[key] = next;
				i++;
			}
		} else out._.push(a);
	}
	return out;
}

function reportPath(repo, skill, target, kind) {
	const k = kind || KIND_FOR_SKILL[skill] || 'notes';
	const dir = path.join(repoDir(repo), k);
	fs.mkdirSync(dir, { recursive: true });
	const t = /^\d+$/.test(String(target || '')) ? `pr-${target}` : slug(target) || slug(skill);
	return path.join(dir, `${t}-${stamp()}.md`);
}

function main() {
	const [cmd, ...rest] = process.argv.slice(2);
	const a = parseArgs(rest);
	switch (cmd) {
		case 'root':
			console.log(ROOT);
			break;
		case 'start': {
			const id = crypto.randomUUID().slice(0, 8);
			const report = reportPath(a.repo, a.skill, a.target, a.kind);
			append(a.repo, {
				type: 'start',
				id,
				skill: a.skill,
				target: a.target ? String(a.target) : null,
				report
			});
			console.log(JSON.stringify({ id, report }));
			break;
		}
		case 'end': {
			const start = findStart(a.id);
			if (!start) throw new Error(`no start event with id ${a.id}`);
			append(start.repo, {
				type: 'end',
				id: a.id,
				skill: start.skill,
				target: start.target,
				status: a.status || 'done',
				verdict: a.verdict || null,
				summary: a.summary || null,
				report: a.report || start.report
			});
			console.log('ok');
			break;
		}
		case 'note': {
			append(a.repo, {
				type: 'note',
				id: crypto.randomUUID().slice(0, 8),
				skill: a.skill,
				target: a.target ? String(a.target) : null,
				summary: a.summary || null,
				url: a.url || null
			});
			console.log('ok');
			break;
		}
		case 'import': {
			const report = reportPath(a.repo, a.skill, a.target, a.kind);
			fs.copyFileSync(a.file, report);
			const id = crypto.randomUUID().slice(0, 8);
			const mtime = fs.statSync(a.file).mtime.toISOString();
			append(a.repo, { type: 'start', id, skill: a.skill, target: String(a.target), report, ts: mtime });
			append(a.repo, {
				type: 'end',
				id,
				skill: a.skill,
				target: String(a.target),
				status: 'done',
				verdict: a.verdict || null,
				summary: a.summary || null,
				report,
				ts: mtime
			});
			console.log(report);
			break;
		}
		default:
			console.error('usage: ledger.mjs start|end|note|import|root [--flags]');
			process.exit(2);
	}
}

if (process.argv[1]?.endsWith('ledger.mjs')) {
	try {
		main();
	} catch (e) {
		console.error(`ledger: ${e.message}`);
		process.exit(1);
	}
}
