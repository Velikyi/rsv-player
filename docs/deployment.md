# Deploying RSV Player on another Mac

The repository contains everything needed to build and run the app. Project data
(state + media) travels separately as one archive, so the repo stays small.

## Downloadable app (recommended on the show Mac)

Download `rsv-player-<version>-mac-arm64.zip` from
https://github.com/rongsv/rsv-player/releases/latest, unzip it, and move **RSV Player.app**
to Applications before opening it. Apple Silicon and macOS 13 or later are required.
The app includes Electron/Node, ffmpeg/ffprobe and their libraries, and the compiled
DeckLink helper. No npm, Homebrew, Xcode or DeckLink SDK installation is needed.
Blackmagic Desktop Video must still be installed separately for SDI hardware.
The build is ad-hoc signed, not notarized; macOS may require approval on first open.

Use **Help → Check for updates** or the update controls in Settings. Packaged updates
verify the app ZIP checksum and signature, preserve the previous `.app`, replace only
the application, and relaunch. Projects, media and custom templates stay in
`~/Library/Application Support/html-player/`, outside the signed application.
A new GitHub release must be published for the update button to offer a new version.

Project transfer is separate: open the project and choose **Export project**. Import
that `.rsvproj` on the show Mac when the project is ready. It carries shows, cue data,
referenced media, template HTML/scripts/styles, fonts and public assets. Importing
activates the project and clears live outputs, so do it before playback. No project
or media is included in the downloadable application release.

The remaining instructions describe source/development installations and full backups.

## What is and is not in git

| In the repo | Not in the repo |
| --- | --- |
| `src/`, `public/`, `native/*.cpp`, `scripts/`, `test/` | `.local/` — dev state and transcoded media |
| `package.json`, `package-lock.json` | `media/` — raw source media |
| `assets/`, `public/assets/`, `public/templates/` | `node_modules/` |
| launchers, docs, agent instructions | `native/bin/` — compiled helper |
| | `~/Library/Application Support/html-player/project.json` |
| | `artifacts/`, `tmp/` |

The pre-commit hook refuses data directories and files over 5 MiB.

## Prerequisites on the target Mac

1. **Node.js 20+** (`brew install node`; Electron 42's installer rejects Node 18).
2. **ffmpeg / ffprobe** (`brew install ffmpeg`). The launchers add
   `/opt/homebrew/bin` and `/usr/local/bin` to `PATH`.
3. **Blackmagic Desktop Video** drivers, if driving SDI hardware.
4. **DeckLink SDK headers** to compile the native helper. The default build looks in
   `/Library/NDI SDK for Apple/examples/C++/NDIlib_Send_BMD/BMDSDK/Mac/include`.
   Otherwise point `DECKLINK_SDK_INCLUDE` at a compatible include directory:
   ```sh
   DECKLINK_SDK_INCLUDE="/path/to/include" npm run build:native
   ```
5. Xcode command-line tools (`xcode-select --install`).

## First install

```sh
git clone <your-repo-url> "HTML Player"
cd "HTML Player"
npm ci
npm run build:native
npm run doctor
```

`npm run doctor` checks Node, ffmpeg/ffprobe, Electron, the helper, the DeckLink
framework, the configured HTTP port and the saved data schema. Fix every `FAIL`; `WARN`
entries are usually just missing optional hardware.

On macOS, `npm ci` also prepares a project-local **RSV Player.app** with the correct
name, icon and bundle ID, so development builds show the right Dock identity. A packaged `.app`
would carry that in its own bundle instead.

## Move the project data

On the old Mac:

```sh
npm run data:export -- --out ~/Desktop/rsv-data.tar
# smaller archive without the raw source files:
npm run data:export -- --out ~/Desktop/rsv-data.tar --playback-only
# code/templates only, no raw media/:
npm run data:export -- --out ~/Desktop/rsv-data.tar --no-source
```

The default archive includes **state, the media library, `public/templates`
(including fonts and their images), `public/assets`, `assets`, and the raw `media/`
source files**. On import, every one of those folders is restored; the previous copy
of each is kept as `*.bak-<timestamp>`.

On the new Mac, **quit the app first**, then:

```sh
npm run data:import -- --file ~/Desktop/rsv-data.tar
```

Defaults:

- state → `~/Library/Application Support/html-player/project.json`
- media → `./.local/media` (the repo is the launch directory, so this is where the app
  reads its media library)

Both are overridable:

```sh
npm run data:import -- --file rsv-data.tar --storage /path/to/state-dir --media /path/to/media
```

Import renames existing `project.json` and `media/` to `*.bak-<timestamp>`; nothing is
deleted. Import also refuses to run while the app holds port 3100 unless `--force`.

Verify before first show:

```sh
npm run doctor
npm test
```

## Start

- Double-click **Start Server.command** (native Desktop Video host, menu-bar app), or
- `npm start` (same), or
- **Preview Only.command** / `npm run dev` for browser-only work without hardware.

URLs: `http://127.0.0.1:3100/`, `/rundown.html`, `/settings.html`, `/output.html`.

## Updating the app

Two supported paths:

1. **In-app releases** — **Settings → Application → Check for updates** (or
   **Help → Check for updates…**) checks the latest GitHub release. Choosing install
   quits the app, downloads the release archive, verifies its SHA-256, syncs the code
   (never project data, media, templates or public assets), runs `npm ci`, rebuilds
   the native helper when needed, and relaunches.
2. **Git** — **Update.command** / `npm run update` pulls the branch, refreshes
   dependencies and rebuilds the helper.

Publishing a release (from a clean checkout):

```sh
# bump "version" in package.json, commit and push first
npm run build:app          # build the self-contained Apple Silicon app ZIP
npm run release            # publish app ZIP + checksum and source archive + checksum
npm run release -- --dry-run
```

Manual git update:

```sh
git pull --ff-only
npm ci
npm run build:native   # only when native/ changes or the SDK moves
npm run doctor
```

Export data before a large update if you want a rollback point.

### Repository access

The repository is public. Downloading the app or source does not require GitHub authentication.

## Moving data back out

```sh
npm run data:export -- --out /Volumes/Share/rsv-data-$(date +%F).tar
```

Share that single file by cloud drive, USB or network. The archive contains:

```
manifest.json     format/version, app version, schema, counts
project.json      the saved rundown state
media/            library.json and every transcoded asset
templates/        public/templates, including fonts and images
public-assets/    public/assets
app-assets/       assets
source-media/     raw media/ sources (unless --no-source)
```

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `ffmpeg: command not found` | `brew install ffmpeg`; launch via the `.command` files so Homebrew is on `PATH` |
| Native build fails | `DECKLINK_SDK_INCLUDE` points at `DeckLinkAPI.h` |
| No devices | Desktop Video installed? `npm run doctor` DeckLink line |
| `MISSING: <device>` | Saved device identity, reconnect the hardware; the server retries every 5 s |
| Port 3100 in use | Another instance is running; quit it before import/tests |
| Media shows unavailable | Re-import data, or confirm `.local/media/library.json` matches the asset dirs |

SDI output, key/fill alignment and sustained frame rate are not verifiable without a
physical device; treat a clean build/render as the limit of what can be checked here.
