#!/usr/bin/env bash
# Puts the results of a test into a branch of its own, where they can be read without signing in.
set -eu
mkdir -p "$2"
cd "$2"
echo "${GITHUB_SHA:-}" > commit.txt
git init -q -b x .
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A && git commit -qm "Results of run ${GITHUB_RUN_NUMBER:-0}"
git push -qf "https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}" "x:auto-palax-ci-$1"
