#!/bin/zsh
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ ! -x node_modules/.bin/electron ]]; then
  echo "Run npm install in this folder first."
  read "?Press Return to close."
  exit 1
fi
exec "./Start Server.command"
