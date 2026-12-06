#!/bin/zsh
cd "${0:A:h}"
echo "Restoring Spotlight and Google Drive."
osascript -e 'do shell script "mdutil -i on -a" with administrator privileges' \
  || echo "Spotlight: canceled or failed."
open -a "Google Drive" 2>/dev/null || true
echo "Done."
read "?Press Return to close."
