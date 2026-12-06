const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const sdk = process.env.DECKLINK_SDK_INCLUDE || '/Library/NDI SDK for Apple/examples/C++/NDIlib_Send_BMD/BMDSDK/Mac/include';
if (process.platform !== 'darwin' || !fs.existsSync(path.join(sdk, 'DeckLinkAPI.h'))) {
  console.error('macOS DeckLink SDK headers required. Set DECKLINK_SDK_INCLUDE to the SDK Mac include directory.'); process.exit(1);
}
fs.mkdirSync('native/bin', { recursive: true });
const result = spawnSync('xcrun', ['clang++', '-std=c++17', '-O2', '-pthread', '-I', sdk, 'native/decklink.cpp', path.join(sdk, 'DeckLinkAPIDispatch.cpp'), '-framework', 'CoreFoundation', '-framework', 'CoreAudio', '-framework', 'Accelerate', '-o', 'native/bin/html-player-decklink'], { stdio: 'inherit' });
process.exit(result.status ?? 1);
