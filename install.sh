#!/usr/bin/env bash
# Symlink each skill in this repo into ~/.claude/skills/<name>.
# Re-run after adding a skill. Existing links are refreshed; anything else is left alone.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
dest="${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}"
mkdir -p "$dest"

for skill_md in "$repo"/*/SKILL.md; do
	dir="$(dirname "$skill_md")"
	name="$(basename "$dir")"
	target="$dest/$name"

	if [ -L "$target" ]; then
		ln -sfn "$dir" "$target"
		echo "updated  $name"
	elif [ -e "$target" ]; then
		echo "skipped  $name ($target exists and is not a symlink)" >&2
	else
		ln -s "$dir" "$target"
		echo "linked   $name"
	fi
done
