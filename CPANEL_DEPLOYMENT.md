# TekB — cPanel Deployment Guide

This guide deploys TekB as a **Node.js application** on cPanel using the
**Setup Node.js App** feature (Phusion Passenger). TekB is a Next.js 15 app
with a file-based SQLite database; it does **not** need MySQL.

Two archives are provided:

- `tekb-update-existing-site.zip` — full current source, **no** `.next`, `.env`
  or database. Use this to update an existing installation; it also works for a
  fresh Terminal/SSH install where you run the build yourself.
- `tekb-fresh-install.zip` — complete fresh-install package with the production
  `.next` build and an empty `data/` folder. Use this for a new cPanel account,
  especially when there is no Terminal.

Upload and extract the one you need into the application root described below.
For a brand-new install, `FRESH_INSTALL.md` is the short version of this guide.

---

## What changed in this build

- **Shared-hosting runtime cleanup.** The app now uses **`better-sqlite3`**, so
  it runs on **Node.js 20.12+** as well as Node 22. `server.js` is the single
  HTTP listener; `npm start` runs that same file instead of a second
  `next start`. First-run setup uses `data/.tekb-setup.lock`, so only one
  Passenger worker runs migrate/seed and the others wait instead of each
  spawning `tsx` child processes. `SIGTERM`/`SIGINT` now close keep-alive
  connections, Next.js and both SQLite handles. The notification SSE timer is
  cleared on disconnect, and `compress: false` leaves gzip to LiteSpeed.
  Migration `0015` adds notification dedupe keys, and transactions, payments,
  commissions, WhatsApp messages and cron runs are safe across workers through
  WAL + `BEGIN IMMEDIATE` + database unique keys.
- **TekB Hub and QuicklySIM now authenticate exactly as documented.** Both
  vendors require a two-step login: `POST /api/user` with
  `Authorization: Basic base64(email:password)` (TekB Hub uses the dashboard
  username), then `Authorization: Token {AccessToken}` from the JSON response on
  `/api/data` and `/api/topup`. The previous build sent the Basic credential to
  the purchase endpoint, so a successful connection test was followed by
  `401 Invalid authorization format` on real orders. The access token is cached
  for 25 minutes, refreshed automatically, and retried once on a 401. Data
  purchases also send the documented `data_plan` number and `request-id`.
  Existing providers are upgraded by migration `0014`, so no manual re-entry is
  needed after deployment; **Test** should now report the issued token and
  balance.
- **WhatsApp outbound testing and exact Meta errors.** The read-only
  **Test Meta connection** result now says it only proves read access. A new
  **Send test message** button calls Meta's `/messages` endpoint and shows the
  real HTTP status, Meta error code/subcode/type and `fbtrace_id`, with a fix
  hint. Common `Authorization Error` (code 190) means the token is expired or
  lacks `whatsapp_business_messaging`; generate a System User token with the
  messaging and management scopes and assign it to the WABA and phone number.
  Recent WhatsApp messages now retain the same error details.
- **Provider connection tests no longer show a false green tick.** A homepage
  request only proves DNS/TLS, so the provider test now returns
  **Credentials not verified** unless an authenticated balance/status endpoint
  is configured. Configure it directly under **Admin → Providers → Configure →
  Connection test** (path or full URL, GET or POST). A failed credential check
  records provider health; an unconfigured test leaves health `UNKNOWN` instead
  of marking the provider healthy.
- **Storefront product images can be uploaded from the admin console.**
  Admin → Storefront now accepts a PNG, JPG or WebP photo from the product
  editor, previews it before saving, and can replace or remove it later. Images
  are stored with the tenant assets, served through
  `/api/storefront/images/<product-id>` with immutable caching, and shown on the
  landing page, customer store and order confirmation. Maximum size is 4 MB.
- **WhatsApp replies now send with credentials saved from the admin page.**
  The Phone number ID is stored in the provider configuration, but the sender
  previously looked for it only inside the encrypted credentials. Inbound
  messages were accepted, then every reply failed with
  “WhatsApp Cloud API is not connected”. The sender now resolves the ID from
  either location, and Admin → WhatsApp shows the delivery status and Meta error
  for each recent message.
- **Purchases are checked before the wallet is debited.** Admin → Providers now
  opens with a **Purchase readiness** panel and, when a provider needs numeric
  network IDs, an amber **Network IDs missing** bar plus an **Add network IDs**
  button on its card. The four ID fields sit near the top of the Configure
  dialog. It shows, for every service,
  whether at least one route can actually send an order out, and the exact
  reason when it cannot (disabled provider, missing credentials, missing base
  URL, missing endpoint, or unmapped network ID). A sale with no ready route is
  rejected immediately with that reason and **no transaction or wallet debit is
  created**.
- **Provider failures are no longer silent.** A missing endpoint/base URL fails
  definitively and is refunded, instead of leaving an order stuck in
  `PROCESSING`. The provider **Test** button no longer claims an API key was
  accepted when it only loaded the provider's homepage.
- **The recipient phone number starts blank** on Buy Data and Buy Airtime, so
  the demo customer's number is never prefilled or shown as an example.
- **Staff & permissions.** Admin → Staff & permissions lets an administrator
  create staff logins, tick the admin sections each person may open, reset
  passwords and suspend/reactivate accounts. The same permissions are enforced
  by the admin layout and every admin API route. Admins/platform owners keep
  full access.
- **Data plans now carry a plan ID for every provider.** In **Admin → Plans &
  billers**, editing a data plan shows one plan-ID field per provider plus the
  four network IDs. Fill these so the automatic failover can send the backup
  provider its own plan ID and network ID instead of reusing the primary
  provider's values. The plan list shows `x/y IDs` so gaps are visible.
- **The Buy Data page is now included in the source ZIP.** A `.gitignore` rule
  for the runtime `data/` folder was also matching `src/app/dashboard/data/`;
  it is now anchored to the project root.

Database migration `0009_staff_permissions.sql` runs automatically on the next
Restart when `AUTO_SETUP="true"`. If automatic setup is disabled, run
`npm run db:migrate` once before restarting.

> **After changing a provider, return to Admin → Providers and confirm the
> Purchase readiness panel is green for Data and Airtime before testing a real
> sale.**

---

## 1. Requirements

| Requirement | Minimum |
| --- | --- |
| cPanel **Setup Node.js App** | Passenger support enabled |
| Node.js | **20.12 or newer** (22 LTS recommended) |
| Memory | 512 MB for the Node process; 1 GB for a production build |
| Disk | ~1.5 GB (dependencies + `.next` build + database) |
| Access | cPanel File Manager + Setup Node.js App; Terminal optional |
| Domain | A domain/subdomain with SSL enabled |

> **Important:** SQLite normally uses **`better-sqlite3`**, a native module.
> Node.js 20.12+ is required. The install downloads prebuilt Linux binaries for
> Node 20 and 22; if your host cannot download a compatible prebuilt binary,
> enable a compiler/build tools in cPanel and run **Run NPM Install** again.
> On Node **22.13+** the app automatically falls back to Node's built-in
> `node:sqlite` if `better-sqlite3` is unavailable (for example, when the host's
> glibc is too old for the vendor prebuild), so installation can still succeed.
> The included `package.json` declares `"node": ">=20.12.0"` and lists
> `better-sqlite3` as an optional native dependency.

---

## 2. Create the cPanel application

1. In cPanel, open **Setup Node.js App**.
2. Click **Create Application**.
3. Use these values:
   - **Node.js version:** `20.x` or `22.x` (22 LTS recommended)
   - **Application mode:** `Production`
   - **Application root:** `tekb` (i.e. `/home/USERNAME/tekb`)
   - **Application URL:** `https://app.yourdomain.com` (a subdomain is recommended)
   - **Application startup file:** `server.js`
4. Create the application.
5. Open **Terminal** (or SSH) and confirm Node:
   ```bash
   node -v
   # v20.12+ or v22.x
   ```

Keep the application root **outside `public_html`**. The Node process serves
the site; do not point a static document root at the source folder.

> **No Terminal?** Use `tekb-fresh-install.zip` and keep the mode
> **Production**; it already contains `.next`. If you use the normal source ZIP,
> set the mode to **Development** for the initial `Run NPM Install` and
> `cpanel-setup`, then switch back to **Production** before the final restart.

---

## 3. Upload the application

### Option A — cPanel File Manager

1. Open **File Manager** and go to `/home/USERNAME/tekb`.
2. Upload `tekb-update-existing-site.zip` for an update, or
`tekb-fresh-install.zip` for a brand-new install.
3. Right-click the ZIP → **Extract**.
4. Confirm `server.js`, `package.json`, `src/`, `drizzle/` and `scripts/` are
   directly inside `/home/USERNAME/tekb` (not inside a nested folder).

### Option B — Terminal

```bash
cd ~/tekb
unzip ~/tekb-update-existing-site.zip
```

The update ZIP deliberately excludes `node_modules/`, `.next/`, `.env` and
`.git/`; those are created on the server. The fresh-install ZIP includes
`.next/` and an empty `data/` folder, but still excludes `node_modules/`,
`.env` and `.git/`.

---

## 4. Create the environment file

### With Terminal

```bash
cd ~/tekb
cp .env.example .env
chmod 600 .env
nano .env
```

### Without Terminal (File Manager)

1. In **File Manager**, open the application root (`~/tekb`).
2. Click **Settings** (top right) and enable **Show Hidden Files (dotfiles)**.
3. Right-click `.env.example` → **Copy**, and name the copy `.env`.
4. Right-click `.env` → **Edit**.
5. Paste the values below, then click **Save Changes**.
6. Right-click `.env` → **Change Permissions** → set `0600` (owner read/write only).

At minimum, set:

```dotenv
NODE_ENV="production"
DATABASE_URL="file:./data/tekb.db"

# First-run auto setup: create schema + demo tenant when the DB is missing/empty.
# Set to "false" to disable and run db:migrate / db:seed manually.
AUTO_SETUP="true"

# Generate with: openssl rand -hex 32
AUTH_SECRET="replace-with-64-hex-characters"
ENCRYPTION_KEY="replace-with-another-64-hex-characters"
CRON_SECRET="replace-with-64-hex-characters"

APP_URL="https://app.yourdomain.com"
ROOT_DOMAIN="yourdomain.com"
DEFAULT_TENANT_SLUG="tekb"

COOKIE_SECURE="true"
PREVIEW_MODE="false"
ALLOW_INSECURE_DEV_SECRETS="false"
SESSION_DAYS="30"
```

Generate three **different** secrets.

**With Terminal:**

```bash
openssl rand -hex 32   # AUTH_SECRET
openssl rand -hex 32   # ENCRYPTION_KEY
openssl rand -hex 32   # CRON_SECRET
```

**Without Terminal (browser):** open any page in Chrome/Edge/Firefox, press
**F12 → Console**, paste this line, and press Enter. Run it three times for the
three values:

```js
crypto.getRandomValues(new Uint8Array(32)).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '')
```

It generates 64 random hex characters locally in your browser; nothing is sent
to a third-party site. Do not reuse the same value for two settings.

Optional integrations can be filled in later:

```dotenv
# Email — Brevo preferred, SMTP fallback
BREVO_API_KEY=""
BREVO_SENDER_EMAIL="no-reply@yourdomain.com"
BREVO_SENDER_NAME="Your brand"

# SMS
TERMII_API_KEY=""
TERMII_SENDER_ID="TekB"

# Web push
NEXT_PUBLIC_VAPID_PUBLIC_KEY=""
VAPID_PRIVATE_KEY=""
VAPID_SUBJECT="mailto:support@yourdomain.com"

# WhatsApp platform fallback (tenant settings can override in Admin)
WHATSAPP_VERIFY_TOKEN="change-this"
WHATSAPP_APP_SECRET=""

# PayVessel platform fallback
PAYVESSEL_WEBHOOK_SECRET=""
```

`BREVO_SENDER_EMAIL` must be a **verified sender or verified domain** in your
Brevo account, otherwise Brevo rejects the message.

> In cPanel → Setup Node.js App you can also add environment variables. Use
> one source of truth. The ZIP’s scripts load `.env`, so keeping the values in
> `.env` is simplest. `NODE_ENV=production` should also be selected in the
> cPanel application settings.

---

## 5. Install, migrate, seed and build

There are two supported paths. Use **Option B** when cPanel has no Terminal.
On shared hosting, Option B is also safer because the build is already done.

### Option A — Terminal / SSH

Activate the cPanel Node virtual environment. cPanel shows the exact path on
the Setup Node.js App page, typically:

```bash
source /home/USERNAME/nodevenv/tekb/<node-version>/bin/activate
```

Then:

```bash
cd ~/tekb
npm ci --include=dev
npm run db:migrate
npm run db:seed       # FIRST INSTALL ONLY — see warning below
npm run build:prod
```

### Option B — No Terminal (recommended for cPanel UI only)

Use **`tekb-fresh-install.zip`** for this path. It already contains the
production `.next` build, so the server does **not** need to compile anything.
The normal source ZIP also works if you run `cpanel-setup` from the UI (see the
note at the end of this section).

1. Create the Node.js application in **Production** mode with Node 20.12+ (22 recommended), startup
   file `server.js` (§2).
2. Upload and extract `tekb-fresh-install.zip` into the application root
   (§3).
3. Create `.env` in File Manager (§4).
4. In **Setup Node.js App**, click **Edit** next to the application.
5. Click **Run NPM Install** and wait for it to finish. If NPM reports a
   `better-sqlite3` native/prebuild error, that dependency is optional: let the
   install finish. On Node 22.13+ the app uses built-in `node:sqlite`. (On Node 20
   the native module must build; see the troubleshooting table.)
6. Click **Restart**.
7. Open `https://app.yourdomain.com/api/health`. It must return
   `{"ok":true,...}`. Then open `/login`.

On the first start, `server.js` checks the database. If it is missing or has no
tenants, it automatically applies all migrations and seeds the demo tenant
before starting Next.js. The result is written to **`setup.log`** in the
application root, so you can confirm it in File Manager. On later restarts it
prints `database already initialised` and does nothing.

If you prefer to run the steps manually, or if auto-setup is disabled with
`AUTO_SETUP="false"`, use **Run JS Script**:

1. Enter `db:migrate` → **OK**
2. Enter `db:seed` → **OK** (first install only — see warning below)
3. **Restart**

`Run JS Script` executes a script from the `scripts` section of `package.json`
in the application root. The prebuilt ZIP needs no `build` step.

> **If you only have the source ZIP:** set the app mode to **Development**,
> run **Run NPM Install**, then switch back to **Production** and restart.
> `server.js` performs the first-run setup automatically. Alternatively run
> **Run JS Script** → `cpanel-setup` while in Development mode.

### About `npm run db:seed`

`db:seed` **deletes and recreates all tenant data** in the configured database.
Run it only on a fresh installation. The automatic first-run setup in
`server.js` calls it only when the database is missing or has no tenants, so a
normal restart never reseeds an existing database. It creates the demo brand,
catalogue, providers and these logins:

| Role | Email | Password |
| --- | --- | --- |
| Tenant admin | `admin@tekb.ng` | `Admin@12345` |
| Customer | `demo@tekb.ng` | `Demo@12345` |
| Platform admin | `platform@tekb.ng` | `Admin@12345` |
| Staff | `support@tekb.ng` | `Admin@12345` |

Immediately after first login:

- Change all demo passwords.
- Delete or disable demo users you do not need.
- Replace the demo business details, support contacts and provider credentials.

If you do **not** seed, the database is empty and there is no tenant/admin to
sign in with. For a production launch, seed once, then replace the demo data.

### If `npm ci` or the build runs out of memory

```bash
NODE_OPTIONS=--max-old-space-size=1024 npm run build:prod
```

Use `npm install --no-audit --no-fund` instead of `npm ci` only if the host
cannot read `package-lock.json`.

---

## 6. Start / restart the app

Return to **Setup Node.js App** and click **Restart** (or **Start**).

Check the application log if it does not start. A successful startup looks
like:

```text
[server] TekB ready on http://0.0.0.0:PORT
```

The included `server.js`:

- listens on cPanel’s `PORT`;
- runs the production Next.js build;
- uses one HTTP listener only; it does not start a worker, poller or second server;
- takes a `data/.tekb-setup.lock` lease before first-run setup, so other Passenger workers wait instead of spawning duplicate migration/seed processes;
- closes idle/keep-alive connections, Next.js and both SQLite handles on `SIGTERM` / `SIGINT`.

### Verify

```bash
curl -fsS https://app.yourdomain.com/api/health
```

Expected:

```json
{"ok":true,"service":"tekb-vtu","time":"...","uptimeSeconds":12}
```

Then open:

- `https://app.yourdomain.com/login`
- `https://app.yourdomain.com/admin`
- `https://app.yourdomain.com/api/catalog`

Enable **Force HTTPS** / AutoSSL for the domain in cPanel.

---

## 7. Cron jobs

TekB reconciles stale provider transactions and cleans up expired sessions via
a protected cron endpoint. Add a cPanel **Cron Job** every 5 minutes:

```bash
curl -fsS "https://app.yourdomain.com/api/cron/reconcile?secret=YOUR_CRON_SECRET" >/dev/null 2>&1
```

Use a long random `CRON_SECRET`. The endpoint also accepts
`Authorization: Bearer YOUR_CRON_SECRET`.

---

## 8. Optional integrations

Configure provider credentials from **Admin → Providers & routing** after
logging in as the tenant admin. Provider API calls need outbound HTTPS from
the cPanel server.

| Feature | Where to configure |
| --- | --- |
| VTU providers | Admin → Providers & routing |
| PayVessel funding | Admin → Providers & routing |
| WhatsApp Cloud API | Admin → WhatsApp bot |
| Support contacts / bot numbers | Admin → Support contacts and WhatsApp bot |
| Brevo email | `.env` (`BREVO_*`) |
| Termii SMS | `.env` (`TERMII_*`) |
| Web push | `.env` (`VAPID_*`) |

After editing `.env`, restart the Node application. Changes to
`NEXT_PUBLIC_*` values require a new `npm run build:prod`.

---

## 9. Backups

Back up:

```text
~/tekb/data/tekb.db
~/tekb/data/tekb.db-wal
~/tekb/data/tekb.db-shm
~/tekb/.env
```

Stop the application or use SQLite’s online backup before copying a busy
database. Keep `.env` out of public backups. cPanel’s full-account backup can
cover the application root, but verify the database and `.env` are included.

---

## 10. Updating an existing installation

Always back up `data/tekb.db` and `.env` before replacing files.

### With Terminal

```bash
cd ~/tekb
# 1. Back up data/tekb.db and .env first.
# 2. Stop the app in Setup Node.js App.
# 3. Upload/extract the new source, preserving .env and data/.
source /home/USERNAME/nodevenv/tekb/<node-version>/bin/activate
npm ci --include=dev
npm run db:migrate
npm run build:prod
# 4. Start/Restart the app.
```

### Without Terminal

1. Back up `data/tekb.db` and `.env` with File Manager.
2. **Stop** the app in **Setup Node.js App**.
3. Upload and extract the new ZIP into the application root. Keep your existing
   `.env` and `data/` folder.
4. Click **Edit** → **Run NPM Install**.
5. Click **Run JS Script**:
   - prebuilt ZIP → `db:migrate`
   - source ZIP → `cpanel-upgrade` (migrate + build)
6. Click **Restart** and check `/api/health`.

Do **not** run `db:seed` on an existing production database.

If only application code changed, `npm install` and `npm run build:prod` are still
recommended after source updates.

---

## 11. Troubleshooting

| Symptom | Fix |
| --- | --- |
| `ERR_DLOPEN_FAILED` / `Could not locate the bindings file` / prebuild GLIBC warning | Select Node.js 20.12+ or 22, run **Run NPM Install** again, then restart. On Node 22.13+ the app uses built-in `node:sqlite` if the native module is unavailable. To use native `better-sqlite3` instead, enable build tools or `devtoolset` and reinstall. |
| `npm error` installing `better-sqlite3` | It is optional. Let NPM finish; on Node 22.13+ the app falls back to `node:sqlite`. Check `setup.log` and restart. On Node 20, the native module must build. |
| Too many Node processes after restart | Confirm startup file is `server.js` (not `next start`), `AUTO_SETUP` is not triggering on every worker, and `setup.log` does not repeat migration/seed on each start. |
| `Could not find a production build` | Use the prebuilt ZIP, or run **Run JS Script** → `build` / `cpanel-setup`, then restart. |
| Passenger 503 / “Application error” | Check cPanel’s application stderr log; confirm startup file is `server.js`; confirm `PORT` is provided by cPanel. If startup says another worker is initializing, wait for `setup.log` and restart once. |
| `SQLITE_CANTOPEN` / database readonly | Ensure `~/tekb/data` exists and is writable by the cPanel user: `mkdir -p data && chmod -R u+rwX data`. |
| Login succeeds but redirects to `/login` | Check `APP_URL`, `COOKIE_SECURE=true` with HTTPS, and that the domain matches the application URL. |
| Emails show `SIMULATED` | Add `BREVO_API_KEY` and `BREVO_SENDER_EMAIL`, verify the sender in Brevo, restart. |
| Build killed / out of memory | Build with `NODE_OPTIONS=--max-old-space-size=1024`; ask the host for more memory. |
| Uploaded files not served | Static files belong in `public/` before `npm run build:prod`; database-backed assets are served by API routes. |
| Admin page shows no data | Run `npm run db:migrate`; seed once on a fresh database; check the correct domain resolves to the intended tenant. |
| Cron returns 401 | The `secret` query value must exactly equal `CRON_SECRET`. |

---

## 12. Security checklist

- [ ] `.env` permissions are `600`.
- [ ] Application root is outside `public_html`.
- [ ] All demo passwords changed; unused demo users disabled/removed.
- [ ] SSL/HTTPS enforced.
- [ ] `AUTH_SECRET`, `ENCRYPTION_KEY` and `CRON_SECRET` are unique random values.
- [ ] `ALLOW_INSECURE_DEV_SECRETS=false`.
- [ ] `PREVIEW_MODE=false` on a public domain.
- [ ] Brevo sender verified; provider credentials added from the admin console.
- [ ] cPanel account uses strong passwords and 2FA.
- [ ] Backups of the SQLite database and `.env` tested.
- [ ] Cron job configured for reconciliation.

---

## 13. ZIP contents

Two archives are provided:

- **`tekb-update-existing-site.zip`** — full source archive for updating a
  live site (or a Terminal/SSH install where you run the build yourself).
- **`tekb-fresh-install.zip`** — complete fresh-install package: the same files
  plus the production `.next` build and an empty `data/` folder. No build step
  is required.

```text
server.js                 cPanel/Passenger startup file
package.json              Node 20.12+ engine + scripts
package-lock.json         reproducible install
next.config.mjs           Next.js config
src/                      application source
scripts/                  migrate + seed scripts
drizzle/                  SQLite migrations and journal
public/                   static assets
.env.example              environment template
CPANEL_DEPLOYMENT.md      this guide
FRESH_INSTALL.md          short fresh-install walkthrough
README.md                 product and developer documentation
SHARED_HOSTING_OPTIMIZATION.md  process/memory audit and verification
.next/                    fresh-install archive only (cache excluded)
data/                     empty database folder in the fresh-install archive
```

Not included: `node_modules/`, `.env`, `.git/`, demo database, Android project
and build caches. The update archive also excludes `.next/` and `data/`; the
fresh-install archive includes an empty `data/` folder.
