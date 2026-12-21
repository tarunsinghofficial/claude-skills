---
name: dashboard
description: >
  Local maintainer dashboard: a live page on localhost that tracks the open PRs that
  need the user (review requested, new commits since their review, author replies),
  PRs waiting on authors, PRs ready to merge, failing CI with likely-flaky tests,
  untriaged and assigned issues, contributor load, skill runs in progress, and every
  review, audit, triage and scout report. Start, stop, check or open it, add a repo to
  it, or set up its auto-start hook. Use whenever the user asks for the dashboard, the
  tracker, "what's on my plate", "what needs me", where a report or audit is, or wants
  to see the review queue at a glance.
argument-hint: "[start | stop | restart | status | open | add <owner/repo> <path> | setup]"
---

# Dashboard

A local web page that shows the maintainer's queue and the skills' work, updated live.
It is read-only toward GitHub: it never comments, reviews, merges or assigns. Each item
has a copy button with the command to paste into Claude (`/pr-review 865`), so every
action still goes through the user's sign-off.

Files, next to this one:
- `app/server.mjs`: the server. Polls GitHub through `gh`, reads the local clones and
  the ledger, pushes state to the page over Server-Sent Events. Binds to 127.0.0.1 only.
- `app/index.html`: the page (Tailwind from its CDN, no build step).
- `app/ctl.mjs`: `start | stop | restart | status | hook`.
- `shared/ledger.mjs` and `shared/ledger.md`: where reports and run events live, and how
  the other skills write them.

Config lives outside this repo, at `~/.claude/maintainer/config.json` (or
`$MAINTAINER_HOME/config.json`):

```json
{
  "port": 4317,
  "pollSeconds": 75,
  "staleRunHours": 12,
  "repos": [{ "repo": "owner/name", "path": "/absolute/path/to/local/clone" }]
}
```

## Commands

Run from this skill's folder (`<base>` is the skill's base directory).

- **start / stop / restart / status:** `node <base>/app/ctl.mjs <cmd>`. `start` does
  nothing if it's already running.
- **open:** start it, then tell the user to open `http://localhost:<port>` with
  **Simple Browser: Show** from VS Code's command palette (or any browser).
- **add `<owner/repo>` `<path>`:** check the path is a git clone of that repo
  (`git -C <path> remote -v`), add it to `repos` in the config, then `restart`.
- **setup:** first-time install. Create the config with the current repo if there
  isn't one, then add the SessionStart hook (below). Show the user the config and the
  hook before writing either, since the hook goes into their Claude Code settings.

## The auto-start hook

A SessionStart hook in the user's Claude Code settings (`~/.claude/settings.json`) starts
the dashboard when a session opens inside a configured repo or one of its worktrees,
and does nothing anywhere else:

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "node ~/.claude/skills/dashboard/app/ctl.mjs hook", "timeout": 10 }] }
    ]
  }
}
```

The hook never fails the session: errors are swallowed. When it starts or finds the
dashboard it prints one line of context with the URL.

## What the panels mean

- **Needs you:** a review is requested from the user, there are commits after their
  last review, the author replied after it, or the user approved but CI fails or it
  conflicts.
- **Unreviewed:** open, not a draft, no review from the user yet.
- **Waiting on author:** the user's latest review requested changes and nothing new has
  come in. Sorted by how long it has waited.
- **Ready to merge:** the user approved the current head, CI is green, no conflicts.
- **Failing CI:** test names are read from the failed job log. A failing test in a file
  the PR doesn't touch, or one that also fails on another PR, is marked likely flaky.
  That's a lead, not a verdict: confirm by running it (`shared/verification.md` §5).
- **Running now / Reports / Activity:** from the ledger. A run that started more than
  `staleRunHours` ago without finishing is shown as "never finished".
- **Local cleanup:** worktrees and `pr-*` branches whose PR is merged or closed, with
  the command to remove each. Removing them is the user's call.

## Troubleshooting

- Not loading: `node <base>/app/ctl.mjs status`, then read `~/.claude/maintainer/dashboard.log`.
- A repo shows an error: usually `gh auth status`, or a wrong `path` in the config.
- Port in use: change `port` in the config and `restart`.
