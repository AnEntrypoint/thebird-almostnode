#!/usr/bin/env bash
set -euo pipefail

branch=$1 title=$2 body=$3
shift 3
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git switch -C "$branch"
git add -- "$@"
git commit -m "$title"
git fetch origin "$branch" 2>/dev/null || true
lease=$(git rev-parse -q --verify "refs/remotes/origin/$branch" || true)
git push --force-with-lease="$branch:$lease" origin "$branch"
gh pr view "$branch" >/dev/null 2>&1 || gh pr create --base main --head "$branch" --title "$title" --body "$body"
