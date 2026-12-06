#!/bin/zsh
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required to update HTML Player."
  read "?Press Return to close."
  exit 1
fi
node scripts/update.cjs
status=$?
echo
read "?Press Return to close."
exit $status
