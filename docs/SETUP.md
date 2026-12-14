# Gitazen setup checklist

Everything below can be done from a phone browser. The app already works without any of it
(reading, search, lessons, library as a guest, recitations, device voice); each step switches on
one more feature.

## 1. Email sign-up and password reset links (Supabase)

Supabase dashboard → project **gitazen** → Authentication → **URL Configuration**

* Site URL: `gitazen://auth/callback`
* Redirect URLs: add `gitazen://**`

Without this, the links in confirmation and reset emails open `localhost` instead of the app.
For a public launch also set up custom SMTP (Authentication → Emails → SMTP settings); the
built-in sender only allows a few emails per hour.

## 2. Google sign-in (optional)

1. Google Cloud Console → APIs & Services → Credentials → **Create OAuth client ID** →
   Web application. Authorised redirect URI:
   `https://sfiwtrkmyzewdthdztbv.supabase.co/auth/v1/callback`
2. Supabase → Authentication → Providers → **Google** → paste the client ID and secret → enable.

The app shows "Continue with Google" automatically once the provider is enabled.

## 3. Natural AI voice for read-aloud (ElevenLabs, optional)

1. ElevenLabs → Developers → **API keys** → create a key with Text to Speech access.
2. Supabase → Edge Functions → **Secrets** → add `ELEVENLABS_API_KEY` with that key.
   Voices are built in: "George" (an ElevenLabs default voice) for English and "Viraj – Calm
   Devotional Narrator" (ElevenLabs voice library) for Hindi, falling back to George if your plan
   cannot use library voices. To change them, add `ELEVENLABS_VOICE_EXPLANATION` and
   `ELEVENLABS_VOICE_EXPLANATION_HI` secrets with other voice ids.

Signed-in readers then hear translations in the ElevenLabs voice (cached on the server, at most
3,000 new characters per person per day); everyone else keeps the phone's voice. ElevenLabs'
free plan is for non-commercial use and asks for attribution, which the app shows ("AI voice ·
ElevenLabs"); use a paid plan before charging for the app.

## 4. Illustrations (Hugging Face)

1. huggingface.co → Settings → **Access Tokens** → create a fine-grained token with
   "Make calls to Inference Providers".
2. GitHub → this repository → Settings → Secrets and variables → Actions →
   **New repository secret**: name `HF_TOKEN`, value the token.
3. Actions → **Gitazen · artwork** → Run workflow (branch `gitazen`).

It generates 21 illustrations with FLUX.1 [schnell] (Apache-2.0), commits them and starts a new
APK build. Until then the app uses its vector motifs.

## 5. Expo project (EAS builds, optional)

GitHub Actions already builds the APK. To also build with Expo's servers: create a project named
`gitazen` on expo.dev, connect this GitHub repository to it, and share the `@owner/gitazen` name
so the project ID can be added to `app.json`.

## 6. Google Play checklist

* **Signed bundle**: Actions → Gitazen · Android APK → Run workflow with "Play Store bundle"
  ticked → download `Gitazen-N-playstore.aab` from the release. It is signed with the Gitazen
  upload key, kept in the private draft release **gitazen-signing** — download and back up both
  files there; Play App Signing then manages the final key.
* **Privacy policy URL**: `https://github.com/arghadeep752-commits/Gamesssssss/blob/gitazen/docs/privacy-policy.md`
* **Data safety** (only when signed in): name, email address, optional profile photo, and
  user content (bookmarks, collections, notes, reading progress) — collected for app
  functionality and account management, encrypted in transit, deletable in the app
  (Settings → Profile → Delete account). No data shared with third parties, no ads, no analytics.
* **Store graphics**: `store/icon-512.png`, `store/feature-graphic.png`; phone screenshots come
  from the emulator walkthrough (draft release "Gitazen screens N").
* **Permissions** in the APK: internet and network state, notifications, foreground media
  playback (recitation keeps playing with the screen off), wake lock, vibration, and boot
  completed (to restore the daily reminder). Camera, microphone, contacts, location, storage,
  biometrics, push messaging and launcher-badge permissions are blocked.
* **Content rating**: reference / religious text, no user-to-user interaction.
