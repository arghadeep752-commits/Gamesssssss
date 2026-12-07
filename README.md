# Portfolio

A Flutter portfolio app for Android, built after a reel of the Wabi
onboarding: a milky glass dome you swipe up turns into a liquid-glass lens
that carries the name, docks above it, and every project pours out of it as a
glossy 3D marble that piles up against the top of the screen.

## What's in it

- **Opening.** Headline on blush paper and a glass dome. Swipe up and the dome
  tightens into a clear lens; the name inside is magnified in the middle and
  bent with a colour split at the edge (`shaders/lens.frag`). Let go and it
  docks; pull it back down to return.
- **Project marbles.** One marble per project, drawn with light, shadow and
  the project's mark, in a small physics world with gravity pointing up. Push
  them with a finger, tap one to open its page.
- **Selected work.** A 3D cover-flow carousel of cards that tilt under your
  finger, an index of every project, about, tools and contact.
- **Project pages.** A big marble you can turn, what the project is, what it's
  built with and what's in it. Pages open through a glass lens.

## Phones

The app picks a quality tier from the screen and keeps watching frame times.
HD-class 60 Hz phones (like the Galaxy A21s) and any phone that drops frames
get one-sample refraction, no blur and cheaper physics; stronger phones get
the full colour split, frosted sheets and glare. The physics world sleeps once
the marbles settle, so a still screen costs nothing. No third-party packages.

## Edit the content

- Name, role and contact details: `lib/data/profile.dart` (currently random
  placeholders).
- Projects: `lib/data/projects.dart`.

## Build

Push to the `portfolio` branch and GitHub Actions
(`.github/workflows/portfolio-android.yml`) generates the Android project,
analyses the code, renders the screens to images, builds signed APKs and
publishes them on the Releases page.

## Credits

- Design rules from [unslop](https://github.com/heydamir/unslop) by Damir
  Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.
- Instrument Serif, Instrument Sans and IBM Plex Mono, under the SIL Open Font
  License (see `assets/fonts/`).
