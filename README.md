# RSV Player

HTML graphics and sponsor/media playout server with independent GFX and VB outputs. Blackmagic Desktop Video provides graphics key/fill and full-frame sponsor/STK video with embedded audio.

## Download the Mac app

Download the Apple Silicon app ZIP from [GitHub Releases](https://github.com/rongsv/rsv-player/releases/latest), unzip it and move **RSV Player.app** to Applications. It includes the runtime, native helper and media tools. Blackmagic Desktop Video is the only separate requirement for SDI hardware. Future versions install from the app’s update button; projects and media are preserved and transferred separately when ready. See [deployment instructions](docs/deployment.md).

## Start from source

Double-click **Start Server.command**. It starts the native host and web server in the background, with the RSV Player icon in the macOS menu bar and Dock and **no startup window**. From the menu bar icon, choose **Show app** for the built-in controller or **Open in browser** for your default browser. Closing the controller hides it; outputs keep running. Use **Quit RSV Player** in the menu to stop the server. Requires `npm install` and `npm run build:native` once. The native helper is already built on this Mac. macOS Desktop Video drivers must be installed.

- Projects: http://127.0.0.1:3100/
- Controller for the loaded rundown: http://127.0.0.1:3100/rundown.html
- Server/output settings: http://127.0.0.1:3100/settings.html
- Transparent 1920×1080 preview URL: http://127.0.0.1:3100/output.html

The HTTP port is 3100 by default. Change it in **Settings → General** (requires a
restart); the Companion URLs below then use that port.

**Preview Only.command** or `npm run dev` runs a browser-only host without hardware output. Only run one host at a time.

## Workflow

Choose a project, then a show to open its controller. A show is a project subpart containing independent main and sponsorvegg rundowns. Every project has its own template library, named default fields and graphics layer assignments. Register HTML templates through the project's template settings page. Rundown instances inherit template routing.

Run/Edit modes use the same card geometry. Edit mode outlines cue names and named text fields for inline editing; Enter or blur saves. Run mode clicking a card triggers Play if inactive or Stop if live. Space toggles the selected cue; Up/Down select previous/next; Escape stops the selected cue. Keyboard shortcuts are disabled while editing text and in Edit mode.

Auto-follow advances selection after the selected live cue stops. Global timing chooses manual stop or auto-stop in seconds/milliseconds. Timing changes apply to subsequent takes. Browser refresh reconnects to current server state; selected rundown/cue and mode remain. Server restart restores projects/settings/cursor but clears on-air output.

The sticky **Follow cue** control remembers whether cursor changes should scroll the rundown into view. When disabled, status updates preserve the visible cue and scroll position. Global super settings also provide a feathered background toggle and opacity percentage; Christmas supers keep their existing reveal/stop masks, including both sides of the double super. Native controller and confidence-monitor windows receive authoritative state and lock command responses through Electron IPC, independently of browser preview-media connections.

## Desktop Video

Select resolution/framerate (default 1080p50) and connected hardware on the separate output settings page. Device identity and name persist when missing, displayed as `MISSING: name`. The host checks for reconnection every five seconds. Only one key/fill output is configured. Each template chooses a graphics layer.

The native C++ helper loads `/Library/Frameworks/DeckLinkAPI.framework`, discovers devices/modes, enables external keying, allocates BGRA video frames, prerolls three frames and reschedules them from the hardware completion callback. Transparent Electron offscreen rendering feeds latest frames through a bounded pipe; hardware repeats the latest image when Chromium produces no new paint. Retina bitmaps are normalized to physical output dimensions. The helper unpremultiplies Chromium BGRA for straight fill by default; advanced settings can retain premultiplied fill to match switcher configuration. Completion/late/dropped counters are exposed in `/api/hardware`.

**Verified on this Mac:** helper compilation, Desktop Video framework loading and no-device discovery; 1920×1080 offscreen paint, BGRA order, premultiplied alpha and transparent background. **Not yet verified:** physical UltraStudio SDI signals, key/fill alignment, color conversion, sustained broadcast frame performance, hardware disconnect/reconnect. No Thunderbolt output device was connected during implementation. Do not treat compile/render checks as SDI validation.

Build uses SDK headers found in the installed NDI SDK. To use another compatible SDK, set `DECKLINK_SDK_INCLUDE` to its macOS include directory. The current helper targets the SDK's versioned legacy interfaces; adopting a newer interface requires corresponding source updates.

Graphics output preloads the selected template and prepares its fonts, images and layout before a take. Native SDI retains a 120 ms graphics take buffer plus two render frames; template hold timing still starts after the entrance animation. Operator previews (`preview=1`) do not wait for preparation acknowledgements or add a take buffer, join already-held graphics at their static point, and never control on-air hold timing. The native GFX renderer refreshes unchanged output at a low rate to keep its rendering path warm; the DeckLink helper continues scheduling SDI at the configured frame rate. Physical SDI smoothness must still be checked on the target hardware.

## Templates

Place HTML and supporting assets under `public/templates/`. Include `<script src="/template-api.js"></script>` and implement global `play()`, `stop()`, `update(jsonText)` and optionally `next()`. Update receives JSON text with named data fields. Templates have transparent backgrounds and a 1920×1080 stage. Stop animations have 600 ms to complete before the iframe is removed. Existing Caspar-style templates may need the adapter/data parsing adjusted; full CasparCG/SPX protocol compatibility is not the target.

## Companion / HTTP

The generic HTTP request action can send these **POST** requests with no body:

| Action | URL |
| --- | --- |
| Dynamic Play/Stop selected | `http://127.0.0.1:3100/api/control/trigger` |
| Next selection | `http://127.0.0.1:3100/api/control/next` |
| Previous selection | `http://127.0.0.1:3100/api/control/previous` |
| Explicit Play selected | `http://127.0.0.1:3100/api/control/take` |
| Explicit Stop selected | `http://127.0.0.1:3100/api/control/stop` |
| Clear output | `http://127.0.0.1:3100/api/control/clear` |

For a specific cue, POST JSON to `/api/command`: `{"action":"trigger","id":"super"}`. Play/stop/update/next and selection commands are also supported. GET `/api/state` includes selectedId, previousId, nextId and live layers. GET `/api/events` provides SSE updates. OSC/WebSocket transports are not implemented. The host binds to localhost, so Companion must currently run on the same machine; remote binding/authentication is future work.

`npm test` checks projects/template ownership, persistence, transport, dynamic triggers and timing. `node_modules/.bin/electron scripts/render-smoke.cjs` checks the offscreen frame path.

## Lyrics mode

Use the green +, choose **Lyrics / song**, and name the song. Expand the song to see its slides. Edit their text inline in Edit mode; the green + inserts blank slides, the minus confirms removal, and the handles reorder them. Each slide has up to two lines, and an empty slide is a musical pause. The song is one master cue with an expandable list of slides. Its template and layer belong to the project, under template settings.

In Run, click a slide to take it, or select the song and press Space to play / advance. Previous / Next selects a slide without taking it; Space takes that selection. Space after the final live slide stops the song and selects the following rundown cue; the next Space triggers that cue. Leaving the song collapses its slide list. Global auto-stop and auto-follow do not apply to songs. Slide changes reuse the template with a 400 ms direct crossfade with no pause. Blank slides keep the song active with transparent output. Companion's existing trigger, take, stop and navigation HTTP controls also work with songs.

Run `./node_modules/.bin/electron scripts/lyrics-smoke.cjs` to verify transitions, blank slides and rapid changes in the offscreen renderer.

### Auto-stop hold timing

Auto-stop starts when the shared template adapter reaches hold, rather than on take. It awaits a Promise returned by `play()` and all finite CSS/Web Animations; infinite ambient loops do not delay the countdown. Templates without intro animations reach hold immediately. Lyrics continue to ignore global timing.

For JavaScript/canvas animation engines whose timelines are invisible to the browser animation API, return a Promise from `play()` that resolves at hold. Alternatively set `window.htmlPlayerManualReady = true` and call `window.htmlPlayerReady()` at the hold point. This signal must come from the current play operation, not a canceled earlier one. Every output path uses the same lifecycle; duplicate preview/output signals do not reset the hold timer.

## Deploying to another Mac

The repository holds code and app resources only. Project state and media travel as one
archive, so the repo stays small:

```sh
# old Mac
npm run data:export -- --out ~/Desktop/rsv-data.tar

# new Mac (quit the app first)
git clone <repo> "HTML Player" && cd "HTML Player"
npm ci && npm run build:native && npm run doctor
npm run data:import -- --file ~/Desktop/rsv-data.tar
```

Prerequisites, private-repo access, updates and troubleshooting: see
[docs/deployment.md](docs/deployment.md). After the first setup, **Update.command**
pulls code, refreshes dependencies and rebuilds the native helper when needed.

## Production mode

Double-click **Production On.command** before a show. It quits Google Drive and turns
off Spotlight indexing (with an admin prompt), and keeps `.local/` and `media/` out of
the index with `.metadata_never_index`. Double-click **Production Off.command** after
the show to re-enable both.

## Updates

The app menu has **Help → Check for updates…**, and **Settings → Application** has the
same check plus **Download & install** and **Restart app**. To publish a release, bump
`version` in `package.json`, commit, then run:

```sh
npm run release          # source archive + sha256, published with gh
npm run release -- --dry-run
```

Releases contain code and app resources only; project data is never included.
Data export includes the saved shows, media library, templates/fonts, public assets,
app assets and raw source media.

## Agent instructions

`AGENTS.md` is the shared contract for Codex and OpenCode: claim the work lock
(`npm run agent:claim -- "task"`), stay on your own branch, never commit project data,
and run `npm test` + `npm run check` before committing. Command reference:
[docs/state-actions.md](docs/state-actions.md).
