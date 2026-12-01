#!/usr/bin/env bash
# Make origin/mul-local-env match the local mul-local-env branch.
#   publish-mul-local-env <SHA of mul-local-env before the rebase>
# Refuses when origin has a commit that is in neither the branch before the
# rebase nor (by patch) the branch now. Pushes with a lease on the fetched SHA.
# Exit codes: 0 pushed or up to date, 1 refused, 2 usage error.
set -euo pipefail

BRANCH=mul-local-env
REPO=/home/tameem/projects/opencrvs-core/local-develop

[[ $# -eq 1 ]] || { echo "usage: $(basename "$0") <SHA before rebase>" >&2; exit 2; }
cd "$REPO"
[[ $(git branch --show-current) == "$BRANCH" ]] || { echo "refused: not on $BRANCH" >&2; exit 1; }
before=$(git rev-parse --verify "$1^{commit}") || exit 2

git fetch -q origin "$BRANCH"
remote=$(git rev-parse "origin/$BRANCH")
local_sha=$(git rev-parse "$BRANCH")
[[ $remote != "$local_sha" ]] || { echo "up to date: $remote"; exit 0; }

unknown=$(git rev-list "$remote" "^$local_sha" "^$before")
foreign=()
if [[ -n $unknown ]]; then
  while read -r mark sha; do
    [[ $mark == "+" ]] && grep -qx "$sha" <<<"$unknown" && foreign+=("$sha")
  done < <(git cherry "$local_sha" "$remote")
fi
if [[ ${#foreign[@]} -gt 0 ]]; then
  echo "refused: origin has commits that the local branch does not have:" >&2
  for sha in "${foreign[@]}"; do git log -1 --format='  %h %s (%an)' "$sha" >&2; done
  exit 1
fi

git push --force-with-lease="$BRANCH:$remote" origin "$BRANCH:$BRANCH"
echo "pushed: $remote -> $local_sha"
