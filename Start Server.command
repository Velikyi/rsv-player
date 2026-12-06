#!/bin/zsh
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required to start HTML Player."
  read "?Press Return to close."
  exit 1
fi
if [[ ! -x node_modules/.bin/electron ]]; then
  echo "Run npm install in this folder first."
  read "?Press Return to close."
  exit 1
fi
if [[ ! -x native/bin/html-player-decklink ]]; then
  npm run build:native || exit 1
fi
echo "Starting native HTML Player / Desktop Video host."
PORT=$(node -e "const s=require('./src/settings.cjs');process.stdout.write(String(s.readSettings(s.defaultSettingsFile()).port))" 2>/dev/null || echo 3100)
echo "Controller: http://127.0.0.1:${PORT}"
echo "Closing the controller keeps the server running. Quit using the HTML menu-bar item."
npm start
