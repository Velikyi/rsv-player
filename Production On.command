#!/bin/zsh
cd "${0:A:h}"
echo "Production mode: pausing Google Drive and Spotlight indexing."
osascript -e 'tell application "Google Drive" to quit' >/dev/null 2>&1 \
  || pkill -f "/Google Drive.app/Contents/MacOS/Google Drive" >/dev/null 2>&1 || true
osascript -e 'do shell script "mdutil -i off -a" with administrator privileges' \
  || echo "Spotlight: canceled or failed; it is still indexing."
mkdir -p .local media 2>/dev/null
touch .local/.metadata_never_index media/.metadata_never_index 2>/dev/null
echo "Done. Run Production Off.command after the show."
read "?Press Return to close."
