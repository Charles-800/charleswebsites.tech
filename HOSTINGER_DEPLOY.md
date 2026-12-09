# Hostinger Deployment Guide (`charleswebsites.tech`)

## 1. Hostinger Node.js Build & Start Settings
In Hostinger hPanel (**Websites → Manage → Node.js / Deployments**):
- **Build command:** `npm run build`
- **Start command:** `npm run start`
- **Node.js version:** `20.x` or `22.x`

## 2. MySQL Database Setup (Hostinger hPanel → Databases → Management)
1. Create a MySQL database and user in Hostinger hPanel.
2. Open **phpMyAdmin** for that database and import `/data/mysql_schema.sql` (or run `/data/migrations/002_admin_portal_and_status.sql` and `/data/migrations/003_chatbot_leads.sql` if upgrading an existing database).
3. Add the MySQL credentials to your Hostinger Environment Variables (`MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`, or `DATABASE_URL`).

## 3. Environment Variables (Hostinger hPanel → Environment Variables)
Configure the domain, database, and email delivery variables for production:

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

# Email Notifications (Forwarding info@charleswebsites.tech -> ramoyacharles920@gmail.com)
BUSINESS_EMAIL=info@charleswebsites.tech
ADMIN_EMAIL=ramoyacharles920@gmail.com
CONTACT_RECIPIENT_EMAIL=ramoyacharles920@gmail.com
RESEND_API_KEY=
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_USER=
SMTP_PASSWORD=

# Google Calendar Integration
# Handled via client-side Google Sign-In (firebase-applet-config.json); no server client secret required.

# AI Sales & Support Chatbot (Server-Side Only — Never expose via NEXT_PUBLIC_)
# Note: The chatbot includes a built-in Grounded Agency Engine providing 100% uptime.
# Adding GEMINI_API_KEY in Hostinger Environment Variables enables live dynamic Gemini model reasoning.
GEMINI_API_KEY=your_google_ai_studio_gemini_api_key

# WhatsApp & Reminder Cron
WHATSAPP_BUSINESS_PHONE=254184648538
CRON_SECRET=generate-a-random-long-secret
```

## 4. First Administrator Account & Portal URLs
- **First-Time Setup:** Visit `https://charleswebsites.tech/admin/register` immediately after deploying to create the first administrator account. Registration locks automatically once the first admin account exists.
- **Admin Sign In:** `https://charleswebsites.tech/admin/login`
- **Admin Dashboard:** `https://charleswebsites.tech/admin/dashboard`
- **Password Recovery:** `https://charleswebsites.tech/admin/forgot-password`
- **Client Appointment Booking:** `https://charleswebsites.tech/book-appointment`
- **Client Status Lookup:** `https://charleswebsites.tech/appointment-status`

## 5. Automated 24h & 1h Appointment Reminders (Hostinger Cron Job)
Set a cron job in Hostinger hPanel to call every 15 minutes:
```bash
curl -s -X POST "https://charleswebsites.tech/api/cron/reminders" -H "Authorization: Bearer YOUR_CRON_SECRET"
```

*(Note: After changing any `NEXT_PUBLIC_*` variable in Hostinger, click **Redeploy / Rebuild** so Next.js picks up the updated value.)*
