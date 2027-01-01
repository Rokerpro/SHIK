# SHIK

3D "see how things work" explainer: static Vite + Three.js site, bring-your-own Anthropic API key (stored only in the browser). See README.md.

## Git workflow

- Commit and push often: after every working change (a feature or a fix), not only at the end. Small commits with clear messages.
- Run `npm test` before committing; don't commit or push a broken build.
- Push to `main` on https://github.com/Rokerpro/SHIK (public repo: never commit API keys or `.env`).
- If `git push` fails asking for a username, push with: `git -c credential.helper= -c credential.helper='!gh auth git-credential' push`

## Commands

- `npm run dev`: dev server
- `npm test`: node test runner
- Browser test: runs on GitHub on every push (`e2e/site.mjs`, the `browser` job); `gh run download -n pictures` gets its screenshots
- `npm run build`: production build into `dist/`
- `npm run deploy:cf`: test, build and deploy the site and API to Cloudflare (https://shik.roneshmhr123.workers.dev). Run it after pushing user-visible changes.
