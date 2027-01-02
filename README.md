# School Management System — exact standalone website (Vercel + Neon)

This package is the **exact same system** as the Muse Space version —
same `App.tsx` (only the 3 SDK import lines changed), same `theme.css`
(Emerald Gold), same big real pictures (`campus.webp`, `classroom.webp`,
`library.webp`), same login screen ("Who is signing in?" with the 9
office tiles + teacher tiles), same modules, roles and print formats,
and the same 14 server actions with their original logic.

Only the platform layer was swapped:

| Original (Muse Space) | This package |
|---|---|
| `@hatch/space-sdk/client` action client | `client/src/api.ts` HTTP RPC shim → `POST /api/actions` |
| SDK root in `main.tsx` | normal React root (no Muse strip) |
| `actionFields` macro + `SafeAreaTopScrim` | `client/src/sdk-shim.tsx` |
| `defineAction` + `ctx.db` (SQLite) | typed wrapper + Drizzle on Neon Postgres (`server/src/db.ts`) |
| `ctx.viewer.isOwner` gate | HttpOnly login session cookie (`server/src/session.ts`) |

Data model is unchanged: Neon tables `records (id, module, data,
created_at)` and `settings (key, value)`. Tables are created
automatically on first request if missing; existing tables/data in
that shape are kept as-is. No school data and no real (changed)
passwords are inside this package.

## Deploy on the existing Vercel site

The live site is https://school-management-brown-five.vercel.app/
(GitHub repo `school-management`). To put this exact version there:

1. Replace the contents of the GitHub repo `school-management` with
   the contents of this package (keep the repo's `.git` folder).
   Commit and push — Vercel redeploys automatically.
   Or: unzip this package, and in Vercel import it as a new project
   (framework preset: Vite; build `npm run build`; output `dist`).
2. In Vercel → Project → Settings → Environment Variables, make sure
   `DATABASE_URL` is set to your Neon Postgres connection string
   (the existing project already has it). Redeploy after any change.
3. Optional but recommended before first login: set
   `INITIAL_ADMIN_PASSWORD` (and the other `INITIAL_*_PASSWORD`
   variables in `.env.example`) so the first-seeded office logins do
   not use the well-known defaults.
4. Open the site. You get the original login screen with the 6 office
   tiles. First login (fresh database): click **Admin**, password you set in
   `INITIAL_ADMIN_PASSWORD` before first deploy (seller: set a strong
   unique password per customer and hand it over privately).
5. **Immediately change every default password** in Settings/Users
   (Admin, Principal, Vice Principal, Coordinator, Accountant,
   Reception), then add teachers with their
   in-charge classes — their tiles appear on the login screen
   automatically.

Notes:

- If the Neon database already has `records`/`settings` tables from
  the earlier website version, school name/settings/records in them
  carry over. Office/teacher logins are seeded from the defaults
  above on first use (an Admin account created in the earlier
  version's separate setup screen does not carry over — use the
  Admin tile and set your password in Settings/Users).
- Before login, the server returns only branding settings (school
  name, theme, logo) and the login-tile directory (names, usernames,
  in-charge classes) — never school records. Records and all writes
  require a valid login session cookie.
- Role permissions are enforced in the interface exactly as in the
  original system; the server requires a valid login for all data
  access. Logout in the UI stops this browser from reading records
  until the next login.
- Settings → Download Source Code / Desktop Setup work as in the
  original; the source ZIP contains this standalone source with
  default passwords replaced by `CHANGE_ME_*` placeholders. After
  editing source files, regenerate the embedded snapshot with
  `node scripts/generate-source-bundle.mjs` before building.

## Local development

```bash
npm install
cp .env.example .env   # put your Neon DATABASE_URL in .env
npx vercel dev         # serves the site + /api/actions together
```

`npm run build` builds the client into `dist/`; `npm run typecheck`
type-checks client, server and the API function.

## Installable app (PWA)

The live website is also an installable app — same screens, same
server, same database, all users connected. No separate app data.

- Android (Chrome): open the live link, tap **Install App** on the
  login screen, or Chrome menu (⋮) → **Install app / Add to Home
  screen**. The School icon appears on the home screen and opens
  full-screen like an app.
- iPhone (Safari): open the live link, tap **Share** → **Add to
  Home Screen** → **Add**.
- This is a PWA (installable web app), not a Play Store APK. Updates
  arrive automatically from the same live website; the service
  worker caches only static files, never school data or passwords.

## Deploy on Cloudflare Pages (free, commercial use allowed)

Same system, same Neon database, same data — Cloudflare Pages free plan
allows commercial use (unlike Vercel Hobby). No Muse strip/branding.
The Vercel setup (`vercel.json`, `api/actions.ts`) is untouched and can
keep running side by side on the same database.

1. Cloudflare dashboard → Workers & Pages → Create → Pages →
   Connect to Git → select the GitHub repo `school-management`.
2. Build settings: Framework preset **None** (or Vite),
   Build command `npm run build`, Build output directory `dist`.
3. Settings → Environment variables (Production and Preview):
   `DATABASE_URL` = your Neon Postgres connection string (same value
   as on Vercel). Optional: `SESSION_SECRET`,
   `INITIAL_*_PASSWORD` (see `.env.example`). Never commit these.
4. Compatibility: `wrangler.toml` already sets
   `compatibility_flags = ["nodejs_compat"]` (needed for the session
   cookie crypto). If the dashboard asks, enable **Node.js
   compatibility** for Production and Preview too.
5. Deploy. Your address will be like
   `https://school-management.pages.dev` — login tiles, app install
   (PWA), `/.well-known/assetlinks.json` and
   `/School-Management.apk` all serve from the same site.
6. Custom domain (optional): Pages project → Custom domains → add
   your domain; free SSL is automatic.

Local Cloudflare test: `npm run cf:dev`
(builds, then `wrangler pages dev dist`; put `DATABASE_URL` in a
local `.dev.vars` file — never commit it).

Note: free plans are not a lifetime guarantee from any company;
keep the GitHub repo + database backup so the site can be redeployed
anywhere. Each customer should get their own Pages project and their
own Neon database.
