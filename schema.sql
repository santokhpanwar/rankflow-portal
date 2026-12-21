CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(200) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(30) NOT NULL DEFAULT 'owner',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS packages (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(120) NOT NULL,
    monthly_price_inr INT NOT NULL DEFAULT 0,
    max_clients INT NOT NULL DEFAULT 5,
    max_sites INT NOT NULL DEFAULT 50,
    monthly_submission_quota INT NOT NULL DEFAULT 500,
    allow_playwright BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    package_id INT NOT NULL REFERENCES packages(id),
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    billing_cycle VARCHAR(20) NOT NULL DEFAULT 'monthly',
    current_period_start TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    current_period_end TIMESTAMP NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '30 days'),
    submissions_used INT NOT NULL DEFAULT 0,
    provider_ref VARCHAR(150),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS clients (
    id SERIAL PRIMARY KEY,
    owner_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    company_name VARCHAR(180) NOT NULL,
    contact_name VARCHAR(150),
    contact_email VARCHAR(200),
    website_url TEXT NOT NULL,
    monthly_target INT NOT NULL DEFAULT 100,
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sites (
    id SERIAL PRIMARY KEY,
    owner_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(50) NOT NULL,
    da_score INT NOT NULL DEFAULT 0,
    mode VARCHAR(30) NOT NULL DEFAULT 'playwright',
    login_url TEXT,
    submit_url TEXT NOT NULL,
    username VARCHAR(200),
    password_encrypted TEXT,
    selectors JSONB NOT NULL DEFAULT '{}',
    session_path TEXT,
    session_status VARCHAR(30) NOT NULL DEFAULT 'not_connected',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS posts (
    id SERIAL PRIMARY KEY,
    owner_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    client_id INT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    source_url TEXT,
    title TEXT NOT NULL,
    description TEXT,
    keywords TEXT,
    asset_url TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS submission_logs (
    id SERIAL PRIMARY KEY,
    post_id INT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    client_id INT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    site_id INT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    live_url TEXT,
    error_message TEXT,
    attempts_used INT NOT NULL DEFAULT 0,
    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO packages (code, name, monthly_price_inr, max_clients, max_sites, monthly_submission_quota, allow_playwright)
VALUES
  ('starter', 'Starter', 1999, 5, 40, 500, TRUE),
  ('growth', 'Growth', 4999, 25, 150, 2500, TRUE),
  ('agency', 'Agency Scale', 9999, 100, 500, 10000, TRUE)
ON CONFLICT (code) DO NOTHING;
