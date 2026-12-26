#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

: "${CAPTURE_URL:?Set CAPTURE_URL}"
: "${CAPTURE_DIR:?Set CAPTURE_DIR}"
mkdir -p "$CAPTURE_DIR"

run_timed() {
  local label="$1"
  shift
  echo "[$label] starting"
  set +e
  /usr/bin/time -p "$@"
  local status=$?
  set -e
  echo "[$label] complete (exit $status)"
  return "$status"
}

RUNTIME="${HOME}/.local/share/omgithub-playwright"
export DISPLAY="${DISPLAY:-}:$(cat "$RUNTIME/display" 2>/dev/null || true)"

run_timed browser node <<'NODE'
const fs = require('fs');
const path = require('path');

(async () => {
  let browser;
  try {
    const runtime = process.env.HOME + '/.local/share/omgithub-playwright';
    const requireFn = require('module').createRequire(path.join(runtime, 'package.json'));
    const { chromium } = requireFn('playwright');
    const config = JSON.parse(fs.readFileSync(path.join(runtime, 'linux.json'), 'utf8'));

    browser = await chromium.launch({ ...config.browser.launchOptions, timeout: 30000 });

    for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
      const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: 1,
        isMobile: name === 'mobile',
        hasTouch: name === 'mobile'
      });
      const page = await context.newPage();
      const response = await page.goto(process.env.CAPTURE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (!response || !response.ok()) throw new Error(`Navigation failed: HTTP ${response ? response.status() : 'no response'}`);
      await page.waitForSelector('#world', { state: 'visible', timeout: 30000 });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(process.env.CAPTURE_DIR, `final-${name}.png`), fullPage: true });
      await context.close();
    }

    await browser.close();
    browser = null;
    console.log('Captured final-desktop.png and final-mobile.png.');
  } catch (error) {
    console.error('[capture] infrastructure/navigation error:', error.message);
    if (browser) await browser.close().catch(() => {});
    process.exit(75);
  }
})();
NODE