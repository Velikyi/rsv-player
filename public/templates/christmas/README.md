# Christmas concert supers

Variants: `jul-super-name.html`, `jul-super-name-title.html`, `jul-super-title-name.html`.

Fields: `name`, optional `title`, `concert` is accepted for legacy data but does not add a third line. The original SPX `F1` / `F2` fields are also accepted. Name/title variants retain Nabi for the main text and Christmas Elegant for the secondary line, using the supplied font files copied from the SPX assets.

Transparent 1920×1080 output. A 5.2-second fairy light follows a circular flourish and curved flight, trailing glints and revealing two lines with a feathered mask and opacity fade. A short gold accent, slow ambient glow and twelve drifting particles remain during the hold. The 420-ms stop fades the whole composition while the current animations continue, then releases them after it is fully invisible. `preview()` provides a static hold state without looping motion. Long text fits the safe width.

All templates expose `play()`, `stop()`, `update(jsonText)` and `preview(jsonText)`, and use the HTML Player adapter. Project template settings determine the output layer.

Open `/christmas-preview.html` for a play/stop demo with all three variants. Run `./node_modules/.bin/electron scripts/christmas-smoke.cjs` to check font loading, looping motion and stop continuity.
