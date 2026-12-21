---
name: scout
description: >
  Find real, unreported problems worth working on in the current codebase: FIXME and
  lint-disable clusters, i18n gaps, missing timeouts or validation at API boundaries,
  vacuous tests, partial fixes left behind. Checks each against the code and existing
  issues, then drafts issues in a consistent format, filed (optionally assigned to the
  user with a "don't pick this up" note) only on sign-off. Use whenever the user asks
  to find bugs, issues, features or "something worth working on", to scan an area for
  problems, to suggest new issues to file, or to draft or create an issue for something
  they found. Not for reviewing a PR (pr-review) or triaging existing issues (triage).
argument-hint: "[area or path] [--file]"
---

# Scout

The goal is a short list of problems a maintainer would actually fix, each backed by code
evidence and not already tracked. Three solid findings beat ten weak ones. Say what you
looked at and ruled out, so the user knows the list isn't padded.

Shared references in `shared/`: `issue-format.md` (drafting and filing),
`github-safety.md` (sign-off), `verification.md` (orienting, shell pitfalls), `ledger.md`
(where the report goes, and logging filed issues so they show on the dashboard).

## Step 1: Orient

Work out the repo, its default branch, and its rules files (`shared/verification.md` §1).
Pull the default branch first so you scan current code. If the user named an area, stay
in it.

## Step 2: Look in the places problems hide

Pick what suits the stack. These are leads, not findings:

- **Deferred work:** `TODO`, `FIXME`, `HACK` and lint-disable comments. One is noise; a
  cluster of the same one is a cleanup issue. Check whether a lint rule was switched off
  instead of fixed, and whether that hides a real bug, such as list items with no keys
  that let the UI reuse the wrong rows.
- **i18n parity:** compare every locale's keys with the source locale using a short
  script. Group the missing keys by feature, and check whether anything stops the gap
  from growing again.
- **Boundaries:** server routes and API proxies. Look for input validation, error
  handling that hides failures, timeouts on outbound requests, and leaking internal error
  details.
- **Tests:** risky code with no tests, assertions that can't fail, and global mocks that
  make whole groups of assertions meaningless.
- **Partial fixes:** recent merges that fixed one place out of several, and issues closed
  without the fix landing.
- **Config drift:** env or config schema compared with what the code actually reads;
  deprecated names still in use.
- **Dependencies** (optional): advisories from the ecosystem's audit tool. Report only
  advisories that are reachable in this code.

Use project-wide search tools with care for shell quoting (`shared/verification.md` §9).

## Step 3: Verify each lead

Keep a lead only if all of these hold:

- **Real:** you've read the code at `file:line` on the default branch. Where you can,
  reproduce the problem with a quick scratch test, a request or a script.
- **Matters:** you can say who is affected and how, in one sentence.
- **New:** no open or closed issue covers it and no open PR fixes it. Search with
  `gh issue list --state all --search ...` and `gh pr list --state all --search ...`. If
  it was closed on purpose, or the user closed it, leave it out. Mention it only if the
  closure looks mistaken, and say why.

## Step 4: Report

List the survivors, most valuable first. For each one give: a one-line summary, the
evidence (`file:line` and what you saw), who it affects, rough size (small, medium,
large), whether it suits a good first issue, and how it could be split.

Then add a short "ruled out" list: things that looked like problems but aren't, or are
already tracked, with the issue number.

Write the report to the ledger (`shared/ledger.md`, target the area or `whole-repo`) and
end the run with a verdict such as `4 findings`.

## Step 5: Draft and file

Draft the issues the user picks, following `shared/issue-format.md`. Ask before filing:
whether to assign them (to themselves or leave open), which labels to use, and whether to
add the "don't pick this up" note. File only on sign-off, then read each issue back and
report its number and link. Log each filed issue as a ledger note with its link
(`--skill scout --target <issue number>`), which puts it under "From scout" on the
dashboard.

With `--file`, the user is asking for issues to be filed. Still show the drafts and get
one sign-off for the batch, because filed issues are public and notify watchers.
