---
name: triage
description: >
  Maintainer triage for a GitHub repo's open PRs and issues: rank the review queue
  (triage gate, who it's waiting on, file overlap, conflicts) and make a decisive call on
  each untriaged issue (assign, fold into a PR, good first issue, defer, close), after
  checking each claim against the code. Drafts concise comments and acts only on
  sign-off. Use whenever the user asks which PRs to review first, what's waiting on them,
  to check new, unassigned or recent issues, what to assign or close, or to "be
  aggressive" about the backlog. Also when a contributor seems to be flooding the queue.
  For one PR's code, use pr-review.
argument-hint: "[prs | issues] [since YYYY-MM-DD] [author]"
---

# Triage

Triage decides where the maintainer's limited time goes. Each item gets one clear
recommendation with a reason. "It depends" isn't a recommendation. Ranking and calls are
based on things you've checked: the code, the timeline, the diff. Titles alone aren't
enough.

Shared references in `shared/`: `github-safety.md` (sign-off and re-checks before any
action), `verification.md` (orienting, overlap and conflict checks), `issue-format.md`
(if a new issue comes out of triage), `ledger.md` (where the report goes, and logging
each approved action so it shows on the dashboard).

With no argument, do both parts: PRs first, then issues.

## Part A: The PR queue

Collect the open PRs and their state:

```bash
gh pr list --repo <r> --state open --limit 100 --json number,title,author,createdAt,updatedAt,isDraft,reviewDecision,mergeable,additions,deletions,changedFiles,closingIssuesReferences,statusCheckRollup
```

For each PR, find out:

1. **Triage gate:** was the linked issue assigned to the author before the PR was opened
   (issue timeline compared with the PR's `createdAt`)? Was it labeled or confirmed by a
   maintainer? Did others ask for it first? Is the claim real (`file:line`)?
2. **Who it's waiting on:** compare the user's latest review with the latest commit. If
   the user's review is newer, it's waiting on the author. If commits came after the
   review, it's waiting on the user for a re-review. Also count unresolved review
   threads.
3. **Overlap:** list the files each PR touches
   (`gh pr diff <n> --repo <r> --name-only`). PRs that touch the same files decide the
   merge order; say which should land first and why.
4. **Health:** conflicts, CI, size, and whether it's a draft.

Rank with the reasons visible:
- real bugs that pass the gate and have waited longest go first;
- quick wins next, especially ones that unblock other PRs;
- large PRs, conflicting ones and ones that fail the gate go last or are held. A
  2,000-line feature without an agreed design gets a request for one, not a review.

Give a table (PR, what it is, gate, waiting on, overlaps, call) and then the order to
review in.

## Part B: Issues

Collect untriaged issues, by default open and unassigned in the given window:

```bash
gh issue list --repo <r> --state open --search "no:assignee created:>=<date>" --limit 100 --json number,title,author,createdAt,labels,comments
```

Read each issue in full, comments included. Check its claim against the default branch's
code and cite `file:line`. Then pick **one** call:

| Call | When |
|---|---|
| **Assign to <who>** | Real and wanted, and the person asking has earned it. Look at their merged PRs (`gh pr list --author <login> --state merged`). |
| **Fold into PR #x** | The same author and the same fix as an open PR. Ask them to do it there and add "Closes #<issue>". |
| **Good first issue, leave unassigned** | Real, small and well-defined, but the requester already has a full queue. Leave it for someone new. |
| **Defer** | Needs a product decision or design agreement first, or overlaps other work. Say who decides. |
| **Close (not planned / duplicate)** | Not worth the complexity, already covered, or not a bug under the current design. Give the reason in one or two sentences. |

When a call touches another item (the same files, the same author queue, one issue
blocking another), say so: "merge #859 first; #846 can rebase on its pattern".

### Contributor load and fairness

Count each author's open PRs and issues in the window. If one contributor dominates, say
so plainly. Recommend holding their new items until their open PRs land, so others get
room. Note issues where someone else asked first. This is about fairness to the queue,
not a judgment of the person.

## Draft, then act

For each recommended action, draft a **short** comment, one to three sentences:

- **Assign:** confirm the claim briefly with `file:line`, then say "Assigned to you,
  @<login>."
- **Hold:** say what it's waiting on and why.
- **Close:** thank them, give the reason, and say what happens next if anything does.
  Keep plans the user wants private out of it. "We'll open a new issue for it" is enough.

Present everything together, then wait. When the user signs off, do exactly what they
approved (`shared/github-safety.md`), using `--body-file` for each comment. Read the
results back (state, assignees, labels) and report them in a short table. Log each
action that happened as a ledger note with its link.

## Report

A table for each part, a one-line reason for each item, and the open decisions the user
needs to make. Mention anything you couldn't check, such as a project board you lack the
token scope to read.

Write the report to the ledger (`shared/ledger.md`, target such as `prs` or
`issues-since-2026-12-16`) and end the run with a short verdict, such as
`3 to review · 2 to close`.
