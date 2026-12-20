# TekB — cPanel Deployment Guide

This guide deploys TekB as a **Node.js application** on cPanel using the
**Setup Node.js App** feature (Phusion Passenger). TekB is a Next.js 15 app
with a file-based SQLite database; it does **not** need MySQL.

The deployment ZIP is `tekb-cpanel-deployment.zip`. Upload and extract it into
the application root described below.

---

## 1. Requirements

| Requirement | Minimum |
| --- | --- |
| cPanel **Setup Node.js App** | Passenger support enabled |
| Node.js | **22.13 or newer** (22.22 LTS recommended) |
| Memory | 1 GB available for the Node process/build |
| Disk | ~1.5 GB (dependencies + `.next` build + database) |
| Access | cPanel Terminal or SSH recommended |
| Domain | A domain/subdomain with SSL enabled |

> **Important:** TekB uses Node's built-in `node:sqlite` module. Node.js 20 and
> older will fail with `ERR_UNKNOWN_BUILTIN_MODULE: node:sqlite`. Select Node
> 22.x in cPanel. The included `package.json` declares `"node": ">=22.13.0"`.

---

## 2. Create the cPanel application

1. In cPanel, open **Setup Node.js App**.
2. Click **Create Application**.
3. Use these values:
   - **Node.js version:** `22.x` (latest available 22 release)
   - **Application mode:** `Production`
   - **Application root:** `tekb` (i.e. `/home/USERNAME/tekb`)
   - **Application URL:** `https://app.yourdomain.com` (a subdomain is recommended)
   - **Application startup file:** `server.js`
4. Create the application.
5. Open **Terminal** (or SSH) and confirm Node:
   ```bash
   node -v
   # v22.x.x
   ```

Keep the application root **outside `public_html`**. The Node process serves
the site; do not point a static document root at the source folder.

---

## 3. Upload the application

### Option A — cPanel File Manager

1. Open **File Manager** and go to `/home/USERNAME/tekb`.
2. Upload `tekb-cpanel-deployment.zip`.
3. Right-click the ZIP → **Extract**.
4. Confirm `server.js`, `package.json`, `src/`, `drizzle/` and `scripts/` are
   directly inside `/home/USERNAME/tekb` (not inside a nested folder).

### Option B — Terminal

```bash
cd ~/tekb
unzip ~/tekb-cpanel-deployment.zip
```

The ZIP deliberately excludes `node_modules/`, `.next/`, `data/`, `.env` and
`.git/`. Those are created on the server.

---

## 4. Create the environment file

```bash
cd ~/tekb
cp .env.example .env
chmod 600 .env
nano .env
```

At minimum, set:

```dotenv
NODE_ENV="production"
DATABASE_URL="file:./data/tekb.db"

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

Generate the secrets on the server:

```bash
openssl rand -hex 32   # AUTH_SECRET
openssl rand -hex 32   # ENCRYPTION_KEY
openssl rand -hex 32   # CRON_SECRET
```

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

Activate the cPanel Node virtual environment. cPanel shows the exact path on
the Setup Node.js App page, typically:

```bash
source /home/USERNAME/nodevenv/tekb/22/bin/activate
```

Then:

```bash
cd ~/tekb
npm ci --include=dev
npm run db:migrate
npm run db:seed       # FIRST INSTALL ONLY — see warning below
npm run build
```

### About `npm run db:seed`

`db:seed` **deletes and recreates all tenant data** in the configured database.
Run it only on a fresh installation. It creates the demo brand, catalogue,
providers and these logins:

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
NODE_OPTIONS=--max-old-space-size=1024 npm run build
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
- shuts down cleanly on `SIGTERM` / `SIGINT`.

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
`NEXT_PUBLIC_*` values require a new `npm run build`.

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

```bash
cd ~/tekb
# 1. Back up data/tekb.db and .env first.
# 2. Stop the app in Setup Node.js App.
# 3. Upload/extract the new source, preserving .env and data/.
source /home/USERNAME/nodevenv/tekb/22/bin/activate
npm ci --include=dev
npm run db:migrate
npm run build
# 4. Start/Restart the app.
```

Do **not** run `db:seed` on an existing production database.

If only application code changed, `npm install` and `npm run build` are still
recommended after source updates.

---

## 11. Troubleshooting

| Symptom | Fix |
| --- | --- |
| `ERR_UNKNOWN_BUILTIN_MODULE: node:sqlite` | Select Node.js 22.13+ for the app and restart. |
| `Could not find a production build` | Run `npm run build` in the app virtualenv, then restart. |
| Passenger 503 / “Application error” | Check cPanel’s application stderr log; confirm startup file is `server.js`; confirm `PORT` is provided by cPanel. |
| `SQLITE_CANTOPEN` / database readonly | Ensure `~/tekb/data` exists and is writable by the cPanel user: `mkdir -p data && chmod -R u+rwX data`. |
| Login succeeds but redirects to `/login` | Check `APP_URL`, `COOKIE_SECURE=true` with HTTPS, and that the domain matches the application URL. |
| Emails show `SIMULATED` | Add `BREVO_API_KEY` and `BREVO_SENDER_EMAIL`, verify the sender in Brevo, restart. |
| Build killed / out of memory | Build with `NODE_OPTIONS=--max-old-space-size=1024`; ask the host for more memory. |
| Uploaded files not served | Static files belong in `public/` before `npm run build`; database-backed assets are served by API routes. |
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

```text
server.js                 cPanel/Passenger startup file
package.json              Node 22 engine + scripts
package-lock.json         reproducible install
next.config.ts            Next.js config
src/                      application source
scripts/                  migrate + seed scripts
drizzle/                  SQLite migrations and journal
public/                   static assets
.env.example              environment template
CPANEL_DEPLOYMENT.md      this guide
README.md                 product and developer documentation
```

Not included: `node_modules/`, `.next/`, `data/`, `.env`, `.git/`, demo
database, Android project and generated build artifacts.
