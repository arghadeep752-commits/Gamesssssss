# AR PLAYBOY

Browser game: the phone camera turns your room into the map. Drones break in through the walls; shoot them or smash them with your real hand.

- `src/tracker.js` works out where the phone points from the camera picture alone, so it also runs on phones without a gyroscope
- `src/hand.js` tracks the player's hand (MediaPipe): swipe, finger gun, palm push
- `src/main.js` game, `src/fx.js` effects, `src/audio.js` synthesised sound
- Models, wall damage and title picture were built in Blender; `models.json` points to the packed files
- `npm install && npm run build` writes `dist/`; `npm test` checks the tracker
