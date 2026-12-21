const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { decrypt } = require('../utils/crypto');

const SESSION_DIR = process.env.SESSIONS_DIR || path.join(__dirname, '../../sessions');
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads'));
const NAV_TIMEOUT = Number(process.env.NAVIGATION_TIMEOUT_MS || 30000);
const HEADLESS = process.env.PLAYWRIGHT_HEADLESS !== 'false';

if (!fs.existsSync(SESSION_DIR)) fs.mkdirSync(SESSION_DIR, { recursive: true });

function resolveLocalAssetPath(assetUrl) {
  if (!assetUrl || typeof assetUrl !== 'string') return null;

  let pathname = assetUrl.trim();
  try {
    if (/^https?:\/\//i.test(pathname)) {
      pathname = new URL(pathname).pathname;
    }
  } catch {
    return null;
  }

  const marker = '/uploads/';
  const idx = pathname.indexOf(marker);
  if (idx === -1) return null;

  const relativePart = decodeURIComponent(pathname.slice(idx + marker.length));
  const resolvedPath = path.resolve(UPLOAD_DIR, relativePart);

  if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
    return null;
  }

  return fs.existsSync(resolvedPath) ? resolvedPath : null;
}

async function connectAndSaveSession(site) {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    await page.goto(site.login_url, { waitUntil: 'networkidle', timeout: NAV_TIMEOUT });
    await page.fill(site.selectors.username, site.username);
    await page.fill(site.selectors.password, decrypt(site.password_encrypted));
    await page.click(site.selectors.login_btn);
    await page.waitForLoadState('networkidle');

    const stillOnLogin = await page.locator('input[type="password"]').isVisible();
    if (stillOnLogin) {
      return { status: 'manual_needed', message: 'CAPTCHA, OTP, or invalid credentials detected.' };
    }

    const sessionPath = path.join(SESSION_DIR, `site_${site.id}.json`);
    await context.storageState({ path: sessionPath });
    return { status: 'connected', sessionPath };
  } finally {
    await browser.close();
  }
}

async function submitPost(site, post) {
  const sessionPath = path.join(SESSION_DIR, `site_${site.id}.json`);
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = fs.existsSync(sessionPath)
    ? await browser.newContext({ storageState: sessionPath })
    : await browser.newContext();
  const page = await context.newPage();
  const selectors = site.selectors || {};
  let sessionRefreshed = false;

  try {
    await page.goto(site.submit_url, { waitUntil: 'networkidle', timeout: NAV_TIMEOUT });

    const needsLogin =
      page.url().toLowerCase().includes('login') ||
      (await page.locator('input[type="password"]').isVisible());

    if (needsLogin) {
      if (!site.username || !site.password_encrypted) {
        throw new Error('Session expired and no saved credentials found.');
      }
      await page.goto(site.login_url, { waitUntil: 'networkidle', timeout: NAV_TIMEOUT });
      await page.fill(selectors.username, site.username);
      await page.fill(selectors.password, decrypt(site.password_encrypted));
      await page.click(selectors.login_btn);
      await page.waitForLoadState('networkidle');
      await context.storageState({ path: sessionPath });
      sessionRefreshed = true;
      await page.goto(site.submit_url, { waitUntil: 'networkidle', timeout: NAV_TIMEOUT });
    }

    if (selectors.url && post.source_url) await page.fill(selectors.url, post.source_url);
    if (selectors.title && post.title) await page.fill(selectors.title, post.title);
    if (selectors.description && post.description) await page.fill(selectors.description, post.description);

    const localAssetPath = resolveLocalAssetPath(post.asset_url);
    const fileSelector = selectors.file_input || 'input[type="file"]';

    if (localAssetPath) {
      const fileInput = page.locator(fileSelector).first();
      if ((await fileInput.count()) > 0) {
        await fileInput.setInputFiles(localAssetPath);
        await page.waitForTimeout(1000);
      }
    }

    if (selectors.submit_btn) {
      await page.click(selectors.submit_btn);
    }

    await page.waitForLoadState('networkidle', { timeout: NAV_TIMEOUT });
    const liveUrl = page.url();

    return {
      success: true,
      liveUrl,
      attachedFile: localAssetPath ? path.basename(localAssetPath) : null,
      sessionRefreshed
    };
  } catch (err) {
    return { success: false, error: err.message };
  } finally {
    await browser.close();
  }
}

module.exports = { connectAndSaveSession, submitPost, resolveLocalAssetPath };
