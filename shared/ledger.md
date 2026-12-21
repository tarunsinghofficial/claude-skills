# The ledger: durable reports and run events

Every skill run that produces a report records it in the ledger, so reports survive the
session and the dashboard can show what's running and what each run concluded. The
ledger lives at `~/.claude/maintainer/<owner>/<repo>/` (or under `$MAINTAINER_HOME`):

```
events.jsonl     one JSON event per line: start, end, note
reviews/         pr-review reports      pr-<n>-<yyyymmdd-hhmm>.md
audits/          pr-audit reports
triage/          triage reports
scout/           scout reports
```

Use `shared/ledger.mjs` (next to this file). It needs only Node.

## In a skill run

1. **At the start**, once the repo is known (`owner/name`):

   ```bash
   node <skill-base>/shared/ledger.mjs start --repo <owner/name> --skill <skill> --target <pr-or-topic>
   ```

   It prints `{"id": "...", "report": "/abs/path.md"}`. Keep both. `--target` is the PR
   or issue number, or a short topic for triage and scout (`issues-since-2026-12-16`).

2. **Write the report** to that path. Use the skill's own report format. Start the file
   with a one-line title and the verdict, so it reads well in the dashboard's viewer.

3. **At the end**, whether it succeeded or not:

   ```bash
   node <skill-base>/shared/ledger.mjs end --id <id> --verdict "<short verdict>" --summary "<one line>" [--status failed]
   ```

   The verdict is what a maintainer would act on: "Approve", "Request changes", "Gate
   failed", "Right fix, with changes", "3 issues to file". Keep it under about 25
   characters. The summary is one line of the main reason.

4. **After an approved GitHub action** (a review posted, an issue filed, someone
   assigned, a PR merged or closed), log it with its link:

   ```bash
   node <skill-base>/shared/ledger.mjs note --repo <owner/name> --skill <skill> --target <n> --summary "Requested changes on #851" --url <link>
   ```

   Log only what actually happened, after reading it back from GitHub.

## Rules

- The ledger is local and private. It's fine to quote PR content in reports, but keep
  the user's personal details out of anything that is later posted.
- Never put a report only in the scratchpad: the scratchpad is cleared on reboot.
- If `ledger.mjs` fails, say so and keep going with the review. The ledger is a record,
  not a gate.
- Subagents get the report path to write to. Only the run that called `start` calls
  `end`.
