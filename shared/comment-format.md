# Review comment format

Every PR review comment these skills draft follows this format. It goes out under the
user's name as a maintainer, so it should read like a note from a busy, friendly person.
It shouldn't look like output from a tool.

## Structure

```markdown
Thanks @<author> — checked this out locally. <One or two sentences on what you verified
holds up: the fix works, the new test fails without it, and so on. Facts, not praise.>

**Blockers**
- <What's wrong, the concrete repro or evidence that settles it, and the fix. If there's
  more than one reasonable fix, name the options in a sentence.>

**Important**
- <Real issues that don't block the merge: missing or vacuous tests, design concerns,
  a sibling place the PR missed.>

**Nits**
- <Small things, one line each.>

<Closing line: "Approving." / "Requesting changes for <the blocker>. The rest is small.">
```

- Always include all three headings, in this order, and write `None.` under an empty
  one. The user scans straight to Blockers, so they need to find it in the same place
  every time.
- Sort findings by what they actually do, not by how sure the first reviewer sounded.
  A blocker is something that breaks real behaviour for users, or a test that can't
  fail. Coverage and design go under Important. Cosmetic things are Nits.
- On a re-review, open with what changed: "Re-checked: X and Y are fixed." Then list only
  what's still open or new.
- A process note, such as "please wait for the issue to be assigned before opening a
  PR", goes in one line at the end, and only when it applies.

## Voice

- Plain, warm and direct. Say what you need in the first lines.
- Leave out what GitHub already shows: CI results, lists of checks that passed, merge
  status, a "Verdict:" line. The review state says approve or request changes.
- Don't comment on the person: not their PR count, not that they're new, not that they
  used AI. Review the code. If AI use is the real problem, raise it through the repo's
  written policy, quoted, and with the user's agreement.
- Put code identifiers in backticks. Write `@handle` only for real GitHub users you mean
  to notify, and use backticks for anything else that starts with `@`.
- Give evidence that the author can run: a repro, a failing case, the numbers you saw,
  such as "develop: 11, 73, 120, 550; this PR: 11, 550, 120, 73".
- Length: aim for under about 150 words for an approval and under about 350 for a request
  for changes. If it's longer, cut the evidence down to what the author needs in order
  to act.

## What the user gets alongside the comment

Give the comment inside a fenced `markdown` block so it can be pasted. Around it, give
the user (not the author):

1. **What was checked, and how.** Real diff, tests, fail-without-fix, reproductions,
   lint, conflicts. Also what wasn't checked, such as "not opened in a browser".
2. **What changed from the first findings.** Which ones were dropped or re-ranked after
   checking, and why.
3. **Check locally.** The screens or flows the user should click through themselves, with
   concrete repro data (an ID, an input, the config needed). Or say that nothing needs a
   manual check.
4. **A one-line recommendation:** Approve or Request changes. Give it every time, without
   being asked.

Then stop and wait. Posting needs the user's sign-off; see `github-safety.md`.
