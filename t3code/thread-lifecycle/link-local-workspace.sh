#!/usr/bin/env bash
# Link AGENTS.local.md and .scratch from the main checkout when they exist.
set -u

worktree=${T3CODE_WORKTREE_PATH:-$PWD}
root=${T3CODE_PROJECT_ROOT:-}

# Without T3, find the main checkout from the common git directory.
if [ -z "$root" ]; then
  common=$(git -C "$worktree" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || exit 0
  root=$(dirname "$common")
fi

[ "$(realpath "$root")" = "$(realpath "$worktree")" ] && exit 0

link_entry() {
  local entry=$1
  local dest=$worktree/$entry
  local common

  # Keep any existing entry, including a broken symbolic link.
  if [ -e "$dest" ] || [ -L "$dest" ]; then
    return
  fi

  ln -sT "$root/$entry" "$dest" || return
  echo "Linked $entry from $root"

  # Ignore the link in this clone if the project does not ignore it.
  if ! git -C "$worktree" check-ignore -q "$entry" 2>/dev/null; then
    common=$(git -C "$worktree" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return
    mkdir -p "$common/info"
    echo "/$entry" >> "$common/info/exclude"
    echo "Added /$entry to $common/info/exclude"
  fi
}

[ -f "$root/AGENTS.local.md" ] && link_entry AGENTS.local.md
[ -d "$root/.scratch" ] && link_entry .scratch
exit 0
