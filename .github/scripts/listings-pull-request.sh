#!/usr/bin/env bash
# The weekly job's only contact with branches and pull requests.
#
#   find     looks for last week's pull request. Saves its shows.json for the
#            scraper, and stops if someone else has added work to its branch.
#   publish  commits data/shows.json to the branch, then opens the pull request
#            or updates the one that is open.
#
# It only ever pushes to $BRANCH, never to main, and it never merges.
set -euo pipefail

BRANCH=weekly-listings
BASE=main
TITLE="Update the show listings"
BOT_NAME="github-actions[bot]"
BOT_EMAIL="41898282+github-actions[bot]@users.noreply.github.com"

# Git gets the job's token only for the command that needs it.
git_online() {
  git -c credential.helper= -c credential.helper='!gh auth git-credential' "$@"
}

# With the owner's name in front, a fork's branch of the same name can't match.
open_pull_request() {
  gh api "repos/$GITHUB_REPOSITORY/pulls?state=open&base=$BASE&head=$GITHUB_REPOSITORY_OWNER:$BRANCH" \
    --jq '.[0].number // empty'
}

find_last_week() {
  local number head strangers
  number=$(open_pull_request)
  head=$(git_online ls-remote origin "refs/heads/$BRANCH" | cut -f1)
  echo "head=$head" >> "$GITHUB_OUTPUT"
  if [[ -z "$number" ]]; then
    echo "No weekly pull request is open."
    return
  fi

  git_online fetch --quiet origin "$head"
  strangers=$(git log --no-merges --format=%ae "HEAD..$head" | grep -vxF "$BOT_EMAIL" || true)
  if [[ -n "$strangers" ]]; then
    echo "::error::Pull request #$number has commits that aren't from this job. Merge or close it first, so they aren't lost."
    exit 1
  fi
  git show "$head:data/shows.json" > "$RUNNER_TEMP/last-week.json"
  echo "last_week=$RUNNER_TEMP/last-week.json" >> "$GITHUB_OUTPUT"
  echo "Pull request #$number is still open, and will be updated."
}

publish() {
  local number body="$RUNNER_TEMP/pull-request.md"
  local run="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
  printf '\nLint, build and the listings tests passed in [this run](%s).\n' "$run" >> "$body"

  git switch --quiet --create "$BRANCH"
  git add data/shows.json
  git -c user.name="$BOT_NAME" -c user.email="$BOT_EMAIL" commit --quiet -m "$TITLE"
  # Replaces last week's commit, unless the branch has moved since "find".
  git_online push --quiet --force-with-lease="refs/heads/$BRANCH:$LAST_HEAD" \
    origin "HEAD:refs/heads/$BRANCH"

  number=$(open_pull_request)
  if [[ -n "$number" ]]; then
    gh api --method PATCH "repos/$GITHUB_REPOSITORY/pulls/$number" \
      -f title="$TITLE" -F body=@"$body" --jq '"Updated " + .html_url'
  else
    gh api --method POST "repos/$GITHUB_REPOSITORY/pulls" \
      -f title="$TITLE" -F body=@"$body" -f head="$BRANCH" -f base="$BASE" \
      --jq '"Opened " + .html_url'
  fi
}

case "${1:-}" in
  find) find_last_week ;;
  publish) publish ;;
  *) echo "Use: $0 find|publish" >&2; exit 2 ;;
esac
