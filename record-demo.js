const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let chromium;
try {
  ({ chromium } = require('playwright-core'));
} catch (error) {
  console.error('Playwright is required. Install it with: npm install playwright && npx playwright install chromium');
  process.exit(1);
}

const TARGET_URL = pathToFileURL(path.resolve(__dirname, 'index.html')).href;
const VIDEO_SIZE = { width: 1280, height: 720 };
const VIDEO_DIR = path.resolve(__dirname, './demo-video');

const captions = {
  intro: 'HEFZ|TECH Retail POS — Tsarin Shago na Zamani (100% Offline-Ready)',
  branding: 'Tsaron Admin & Saita Sunan Shagonka (PIN Protection & Custom Branding)',
  inventory: "Ma'ajin Kaya: Farashin Sari, Gargaɗin Ƙarewa da Lalacewa (Expiry & Stock Alerts)",
  receipt: 'Sayarwa Cikin Sauri & Rasiti Mai Kyau (Thermal Print & WhatsApp Receipt)',
  credit: "Littafin Bashi & Sirrin Ribar Yau (Credit Tracking & Admin-Only Profit)",
  sales: 'Kariyar Yaron Shago: Sales Boy Ba Zai Ga Ribarka Ko Saituna Ba!'
};

function localDateAfter(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
}

async function main() {
  fs.mkdirSync(VIDEO_DIR, { recursive: true });

  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
  } catch (error) {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
  }
  const context = await browser.newContext({
    viewport: VIDEO_SIZE,
    screen: VIDEO_SIZE,
    deviceScaleFactor: 1,
    locale: 'en-NG',
    timezoneId: 'Africa/Lagos',
    recordVideo: { dir: VIDEO_DIR, size: VIDEO_SIZE }
  });
  const page = await context.newPage();
  const video = page.video();
  const startedAt = Date.now();

  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(15000);

  async function waitUntil(second) {
    const remaining = startedAt + second * 1000 - Date.now();
    if (remaining > 0) await page.waitForTimeout(remaining);
  }

  async function setCaption(text) {
    await page.evaluate((value) => window.setDemoCaption(value), text);
  }

  async function click(selector) {
    const locator = page.locator(selector);
    await locator.waitFor({ state: 'visible' });
    await smoothScrollTo(selector);
    await locator.click();
  }

  async function typeSlow(selector, value) {
    const locator = page.locator(selector);
    await locator.waitFor({ state: 'visible' });
    await smoothScrollTo(selector);
    await locator.scrollIntoViewIfNeeded();
    await locator.fill('');
    await locator.type(String(value), { delay: 45 });
  }

  async function smoothScrollTo(selector) {
    const didScroll = await page.locator(selector).evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      if (bounds.top >= 80 && bounds.bottom <= window.innerHeight - 80) return false;
      const top = bounds.top + window.scrollY - (window.innerHeight - element.clientHeight) / 2;
      window.scrollTo({ top, behavior: 'smooth' });
      return true;
    });
    if (didScroll) await page.waitForTimeout(500);
  }

  async function injectPresentation() {
    await page.evaluate(() => {
      const style = document.createElement('style');
      style.id = 'demo-presentation-style';
      style.textContent = `
        *, *::before, *::after { cursor: none !important; }
        #demo-pointer {
          position: fixed; z-index: 2147483647; width: 18px; height: 18px;
          border: 2px solid rgba(132, 255, 220, .95); border-radius: 50%;
          background: rgba(67, 225, 184, .22);
          box-shadow: 0 0 10px rgba(80, 255, 210, .8), 0 0 24px rgba(80, 255, 210, .42);
          transform: translate(-50%, -50%); pointer-events: none;
        }
        .demo-click-ripple {
          position: fixed; z-index: 2147483646; width: 14px; height: 14px;
          border: 2px solid rgba(118, 236, 255, .9); border-radius: 50%;
          box-shadow: 0 0 15px rgba(118, 236, 255, .65);
          transform: translate(-50%, -50%); pointer-events: none;
          animation: demo-ripple 620ms ease-out forwards;
        }
        @keyframes demo-ripple {
          from { opacity: .9; width: 14px; height: 14px; }
          to { opacity: 0; width: 58px; height: 58px; }
        }
        #demo-caption {
          position: fixed; z-index: 2147483645; left: 50%; bottom: 18px;
          width: max-content; max-width: min(900px, calc(100vw - 48px));
          padding: 11px 20px; border: 1px solid rgba(139, 237, 224, .28);
          border-radius: 999px; color: #effffb;
          background: rgba(7, 24, 35, .76);
          box-shadow: 0 8px 34px rgba(0, 0, 0, .28), 0 0 24px rgba(50, 205, 176, .12);
          backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
          font: 600 13px/1.35 'DM Sans', Arial, sans-serif;
          letter-spacing: .01em; text-align: center;
          opacity: 0; transform: translate(-50%, 8px);
          transition: opacity 260ms ease, transform 260ms ease;
          pointer-events: none;
        }
        #demo-caption.demo-visible { opacity: 1; transform: translate(-50%, 0); }
      `;
      document.head.appendChild(style);

      const pointer = document.createElement('div');
      pointer.id = 'demo-pointer';
      document.body.appendChild(pointer);

      const caption = document.createElement('div');
      caption.id = 'demo-caption';
      caption.setAttribute('aria-live', 'polite');
      document.body.appendChild(caption);

      window.setDemoCaption = (text) => {
        caption.textContent = text;
        caption.classList.remove('demo-visible');
        requestAnimationFrame(() => caption.classList.add('demo-visible'));
      };

      document.addEventListener('pointermove', (event) => {
        pointer.style.left = `${event.clientX}px`;
        pointer.style.top = `${event.clientY}px`;
      }, { passive: true });

      document.addEventListener('pointerdown', (event) => {
        const ripple = document.createElement('span');
        ripple.className = 'demo-click-ripple';
        ripple.style.left = `${event.clientX}px`;
        ripple.style.top = `${event.clientY}px`;
        document.body.appendChild(ripple);
        ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
      }, { passive: true });

      pointer.style.left = `${window.innerWidth / 2}px`;
      pointer.style.top = `${window.innerHeight / 2}px`;
    });
  }

  try {
    await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded' });
    await injectPresentation();
    await setCaption(captions.intro);

    const continueButton = page.locator('#installLaterButton');
    if (await continueButton.isVisible()) {
      await continueButton.click();
      await page.waitForTimeout(350);
    }

    await smoothScrollTo('#panel-pos');
    await page.locator('.pos-entry').hover();
    await smoothScrollTo('.totals-box');
    await page.locator('.totals-box').hover();
    await waitUntil(12);

    await setCaption(captions.branding);
    await smoothScrollTo('#roleSwitch');
    await click('#roleSwitch');
    await typeSlow('#adminPinInput', '1234');
    await click('#adminLoginForm button[type="submit"]');
    await page.locator('#adminRecoverySetup').waitFor({ state: 'visible' });
    await page.locator('#adminRecoveryCode').evaluate((element) => {
      element.style.filter = 'blur(8px)';
      element.setAttribute('aria-label', 'One-time recovery code obscured for the demo');
    });
    await page.waitForTimeout(650);
    await click('#saveAdminRecoveryCode');
    await click('#openAdminSettings');
    await typeSlow('#settingStoreName', 'ALHAJI MUSA SUPERMARKET, KANO');
    await typeSlow('#settingStoreAddress', 'Kantin Kwari / Kabuga, Kano');
    await page.locator('#settingPaperWidth').selectOption('58mm');
    await click('#storeSettingsForm button[type="submit"]');
    await click('#closeAdminSettings');
    await waitUntil(28);

    await setCaption(captions.inventory);
    await click('#tab-inventory');
    await smoothScrollTo('#inventoryForm');
    await typeSlow('#newProductName', 'Shinkafa 50kg (Royal Stallion)');
    await typeSlow('#newProductPrice', '55000');
    await typeSlow('#newProductCost', '51000');
    await typeSlow('#newProductStock', '12');
    await typeSlow('#newProductAlert', '5');
    await click('#inventoryForm button[type="submit"]');

    await typeSlow('#newProductName', 'Gluta Shower Gel');
    await typeSlow('#newProductPrice', '2000');
    await typeSlow('#newProductCost', '1500');
    await typeSlow('#newProductStock', '4');
    await typeSlow('#newProductAlert', '5');
    await smoothScrollTo('#newProductExpiry');
    await page.locator('#newProductExpiry').fill(localDateAfter(10));
    await click('#inventoryForm button[type="submit"]');
    await smoothScrollTo('#inventoryAlertSummary');
    await page.locator('.summary-stock').hover();
    await page.waitForTimeout(500);
    await page.locator('.summary-expiry').hover();
    await page.locator('.inventory-list-card .alert-badge.stock-low').first().hover();
    await page.locator('.inventory-list-card .alert-badge.expiring').first().hover();
    await waitUntil(48);

    await setCaption(captions.receipt);
    await click('#tab-pos');
    await smoothScrollTo('#itemForm');
    await typeSlow('#productSearch', 'Shinkafa 50kg (Royal Stallion)');
    await typeSlow('#itemQty', '1');
    await typeSlow('#itemPrice', '55000');
    await typeSlow('#itemDiscount', '0');
    await click('#itemForm button[type="submit"]');

    await typeSlow('#productSearch', 'Gluta Shower Gel');
    await typeSlow('#itemQty', '3');
    await typeSlow('#itemPrice', '2000');
    await typeSlow('#itemDiscount', '500');
    await click('#itemForm button[type="submit"]');
    await click('#btnGenerate');
    await page.locator('#receiptDialog[open]').waitFor({ state: 'visible' });
    await page.locator('#receiptLineItems').getByText('Gluta Shower Gel (3 x ₦2,000.00)').waitFor({ state: 'visible' });
    await page.locator('.receipt-actions').hover();
    await waitUntil(68);
    await click('#closeReceiptDialog');

    await setCaption(captions.credit);
    await smoothScrollTo('#itemForm');
    await typeSlow('#productSearch', 'Shinkafa 50kg (Royal Stallion)');
    await typeSlow('#itemQty', '1');
    await typeSlow('#itemPrice', '55000');
    await typeSlow('#itemDiscount', '0');
    await click('#itemForm button[type="submit"]');
    await page.locator('input[name="paymentType"][value="debt"]').check();
    await typeSlow('#debtorName', 'Mallam Ibrahim');
    await typeSlow('#debtorPhone', '08031234567');
    await typeSlow('#cashDeposit', '20000');
    await click('#btnGenerate');
    await page.locator('#receiptDialog[open]').waitFor({ state: 'visible' });
    await click('#closeReceiptDialog');
    await click('#tab-credit');
    await smoothScrollTo('#panel-credit');
    await page.locator('#creditRows').getByText('Mallam Ibrahim').waitFor({ state: 'visible' });
    await smoothScrollTo('.profit-card');
    await page.locator('.profit-card').hover();
    await waitUntil(80);

    await setCaption(captions.sales);
    await smoothScrollTo('#roleSwitch');
    await click('#roleSwitch');
    await click('#roleModal [data-role="sales"]');
    await smoothScrollTo('#panel-pos');
    await page.locator('#productSearch').hover();
    await page.locator('.profit-card').waitFor({ state: 'hidden' });
    await page.locator('#adminTools').waitFor({ state: 'hidden' });
    await page.locator('#openAdminSettings').waitFor({ state: 'hidden' });
    await page.locator('#tab-inventory').waitFor({ state: 'hidden' });
    await waitUntil(87);
    await page.waitForTimeout(3000);
    await waitUntil(90);
  } finally {
    await context.close();
    const savedVideoPath = await video.path();
    console.log(`Demo video saved: ${savedVideoPath}`);
    await browser.close();
  }
}

main().catch((error) => {
  console.error('Demo recording failed:', error);
  process.exitCode = 1;
});
