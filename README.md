# TekB — Nigerian VTU platform + multi-tenant SaaS

TekB is a production-shaped VTU (Value Added Services) platform for **data, airtime, electricity, cable TV, recharge-card PINs and exam PINs**. A single deployment can host multiple independent brands (tenants), each with its own users, wallets, provider credentials, catalogue, commission rates, WhatsApp number and admin console.

It ships as:

- a modern, fully responsive **Next.js 15 web app** (landing page, customer dashboard, admin console),
- a **multi-tenant SaaS core** with platform-level tenant management,
- an **installable PWA** with offline shell and push notifications,
- a **Capacitor Android project** ready for a Play Store `.aab`,
- a **WhatsApp transaction bot** that shares the same accounts, wallets and providers,
- an **automatic provider failover engine** with refunds, reconciliation and audit trails.

---

## 1. Quick start

Requirements: **Node.js 20.12+**, npm, and a writable `data/` directory. SQLite normally uses the `better-sqlite3` native module. On a restricted cPanel host where that native module cannot be installed, Node 22.13+ automatically falls back to the built-in `node:sqlite` driver, using the same database file. No separate database server is needed.

```bash
npm install
cp .env.example .env          # then set secrets (see §9)
npm run setup                 # creates + migrates + seeds data/tekb.db
npm run dev                   # http://localhost:3000
```

Other scripts:

| Command | Purpose |
| --- | --- |
| `npm run build` | Production build |
| `npm start` | Serve the production build through `server.js` (the only HTTP listener) |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` | Unit tests (money, validation, crypto, signed verification tokens) |
| `npm run db:generate` | Generate a new Drizzle migration after schema changes |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Reset demo data (clears all tables) |

### Demo accounts (seeded)

| Role | Email | Password |
| --- | --- | --- |
| Platform owner | `platform@tekb.ng` | `Admin@12345` |
| Brand admin | `admin@tekb.ng` | `Admin@12345` |
| Support staff | `support@tekb.ng` | `Admin@12345` |
| Customer | `demo@tekb.ng` | `Demo@12345` |
| Second brand admin | `admin@swiftlink.ng` | `Admin@12345` |

The customer starts KYC-verified with a ₦75,324 wallet balance and a sandbox reserved account (`9012345678`).

Visit the second tenant with **`http://swiftlink.localhost:3000`** (macOS/Linux), **`http://localhost:3000/?tenant=swiftlink`**, or **`http://localhost:3000/t/swiftlink`**. The choice is remembered in a cookie.

---

## Runtime model on shared hosting

- **One HTTP listener.** Passenger/LiteSpeed starts `server.js`; that file creates one Node HTTP server and hands requests to Next.js. `npm start` runs the same file, so a manual start cannot create a second `next start` listener.
- **No background workers or polling timers at boot.** Reconciliation and email-queue draining are triggered by the protected `/api/cron/reconcile` endpoint (cPanel cron). WhatsApp is webhook-driven, not a polling bot process.
- **Single-flight first-run setup.** A `data/.tekb-setup.lock` lease means only one Passenger worker runs migrations/seeding; other workers wait for the database instead of spawning duplicate `tsx` children.
- **Graceful shutdown.** `SIGTERM`/`SIGINT` stop accepting requests, drain keep-alive connections, close Next.js, and close both SQLite handles. The notification SSE route clears its interval and timeout on client disconnect.
- **Cross-worker safety.** The SQLite driver uses WAL, a 15-second busy timeout and `BEGIN IMMEDIATE`; wallet credits, payments, commissions, notification inserts, WhatsApp inbound messages and cron runs all use database-level idempotency keys.

---

## 2. What is implemented

### Customer experience
- Branded landing page: services, live price board, storefront, support contacts, FAQ, WhatsApp bot preview.
- Registration with referral codes, login, logout, forgot-password guidance, legal pages.
- Dashboard with wallet, quick actions, live transaction status, referral earnings and account health.
- **Data / airtime**: network and plan pickers, validation, confirm sheet, live provider result.
- **Electricity / cable**: the meter or smartcard is verified first and the registered customer name/address is shown before payment. A short-lived signed verification token makes the purchase API refuse unverified payments.
- **PINs**: recharge and exam PINs from encrypted inventory; recharge PINs use the same network-first checkout as data, can carry the buyer's business name, and print as a branded recharge card on A4 or merge several cards for a 58mm mini printer; each PIN is sold exactly once and revealed on the receipt.
- **Store**: a two-column product page with curated deals, product photos, variations and shipped products. Admins upload a PNG/JPG/WebP image in the product editor; the stored image is served from a cacheable `/api/storefront/images/...` route and appears on the landing page and customer store. Shipped orders collect a recipient phone, street address, city and Nigerian state at checkout, and the details are saved to the customer's profile for next time.
- **Wallet**: reserved-account funding details, copyable account number, full ledger, transfers.
- **Transactions**: filters, search, pagination and a printable receipt with token/PIN, provider status and refund notice.
- **Referrals**: unique code/link, share buttons, statistics, commission rules and history.
- **KYC**: BVN/NIN submission with encrypted storage and an audited review queue.
- **Notifications**, support contacts and WhatsApp bot entry point.
- **Profile & security**: details, notification preferences, password, transaction PIN, active devices and “sign out other devices”.
- PWA install, offline page and push-ready service worker.

### Admin console (`/admin`)
- Business overview: volume, profit, float, success rate, provider health, low stock, KYC queue, latest orders.
- Transactions with complete provider-attempt trace and refund state.
- Customers: search, wallet credit/debit, KYC verification, role, suspend/activate, password reset.
- KYC review with on-demand, audited ID reveal.
- Funding/payment log + manual credits with a customer search.
- **Providers & routing**: connect TekB Hub / Maatopup / QuicklySIM / generic, encrypted credentials, connection tests, health, and per-service priority/failover matrix. A connection test only reports credentials accepted when it calls a configured authenticated endpoint; homepage-only checks are reported as **not verified** and cannot mark a provider healthy. TekB Hub and QuicklySIM follow their published two-step login: `POST /api/user` with `Authorization: Basic base64(email:password)` (TekB Hub uses its dashboard username), then `Authorization: Token {AccessToken}` from the response on data/airtime purchases. The access token is cached until shortly before it expires, refreshed automatically, and retried once if a purchase returns 401.
- Plans & billers: pricing, cost, margin, activation and archive.
- PIN inventory: products, encrypted bulk upload, batches and low-stock alerts.
- Storefront deals, product photo uploads, categories, product variations, shipped order queue with delivery details, referral rules, support contacts, notification log + broadcasts.
- Brand settings: name, colours (live CSS variables), contact details, SEO, feature toggles, fees, limits, airtime and recharge PIN discounts, maintenance mode, API mode.
- Platform-only tenant management: create isolated brands, clone catalogue, issue first admin credentials.
- Audit log of privileged actions.

### Platform engineering
- **Multi-tenancy** by domain, subdomain, `/t/<slug>`, `?tenant=<slug>` or remembered cookie; every table carries `tenantId`.
- **Provider failover** with priority order, per-attempt records, health states (`HEALTHY` → `DEGRADED` at 2 failures → `DOWN` at 5), and no provider removal during an incident. Definitive API failures — including HTTP 200 responses carrying `status: failed`, error wording, or `success: false` — immediately move to the next provider.
- **Data-plan IDs for every provider**: each data plan stores a provider plan ID per provider, and the plan editor also shows/edits each provider's network IDs. Backup providers therefore receive their own plan ID and network ID during automatic failover instead of the primary provider's values. The plan table shows `x/y IDs` coverage.
- **Live order feedback**: the purchase receipt and result modal re-check the transaction every 2 seconds while it is processing, then show the delivered token/PIN or the automatic refund without a manual reload. Customers see a clean status; provider-by-provider routing stays in the admin console.
- **Staff alerts**: selling a PIN from uploaded inventory and every automatic provider retry create in-app notifications for active admins/staff, including customer, amount, reference, failure reason and remaining stock.
- **Never charge for a failed order**: atomic conditional wallet debit, automatic `REFUND-*` ledger credit for definitive failures, and reconciliation for ambiguous/timeout outcomes (auto-refund after `RECONCILE_REFUND_MINUTES`, default 20).
- **Idempotency**: unique transaction idempotency key per tenant, a race-safe duplicate return when two workers submit the same purchase, unique payment/ledger references, duplicate-safe PayVessel webhooks, unique commission keys, and notification dedupe keys so webhook retries cannot send the same alert twice.
- **Referral commissions**: automatic qualification on first successful purchase, rule-based rates, optional hold period and capped amounts.
- **Notifications**: in-app always, branded email via **Brevo** (SMTP fallback), SMS via Termii, web push via VAPID, WhatsApp Cloud API; all attempts logged. Admins can post an in-app announcement or queue a durable email broadcast from **Admin → Notifications**. Simulated when credentials are absent.
- **Email verification**: new self-registered users receive a single-use 24-hour verification link, a dashboard reminder with resend, and a `/verify-email` page. Admin-created staff and installations without a mail provider stay auto-verified so nobody is locked out.
- **Email template**: responsive, brand-coloured HTML with status badge, transaction details and CTA; preview and test-send from **Admin → Notifications**.
- **Security**: httpOnly rolling sessions (30 days), CSRF cookie + same-origin checks, rate limits, AES-256-GCM encrypted provider/KYC secrets, bcrypt passwords, signed verification tokens, security headers/CSP, audit logging, tenant scoping on every query.
- **Stable sessions**: silent rolling refresh every 6–12 h of activity; users are not logged out on navigation, deploys or long-running use.
- **Idle transaction PIN lock**: after an hour without interaction, the customer or admin console locks and asks for the 4-digit transaction PIN. The unlock is verified server-side, shared across tabs, and the PIN can be created from Profile & security.

---

## 3. Architecture

```
src/
  app/
    (public) page.tsx, login, register, forgot-password, legal, offline
    dashboard/…          customer area (server components + client forms)
    admin/…              admin console
    api/…                REST handlers (auth, wallet, transactions, webhooks, admin)
    manifest.ts, robots.ts, sitemap.ts
  components/            UI system, dashboard/admin shells, purchase flows, feature forms
  db/
    schema.ts            31 Drizzle tables
    index.ts             better-sqlite3 driver, serialised write transactions, shutdown close
  lib/
    providers/           adapter interface, generic HTTP adapter, mock sandbox, presets
    services/            purchase, routing, wallet, pins, referrals, verification,
                         payvessel, kyc, reconcile, whatsapp, stats
    auth.ts, tenant.ts, crypto.ts, notifications.ts, validation.ts, …
  middleware.ts          tenant resolution (subdomain / path / query / cookie)
scripts/                 migrate.ts, seed.ts
drizzle/                 SQL migrations
tests/                   node:test unit tests
android/                 Capacitor Android project
public/                  icons, manifest assets, service worker
```

**Data layer.** SQLite via `better-sqlite3` and Drizzle's `sqlite-proxy` (with a built-in `node:sqlite` fallback on Node 22.13+ when the native module is unavailable). All money is integer **kobo**. Writes are serialised through one connection with `BEGIN IMMEDIATE`, a 15-second busy timeout and a process-local mutex; `withTransaction(tx => …)` must be used for multi-statement mutations. This keeps wallet/payment operations safe when several Passenger workers share the same database file.

**Provider adapters.** `src/lib/providers/presets.ts` contains default base URLs, endpoint paths and field mappings for each documented provider. Credentials and mapping overrides are entered in **Admin → Providers** and encrypted before storage. Because the three provider docs are partly login-gated, a **generic JSON adapter** with editable endpoint paths/mappings and a **mock adapter** cover every flow end-to-end.

**Sandbox behaviour** (mock adapter, driven by the recipient's last four digits):

| Suffix | Behaviour |
| --- | --- |
| `0000` | definitive failure on every provider → automatic refund |
| `0001` | primary fails, backup succeeds → failover demo |
| `0002` | provider accepts, settles asynchronously → PROCESSING + reconciliation |
| `0003` | every provider fails → automatic refund |
| `0004` | response lost → UNKNOWN + reconciliation |
| anything else | success |

---

## 4. Wallet funding (PayVessel reserved accounts)

1. Customer completes KYC; admin approves (or auto-approval in sandbox).
2. **Wallet → Generate my account** calls PayVessel `customerReservedAccount` with BVN/NIN and stores the static account.
3. The customer transfers from any bank. PayVessel calls `POST /api/webhooks/payvessel`.
4. The webhook verifies the optional HMAC-SHA512 signature, deduplicates by payment reference, credits the wallet in a transaction and notifies the customer.
5. Ledger entries are immutable and balance snapshots (`balanceBefore`/`balanceAfter`) are stored per row.

Per-tenant PayVessel keys are managed through the provider record (adapter `payvessel`). With no live keys, sandbox accounts are issued so the full flow is demoable.

> Webhook URL: `https://<your-domain>/api/webhooks/payvessel` (set it in the PayVessel dashboard). Configure `PAYVESSEL_WEBHOOK_SECRET` to enforce signatures.

---

## 5. WhatsApp bot

- Configure **Admin → WhatsApp bot** with the Cloud API phone-number ID, business account ID, access token, app secret and verify token.
- Callback URL: `https://<your-domain>/api/webhooks/whatsapp`; use the same verify token in Meta. The page shows the exact URL and token to paste, and warns if the deployment still points at localhost (Meta cannot reach that).
- In Meta → WhatsApp → Configuration, subscribe the app to the **messages** field; without that subscription Meta accepts the webhook but never delivers customer chats.
- Saving with the bot switched on now refuses to activate until the Phone number ID, access token and app secret are present. **Test Meta connection** proves only that the token can read the phone number; **Send test message** calls Meta's `/messages` endpoint and is the only reliable proof that the token has `whatsapp_business_messaging` permission. Both report the exact Meta error code, subcode and trace ID, with a fix hint for common errors (expired token, missing permission, test-number allow list, 24-hour window).
- Use a Meta **System User token** with `whatsapp_business_messaging` and `whatsapp_business_management`, assigned to the WhatsApp Business Account and phone number. The app strips an accidental `Bearer ` prefix or surrounding quotes from a pasted token.
- If the bot is active but credentials are missing, notification delivery reports a failure instead of silently pretending to send a WhatsApp message.
- The bot identifies customers by their WhatsApp number, shows a menu (data, airtime, balance, history, support, funding, referrals) and executes purchases through the same purchase service and wallet.
- Inbound Meta message IDs are claimed atomically against a unique `(tenant_id, message_id)` index, so webhook retries and concurrent deliveries never duplicate a bot reply or a purchase.
- Add the bot's WhatsApp number, support phone, email and hours on the same page; they are included in every menu and support reply, and in the admin dashboard's WhatsApp card.
- The **transaction console** on that page drives the real bot for the admin's own number or a demo/customer number, so a live purchase can be completed from the site without WhatsApp.
- Unregistered numbers receive the registration URL for the resolved tenant.
- A built-in **simulator** drives the real state machine without credentials, which is useful for QA and demos.

---

## 6. Tests, typecheck and build

```bash
npm run typecheck   # 0 errors expected
npm test            # 17 tests
npm run build       # production build
```

The included tests cover kobo arithmetic and formatting, Nigerian phone normalisation, request validation, AES-GCM/HMAC behaviour, identifier masking and signed verification-token round-trips.

Runtime smoke paths used during development:

```bash
curl -s localhost:3000/api/health
curl -s -c /tmp/c -H 'Content-Type: application/json' \
  -d '{"email":"demo@tekb.ng","password":"Demo@12345"}' localhost:3000/api/auth/login
curl -s -b /tmp/c localhost:3000/dashboard        # 200
curl -s -b /tmp/c localhost:3000/api/wallet       # ledger-backed balance
```

---

## 7. Android app (Play Store)

The native shell loads the hosted web app, so mobile and web share **one account, wallet and transaction history**.

```bash
# one-time: Android Studio + SDK 35
npm install
npx cap sync android
npx cap open android
```

1. Set the production URL the app should load:
   ```bash
   CAPACITOR_SERVER_URL=https://your-domain.com npx cap sync android
   ```
   `capacitor.config.ts` defaults to `https://tekb.ng`; for local device testing use `http://<LAN-IP>:3000` (cleartext is enabled automatically for `http://`).
2. App identity lives in `android/app/build.gradle` (`applicationId ng.tekb.app`) and `android/app/src/main/res/values/strings.xml`.
3. Branded launcher icons and splash screens are already replaced in `android/app/src/main/res/`.
4. Create an upload key and copy the signing template:
   ```bash
   keytool -genkeypair -v -keystore android/tekb-upload.jks -alias tekb \
     -keyalg RSA -keysize 2048 -validity 10000
   cp android/keystore.properties.example android/keystore.properties
   # edit storeFile/storePassword/keyAlias/keyPassword
   ```
5. Build the Play Store bundle:
   ```bash
   cd android && ./gradlew bundleRelease
   # android/app/build/outputs/bundle/release/app-release.aab
   ```
6. Play Console → create app → upload the `.aab` → complete Data safety, privacy policy (`/legal/privacy`) and content rating → roll out.

Increment `versionCode` / `versionName` in `android/app/build.gradle` for every release. Never commit `keystore.properties` or the `.jks` file.

---

## 8. Multi-tenant operations

- Create tenants at **Admin → Tenants** as the platform owner. Each gets an isolated admin, wallet, cloned catalogue, a disabled placeholder provider mapping and a default commission rule. The first admin's email and one-time temporary password are shown once on creation — hand them over securely and ask the admin to change the password.
- Until DNS is connected, the new brand's team signs in at `/t/<slug>` (for example `/t/smoketwo`) or with `?tenant=<slug>`. The choice is remembered in the `tekb-tenant` cookie, and sessions never cross brands: signing in on one tenant does not grant access to another.
- Resolve a tenant by:
  - custom domain (`brand.com`, CNAME to the deployment),
  - subdomain (`brand.your-domain.com` with a wildcard DNS record),
  - `/t/brand` or `?tenant=brand` (remembered in a cookie).
- Branding (`primaryColor`, `accentColor`, name, tagline, logo, SEO) is applied through CSS variables at render time.
- Platform admins can see all tenants; tenant admins only ever see their own data (every query is scoped by `tenantId`).

---

## 9. Environment variables

See `.env.example`. Key values:

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | `file:./data/tekb.db` |
| `AUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET` | 32-byte random strings; rotating `ENCRYPTION_KEY` requires re-encrypting stored secrets |
| `APP_URL`, `ROOT_DOMAIN` | Public URL and root domain for tenant resolution/links |
| `SESSION_DAYS` | Session lifetime (default 30) |
| `BREVO_*`, `SMTP_*`, `TERMII_*`, `VAPID_*` | Email (Brevo preferred, SMTP fallback), SMS and push; simulated when blank |
| `WHATSAPP_*` | Platform fallback for WhatsApp Cloud API |
| `PAYVESSEL_*` | Platform fallback base URL and webhook secret |
| `RECONCILE_REFUND_MINUTES` | Age before an unconfirmed order is auto-refunded |
| `PREVIEW_MODE` | `true` in embedded/sandbox previews: login hands the session back in the URL (`?__preview=…`) so blocked third-party cookies cannot break sign-in. Set `false` on public production domains. |

Provider credentials, PayVessel keys and WhatsApp tokens can also be stored **per tenant** in the admin UI; those are encrypted with `ENCRYPTION_KEY`.

---

## 10. Deployment notes

- **cPanel:** follow [CPANEL_DEPLOYMENT.md](./CPANEL_DEPLOYMENT.md). Use Node.js 20.12+ (22 LTS recommended), startup file `server.js`, and keep the application root outside `public_html`. For a cPanel account without Terminal, upload `deploy/tekb-fresh-install.zip` and use the **Run NPM Install** / **Run JS Script** buttons; no build step is needed. See [SHARED_HOSTING_OPTIMIZATION.md](./SHARED_HOSTING_OPTIMIZATION.md) for the process/memory audit and verification results.
- The app is a standard Next.js server app (`npm run build && npm start`). `server.js` is the only listener; it does not start background workers or duplicate HTTP servers. Use a persistent disk for SQLite. Do not enable Passenger multiple-process scaling for this deployment: one app process is intended, while the DB design (WAL + `BEGIN IMMEDIATE`) still protects against a second worker during a restart overlap.
- Schedule `POST /api/cron/reconcile` every minute with `Authorization: Bearer $CRON_SECRET` (or use a platform cron) so pending orders settle/refund.
- Put a TLS-terminating proxy in front; forward `Host` and `X-Forwarded-Host` unchanged so tenant resolution works.
- Add wildcard DNS (`*.your-domain.com`) for subdomain tenants and CNAMEs for custom domains.
- Back up `data/tekb.db` (WAL checkpoint) regularly; keep `ENCRYPTION_KEY` in a secret manager.
- Set `COOKIE_SECURE=true` and `APP_URL` to the HTTPS origin in production.
- Set `PREVIEW_MODE=false` in production; the embedded preview defaults it to `true` because iframe cookie partitioning blocks `SameSite=None` cookies.
- Review the security checklist before going live: rotate demo passwords, remove `ALLOW_INSECURE_DEV_SECRETS`, configure Brevo/SMTP/SMS/push, add live provider credentials, set PayVessel webhook secret, enable rate limiting at the edge, and test refunds with sandbox suffixes.

---

## 11. Scope notes

- The three requested VTU provider docs are partially login-gated; their adapters are fully configurable rather than hard-coded to guessed endpoints.
- No live API keys were provided, so every external integration has a sandbox/simulated path and encrypted per-tenant configuration fields.
- PIN sales from external APIs and manual encrypted inventory both use the same single-issue inventory ledger.
- The Android project is generated and branded; producing a signed `.aab` requires the Android SDK/keystore on the release machine.
