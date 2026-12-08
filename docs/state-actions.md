# State commands reference

`src/state.cjs` is the domain core. The server clones the current state, applies one
command, normalizes media, persists, and broadcasts the result over SSE. This page is a
map of what each command accepts and changes; it does not change behavior.

## Flow

```
POST /api/command  ->  command(state, input)  ->  prepareMedia  ->  persist  ->  SSE broadcast
```

- `command()` first resolves an optional target rundown, then calls `coreCommand()`.
- `coreCommand()` mutates the state in place and finishes with `sync()` (resolves
  `projectId`/`rundownId`, selected/previous/next cues) and increments `revision`.
- Commands throw `Error` on invalid input; the HTTP layer returns `400 { error }`.
- State shape: `channels[]`, `projects[]` (templates + rundowns + sponsor config),
  `layers` keyed `"channel:layer"`, `mediaSession` for VB/STK, `sponsorLock`, `timing`.

## Envelope fields

| Field | Meaning |
| --- | --- |
| `action` | Command name (required) |
| `id` | Target cue, project, rundown or template, depending on action |
| `rundownId` | Run the command against another rundown without changing the visible one |
| `lane` | `graphics` or `sponsor`; `sponsor` uses legacy `sponsorCues` on non-unified rundowns |
| `data` | Inline field values for `update` |

## Playout

| Action | Extra fields | Effect |
| --- | --- | --- |
| `play` | `id`, `data?` | Takes a cue to air. Toggles a running lyric slide; handles groups/floats; media cues open a pending `mediaSession` |
| `stop` | `id` | Removes the cue from `layers`; media cues switch `mediaSession` to `empty` |
| `trigger` | `id` | `play` if inactive, `stop` if live; lyrics advance or stop at the last slide |
| `trigger-selected` | — | `trigger` on `selectedId` |
| `take-selected` | — | Explicit `play` on `selectedId` |
| `stop-selected` | — | Explicit `stop` on `selectedId` |
| `clear` | `lane?`, `channel?`, `outputScope?`, `disableLock?` | Clears graphics layers and/or media. `outputScope` maps to lane; sponsor lock blocks unless overridden |
| `next` | `id` | Advances a running template's internal `step` |
| `play-ready` | `id`, `instance` | Marks hold reached and starts the auto-stop clock |

## Selection and ordering

| Action | Extra fields | Effect |
| --- | --- | --- |
| `select` | `id` | Selects a playable cue; resets lyric slide index |
| `select-next` / `select-previous` | — | Walks playable cues; steps through lyric slides first |
| `move` | `id`, `offset?` or `beforeId?`/`afterId?` | Reorders a cue or a whole group block |
| `cue-float` | `id`, `floated` | Floats a cue out of selection order |
| `delete` | `id` | Removes the cue from every rundown and from air |

## Cue editing

| Action | Extra fields | Effect |
| --- | --- | --- |
| `edit` | `id`, `name` | Renames a cue |
| `update` | `id`, `data`, `updateLive?` | Merges template fields; pushes live update unless `updateLive === false` |
| `cue-template` | `id`, `templateId` | Switches a cue to another template of the same kind |
| `cue-review` | `id`, `needsReview` | Review flag |
| `cue-colour` | `id`, `colour` | Preset cue colour |
| `empty-save` | `id`, `outputScope`, `disableLock` | EMPTY cue behavior |
| `image-save` | `id`, `assetId?`, `useBackground?` | Image cue asset/background |

## Songs (lyrics)

| Action | Extra fields | Effect |
| --- | --- | --- |
| `song-add` | `slides`, `name?`, `beforeId?` | Adds a song cue and a lyrics template if missing |
| `song-save` | `id`, `slides` | Replaces slides (1–500, max two lines each) |
| `song-slide-add` | `id`, `index` | Inserts a blank slide |
| `song-slide-delete` | `id`, `index` | Removes a slide (keeps at least one) |
| `song-slide-move` | `id`, `index`, `offset` or `beforeId`/`afterId` | Reorders slides |
| `lyric-slide` | `id`, `index`, `play?` | Selects/plays a specific slide |

## Sponsor media

| Action | Extra fields | Effect |
| --- | --- | --- |
| `special-add` | `kind`, `sponsorMode?`, `assetId?`, `useBackground?`, `longFade?`, `beforeId?` | Adds sponsor/empty/image cue |
| `sponsor-take` | `id`, `assetId?` | Manual take inside the active wall, or starts a new session |
| `sponsor-cue-save` | `id`, `sponsorMode`, `longFade`, `sponsorFinal?` | Per-cue sponsor settings |
| `sponsor-lock` | `locked` | Locks/unlocks the running sponsor wall |
| `sponsor-save` | `config` | Replaces the project sponsor config after validation |

## Projects and rundowns

| Action | Extra fields | Effect |
| --- | --- | --- |
| `project-add` | `name` | New project with an empty main show |
| `project-select` | `id` | Switches project and selects its first show |
| `project-logo` | `assetId` (or `null`), `projectId?` | Sets the project logo |
| `rundown-add` | `name` | New unified show |
| `rundown-select` | `id` | Switches show |
| `rundown-rename` | `id`, `name`, `projectId?` | Renames a show |
| `rundown-combine` | `mainId`, `sponsorId`, `name`, `projectId?` | Merges two shows into a new unified rundown |
| `group-add` | `name?`, `beforeId?` | Inserts a group heading |

## Templates and outputs

| Action | Extra fields | Effect |
| --- | --- | --- |
| `add` | `templateId`, `data?`, `beforeId?`, `name?` | Adds a cue from a template |
| `template-save` | `template` | Creates/updates a project template; refuses if live |
| `configure` | `channels` | Validates outputs; resets affected layers/session |
| `timing` | `mode`, `durationMs`, `autoFollow?`, `superSize?`, `line1Size?`, `line2Size?`, `superBackdropEnabled?`, `superBackdropOpacity?` | Global auto-stop/timing and super sizing |
| `monitor-volume` | `volume` | Media monitor gain (0–1) |

## Validation buckets

- Timing: manual/auto, 1–86,400,000 ms; super sizes 25–200%.
- Songs: 1–500 slides, ≤2 lines and ≤1,000 chars per slide.
- Templates: `/templates/**.html` only, no `..`; fields must be an object.
- Outputs: 1080p25/1080p50/1080p5994/720p50; `browser`/`blackmagic`;
  channel 2 is always fill-only; unique hardware per channel.
- Sponsor media: ready assets only; logo/background required; full-HD heading PNG
  when headers are used.

## Persistence

`persisted()` writes `{ schemaVersion: 3, channels, projects, projectId, rundownId,
timing, selectedId }`. Restore migrates legacy `{ channels, rundown }` files and keeps a
one-time `project.json.pre-v3.bak` before the first rewrite.
