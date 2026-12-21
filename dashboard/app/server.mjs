#!/usr/bin/env node
// Maintainer dashboard server. Local only, read-only toward GitHub, no dependencies.
// Collects PRs, issues and CI from GitHub (through `gh`), worktrees and branches from
// the local clones, and skill runs from the ledger, then pushes state to the page
// over Server-Sent Events.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, readEvents } from '../shared/ledger.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_FILE = path.join(ROOT, 'config.json');
const CACHE_FILE = path.join(ROOT, '.cache', 'dashboard.json');
const STARTED = new Date().toISOString();

function loadConfig() {
	const defaults = { port: 4317, pollSeconds: 75, staleRunHours: 12, repos: [] };
	try {
		return { ...defaults, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
	} catch {
		return defaults;
	}
}

let config = loadConfig();

// ---------------------------------------------------------------- helpers

function run(cmd, args, opts = {}) {
	return new Promise((resolve, reject) => {
		execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024, timeout: 60_000, ...opts }, (err, stdout, stderr) => {
			if (err) {
				err.message = `${cmd} ${args.slice(0, 3).join(' ')}: ${stderr?.trim() || err.message}`;
				reject(err);
			} else resolve(stdout);
		});
	});
}

const gh = (args) => run('gh', args);
const git = (repoPath, args) => run('git', ['-C', repoPath, ...args]);

function loadCache() {
	try {
		return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
	} catch {
		return { runs: {}, prStates: {} };
	}
}
const cache = loadCache();
function saveCache() {
	fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
	fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
}

const isBot = (login) => !login || login.endsWith('[bot]') || login === 'coveralls';
const days = (iso) => (iso ? (Date.now() - new Date(iso).getTime()) / 86_400_000 : null);

// ---------------------------------------------------------------- GitHub

const REPO_QUERY = `
query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes {
        number title url isDraft createdAt updatedAt additions deletions changedFiles
        mergeable reviewDecision headRefOid
        author { login }
        reviewRequests(first: 10) { nodes { requestedReviewer { ... on User { login } ... on Team { name } } } }
        latestReviews(first: 20) { nodes { author { login } state submittedAt url commit { oid } } }
        commits(last: 1) { nodes { commit { oid committedDate statusCheckRollup { state
          contexts(first: 50) { nodes { __typename
            ... on CheckRun { name conclusion status detailsUrl }
            ... on StatusContext { context state targetUrl } } } } } } }
        comments(last: 10) { nodes { author { login } createdAt url } }
        closingIssuesReferences(first: 5) { nodes { number } }
        files(first: 100) { nodes { path } }
      }
    }
    issues(states: OPEN, first: 100, orderBy: {field: CREATED_AT, direction: DESC}) {
      nodes {
        number title url createdAt
        author { login }
        assignees(first: 5) { nodes { login } }
        labels(first: 10) { nodes { name } }
        comments { totalCount }
      }
    }
  }
}`;

let viewer = null;
async function getViewer() {
	if (!viewer) viewer = (await gh(['api', 'user', '--jq', '.login'])).trim();
	return viewer;
}

async function fetchRepo(repo) {
	const [owner, name] = repo.split('/');
	const out = await gh(['api', 'graphql', '-f', `query=${REPO_QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`]);
	const data = JSON.parse(out).data.repository;
	return { prs: data.pullRequests.nodes, issues: data.issues.nodes };
}

async function fetchPrStates(repo, numbers) {
	const missing = numbers.filter((n) => !cache.prStates[`${repo}#${n}`]);
	if (!missing.length) return;
	const [owner, name] = repo.split('/');
	const fields = missing.map((n) => `p${n}: pullRequest(number: ${n}) { state }`).join('\n');
	const query = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields} } }`;
	try {
		const out = await gh(['api', 'graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`]);
		const r = JSON.parse(out).data.repository;
		for (const n of missing) {
			const st = r[`p${n}`]?.state;
			// Only merged and closed are final; an open PR is re-read each poll anyway.
			if (st === 'MERGED' || st === 'CLOSED') cache.prStates[`${repo}#${n}`] = st;
		}
		saveCache();
	} catch {
		/* a missing number makes the whole query fail; leave states unknown */
	}
}

// Failing test names for one Actions run, from its failed-job log. Cached per run id,
// since a finished run's log never changes.
async function failingTests(repo, runId) {
	const key = `${repo}:${runId}`;
	if (cache.runs[key]) return cache.runs[key];
	let tests = [];
	try {
		const log = await gh(['run', 'view', String(runId), '--repo', repo, '--log-failed']);
		const seen = new Set();
		for (const raw of log.split('\n')) {
			// eslint-disable-next-line no-control-regex
			// gh prints the color codes either raw or as a literal "^[".
			const line = raw.replace(/(?:\x1b|\^\[)\[[0-9;]*m/g, '');
			const m = line.match(/\bFAIL\s+(\S+\.(?:[jt]sx?|svelte|py|go|rb))\s+>\s+(.+?)\s*$/);
			const key = m && `${m[1]} > ${m[2]}`;
			if (m && !seen.has(key)) {
				seen.add(key);
				tests.push({ file: m[1], name: m[2] });
			}
		}
	} catch {
		tests = null;
	}
	cache.runs[key] = tests;
	saveCache();
	return tests;
}

function checkSummary(pr) {
	const commit = pr.commits.nodes[0]?.commit;
	const rollup = commit?.statusCheckRollup;
	const contexts = rollup?.contexts?.nodes ?? [];
	const failing = contexts
		.filter((c) =>
			c.__typename === 'CheckRun'
				? ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'STARTUP_FAILURE'].includes(c.conclusion)
				: ['FAILURE', 'ERROR'].includes(c.state)
		)
		.map((c) => ({ name: c.name || c.context, url: c.detailsUrl || c.targetUrl }));
	const pending = contexts.some((c) => (c.__typename === 'CheckRun' ? c.status !== 'COMPLETED' : c.state === 'PENDING'));
	const state = failing.length ? 'failing' : pending ? 'pending' : rollup ? 'passing' : 'none';
	return { state, failing };
}

function classifyPr(pr, me) {
	const author = pr.author?.login;
	const myReview = pr.latestReviews.nodes.find((r) => r.author?.login === me) || null;
	const requested = pr.reviewRequests.nodes.some((n) => n.requestedReviewer?.login === me);
	const head = pr.commits.nodes[0]?.commit;
	const newCommits = !!myReview && myReview.commit?.oid !== pr.headRefOid;
	const authorReplied =
		!!myReview &&
		pr.comments.nodes.some((c) => c.author?.login === author && c.createdAt > myReview.submittedAt);
	const ci = checkSummary(pr);
	const reasons = [];
	let bucket;

	if (author === me) bucket = 'mine';
	else if (pr.isDraft) bucket = 'drafts';
	else if (requested || newCommits || authorReplied) {
		bucket = 'needsYou';
		if (requested) reasons.push('review requested');
		if (newCommits) reasons.push('new commits since your review');
		if (authorReplied && !newCommits) reasons.push('author replied');
	} else if (myReview?.state === 'CHANGES_REQUESTED') bucket = 'waitingOnAuthor';
	else if (myReview?.state === 'APPROVED') {
		if (ci.state === 'passing' && pr.mergeable === 'MERGEABLE') bucket = 'readyToMerge';
		else {
			bucket = 'needsYou';
			if (ci.state === 'failing') reasons.push('approved, CI failing');
			else if (ci.state === 'pending') reasons.push('approved, CI running');
			if (pr.mergeable === 'CONFLICTING') reasons.push('approved, has conflicts');
		}
	} else {
		bucket = 'unreviewed';
	}

	return {
		number: pr.number,
		title: pr.title,
		url: pr.url,
		author,
		isDraft: pr.isDraft,
		createdAt: pr.createdAt,
		updatedAt: pr.updatedAt,
		size: { additions: pr.additions, deletions: pr.deletions, files: pr.changedFiles },
		mergeable: pr.mergeable,
		head: pr.headRefOid,
		headDate: head?.committedDate,
		closes: pr.closingIssuesReferences.nodes.map((n) => n.number),
		files: pr.files.nodes.map((f) => f.path),
		myReview: myReview && {
			state: myReview.state,
			submittedAt: myReview.submittedAt,
			url: myReview.url,
			commit: myReview.commit?.oid
		},
		waitedDays: bucket === 'waitingOnAuthor' ? days(myReview?.submittedAt) : days(pr.createdAt),
		ci,
		bucket,
		reasons
	};
}

async function ciReport(repo, prs) {
	const failures = [];
	const byTest = new Map();
	for (const pr of prs) {
		for (const f of pr.ci.failing) {
			const runId = f.url?.match(/\/actions\/runs\/(\d+)/)?.[1];
			const tests = runId ? await failingTests(repo, runId) : null;
			const entry = { pr: pr.number, title: pr.title, check: f.name, url: f.url, tests: [] };
			for (const t of tests ?? []) {
				const touched = pr.files.includes(t.file);
				entry.tests.push({ ...t, touched });
				const k = `${t.file} > ${t.name}`;
				if (!byTest.has(k)) byTest.set(k, new Set());
				byTest.get(k).add(pr.number);
			}
			entry.logRead = tests !== null;
			failures.push(entry);
		}
	}
	for (const e of failures) {
		for (const t of e.tests) {
			const others = [...(byTest.get(`${t.file} > ${t.name}`) ?? [])].filter((n) => n !== e.pr);
			t.alsoFailsOn = others;
			t.likelyFlaky = !t.touched || others.length > 0;
		}
	}
	return failures;
}

// ---------------------------------------------------------------- local git state

async function localState(repoCfg) {
	const result = { worktrees: [], branches: [], error: null };
	if (!repoCfg.path || !fs.existsSync(repoCfg.path)) {
		result.error = `local path not found: ${repoCfg.path}`;
		return result;
	}
	try {
		const wt = await git(repoCfg.path, ['worktree', 'list', '--porcelain']);
		for (const block of wt.trim().split('\n\n')) {
			const lines = Object.fromEntries(
				block.split('\n').map((l) => {
					const i = l.indexOf(' ');
					return i < 0 ? [l, true] : [l.slice(0, i), l.slice(i + 1)];
				})
			);
			const p = lines.worktree;
			if (!p || path.resolve(p) === path.resolve(repoCfg.path)) continue;
			const branch = typeof lines.branch === 'string' ? lines.branch.replace('refs/heads/', '') : null;
			const n = path.basename(p).match(/(?:pr|audit)-?(\d+)/)?.[1] ?? branch?.match(/^pr-(\d+)/)?.[1];
			result.worktrees.push({ path: p, head: lines.HEAD?.slice(0, 8), branch, pr: n ? Number(n) : null });
		}
		const br = await git(repoCfg.path, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/pr-*']);
		for (const b of br.split('\n').filter(Boolean)) {
			const n = b.match(/^pr-(\d+)/)?.[1];
			result.branches.push({ name: b, pr: n ? Number(n) : null });
		}
	} catch (e) {
		result.error = e.message;
	}
	return result;
}

// ---------------------------------------------------------------- ledger

function ledgerState(repo) {
	const events = readEvents(repo);
	const runs = new Map();
	const notes = [];
	for (const e of events) {
		if (e.type === 'start') runs.set(e.id, { ...e, startedAt: e.ts, status: 'running' });
		else if (e.type === 'end' && runs.has(e.id)) {
			Object.assign(runs.get(e.id), {
				endedAt: e.ts,
				status: e.status || 'done',
				verdict: e.verdict,
				summary: e.summary,
				report: e.report || runs.get(e.id).report
			});
		} else if (e.type === 'note') notes.push(e);
	}
	const all = [...runs.values()].map((r) => ({
		...r,
		reportExists: !!r.report && fs.existsSync(r.report),
		stale: r.status === 'running' && days(r.startedAt) * 24 > config.staleRunHours
	}));
	return {
		running: all.filter((r) => r.status === 'running' && !r.stale).sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
		reports: all
			.filter((r) => r.status !== 'running' || r.stale)
			.sort((a, b) => (b.endedAt || b.startedAt).localeCompare(a.endedAt || a.startedAt)),
		notes: notes.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 50)
	};
}

// ---------------------------------------------------------------- state assembly

let ghState = {}; // repo -> { prs, issues, ci, fetchedAt, error }
let localStates = {}; // repo -> local
let lastPoll = null;
let polling = false;

async function pollGitHub() {
	if (polling) return;
	polling = true;
	try {
		config = loadConfig();
		const me = await getViewer();
		for (const rc of config.repos) {
			try {
				const { prs, issues } = await fetchRepo(rc.repo);
				const classified = prs.map((p) => classifyPr(p, me));
				const ci = await ciReport(rc.repo, classified);
				ghState[rc.repo] = { prs: classified, issues, ci, fetchedAt: new Date().toISOString(), error: null };
			} catch (e) {
				ghState[rc.repo] = { ...(ghState[rc.repo] || {}), error: e.message };
			}
			localStates[rc.repo] = await localState(rc);
			const open = new Set((ghState[rc.repo]?.prs || []).map((p) => p.number));
			const nums = [
				...new Set(
					[...localStates[rc.repo].worktrees, ...localStates[rc.repo].branches]
						.map((x) => x.pr)
						.filter((n) => n && !open.has(n))
				)
			];
			await fetchPrStates(rc.repo, nums);
		}
		lastPoll = new Date().toISOString();
	} catch (e) {
		console.error('poll failed:', e.message);
	} finally {
		polling = false;
		broadcast();
	}
}

function issueView(issue, me) {
	return {
		number: issue.number,
		title: issue.title,
		url: issue.url,
		author: issue.author?.login,
		createdAt: issue.createdAt,
		ageDays: days(issue.createdAt),
		assignees: issue.assignees.nodes.map((a) => a.login),
		labels: issue.labels.nodes.map((l) => l.name),
		comments: issue.comments.totalCount,
		mine: issue.assignees.nodes.some((a) => a.login === me)
	};
}

function buildState() {
	const me = viewer;
	const repos = config.repos.map((rc) => {
		const g = ghState[rc.repo] || {};
		const local = localStates[rc.repo] || { worktrees: [], branches: [] };
		const ledger = ledgerState(rc.repo);
		const prs = g.prs || [];
		const issues = (g.issues || []).map((i) => issueView(i, me));
		const open = new Map(prs.map((p) => [p.number, p]));
		const prState = (n) => (open.has(n) ? 'OPEN' : cache.prStates[`${rc.repo}#${n}`] || 'UNKNOWN');

		const cleanup = [];
		for (const w of local.worktrees) {
			const st = w.pr ? prState(w.pr) : null;
			w.prState = st;
			if (st === 'MERGED' || st === 'CLOSED') {
				cleanup.push({
					kind: 'worktree',
					label: path.basename(w.path),
					pr: w.pr,
					state: st,
					command: `git -C ${rc.path} worktree remove --force ${w.path}`
				});
			}
		}
		for (const b of local.branches) {
			const st = b.pr ? prState(b.pr) : null;
			b.prState = st;
			const inWorktree = local.worktrees.some((w) => w.branch === b.name);
			if ((st === 'MERGED' || st === 'CLOSED') && !inWorktree) {
				cleanup.push({ kind: 'branch', label: b.name, pr: b.pr, state: st, command: `git -C ${rc.path} branch -D ${b.name}` });
			}
		}

		// Contributor load: open PRs authored plus open issues authored or assigned.
		const load = new Map();
		const bump = (login, key, n) => {
			if (isBot(login) || login === me) return;
			if (!load.has(login)) load.set(login, { login, prs: [], issues: [] });
			load.get(login)[key].push(n);
		};
		for (const p of prs) bump(p.author, 'prs', p.number);
		for (const i of issues) {
			const people = new Set([i.author, ...i.assignees]);
			for (const who of people) bump(who, 'issues', i.number);
		}

		const reportFor = (n) => ledger.reports.find((r) => r.target === String(n));
		const decorate = (p) => ({
			...p,
			running: ledger.running.filter((r) => r.target === String(p.number)).map((r) => r.skill),
			lastReport: reportFor(p.number) || null
		});
		const bucket = (b) => prs.filter((p) => p.bucket === b).map(decorate);

		return {
			repo: rc.repo,
			path: rc.path,
			fetchedAt: g.fetchedAt || null,
			error: g.error || local.error || null,
			counts: { prs: prs.length, issues: issues.length },
			needsYou: bucket('needsYou'),
			unreviewed: bucket('unreviewed'),
			waitingOnAuthor: bucket('waitingOnAuthor').sort((a, b) => b.waitedDays - a.waitedDays),
			readyToMerge: bucket('readyToMerge'),
			drafts: bucket('drafts'),
			mine: bucket('mine'),
			ci: g.ci || [],
			issues: {
				untriaged: issues.filter((i) => !i.assignees.length),
				assignedToMe: issues.filter((i) => i.mine),
				filedByScout: ledger.notes.filter((n) => n.skill === 'scout')
			},
			contributors: [...load.values()]
				.map((c) => ({ ...c, total: c.prs.length + new Set(c.issues).size }))
				.filter((c) => c.total >= 2)
				.sort((a, b) => b.total - a.total),
			running: ledger.running,
			reports: ledger.reports,
			notes: ledger.notes,
			local: { worktrees: local.worktrees, branches: local.branches, cleanup }
		};
	});
	return { me, lastPoll, pollSeconds: config.pollSeconds, started: STARTED, polling, repos };
}

// ---------------------------------------------------------------- HTTP + SSE

const clients = new Set();
let lastSent = '';
function broadcast(force = false) {
	const json = JSON.stringify(buildState());
	if (!force && json === lastSent) return;
	lastSent = json;
	for (const res of clients) res.write(`event: state\ndata: ${json}\n\n`);
}

function allowedHost(req) {
	const host = (req.headers.host || '').split(':')[0];
	return host === 'localhost' || host === '127.0.0.1';
}

const server = http.createServer((req, res) => {
	// Refuse other Host headers, so a web page can't reach this through DNS rebinding.
	if (!allowedHost(req)) {
		res.writeHead(403).end('forbidden');
		return;
	}
	const url = new URL(req.url, 'http://localhost');
	if (url.pathname === '/' || url.pathname === '/index.html') {
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
		res.end(fs.readFileSync(path.join(HERE, 'index.html')));
	} else if (url.pathname === '/health') {
		res.writeHead(200, { 'content-type': 'application/json' });
		res.end(JSON.stringify({ ok: true, pid: process.pid, started: STARTED, port: config.port }));
	} else if (url.pathname === '/api/state') {
		res.writeHead(200, { 'content-type': 'application/json' });
		res.end(JSON.stringify(buildState()));
	} else if (url.pathname === '/events') {
		res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
		res.write(`event: state\ndata: ${JSON.stringify(buildState())}\n\n`);
		clients.add(res);
		req.on('close', () => clients.delete(res));
	} else if (url.pathname === '/api/report') {
		const p = path.resolve(url.searchParams.get('path') || '');
		if (!p.startsWith(ROOT + path.sep) || !p.endsWith('.md') || !fs.existsSync(p)) {
			res.writeHead(404).end('not found');
			return;
		}
		res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8' });
		res.end(fs.readFileSync(p));
	} else if (url.pathname === '/api/refresh' && req.method === 'POST') {
		pollGitHub();
		res.writeHead(202).end('refreshing');
	} else {
		res.writeHead(404).end('not found');
	}
});

// Heartbeat so proxies and the Simple Browser keep the stream open.
setInterval(() => {
	for (const res of clients) res.write(': ping\n\n');
}, 25_000);

// Ledger changes (a skill starting or finishing) show up within a second.
let watchTimer = null;
fs.mkdirSync(ROOT, { recursive: true });
fs.watch(ROOT, { recursive: true }, (_e, file) => {
	if (file && file.startsWith('.cache')) return;
	clearTimeout(watchTimer);
	watchTimer = setTimeout(() => broadcast(), 300);
});

server.on('error', (e) => {
	console.error(`server error: ${e.message}`);
	process.exit(1);
});

server.listen(config.port, '127.0.0.1', () => {
	console.log(`maintainer dashboard on http://localhost:${config.port} (pid ${process.pid})`);
	pollGitHub();
	setInterval(pollGitHub, Math.max(30, config.pollSeconds) * 1000);
});
