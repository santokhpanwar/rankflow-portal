# RankFlow — SEO Submission & Auto-Posting Portal

Full-stack, multi-tenant web portal for managing **SBM (Social Bookmarking)**, **Image Submission**, **Web 2.0**, **PDF**, **PPT**, and **Classified** submissions with:
- **Authentication & Multi-Tenancy** (`users`, JWT Bearer tokens, `owner_user_id` isolation)
- **Packages & Subscriptions** (`Starter`, `Growth`, `Agency Scale` with client, site, and monthly submission quotas)
- **Client Management** (domains, monthly targets, live delivery progress)
- **Websites & Credentials Vault** (`AES-256-GCM` encrypted passwords, CSS selector configs, Playwright session caching)
- **Auto-Post by Blog URL** (Cheerio metadata fetch, Image/PDF/PPT asset upload, BullMQ worker queue, session-first + auto-login fallback, live URL capture)
- **Submission Tracker** (filters, inline status/URL edits, retry single/bulk failed jobs, CSV export)

---

## Live VPS Deployment Checklist

### 1. Extract & Install Dependencies
```bash
unzip rankflow-portal-live.zip -d /var/www/
cd /var/www/rankflow-portal/backend && npm install
cd /var/www/rankflow-portal/frontend && npm install
```

### 2. PostgreSQL Database
Create the database and apply `schema.sql`:
```bash
sudo -u postgres psql -c "CREATE DATABASE rankflow_db;"
sudo -u postgres psql -c "CREATE USER rankflow_user WITH PASSWORD 'strong_password';"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE rankflow_db TO rankflow_user;"
psql "postgresql://rankflow_user:strong_password@127.0.0.1:5432/rankflow_db" -f /var/www/rankflow-portal/schema.sql
```

### 3. Environment Configuration
```bash
cd /var/www/rankflow-portal/backend
cp .env.example .env
# Generate a 64-hex ENCRYPTION_KEY:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# Generate a JWT_SECRET:
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```
Update `DATABASE_URL`, `ENCRYPTION_KEY`, `JWT_SECRET`, `CORS_ORIGIN`, and `PUBLIC_BASE_URL` inside `.env`.

### 4. Redis & Playwright Chromium
Ensure Redis is running on `127.0.0.1:6379`, then install Chromium for Playwright:
```bash
cd /var/www/rankflow-portal/backend
npx playwright install chromium
npx playwright install-deps chromium
```

### 5. Build Frontend
```bash
cd /var/www/rankflow-portal/frontend
npm run build
```

### 6. Start with PM2
```bash
sudo mkdir -p /var/log/pm2 /var/www/rankflow-portal/backend/sessions /var/www/rankflow-portal/backend/uploads
cd /var/www/rankflow-portal
pm2 start ecosystem.config.js
pm2 save
```

### 7. Nginx & SSL
Copy `nginx/rankflow.conf` to `/etc/nginx/sites-available/rankflow`, update `server_name`, enable it, and run Certbot:
```bash
sudo cp /var/www/rankflow-portal/nginx/rankflow.conf /etc/nginx/sites-available/rankflow
sudo ln -s /etc/nginx/sites-available/rankflow /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d rankflow.yourdomain.com
```
=======
# rankflow-portal