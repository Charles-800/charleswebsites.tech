# Hostinger Deployment Guide (`charleswebsites.tech`)

## 1. Hostinger Node.js Build & Start Settings
In Hostinger hPanel (**Websites → Manage → Node.js / Deployments**):
- **Build command:** `npm run build`
- **Start command:** `npm run start`
- **Node.js version:** `20.x` or `22.x`

## 2. MySQL Database Setup (Hostinger hPanel → Databases → Management)
1. Create a MySQL database and user in Hostinger hPanel.
2. Open **phpMyAdmin** for that database:
   - For a **fresh database**, import `/data/mysql_schema.sql`.
   - For an **existing database**, run the migrations in order: `/data/migrations/002_admin_portal_and_status.sql`, `/data/migrations/003_chatbot_leads.sql`, and `/data/migrations/004_google_meet_and_reminders.sql`. (The server also runs safe `INFORMATION_SCHEMA` column checks on boot.)
3. Add the MySQL credentials to your Hostinger Environment Variables (`MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`, or `DATABASE_URL`).

## 3. Environment Variables (Hostinger hPanel → Environment Variables)
Configure the domain, database, Google Meet, and email delivery variables for production:

```env
NEXT_PUBLIC_APP_ENV=production
NEXT_PUBLIC_SITE_URL=https://charleswebsites.tech
NEXT_PUBLIC_PRODUCTION_URL=https://charleswebsites.tech
APP_URL=https://charleswebsites.tech
TIMEZONE=Africa/Nairobi

# MySQL Credentials
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_USER=your_hostinger_db_user
MYSQL_PASSWORD=your_hostinger_db_password
MYSQL_DATABASE=your_hostinger_db_name

# Email Notifications (Hostinger SMTP recommended; SMTP_* & RESEND_API_KEY also supported)
BUSINESS_EMAIL=info@charleswebsites.tech
ADMIN_EMAIL=info@charleswebsites.tech
CONTACT_RECIPIENT_EMAIL=info@charleswebsites.tech
EMAIL_HOST=smtp.hostinger.com
EMAIL_PORT=465
EMAIL_USER=info@charleswebsites.tech
EMAIL_PASSWORD=your_hostinger_mailbox_password
RESEND_API_KEY=

# Google Calendar & Automatic Google Meet Integration (Server-Side Only — Never expose via NEXT_PUBLIC_)
GOOGLE_CLIENT_ID=your_google_oauth_client_id
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret
GOOGLE_REDIRECT_URI=https://charleswebsites.tech/api/admin/calendar/callback
GOOGLE_REFRESH_TOKEN=your_google_oauth_refresh_token
GOOGLE_CALENDAR_ID=primary

# AI Sales & Support Chatbot (Server-Side Only — Never expose via NEXT_PUBLIC_)
# Note: The chatbot includes a built-in Grounded Agency Engine providing 100% uptime.
# Adding GEMINI_API_KEY in Hostinger Environment Variables enables live dynamic Gemini model reasoning.
GEMINI_API_KEY=your_google_ai_studio_gemini_api_key

# WhatsApp & Reminder Cron
WHATSAPP_BUSINESS_PHONE=254184648538
CRON_SECRET=generate-a-random-long-secret
```

## 4. Google Calendar & Google Meet OAuth Setup
1. Open **Google Cloud Console** → create/select a project → enable the **Google Calendar API**.
2. Configure the **OAuth consent screen** (add `info@charleswebsites.tech` or your calendar owner Google account as a test user, or publish the app so the refresh token does not expire after 7 days).
3. Go to **Credentials → Create Credentials → OAuth client ID** (Web application):
   - Add `https://charleswebsites.tech/api/admin/calendar/callback` (and `https://developers.google.com/oauthplayground` temporarily if using OAuth Playground) under **Authorized redirect URIs**.
4. Authorize scopes `https://www.googleapis.com/auth/calendar.events` and `https://www.googleapis.com/auth/calendar.freebusy` with `access_type=offline` and `prompt=consent` to obtain a **Refresh Token**.
5. Save `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_REFRESH_TOKEN`, and `GOOGLE_CALENDAR_ID` (`primary` or a specific calendar ID) in Hostinger Environment Variables, then redeploy.

*(Never expose these values with `NEXT_PUBLIC_` or commit them to GitHub.)*

## 5. First Administrator Account & Portal URLs
- **First-Time Setup:** Visit `https://charleswebsites.tech/admin/register` immediately after deploying to create the first administrator account. Registration locks automatically once the first admin account exists.
- **Admin Sign In:** `https://charleswebsites.tech/admin/login`
- **Admin Dashboard:** `https://charleswebsites.tech/admin/dashboard`
- **Password Recovery:** `https://charleswebsites.tech/admin/forgot-password`
- **Client Appointment Booking:** `https://charleswebsites.tech/book-appointment`
- **Client Status Lookup:** `https://charleswebsites.tech/appointment-status`

## 6. Automated 24h & 1h Appointment Reminders (Hostinger Cron Job)
Set a cron job in Hostinger hPanel (**Advanced → Cron Jobs**) to call every 10 or 15 minutes (`*/15 * * * *`):
```bash
curl -fsS -X POST -H "Authorization: Bearer YOUR_CRON_SECRET" https://charleswebsites.tech/api/cron/reminders
```
This endpoint verifies `CRON_SECRET` using constant-time comparison, processes due 24-hour reminders for both administrator (`info@charleswebsites.tech`) and client in `Africa/Nairobi` (EAT, UTC+3), skips expired/cancelled/rejected/completed bookings, retries transient failures up to 5 times, and never sends duplicate reminders.

*(Note: After changing any `NEXT_PUBLIC_*` variable in Hostinger, click **Redeploy / Rebuild** so Next.js picks up the updated value.)*
