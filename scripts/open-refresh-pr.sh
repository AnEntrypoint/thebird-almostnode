#!/usr/bin/env bash
set -euo pipefail

branch=$1 title=$2 body=$3 merge=$4
shift 4
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git switch -C "$branch"
git add -- "$@"
note=()
[ "$merge" != true ] || note=(-m '[skip ci]')
git commit -m "$title" "${note[@]}"
git fetch origin "$branch" 2>/dev/null || true
lease=$(git rev-parse -q --verify "refs/remotes/origin/$branch" || true)
git push --force-with-lease="$branch:$lease" origin "$branch"
open=$(gh pr list --head "$branch" --json number --jq length)
[ "$open" != 0 ] || gh pr create --base main --head "$branch" --title "$title" --body "$body"
if [ "$merge" = true ]; then
  gh pr merge "$branch" --merge --delete-branch
  gh workflow run pages.yml
else
  gh workflow run test.yml --ref "$branch"
fi
