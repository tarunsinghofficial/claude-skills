# Verifying firsthand

Any finding that reaches a comment has been checked by running something, or by reading
the code at the cited line on the current head. Findings from `/code-review`, CodeRabbit,
a subagent or another reviewer are leads to check. Treat them the same way even when
their output went straight to the user.

This matters because checking changes the conclusions. It turned "Important" findings
into non-issues, it showed PRs that didn't fix their own bug, and it uncovered tests that
could never fail.

## Contents

1. Orient in the repo
2. Check out the PR without touching the user's tree
3. Prove each claim
4. Show that new tests fail without the fix
5. Telling flaky tests from order-dependent ones
6. Lint, format and types on the touched files
7. Conflicts and sibling PRs
8. Clean up
9. Shell pitfalls (zsh)

## 1. Orient in the repo

Work these out from the repo; don't assume them:

```bash
gh repo view --json nameWithOwner,defaultBranchRef -q '.nameWithOwner + " " + .defaultBranchRef.name'
gh api user -q .login                                  # the user, for "my reviews" and "my PRs"
git log --oneline -20 origin/<default>                 # "Merge pull request #" lines mean merge commits;
                                                       # "(#123)" at the end means squash merges
```

Read the rules that apply: the root `CLAUDE.md`, and any in directories the PR touches,
taken from the default branch and not from the PR. Also `CONTRIBUTING.md`, the PR
template, and the lint and format config. Find the real commands in `package.json`
scripts, the `Makefile`, `pyproject.toml`, `go.mod` or the CI workflow files. The
project's own memory and CLAUDE.md may add rules; follow those as well.

## 2. Check out the PR without touching the user's tree

The user may have uncommitted work, so never check out the PR in their tree:

```bash
git fetch -q origin pull/<n>/head:pr-<n>
git worktree add -q ../<repo>-pr<n> pr-<n>
ln -s ../<repo>/node_modules ../<repo>-pr<n>/node_modules    # share dependencies, skip the install
```

Use the same idea for other ecosystems: point at the existing venv, or rely on the Go
module cache. If the PR changes dependencies, install properly in the worktree.

Running the app from such a worktree needs two more things:
- **Copy the env file** (`cp ../<repo>/.env ../<repo>-pr<n>/`) and check it against the
  project's schema or example. A variable missing there is the user's to fix in their own
  copy; tell them, and set it only in the worktree.
- **Dev servers may refuse files outside the project root.** Vite, for one, resolves the
  symlinked `node_modules` to its real path and blocks it, so the page loads without its
  client code. Allow that path in a worktree-only config change (Vite:
  `server.fs.allow: ['..']`), never committed, or install dependencies in the worktree.

To move an existing worktree to the PR's new head on a re-review:

```bash
git -C ../<repo>-pr<n> fetch -q origin pull/<n>/head && git -C ../<repo>-pr<n> checkout -q --detach FETCH_HEAD
```

## 3. Prove each claim

- **Behaviour claims:** write a scratch test next to the existing ones. Give it an
  obvious name such as `zz-repro-<n>.test.*` and copy the setup (mocks, render helpers)
  from a neighbouring test. Print the values that matter, and run it on the PR head and
  then on the default branch's version of the source. Delete it afterwards.
- **Regression claims:** compare the PR with the default branch on the same input. Quote
  both results, for example "develop: 11, 73, 120, 550; PR: 11, 550, 120, 73".
- **Claims about the running app:** run it. Use the project's run skill or dev server
  against the real backends from its env file, or `curl` the endpoint.
- **Claims about an API:** use the SDK's types or docs, or make a read-only request, and
  quote what it says.
- **Watch for mocks that make assertions meaningless.** For example, a global
  `localStorage` mock whose `getItem` always returns `undefined` passes any
  `toBeFalsy()` check. Assert on the mock's calls instead.

If a claim doesn't hold up, drop it. If it holds up but matters less than first stated,
re-rank it.

## 4. Show that new tests fail without the fix

A test that passes either way doesn't test the change. Put back the default branch's
source, keep the PR's tests, run them, then restore:

```bash
git checkout origin/<default> -- <source files the PR changed>
<test command> <the PR's test files>          # the new tests should fail
git checkout pr-<n> -- <dir>                  # restore the PR
git status --short                            # must be clean
```

On a re-review, do the same against the previously reviewed commit, so you know the new
tests cover the problems you raised.

## 5. Telling flaky tests from order-dependent ones

If a test fails, run it three ways before blaming the PR: on its own (`-t "<name>"`) three
times, with the whole file twice, and on the default branch. If it passes on its own and
fails with the whole file, it's order-dependent: an earlier test is leaving state behind.
Typical causes are a dialog unmounted before it finishes closing, fake timers that were
never restored, or a store that wasn't reset. To find the culprit, temporarily skip the
tests you suspect. A green CI doesn't rule this out, because timing differs between
machines.

## 6. Lint, format and types on the touched files

```bash
git diff --name-only -z origin/<default>...HEAD -- '*.js' '*.ts' '*.svelte' | xargs -0 npx eslint
git diff --name-only -z origin/<default>...HEAD -- '*.js' '*.ts' '*.svelte' | xargs -0 npx prettier --check
```

Change the globs and tools to suit the project. If a type checker reports errors, compare
with the default branch before blaming the PR: missing env files cause the same errors on
both.

## 7. Conflicts and sibling PRs

```bash
git merge-tree --write-tree --quiet pr-<n> origin/<default> >/dev/null && echo clean   # against the base
git merge-tree --write-tree --quiet pr-<a> pr-<b> >/dev/null && echo clean             # against another PR
gh pr diff <n> --repo <owner/repo> --name-only                                         # files it touches
gh pr checks <n> --repo <owner/repo>
```

## 8. Clean up

Remove scratch tests, then check that `git status` is clean in the worktree and in the
user's tree. When the PR is merged or closed, remove the worktree:

```bash
git worktree remove --force ../<repo>-pr<n> && git branch -D pr-<n>
```

`--force` is needed because of the dependencies symlink. It removes the link, not the
real folder. Keep the worktree while a re-review is likely, and tell the user it's
there.

## 9. Shell pitfalls (zsh)

- Unquoted globs fail with "no matches found", so write `--include='*.js'`, not
  `--include=*.js`.
- `$VAR` holding a list of files isn't split into words. Pipe a null-separated list into
  `xargs -0` instead.
- `gh ... --jq` doesn't accept jq's `--arg`. Put shell values into the filter itself, or
  pipe the output to `jq`.
