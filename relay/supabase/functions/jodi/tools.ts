// Every tool Claude can see, and the viewer that shows the picture in Claude's chat.
// The Jodi app carries the tools out, see MainActivity.kt. Keep the names in sync.
export const INSTRUCTIONS =
  'Jodi is an app on the user\'s phone that shows Claude and ChatGPT side by side. With it you can hand image work to ChatGPT, in the user\'s own ChatGPT account. ' +
  'When the user asks for a picture, write a full prompt yourself and call create_image_in_chatgpt. ' +
  'Its answer says which mode the app is in. In automatic mode the picture is made by itself, so never ask the user to tap anything. ' +
  'Otherwise the user taps Send in ChatGPT and hands the picture over, because OpenAI does not allow apps to do that by themselves. Say that in one short sentence in the user\'s language. ' +
  'In both cases call get_image_from_chatgpt right away and wait for the picture. ' +
  'You get a link to the full file. The user wants you to use these pictures in their projects, so go on and build them in yourself: websites, apps, games, videos, documents. ' +
  'For earlier pictures call list_images_from_chatgpt.';

export const VIEWER_URI = 'ui://jodi/picture';
export const VIEWER_MIME = 'text/html;profile=mcp-app';
const view = { ui: { resourceUri: VIEWER_URI }, 'ui/resourceUri': VIEWER_URI };

export const TOOLS = [
  {
    name: 'create_image_in_chatgpt',
    title: 'Ask ChatGPT for a picture',
    description:
      'Writes an image prompt into ChatGPT in the Jodi app on the user\'s phone. Use it whenever the user wants a picture, logo, poster, thumbnail or game art, or wants to change the last one. ' +
      'It returns at once and says whether the user has to do anything. Call get_image_from_chatgpt next to receive the picture.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          minLength: 1,
          maxLength: 4000,
          description: 'The full prompt for ChatGPT: subject, setting, style, light and framing. Put any words that must appear in the picture in quotes. Do not add "create an image", the app does that.',
        },
        shape: {
          type: 'string',
          enum: ['square', 'vertical', 'wide', 'portrait', 'landscape'],
          description: 'square 1:1, vertical 9:16 (Shorts, wallpaper), wide 16:9 (thumbnail), portrait 2:3 (poster), landscape 3:2 (photo).',
        },
        new_chat: {
          type: 'boolean',
          default: true,
          description: 'false writes into the ChatGPT chat that is open. Use that to change the picture ChatGPT has just made, and say only what should change.',
        },
      },
      required: ['prompt'],
      additionalProperties: false,
    },
    annotations: { title: 'Ask ChatGPT for a picture', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'get_image_from_chatgpt',
    title: 'Get the picture from ChatGPT',
    description: 'Waits until the picture is there, then returns it, shows it in the chat, and gives you a link to the full file for use in any project. Call it straight after create_image_in_chatgpt, or when the user says the picture is done.',
    inputSchema: {
      type: 'object',
      properties: { wait_seconds: { type: 'integer', minimum: 0, maximum: 95, default: 90, description: 'How long to wait for the user.' } },
      additionalProperties: false,
    },
    annotations: { title: 'Get the picture from ChatGPT', readOnlyHint: true, openWorldHint: true },
    _meta: view,
  },
  {
    name: 'list_images_from_chatgpt',
    title: 'List pictures from ChatGPT',
    description: 'Lists the pictures the user handed over before, newest first, with their prompts and links to the full files. Use it to put an earlier picture into a website, app, game or document. Works while the phone is off.',
    inputSchema: {
      type: 'object',
      properties: { count: { type: 'integer', minimum: 1, maximum: 50, default: 20, description: 'How many to list.' } },
      additionalProperties: false,
    },
    annotations: { title: 'List pictures from ChatGPT', readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_status',
    title: 'Check Jodi',
    description: 'Tells whether the Jodi app is open and what it is waiting for. Use it when something does not work.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Check Jodi', readOnlyHint: true, openWorldHint: false },
  },
];

export const VIEWER = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>Picture from ChatGPT</title>
<style>
  :root { --dim:#5f5e58; --line:rgba(31,30,29,.15); --fill:#f0eee6; }
  @media (prefers-color-scheme: dark) { :root { --dim:#b5b3ab; --line:rgba(250,249,245,.18); --fill:#30302e; } }
  body { margin:0; padding:4px; font:15px/1.45 system-ui,sans-serif; color:var(--dim); background:transparent; }
  #box { border-radius:14px; overflow:hidden; background:var(--fill); border:1px solid var(--line); display:grid; place-items:center; }
  #box p { margin:0; padding:28px 16px; text-align:center; }
  img { display:block; width:100%; max-height:560px; object-fit:contain; }
  #note { margin:8px 2px 0; }
  #note:empty { display:none; }
</style></head>
<body>
<div id="box"><p>Waiting for the picture. This can take two minutes.</p></div>
<p id="note" role="status"></p>
<script type="module">
  import { App } from "https://unpkg.com/@modelcontextprotocol/ext-apps@1.7.5/dist/src/app-with-deps.js";
  const app = new App({ name: "Picture from ChatGPT", version: "1.0.0" });
  const box = document.getElementById("box"), note = document.getElementById("note");
  const words = (t) => { const p = document.createElement("p"); p.textContent = t; box.replaceChildren(p); };
  app.ontoolresult = ({ content }) => {
    const pic = (content || []).find((c) => c.type === "image");
    if (!pic) return words("No picture yet.");
    const img = new Image();
    img.alt = "Picture made by ChatGPT";
    img.src = "data:" + pic.mimeType + ";base64," + pic.data;
    box.replaceChildren(img);
    note.textContent = "The full picture is in your gallery, in the folder Jodi.";
  };
  app.ontoolcancelled = () => words("Stopped.");
  await app.connect();
</script>
</body></html>`;
