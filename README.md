# SHIK

**Live:** <https://shik.roneshmhr123.workers.dev>

**No login needed:** open the demo and pick any of the nine ready-made models. To build your own topic, type it and press **Build in 3D**, then add an Anthropic API key or choose **Build free as a guest** while free builds last. Guests can save and share models too; GitHub sign-in is only for keeping them longer than 30 days.

See how things work, in 3D. Explore an explodable 3D model with clickable, labeled parts and a guided tour. Nine ready-made models are free; type any other topic to generate one with your own Claude API key.

![Typing "gpu" into SHIK, the build running at 16x speed, then the finished 3D graphics card being pulled apart, turned and explained in the guided tour](docs/demo.webp)

*A real build of a graphics card, start to finish. The wait took about 3.5 minutes and is shown at 16x speed.*

## Run

```bash
npm install
npm run dev     # http://localhost:5173
npm test
```

## Features

- **Nine ready-made models:** laptop, car engine, human heart, quadcopter drone, bicycle, steam engine, pendulum clock, wind turbine and Moon phases. They're free and need no key. Claude built the last four with SHIK's own prompts, and their text was fact-checked.
- **Explore the parts:** rotate the model (drag, arrow keys or the turn buttons), pull it apart with a slider, search for or click a part to read about it, or take the guided tour.
- **Build any topic:** type it, or photograph a textbook diagram or object, and Claude builds the scene with your Anthropic API key.
- **Simple and Realistic modes:** Realistic shows four of the ready-made models as labeled real 3D models; the laptop is hand-built, and Claude drew the detail of the other four. For your own topics, it looks for a real model that shows the insides if you add a free Sketchfab token, and otherwise Claude adds detailed shapes.
- **Run it:** press Run (or `R`) to watch the heart beat, the drone's propellers spin, the bicycle's pedals drive its wheels, and the Simple engine's pistons turn the crankshaft (the Realistic engine is closed, so there you see its fans and pulleys turn). Topics you build can run too, when the real thing has parts that move.
- **Change a model you built:** type a request such as "add a turbocharger". Claude sends back only what changes, so it costs less than a new build. The version before it is kept, and Undo goes back to it.
- **Ask about a part:** select a part, type a question, and Claude answers in a few sentences with your key and lights up the other parts it mentions.
- **Quiz mode:** questions are made from the scene's parts, with no API call.
- **Saved models:** sign in with GitHub to keep the models you build on any device, or continue as a guest to keep them for 30 days in one browser. Anyone with a model's share link can open it; only its owner can delete it.
- **PNG export, light and dark themes, a phone layout and keyboard shortcuts** (press `?`).
- **Encrypted keys:** your Anthropic key and Sketchfab token are stored AES-256-GCM encrypted in your browser (`src/vault.js`). Code running inside the page could still use them, since the page has to decrypt them to call the APIs.
- **No generated code:** Claude returns scene data that is checked before rendering, so nothing it writes runs in the page.

## How it works

A scene is JSON: parts made of simple shapes (box, cylinder, sphere, cone, torus), each with a size, position, rotation, color, an `explode` offset and a description, plus tour steps and movements (spin, orbit, swing, slide, pulse, or a rod linking two parts) that point at part ids. `src/sanitize.js` checks every scene before it's rendered. `src/viewer.js` renders it with Three.js.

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
npx wrangler deploy -c worker/wrangler.toml     # prints your Worker URL, including https://
echo "VITE_API=<your-worker-url>" > .env.production
npm run deploy:cf                               # rebuild and deploy with saving on
npm run dev:api                                  # local API on :8787 (run dev with VITE_API=http://localhost:8787)
```

### Accounts (GitHub sign-in, or guest)

Saving needs an account. **Continue as a guest** makes one with no login and needs no setup. The Worker runs the OAuth flow (`worker/auth.js`), so the client secret lives only in the Worker. Register a GitHub OAuth app, with the callback URL pointing at the Worker:

- **GitHub:** github.com → Settings → Developer settings → OAuth Apps → New. Homepage: `<your-worker-url>`. Callback: `<your-worker-url>/auth/github/callback`.

```bash
npx wrangler secret put GITHUB_CLIENT_ID -c worker/wrangler.toml       # and GITHUB_CLIENT_SECRET
npx wrangler deploy -c worker/wrangler.toml
```

GitHub shows on the sign-in page only once both secrets are set. Sessions last 30 days and are stored encrypted in the browser, like the API key. On first sign-in, models saved under the browser's old sync code move into the account.

### Free builds (temporary, for reviewers)

One free build per account (for guests, per IP address, or per /64 network on IPv6) and five in all (`TOTAL`), on the site owner's Anthropic key (`worker/free.js`). Guests are told apart with the help of `GITHUB_CLIENT_SECRET`, so they get free builds only once that is set. Free builds are off until the key is set, and off again once it's deleted:

```bash
npx wrangler secret put ANTHROPIC_API_KEY -c worker/wrangler.toml      # on
npx wrangler secret delete ANTHROPIC_API_KEY -c worker/wrangler.toml   # off
```

### Limits

100 models and 100 MB per account (5 MB for guests, deleted after 30 days), 25 MB per model file (KV's value limit, so the library only picks models up to 25 MB), 10 saves a minute per account. The KV free plan also caps the whole site at about 1,000 writes a day (a save is 2-3 writes, a sign-in 1) and 1 GB in total. So that guests can't use up those writes, they get 150 sign-ins and saves a day between them, 30 from one address (`GUESTS_A_DAY` and `GUEST_SHARE` in `worker/free.js`, reset at midnight UTC); after that, guest sign-in fails and saving needs a GitHub account. Allowed site origins are in `worker/wrangler.toml`; `npm run dev:api` swaps in the localhost ones. **Delete account**, in the account menu, removes the account's models and ends all its sessions.

## Running it in production

- **Security headers:** `vite.config.js` writes `dist/_headers` with a content security policy. To call a new outside service from the browser, add its address to `connect-src` there, or the browser blocks it.
- **Checks:** GitHub Actions (`.github/workflows/ci.yml`) tests and builds every push, and checks every six hours that the live site answers. GitHub emails you when a run fails. It doesn't deploy.
- **See the site without opening it:** every push also opens the whole site in a browser on GitHub's machines (`e2e/site.mjs`). Open the run under the repo's Actions tab and download "pictures" at the bottom. To run it on any branch: push the branch and open a pull request.
- **Logs:** requests and errors are in the Cloudflare dashboard, under Workers > shik > Observability.
- **Undo a bad deploy:** `npx wrangler rollback -c worker/wrangler.toml`.
- **Known limit:** storage is 1 GB for everyone, and the 100 MB per account is a speed bump: someone with several GitHub accounts, or sending saves in parallel, could still fill it. Many guest accounts could too, over a few days: each holds 5 MB, and the daily guest limit only slows that down. Saving then fails until models are deleted, or a guest's expire after 30 days. Watch the KV size in the dashboard.
- **Known limit:** the daily guest limit is shared, so someone with five or more addresses can use it up and keep other guests out until midnight UTC. GitHub sign-in and the ready-made models keep working.
- **Known limit:** the free plan allows 100,000 API requests a day for the whole site. Someone could use them up on purpose, which would stop saving and share links until midnight UTC; the ready-made models would keep working. The paid plan, or a custom domain with a rate-limit rule, fixes that.
- **Privacy page:** `public/privacy.html`. Update it when what the site stores or sends changes.
