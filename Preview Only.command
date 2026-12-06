#!/bin/zsh
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
echo "Browser preview only — no Desktop Video output."
node src/server.cjs
