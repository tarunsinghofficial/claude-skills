# Issue format

Use this for issues the skills draft: new problems found by `scout`, follow-ups from a
review, and issues the user asks to file.

## Before drafting

- Search for duplicates, closed issues included. Issues closed as "not planned" and the
  user's own closures count, because re-filing those undoes a decision.
  `gh issue list --repo <r> --state all --search "<keywords>"`
- Check open PRs that might already cover it.
- Check which labels exist with `gh label list --repo <r>`. Use only those. Ask before
  creating a new label, because a new label shows up for everyone.
- Confirm the problem against the default branch's code and cite `file:line`. An issue
  that can't point at the code isn't ready.

## Template

```markdown
> [!NOTE]
> **Please don't pick this up: I'm already working on it.**

### Problem

<What a user or developer sees, in a few sentences. Then the cause, with `file:line`.
Link related issues or PRs.>

### Plan

1. <Concrete step, naming the files, functions or commands involved.>
2. <...>

### Done when

- <Checkable outcome, including the tests that prove it.>

### Open questions

- <Decisions that need someone else, such as product calls or limits to confirm.>
```

- Include the NOTE only when the user is filing the issue for themselves and is working
  on it now. A backlog issue meant for contributors leaves it out.
- Leave out "Plan" when the fix isn't decided yet, and "Open questions" when there are
  none.
- Titles say what's wrong, plainly. Use the repo's own style; for example
  `bug(area): ...` if that's what other issues use.
- Each issue has to make sense on its own: a reader who never saw the review or the
  session should be able to act on it.
- Keep plans the user wants private out of public comments. For example, if they say
  "don't mention the new approach", write "we'll open a new issue for it".

## Filing

File only after the user signs off on the draft (see `github-safety.md`). Include the
assignee and labels they agreed to. Then read the issue back and report its number and
link.
