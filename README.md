# SHIK

**Live: https://shik.roneshmhr123.workers.dev**

See how things work, in 3D. Explore an explodable 3D model with clickable, labeled parts and a guided tour. Five built-in scenes are free; type any other topic to generate one with your own Claude API key.

## Run

```bash
npm install
npm run dev     # http://localhost:5173
npm test
```

## Phases

- [x] **1. 3D viewer + demo:** a hand-built laptop you can rotate, explode with a slider, click for part info, and take a guided tour. No key needed.
- [x] **2. Bring your own key + generate:** paste an Anthropic API key (stored only in your browser) and type any topic to get a generated 3D scene.
- [x] **Built-in scenes (free, no key):** laptop, car engine, human heart, quadcopter drone, bicycle. Hand-written with Claude Code; shareable links like `#engine`.
- [x] **3. Polish + deploy:** mobile layout, active scene chip, WebGL fallback, live on Cloudflare (`npm run deploy:cf`).
- [x] **4. Realistic mode (option B):** a Simple / Realistic toggle. Realistic swaps each part for a detailed hand-built model (curved shapes, metal and rubber materials, studio lighting, shadows).
- [x] **Real models for built-in scenes:** in Realistic mode the heart, engine, drone and bicycle use real artist-made or scan-based 3D models, hand-labeled into parts with a guided tour. The laptop keeps its hand-built model (no free model with internals exists).
- [x] **5. Photo input:** tap 📷, snap a textbook diagram (or any object) and get it in 3D. Claude names what it shows, then builds it, following the diagram's labels.
- [x] **6. AI-generated realistic scenes:** in Realistic mode, a typed or photographed topic with no real model that shows its insides (an outer shell alone is rejected) is built as a diagram and gets a second pass: Claude describes each part as detailed shapes (curved lathe profiles, pipes, springs, ellipsoids) with real materials. It is checked data, never code, so nothing Claude writes runs in the page, and the parts, explode slider and tour keep working.
- [x] **Saved models (backend):** every model you build is saved on the SHIK server (`worker/`: a Cloudflare Worker + Workers KV) to your account (sign in with Google or GitHub), so they follow you to any device. Each model gets a share link (`#m/<id>`) anyone can open; only its owner can delete. Saved real models reopen without calling Claude or Sketchfab.
- [x] **Redesign (Penpot, "SHIK redesign" page):** a navy light theme and a near-black dark one, in Funnel Display and Funnel Sans, where orange only marks the part you are looking at. A landing page with a live exploded engine and renders of the five models (`public/thumbs/`), a models menu, a building screen, a bottom-sheet layout on phones, part search, labels on focused parts, auto-explode, share link + PNG export, quiz mode (questions built from the parts, no API call), keyboard shortcuts (press `?`), visible focus, theme and reduce-motion preferences.
- [x] **Encrypted keys:** your Anthropic key and Sketchfab token are stored AES-256-GCM encrypted (`src/vault.js`), under a non-extractable device key kept in IndexedDB. Copies of localStorage, disk dumps and devtools show only ciphertext. Code running inside the page could still use the key, since the page has to decrypt it to call the API.

## How it works

A scene is JSON: parts made of simple shapes (box, cylinder, sphere, cone, torus), each with a size, position, rotation, color, an `explode` offset and a description, plus tour steps that point at part ids. `src/sanitize.js` checks every scene before it's rendered. `src/viewer.js` renders it with Three.js.

## 3D model credits

- Human heart: [BodyParts3D](https://lifesciencedb.jp/bp3d/), Copyright © 2008 Life Science Integrated Database Center, licensed [CC BY-SA 2.1 JP](https://creativecommons.org/licenses/by-sa/2.1/jp/). The simplified `public/glb/heart.glb` is shared under the same license.
- Car engine: ["Blown 454 cid V8"](https://sketchfab.com/3d-models/blown-454-cid-v8-b7a63eeaa12d4c1d93324a4c09fc79c7) by Jorma Rysky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Drone: ["Fpv Racing Drone Quadcopter"](https://sketchfab.com/3d-models/fpv-racing-drone-quadcopter-fa8b1ca2695e4022a9b4c70401f04b05) by eagleanurag, CC BY 4.0.
- Bicycle: ["Old Bicycle"](https://sketchfab.com/3d-models/old-bicycle-17ab00cb733443a2b552a2b620a68087) by Tidominer, CC BY 4.0.
- Studio lighting: Poly Haven HDRI (CC0).

The models were simplified and compressed with glTF-Transform.

## Hosting on Cloudflare

One Worker (`worker/`) serves both the website (`dist/`, as static assets from Cloudflare's edge) and the API, at https://shik.roneshmhr123.workers.dev. Free plan, no card. (Before it served the site this Worker was named `shik-api`; the old one can be deleted in the dashboard once the new one is live. Both use the same KV namespace, so saved models carry over.)

```bash
npm run deploy:cf      # test, build, then wrangler deploy (site + API together)
```

The old address, https://rokerpro.github.io/SHIK/, only redirects here (a static page on the `gh-pages` branch).

## Backend (saved models)

`worker/` is a Cloudflare Worker that stores models in Workers KV (free plan, no card; the namespace id is in `worker/wrangler.toml`). Saving is off until the site is built with its URL.

```bash
npx wrangler login
npx wrangler deploy -c worker/wrangler.toml     # prints https://shik.<you>.workers.dev
echo "VITE_API=https://shik.<you>.workers.dev" > .env.production
npm run deploy:cf                               # rebuild and deploy with saving on
npm run dev:api                                  # local API on :8787 (run dev with VITE_API=http://localhost:8787)
```

### Accounts (Google / GitHub sign-in)

Saving needs an account. The Worker runs the OAuth flow (`worker/auth.js`), so the client secrets live only in the Worker. Register one or both apps, with the callback URL pointing at the Worker:

- **GitHub:** github.com → Settings → Developer settings → OAuth Apps → New. Homepage: `https://shik.<you>.workers.dev`. Callback: `https://shik.<you>.workers.dev/auth/github/callback`.
- **Google:** console.cloud.google.com → APIs & Services → Credentials → Create OAuth client ID (Web application). Authorized redirect URI: `https://shik.<you>.workers.dev/auth/google/callback`. Set up the consent screen with the `openid` and `profile` scopes.

```bash
npx wrangler secret put GITHUB_CLIENT_ID -c worker/wrangler.toml       # and GITHUB_CLIENT_SECRET
npx wrangler secret put GOOGLE_CLIENT_ID -c worker/wrangler.toml       # and GOOGLE_CLIENT_SECRET
npx wrangler deploy -c worker/wrangler.toml
```

A provider shows on the sign-in page only once both of its secrets are set. Sessions last 30 days and are stored encrypted in the browser, like the API key. On first sign-in, models saved under the browser's old sync code move into the account.

Limits: 100 models per account, 25 MB per model file (KV's value limit, so the library only picks models up to 25 MB), 10 saves a minute per IP. The KV free plan also caps the whole site at about 1,000 writes a day (a save is 2-3 writes, a sign-in 3) and 1 GB in total. Allowed site origins are in `worker/wrangler.toml`.
