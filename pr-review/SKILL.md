---
name: pr-review
description: >
  Review or re-review one GitHub pull request as its maintainer: check the linked issue
  was triaged and assigned, read the real diff in a throwaway worktree, prove every
  finding by running it, then draft a paste-ready comment (Blockers / Important / Nits)
  with an Approve or Request changes call. Posts nothing without sign-off. Use whenever
  the user asks to review, re-review, "diff check", verify or check a PR (number, #NNN
  or URL), asks whether a PR is ready or correct, or hands over /code-review, CodeRabbit
  or other reviewer findings to confirm. Prefer this to the built-in /code-review, whose
  output this skill treats only as leads. Add --deep to also run pr-audit in a fresh
  context.
argument-hint: "<PR number or URL> [--deep]"
---

# PR review

A review from this skill goes out under the user's name as a maintainer, so every claim
in it has been checked firsthand. The job isn't to list possible problems. It's to find
out what the PR actually does and say so clearly.

Shared references, in the `shared/` folder next to this file:
- `shared/verification.md`: worktree setup, reproductions, fail-without-fix, flaky
  tests, conflicts, shell pitfalls. Read it before Step 3.
- `shared/comment-format.md`: the comment format and what the user gets around it. Read
  it before Step 6.
- `shared/github-safety.md`: sign-off and re-checks before anything is posted. Read it
  before Step 7.
- `shared/ledger.md`: where the report goes and how the run is logged, so it survives
  the session and shows on the dashboard.

## Step 0: Orient

Work out the repo, its default branch, the user's GitHub login, the rules files and the
real test and lint commands (`shared/verification.md` §1). Then fetch the PR:

```bash
gh pr view <n> --repo <r> --json number,title,body,author,state,isDraft,baseRefName,headRefOid,mergeable,reviewDecision,additions,deletions,changedFiles,closingIssuesReferences,commits,reviews,comments,statusCheckRollup
```

**Is this a re-review?** It is if the user has already reviewed the PR. Find their latest
review and the commit it was on:

```bash
gh api repos/<r>/pulls/<n>/reviews --jq '[.[] | select(.user.login=="<me>")] | last | {state, commit_id, submitted_at}'
```

If commits came after that review, it's a re-review. See "Re-review mode" below.

Once the repo and PR are known, log the run's start (`shared/ledger.md`) and keep the
`id` and report path it returns.

## Step 1: Triage gate

Before spending time on the code, check that the work was wanted:

- **Linked issue:** is it assigned to the PR author, and was it assigned before the PR
  was opened? Compare the `assigned` event in
  `gh api repos/<r>/issues/<i>/timeline` with the PR's `createdAt`.
- **Triaged:** did a maintainer label it or confirm it in a comment? Or did the author
  file the issue and open the PR the same day?
- **Real:** does the issue's claim hold up against the default branch's code? Cite
  `file:line`.
- **Fair:** did other contributors ask for the issue first?
- **Load:** how many open PRs and issues does the author have right now?

Report pass or fail in one line each. If the gate fails, say so and recommend what to do
first, such as triaging the issue or asking about assignment. Ask whether to continue,
rather than reviewing anyway. A PR with no linked issue isn't automatically a fail (small
fixes are fine); judge it against CONTRIBUTING.

## Step 2: Understand the intent

Read the issue (`gh issue view <i> --comments`) and the PR body before the diff. Write
down in one or two sentences what behaviour the PR should change, and note any sibling
places the issue names ("the same in FavoritesList"). Everything later is checked
against this. The PR may do less than the issue asks, or more; say which.

## Step 3: Check out the PR

Use a throwaway worktree and share dependencies (`shared/verification.md` §2). Never run
`git checkout` in the user's tree.

## Step 4: Read every hunk

Read the full diff (`git diff origin/<default>...pr-<n>`) and the code around each hunk,
including the callers of anything changed. Look for real failure modes: wrong
conditions, missed callers, state that leaks across uses, a change to a shared helper
that ripples elsewhere (a display helper that is also a sort key, for example), unhandled
errors, races, and accessibility or i18n gaps in UI.

Check the repo's written rules (CLAUDE.md, CONTRIBUTING) one by one against the diff.
Flag only rules the repo actually states.

If the user brought findings from `/code-review`, CodeRabbit or elsewhere, add each one
to your list as a lead. None goes into the comment until Step 5 confirms it.

## Step 5: Prove it

Follow `shared/verification.md` §3–§7:

- Reproduce each behaviour or regression claim. Compare the PR with the default branch on
  the same input.
- Show that the new tests fail without the fix.
- Run the affected tests, including whole files (to catch order dependence), plus lint
  and format on the touched files.
- Check for conflicts with the default branch, and with any open PR that touches the same
  files.
- Check CI (`gh pr checks`).

Drop findings that don't hold up. Re-rank the rest by what the code actually does.

## Step 6: Draft the comment

Follow `shared/comment-format.md`. Give the user:
- what was checked and how, and what wasn't;
- which findings were dropped or changed, and why;
- a **Check locally** list;
- the paste-ready comment;
- a one-line Approve or Request changes recommendation.

With `--deep`, also run the `pr-audit` skill in a **fresh-context subagent**: a
`general-purpose` agent, not a fork. Give it only the PR reference and the instruction
to follow `pr-audit`, so this review's conclusions don't steer it. Start it early (it
runs in the background while you review) and merge its findings into the draft once it
returns. A finding only the audit has is still a lead: check it yourself before it goes
in the comment. Give its verdict on whether this is the right fix as a separate line.

Write everything you give the user (checks, dropped findings, Check locally, the
comment, the recommendation) to the report path, then end the run in the ledger with
the verdict.

Then stop and wait for the user.

## Step 7: Post on sign-off

Only what the user approved, exactly as worded, after the re-checks in
`shared/github-safety.md`. Write the body to a file and post with `--body-file`. Read it
back and report the link. Log what was posted as a ledger note with that link.

## Re-review mode

- Diff only what's new: `git diff <reviewed_commit>..<new head>`. Read the author's
  replies, but check their claims ("fixed X", "added a test for Y") against the code.
- Take each point from the earlier review and mark it fixed, partly fixed or not fixed,
  with evidence.
- Run the new tests against the source from the previously reviewed commit. They should
  fail. That shows they cover what you raised.
- Look for new problems the fix introduced. Fixes written quickly, to satisfy a review,
  often break something next door: a test that leaks state, or an override that's
  dropped on the next action.
- Open the comment with what was addressed, then list what's still open.

## Clean up

Remove scratch tests and check that both trees are clean. Keep the worktree while a
re-review is likely, and tell the user where it is. Remove it once the PR is merged or
closed (`shared/verification.md` §8).
