# CLAUDE.md

Guidance for editing the skills in this repo.

## Layout

- Each skill is a top-level folder with a `SKILL.md`: YAML frontmatter (`name` matching
  the folder, `description`, optional `argument-hint`), then the workflow.
- Shared references live in `shared/`. Each skill has a `shared -> ../shared` symlink, so
  `shared/<file>.md` resolves from the skill's own folder, including when it's installed
  in `~/.claude/skills/` by symlink. Add the same symlink to any new skill
  (`ln -s ../shared <skill>/shared`).
- `install.sh` symlinks every skill into `~/.claude/skills/`.
- Reports and run events go through `shared/ledger.mjs` into `~/.claude/maintainer/`
  (`shared/ledger.md`). Any skill that produces a report logs its run there; the
  dashboard reads it.
- `dashboard/app/` is plain Node and one HTML page: keep it dependency-free and
  read-only toward GitHub. Per-user settings (repos, port) live in
  `~/.claude/maintainer/config.json`, never in this repo.

## Writing rules

- Skills must stay project-agnostic. Work out the repo, default branch, commands and
  rules at run time; don't name a particular project or org. Project-specific rules
  belong in that project's CLAUDE.md or memory.
- The description is what triggers the skill. Say what it does and the phrases that
  should trigger it, and keep it under 1024 characters.
- Explain why a step matters rather than writing MUST in capitals. Keep `SKILL.md` under
  about 300 lines, and move detail into `shared/` or a skill's own `references/`.
- Two rules are the point of these skills; don't weaken them in any skill:
  - findings are verified firsthand before they reach a comment;
  - nothing is written to GitHub without the user's sign-off for that action.

## Testing

Test cases go in `<skill>/evals/<case-name>/`, in the folder layout `claude plugin eval`
reads. Run them with the skill-creator skill. A review skill's test cases must not post
to GitHub: run them in report-only mode, and check that no writes happened.

## Commits

One short subject line, with no body or trailers.
