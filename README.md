# GML Cloud Gaming website

Landing page and privacy policy for the GML Cloud Android simulator app, hosted on Vercel.

- `public/index.html` and `public/privacy.html` are the pages.
- `build.sh` runs on Vercel: it downloads `GML-Cloud-1.0.5.apk` from this repo's `gml-cloud-v1.0.5` release, checks its SHA-256, and makes the web images from the app's own logo and icon (`build_assets.py`).
- `vercel.json` serves the APK as a download and gives the pages clean URLs (`/privacy`).
