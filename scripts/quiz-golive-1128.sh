#!/usr/bin/env bash
# Go-live for the optional quiz after the email box (card d-transcribe-quiz-1128).
# Run only after his Yes on that card. The 3 Resend contact properties
# (q_records, q_team_size, q_notes_to) are created first, through the Resend connector.
#
# 1. Makes a random QUIZ_SECRET and pipes it straight into Cloudflare. It is never
#    printed, saved or seen: only Cloudflare holds it.
# 2. Builds and deploys the quiz build to production, then fast-forwards main.
set -euo pipefail
cd "$(dirname "$0")/.."
test "$(git rev-parse --abbrev-ref HEAD)" = "preview/quiz-1128"
test -z "$(git status --porcelain -- src functions public)"

node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))" \
  | npx wrangler pages secret put QUIZ_SECRET --project-name easier-transcribe >/dev/null
echo "QUIZ_SECRET set (value not shown)"

npm run build
npx wrangler pages deploy dist --project-name easier-transcribe --branch main \
  --commit-hash "$(git rev-parse HEAD)" --commit-message "Quiz go-live (card d-transcribe-quiz-1128)" --commit-dirty=true
git push origin HEAD:main
echo "Rollback: npx wrangler pages deployment list --project-name easier-transcribe --environment production, then rollback to the previous id"
