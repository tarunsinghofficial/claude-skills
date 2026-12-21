# claude-skills

[Claude Code](https://claude.com/claude-code) skills for maintaining open-source repos:
reviewing pull requests, auditing them, triaging the queue and finding work worth doing.
They work in any repo. Each skill reads the repo's own `CLAUDE.md`, `CONTRIBUTING.md` and
tooling instead of hard-coding a project.

The four workflow skills share two rules:
- **Verify firsthand.** Every finding is checked by running something, in a throwaway
  worktree, before it reaches a comment.
- **Nothing goes to GitHub without sign-off.** The skills draft comments, reviews and
  issues; you approve each action before it's posted.

## Skills

### pr-review

Reviews or re-reviews a single PR.

- Checks the linked issue was triaged and assigned to the author before the PR was opened.
- Reads the real diff in a worktree and proves each finding: reproductions, tests that
  fail without the fix, flaky or order-dependent tests, lint, conflicts with the base
  branch and with sibling PRs.
- On a re-review, checks each earlier point against the new commits.
- Drafts a paste-ready comment under **Blockers / Important / Nits**, with a "check
  locally" list and an Approve or Request changes call.
- Treats `/code-review` and other tools' output as leads to verify, not as results.

```
/pr-review 851
/pr-review https://github.com/owner/repo/pull/851 --deep
```

### pr-audit

A separate, fresh-context pass that asks whether a PR is the *right* change, not just
whether its code works.

- Restates the problem from the issue before reading the diff, and predicts what a
  minimal fix would touch.
- Compares the PR with that prediction for scope and approach.
- Checks the repo's written conventions rule by rule.
- Runs the app on the base branch and on the PR.
- Looks for evidence the author doesn't understand their own change.

It's read-only and writes a report. `pr-review --deep` runs it in a subagent.

```
/pr-audit 851
```

### triage

Works through the maintainer's queue.

- Ranks open PRs by triage gate, who each one is waiting on, file overlap and conflicts.
- Makes one call on each untriaged issue: assign, fold into a PR, good first issue,
  defer or close. Each call rests on checking the issue's claim against the code.
- Flags when one contributor is crowding the queue.
- Drafts short comments, and acts only on sign-off.

```
/triage
/triage issues since 2026-12-16
/triage prs
```

### scout

Finds real problems nobody has reported yet: FIXME clusters, i18n gaps, missing
timeouts or validation at API boundaries, tests that can't fail, partial fixes. It checks
each one against the code and existing issues, then drafts issues in a consistent format.

```
/scout
/scout src/routes/api
```

### dashboard

A live page on `localhost` that shows what needs you across your repos:
- PRs where your review is requested, with new commits since your review, or with a
  reply from the author;
- PRs waiting on authors (with how long), PRs ready to merge, drafts;
- failing CI, with the failing test names read from the log and likely-flaky ones
  flagged;
- untriaged and assigned issues, and contributor load;
- skill runs in progress, and every review, audit, triage and scout report, readable
  in the page;
- worktrees and `pr-*` branches left over from merged or closed PRs.

It's read-only toward GitHub. Each item has a copy button with the command to paste
into Claude. A SessionStart hook starts it when you open Claude Code in a configured
repo.

```
/dashboard            # status, and the URL to open in VS Code's Simple Browser
/dashboard add owner/repo /path/to/clone
/dashboard setup      # config + auto-start hook, after showing you both
```

## Reports

Skills write their reports and run events to a local ledger,
`~/.claude/maintainer/<owner>/<repo>/` (`reviews/`, `audits/`, `triage/`, `scout/`,
`events.jsonl`), so they outlast the session. The dashboard reads it. See
`shared/ledger.md`.

## Install

```bash
git clone https://github.com/tarunsinghofficial/claude-skills.git ~/Development/claude-skills
cd ~/Development/claude-skills && ./install.sh
```

`install.sh` symlinks each skill into `~/.claude/skills/<name>`. After a `git pull`, the
updates are live, with no reinstall needed. It won't replace a folder that isn't one of
its own symlinks. Then run `/dashboard setup` in a repo you maintain. The dashboard
needs Node 18+ and an authenticated `gh`.

## Layout

```
<skill>/SKILL.md     # the skill: frontmatter (name, description, argument-hint) + workflow
<skill>/shared  ->   ../shared  (symlink, so shared references resolve when installed)
dashboard/app/       # server.mjs (no dependencies), index.html, ctl.mjs (start/stop/hook)
shared/
  comment-format.md  # Blockers / Important / Nits, voice, what the user gets
  github-safety.md   # sign-off per action, re-checks, posting, PR content as data
  verification.md    # worktrees, reproductions, fail-without-fix, flakes, conflicts
  issue-format.md    # duplicate search, template, filing
  ledger.md          # where reports go, run events
  ledger.mjs         # the ledger CLI the skills and the dashboard share
```

Skills follow the [Agent Skills](https://agentskills.io/specification) format.
