# N-back review fixes

## Goal

Resolve seven findings from the review of `7f57a25` in two commits. Keep gameplay, stored preferences and the approved audio unchanged.

## Architecture

The app owns audio state across panel and dialog transitions. Reveal an alert when a new failure arrives. Initialize the palette in the document head, keep controls accessible through CSS and leave sample byte order at the appropriate I/O boundary.

## Stack and scope

Use Node.js 24, TypeScript, React, Playwright and the Python standard library. Preserve the behavior in [the player guide](../../playing.md) and [audio asset guide](../../assets.md).

## Review focus

- Closing settings must restore focus and scroll position when an old error moves.
- The saved theme takes precedence over system preferences. Denied storage must still allow startup.
- The language selection stays visible without author colors.
- Short screens must retain usable touch targets and stable controls during play.
- A failed audio swap must leave unrelated files visible to Git. The WAV output must be identical on both byte orders.

## Commit 1 — User interface

1. **Audio error visibility.** In `tests/e2e/ux.spec.ts` and `tests/e2e/review-regressions.spec.ts` reproduce a failed desktop preview at 1366×768 and a delayed failure after closing settings over a scrolled Dual result at 375×667. Require the alert and retry button to be fully in view. Check that opening and closing settings with an existing alert leaves the scroll position alone. In `src/App.tsx`, `TrainingPanel.tsx` and `AudioFeedback.tsx`, tie scrolling to the error transition across all three locations.
2. **Initial palette.** Block the application module in the theme tests. Verify background and browser theme color before React starts for saved and system defaults. Apply the theme in `index.html` before paint and keep the toggle synchronized with `src/preferences/usePreferences.ts`.
3. **Language selection.** Emulate forced colors and switch languages. Give the pressed button a non-color cue in `src/styles/language-and-accessibility.css`. Check both EN and RU.
4. **Compact start screen.** Test full start-button visibility at 800×600, 864×700, 768×640 and 600×620. Account for the idle header and spacing in `src/styles/responsive.css` without changing round geometry.
5. **Short desktop.** Check Russian Dual settings at 1366×641 and adjacent sizes. Adapt the layout in `src/styles/settings.css` and responsive rules. Verify controls at both ends of the settings panel and preserve intentional scrolling for expanded content.

Run new Playwright cases against the original build first. After implementation run `npm run check` and `npm run test:e2e -- --workers=3 --reporter=dot`. Check the three browser engines and investigate failures before committing.

## Commit 2 — Audio tooling

6. **Interrupted installation.** Check `git check-ignore --no-index` for the backup, temporary audio tree, a neighboring user file and a shipped recording. Add narrowly scoped rules in `.gitignore` for generated paths and Python bytecode. Repeat the check. Only generated files should be ignored.
7. **PCM byte order.** Reproduce the mismatch in `scripts/test_generate_audio.py` with a known PCM signal. In `scripts/generate-audio.py` use native samples at the Python `wave` boundary and convert the FFmpeg `s16le` stream once. Verify generation and validation agree with the approved clips.

Run `python3 -B -m unittest discover -s scripts` and `python3 -B scripts/generate-audio.py --check`. Check that no binary assets changed. Finish with `git diff --check` and inspect both commits.
