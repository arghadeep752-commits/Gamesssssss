// What Claude can read with get_guide. The format of Alight Motion's project files is not documented.
// Facts here come from projects that people exported, and the text says where to check instead of guess.

const PROJECT_XML = `# Alight Motion projects as XML

Alight Motion can export a project as XML and opens such a file as a new project. The format is not documented and changes a little between versions. The safest way is to copy the style of a file that came from the app on this phone:
1. In Alight Motion make a small project with one clip, one text and one sound, put one keyframe animation and the effects you want on them.
2. Export it as XML and choose Auto Palax in the share list.
3. list_project_files, read_project_file, and use it as the pattern.
If the user has projects already, export one of those instead. Everything below is a good start, the exported file is right when they differ.

## Skeleton
<?xml version='1.0' encoding='UTF-8' ?>
<scene title="Name" width="1080" height="1920" exportWidth="1080" exportHeight="1920" precompose="dynamicResolution" bgcolor="#ff000000" totalTime="15000" fps="30" modifiedTime="1767225600000" amver="1002592" ffver="106" am="com.alightcreative.motion/5.0.272.1028368" amplatform="android" retime="freeze" retimeAdaptFPS="false">
  <bookmark t="500" />
  ...layers, the first one is on top...
</scene>
- Times of scene, layers and bookmarks are whole milliseconds. totalTime is the length of the video.
- Take amver, ffver and am from a file exported on this phone.
- Colors are #aarrggbb: alpha first. #ffffffff is solid white.
- 9:16 is 1080 x 1920, 16:9 is 1920 x 1080, 1:1 is 1080 x 1080. On a slow phone 720 x 1280 at 30 fps previews and exports much faster.

## A clip or a picture is a shape that is filled with media
<shape id="1001" label="Clip 1" startTime="0" endTime="2000" inTime="3000" outTime="5000" fillType="media" mediaFillMode="fill" fillVideo="content://media/external/video/media/123" s=".rect">
  <transform>
    <location value="540.000000,960.000000,0.000000" />
    <scale>
      <kf t="0.000000" v="1.000000,1.000000" />
      <kf t="1.000000" v="1.120000,1.120000" e="cubicBezier 0.2 0.0 0.2 1.0" />
    </scale>
  </transform>
  <fillColor value="#ffffffff" />
  <property name="size" type="vec2" value="540.000000,960.000000" />
</shape>
- startTime and endTime: when it is on the timeline. inTime and outTime: which part of the source is shown, in milliseconds.
- Pictures use fillImage="content://media/external/images/media/45" instead of fillVideo.
- Use the address that list_media gives.
- location is the center of the layer in project pixels. size holds HALF the width and HALF the height, so 540,960 covers a 1080 x 1920 project.
- mediaFillMode: fill (crops), fit, stretch.

## Colored shape
Same as above with fillType="color" and <fillColor value="#ffff5a36" />. s=".rect", ".roundrect" (with property cornerRadius), ".circle". Shapes drawn freely have <path d="M ... L ... Z" /> with SVG commands in place of s.

## Text
<text id="1002" label="Title" startTime="500" endTime="3000" fillType="color" mediaFillMode="fill" size="40.000000" font="googlefonts?name=Roboto&amp;weight=700" wrapWidth="512" align="center">
  <transform>
    <location value="540.000000,960.000000,0.000000" />
    <opacity>
      <kf t="0.000000" v="0.000000" />
      <kf t="0.120000" v="1.000000" e="cubicBezier 0.0 0.0 0.2 1.0" />
    </opacity>
  </transform>
  <fillColor value="#ffffffff" />
  <content>Hello</content>
</text>
- For Bengali use a font that has the letters, such as Hind Siliguri, Noto Sans Bengali, Baloo Da 2. For Hindi: Hind, Noto Sans Devanagari, Baloo 2.
- In XML write & as &amp; and < as &lt;. Emojis and all languages are fine as UTF-8.

## Keyframes
- Each property has either value="..." or <kf> children.
- t is a fraction of the layer, not a time: 0 is its startTime and 1 its endTime. t = (moment - startTime) / (endTime - startTime).
- e belongs to the movement that ARRIVES at this keyframe. "cubicBezier x1 y1 x2 y2" works like in CSS. Without e the movement is linear.
- transform can hold location (x,y,z), scale (x,y), rotation (degrees), opacity (0 to 1), pivot and skew. Leave out what stays at its default.

## Effects
<effect id="com.alightcreative.effects.gaussianblur" locallyApplied="true">
  <property name="strength" type="float" value="0.300000" />
</effect>
- Known ids, all after "com.alightcreative.effects.": gaussianblur, motionblur, zoomblur, sharpen, exposure, brightcont, hueshift, satvib, lumakey, tile, wipe, mirror, wavewarp, randomdisplace, displacemap, circularripple, stretchsegment, gradientoverlay, fourcolorgradient, oscillate, swing, fade. Some have a number at the end that stands for their version.
- The names of their properties differ from effect to effect. Do not guess them: add the effect in the app, export and read.
- Effects are children of the layer, next to transform. Properties can have <kf> children too.

## Sound
<audio id="1003" label="Music" startTime="0" endTime="15000" inTime="0" outTime="15000" src="content://media/external/audio/media/6" />
Check the attributes, above all volume and fades, in an exported file.

## Groups
<embedScene id="1004" label="Group 1" startTime="0" endTime="2000"> holds a complete <scene>...</scene>. Layers in it have times that start at 0.
A layer can follow another one with parent="id of that layer".

## Blending
blending="screen" on a layer. Others: multiply, overlay, add, soft-light, hard-light, darken, lighten, difference.

## Working method
- Give every layer its own id and a clear label.
- Start with few layers, open the file, look, and then add the rest.
- If a layer is missing after the import, or its media is empty, compare it with an exported file. Media can also be picked in the app: select the layer, then Color & Fill, Media.
- Every open_project_file makes another project in Alight Motion. Put a number into the title and tell the user which one is the last.`;

const EDITING = `# What makes an edit look professional

Plan first. Write down the message, the length, the format and a shot list with times before you touch a layer. Shorts and Reels: 9:16, 15 to 45 seconds, and something worth seeing in the first second.

Rhythm
- With music: analyze_sound, then put cuts on beats and the biggest change on the strongest hit. Cut 1 or 2 frames before the beat, not after it.
- Vary the length of shots. Everything on every beat gets dull. Hold one shot longer before the drop.
- Cut on movement: leave a clip while something moves and go into the next one while it moves in the same direction.

Movement
- Never linear, except for slow drifts. In: cubicBezier 0.0 0.0 0.2 1.0. Out: cubicBezier 0.4 0.0 1.0 1.0. Both: cubicBezier 0.7 0.0 0.2 1.0.
- Text and shapes: 200 to 400 ms in, 150 to 250 ms out. Overshoot a little for playful videos: scale 0 to 1.06 to 1.0.
- Give still pictures life with a slow zoom from 1.00 to 1.08 over the whole shot, with the direction changing from shot to shot.
- Let elements start 50 to 100 ms after each other instead of all at once.
- Motion blur on fast movements makes them soft. Use it on few layers, because it makes the phone slow.
- Depth: three layers that move at different speeds, the back one slowest.

Text
- At most two fonts and two sizes. One idea per screen, and long enough on the screen to be read twice.
- Readable on any picture: a soft dark shape or a small shadow behind it, not a thick outline.
- Keep text out of the top 12 % and the bottom 20 % of a 9:16 video, and away from the right edge. The buttons of YouTube and Instagram are there.
- Bengali and Hindi need a little more line spacing than Latin letters. Do not animate them letter by letter: joined letters break. Word by word works.

Color
- First make all clips match in brightness and white, then put one look over everything, on an adjustment shape or a group.
- Small steps. If you notice the effect before the picture, it is too much. Keep skin natural.

Sound
- Voice on top: music 12 to 18 dB below it. Fade music in over 0.3 s and out over 1 s.
- A quiet whoosh on fast transitions and a soft hit under titles do more than another effect.

Check before you call it done
- Look at the first frame, every cut, all texts and the last frame.
- Black frames between clips, layers that end too early, text that is cut off, clips that were stretched.
- After the export watch the file with look_at_media with enough frames to see every shot.`;

const APP = `# Finding your way in Alight Motion

The screens change a little from version to version. Trust what you see over what you read here.

Start page: your projects, and a round plus button for a new one. A new project asks for name, shape (9:16, 16:9, 1:1, 4:5), resolution, frame rate and background.

Editor: the preview is at the top, under it play and time, then the timeline with one bar per layer. The plus button at the bottom right adds a layer: Shape, Media, Audio, Object, Text, Drawing. Tap a layer to select it. Its tools appear at the bottom: Color & Fill, Border & Shadow, Blending & Opacity, Edit Shape or Edit Text, Move & Transform, Effects.

Keyframes: open a property, for example Move & Transform, go to the moment in the timeline, tap the keyframe button (a diamond) at its left, go on, change the value. The curve button between two keyframes sets the easing.

Exact values: most numbers can be tapped and typed in. Use that instead of dragging.

Timeline: swipe left and right to move through time. Pinch to zoom. Swipe up and down for more layers. Long press a layer and drag to change its order. With a layer selected, the buttons above the timeline cut it at the playhead.

Undo is an arrow at the top. Alight Motion saves by itself.

Export: the share button at the top right. Choose Video, then resolution and frame rate, then Export. Wait until it is finished with do_steps and "wait", and look again. Save puts the video into the gallery, where list_media finds it. XML is in the same menu: choose Auto Palax in the list of apps that opens.

What can come up
- Permission questions of Android for photos and videos: allow them, the user has asked you to edit their media.
- Offers of a subscription: close them, usually with an X in a corner. Never accept one.
- Ads: wait until they can be closed.
- A sign-in page: close it, or ask the user.
- Nothing readable in read_screen: use take_screenshot.
- The app hangs: open_alight_motion with restart.`;

export const GUIDES: Record<string, string> = { project_xml: PROJECT_XML, editing: EDITING, app: APP };
