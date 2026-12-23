# EVIL VLOGGER - design

An original first-person escape horror game for Android (Unity 6). Own story, villain, house, puzzles, UI and sound.

## The idea

Vikku Dhar had four million subscribers. Now he has nine hundred live viewers, and you are the content. He has locked
you in the house where he films and he will not stop streaming until the numbers come back.

**The house is a set.** Every room has one corner that looks perfect, because a camera points at it. Turn around and it
is a worn, half-empty middle-class house. This is the art direction, and every room must show both halves.

## The villain: Vikku

- Tall, thin, stooped. Teal tracksuit top, grey lungi, bare feet.
- Wears a cardboard cut-out of his own shocked thumbnail face, held on with string. One eye hole is torn bigger.
- A phone on a gimbal in his left hand lights the floor ahead of him: you see his light before you see him.
- He talks to his viewers while he patrols ("so guys..."), so you can hear which room he is in.
- When he catches you he frames the shot first. The camera stays clear of walls and his mask fills the screen. No flat
  red screen.

## The mechanic: you are LIVE

Six tripod cameras with a red tally light, each covering its dressed corner.

- In frame for more than 1.2 s: the chat tells him which room you are in and he comes to look.
- A camera can be switched off by hand (2 s, silent). He notices a dead feed after a while and walks over to fix it,
  which also makes it a lure.
- The viewer count rises while you are on camera and falls while you are hidden. More viewers, faster Vikku.
- Noise (doors, drops, running) works as well. Crouching is quiet.
- Hide in the steel almirah, under the bed or behind the green screen.

## The way out

The front door has three locks, opened in any order until the last:

| lock | opened with | where it is |
|---|---|---|
| Folding grille | grille key | in his locked prop case; the 3-digit code is the streak number on the wall calendar |
| Door chain | bolt cutter | in the store room; the store key is in one of three places |
| Smart bolt | END STREAM on his PC | password = the words written on the back of three polaroids, in the order of the photos on his wall |

Ending the stream cuts every light in the house and he stops talking. You have to cross the dark house to the door while
he hunts in silence. That is the finale.

You have four takes. Being caught ends the take: he resets the cameras, you wake up on the set bed. Opened locks stay
open. Codes, words and item places change every game.

Modes: REHEARSAL (easy), ON AIR (normal), VIRAL (hard).

## The house (12 x 9 m, two floors, small rooms, 2.75 m ceilings)

| floor | room | dressed corner | the rest |
|---|---|---|---|
| ground | hall and stair | none, only the locked door | red oxide floor, shoe rack, meter box |
| ground | drawing room | "podcast" set: two chairs, plant, warm lamp | plastic chairs, stacked boxes |
| ground | kitchen | "mukbang" table with a clean cloth | gas stove, steel shelves, dripping tap |
| ground | store room | none | prop case, old banners, bolt cutter |
| first | set bedroom (you wake here) | made bed, fairy lights | bare wall, mattress wrap still on |
| first | studio | green screen, lights | cables, foam sheets falling off |
| first | edit room | none | the PC, polaroid wall, calendar |
| first | bathroom | mirror with ring light | cracked tiles, buckets |

## Rules against a cheap look

1. No material is shared by walls and ceilings. Two-tone painted walls (oil paint to 1.1 m, distemper above), plain
   white ceilings, red oxide or terrazzo floors. Real photo textures only, at correct real-world scale.
2. One clear light source per room, with dark between them. No even grey light.
3. No empty wall longer than 2 m: switchboards, nails, calendars, marks where a frame used to hang.
4. Skirting, door frames, window grilles, fan, wiring conduit in every room.
5. UI looks like a stream overlay: off-black, warm white, tally red, one mustard accent. No neon, no gradients, no glow.
6. Text is short and in one voice. No filler lore.
7. Nothing ships until screenshots of every room and of Vikku have been looked at and fixed.
