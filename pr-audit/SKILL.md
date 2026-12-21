---
name: pr-audit
description: >
  Independent, fresh-context audit of a GitHub pull request that asks whether it is the
  right change, not just whether the code works: restates the problem from the issue
  before reading the diff, checks approach and scope, checks the repo's own
  conventions rule by rule, runs the app on the default branch and on the PR, and looks
  for signs the author doesn't understand their own change. Read-only. Writes a report,
  never to GitHub. Use when the user wants an audit, a deep, second or dedicated review
  pass, a check against codebase conventions, a check on a suspected AI-generated PR,
  or "is this actually the right fix?". pr-review --deep calls it.
argument-hint: "<PR number or URL>"
---

# PR audit

A normal review reads the diff and asks "does this work?". That keeps it anchored on the
author's framing: it checks their solution, not the problem. An audit starts from the
problem, works out what a good fix would look like, and only then compares the PR with
that.

## Run it fresh

The audit is useful only if it isn't steered by earlier conclusions. If this session
already reviewed the PR, or discussed the author or the fix, don't audit inline. Start a
`general-purpose` subagent (not a fork, which would inherit this context) and give it
only the PR reference, the repo path and the instruction to follow this skill. If
subagents aren't available, tell the user to run `/pr-audit <n>` in a new session.

The audit is **read-only**. It writes its report to the ledger (`shared/ledger.md`),
which keeps it after the session and shows it on the dashboard. It doesn't comment,
review, label or post anything. The user decides what to do with the report. When you
start the subagent, log the run's start yourself and give the subagent the report path;
end the run when it returns.

Shared references in `shared/` next to this file: `verification.md` (worktree, running
things, pitfalls), `comment-format.md` (Blockers / Important / Nits) and `ledger.md`
(report location and run events).

## Step 1: The problem, before the diff

Read the linked issue and its comments, but not the diff or the PR body yet. Write down:

- who is affected and what they see;
- the expected behaviour;
- where the cause probably is, after reading the default branch's code;
- what a minimal fix would touch: which files, and which existing helpers or components
  it would reuse;
- what would show it's fixed, such as a test or a manual check.

Searching the codebase for the existing patterns is part of this step. Look for a helper,
component or convention that already does nearly the same thing. Writing the prediction
down first is what makes the comparison in Step 2 honest.

## Step 2: Compare the PR with the prediction

Now read the PR body, the full diff and its commits.

- **Does it solve the problem in Step 1?** All of it, or only the case in the issue's
  repro? Sibling places with the same bug?
- **Scope:** the files touched compared with the files predicted. Note unrelated changes,
  new abstractions with one caller, and edits to shared or design-system components that
  a call-site change would have handled.
- **Growth across rounds:** if earlier reviews asked for changes, did the fixes stay small
  and targeted, or did each round add patches on top? Compare commit sizes, and look for
  code that only makes sense as a reaction to a review comment.
- **Approach:** did it reuse what the codebase already has? Would a maintainer of this
  repo have built it this way?

## Step 3: Conventions, rule by rule

Build a checklist from the repo's own written rules: root and directory `CLAUDE.md` from
the default branch, `CONTRIBUTING.md`, the PR template, and lint rules that are only
partly enforced. Mark each rule that applies as pass, fail or not applicable, with
evidence (`file:line`). Typical areas are language rules for new files, the UI component
library and design tokens, state management, i18n (were new strings added to every
locale, or only some?), test location and style, and commit or PR hygiene.

Stick to what the repo writes down. Taste that isn't in a rule can go in Nits, marked as
an opinion.

## Step 4: Run it for real

Tests in a simulated DOM don't show what a user sees. Start the app (use the project's
run skill, or the dev server against the real backends in its env file):

1. Reproduce the bug on the default branch.
2. Check the fix on the PR, including the sibling cases from Step 1.
3. For UI, check narrow and wide layouts, dark mode and keyboard use where they matter.

Take screenshots where they add evidence. Write down anything you couldn't run, and why.
A missing backend or API key is a fact to report, not a reason to skip quietly.

## Step 5: Does the author understand their change?

Gather evidence, not impressions. Signals that count:
- the PR description claims things the diff doesn't do, or misses things it does;
- comments or names explain behaviour the code doesn't have;
- tests that can't fail (vacuous assertions, mocks that always pass), or that test the
  implementation rather than behaviour;
- review replies that paraphrase the reviewer without engaging with the cause;
- a fix that solves what the reviewer raised but not what the issue asked for;
- an admission of not running it ("I haven't checked it in the app").

How fast the author turned it around, how many PRs they have, or that they used AI isn't
evidence by itself. Many good contributors use AI.

If the signals add up, recommend asking the author to explain, in their own words, why
the bug happened and why the fix is correct. Draft that question. If the repo has a
written AI-use policy (often in CONTRIBUTING), quote the relevant line so the ask rests on
policy, not suspicion.

## Report

Write the report to the ledger path for this run (`shared/ledger.md`; start a run if
you weren't given a path) and summarize it for the user. End the run with the
"Right fix?" answer and the recommendation as the verdict, for example
`Yes, with changes · Request changes`.

1. **Right fix?** Yes / Yes, with changes / No, a different approach is needed. Give one
   paragraph of reasons. Keep this separate from whether the code is correct.
2. **The problem as you understood it** (Step 1) and how the PR compares (Step 2).
3. **Findings** in Blockers / Important / Nits (`shared/comment-format.md`), each with
   evidence.
4. **Conventions checklist:** only the rules that apply.
5. **Run evidence:** what was run, what was seen, screenshots, and what couldn't be run.
6. **Understanding signals,** and the question to ask the author if one is needed.

Remove the worktree and any scratch files the audit created, unless a review worktree
already existed. In that case leave it as it was.
