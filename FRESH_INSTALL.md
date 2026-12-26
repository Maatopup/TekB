# TekB — fresh cPanel installation

This package is a **complete fresh install**. It already contains the production
`.next` build and all database migrations, including
`0013_email_verification_and_whatsapp_dedupe.sql`.

Use it on a **new, empty application root**. If TekB is already installed, use
`tekb-update-existing-site.zip` instead — do not extract this package over a
live database.

---

## What is included

- Application source (`src/`, `public/`, config files)
- Production Next.js build (`.next/`)
- All migrations (`drizzle/`, 0001 through 0013)
- Seed script that creates the demo tenant, catalogue, providers and logins
- Empty `data/` folder for the SQLite database
- `.env.example` environment template
- `server.js` Passenger entry point with automatic first-run setup
- `CPANEL_DEPLOYMENT.md` full deployment reference

Not included: `node_modules/`, `.env`, `.git/`, Android project.

---

## 1. Create the cPanel application

In **Setup Node.js App** → **Create Application**:

| Setting | Value |
| --- | --- |
| Node.js version | **20.x** or **22.x** (20.12+; 22 LTS recommended) |
| Application mode | **Production** |
| Application root | `tekb` (outside `public_html`) |
| Application URL | `https://app.yourdomain.com` |
| Application startup file | `server.js` |

TekB uses **`better-sqlite3`** (a native SQLite module) when available. Node.js
20.12+ is required. The first **Run NPM Install** downloads a prebuilt Linux
binary; if your host blocks it or its GLIBC requirement is too new, the install
continues (the dependency is optional) and the app automatically uses Node 22.13+
built-in `node:sqlite` with the same database file. Enable build tools if you
want the native module on Node 20.

---

## 2. Upload and extract

1. Open **File Manager** and go to `/home/USERNAME/tekb`.
2. Upload `tekb-fresh-install.zip`.
3. Right-click → **Extract**.
4. Confirm `server.js`, `package.json`, `src/`, `drizzle/`, `.next/` and `data/`
   are directly inside `/home/USERNAME/tekb` — not in a nested folder.

---

## 3. Create `.env`

1. In File Manager, enable **Show Hidden Files**.
2. Copy `.env.example` to `.env`.
3. Set permissions to **0600**.
4. Fill in at least:

```dotenv
NODE_ENV="production"
DATABASE_URL="file:./data/tekb.db"
AUTO_SETUP="true"

AUTH_SECRET="<64 random hex characters>"
ENCRYPTION_KEY="<different 64 random hex characters>"
CRON_SECRET="<another 64 random hex characters>"

APP_URL="https://app.yourdomain.com"
ROOT_DOMAIN="yourdomain.com"
DEFAULT_TENANT_SLUG="tekb"

COOKIE_SECURE="true"
PREVIEW_MODE="false"
ALLOW_INSECURE_DEV_SECRETS="false"
SESSION_DAYS="30"
```

Generate secrets with:

```bash
openssl rand -hex 32
```

If you have no Terminal, run this three times in your browser console
(**F12 → Console**):

```js
crypto.getRandomValues(new Uint8Array(32)).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '')
```

Never reuse the same value for two settings.

Optionally add `BREVO_API_KEY` and a verified `BREVO_SENDER_EMAIL` to enable
email verification and email broadcasts. Without a mail provider, new signups
remain auto-verified and emails are logged as `SIMULATED`.

---

## 4. Install dependencies and start

1. In **Setup Node.js App**, click **Run NPM Install**.
2. Click **Restart**.
3. Open `https://app.yourdomain.com/api/health` — it must return `{"ok":true,...}`.
4. Open `/login`.

On the first start, `server.js` sees that the database is missing or empty and
takes the single-flight `data/.tekb-setup.lock` lease before it automatically:

1. applies all migrations (`0000`–`0015`), then
2. seeds the demo tenant and accounts.

Only one Passenger worker performs this setup; any other worker waits instead
of spawning its own `tsx` migrate/seed child. Progress is written to `setup.log`
in the application root. Later restarts print `database already initialised` and
do nothing. Stop the app with cPanel's **Stop** button (Passenger sends
`SIGTERM`); `server.js` then closes the HTTP server and both SQLite handles
before exiting.

If `AUTO_SETUP="false"`, run these once from **Run JS Script**:

1. `db:migrate`
2. `db:seed`
3. Restart

---

## 5. First login

| Role | Email | Password |
| --- | --- | --- |
| Tenant admin | `admin@tekb.ng` | `Admin@12345` |
| Customer | `demo@tekb.ng` | `Demo@12345` |
| Platform admin | `platform@tekb.ng` | `Admin@12345` |
| Staff | `support@tekb.ng` | `Admin@12345` |

Immediately after first login:

- Change every demo password.
- Disable or delete demo users you do not need.
- Replace demo business details, support contacts and provider credentials.
- Add your real PayVessel/provider keys in the admin console.
- Set `CRON_SECRET` and configure the reconcile cron job.

---

## 6. Verify the new features

- **Email verification:** with a mail provider configured, register a new
  customer — they should land on the dashboard with a verification banner.
  `/verify-email` completes the 24-hour single-use link.
- **Admin broadcast email:** Admin → Notifications → Email broadcast. The API
  returns `202` and rows move from `QUEUED` to `SENT`/`SIMULATED`.
- **Admin in-app notification:** Admin → Notifications → In-app notification;
  it appears immediately in the customer bell.
- **Product images:** Admin → Storefront → edit a deal → **Upload image**;
  the photo should preview before saving and appear on the customer store.
- **WhatsApp dedupe:** re-sending the same Meta webhook payload must create only
  one inbound and one outbound row.

---

## Updating later

For future releases, use the update ZIP, preserve `.env` and `data/`, run
`cpanel-upgrade` (migrate + build), then restart. Never run `db:seed` on an
existing production database — it deletes and recreates tenant data.
