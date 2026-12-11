(() => {
  'use strict';
  const STORAGE_KEY = 'hefz-retail-pos-v1';
  const HISTORY_KEY = 'past_receipts_data';
  const APP_CONFIG_KEY = '_ht_app_config';
  const DEFAULT_APP_CONFIG = { appMode: 'retail', enableDebt: true, enableExpiry: true, enableLowStock: true, enableVat: false, vatPercentage: 0 };
  const INVOICE_COUNTER_KEY = 'HEFZTECH_pos_serial_counter';
  const RECEIPT_COUNTER_KEY = 'hefz_last_receipt_id';
  const ADMIN_PIN_KEY = 'hefz_admin_pin_hash';
  const ADMIN_RECOVERY_KEY = 'hefz_admin_recovery_hash';
  const ADMIN_SECURITY_QUESTION_HASH_KEY = '_ht_sq_hash';
  const ADMIN_SECURITY_QUESTION_KEY = '_ht_sq_question';
  const AUTO_BACKUP_SNAPSHOT_KEY = 'hefz_auto_backup_snapshot';
  const BACKUP_EXPORT_TIMESTAMP_KEY = 'hefz_last_backup_export_at';
  const LICENSE_KEY = 'hefz_license_activated';
  const INSTALL_TIMESTAMP_KEY = 'hefz_install_timestamp';
  const DEVICE_ID_KEY = 'hefz_device_id';
  const LANGUAGE_KEY = 'hefz_language';
  const OBFUSCATED_METRIC_PREFIX = 'htm1:';
  const LICENSE_SECRET_SALT = 'HEFZTECH-POS-LICENSE-2026-CHANGE-BEFORE-PRODUCTION';
  const TRIAL_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
  const MAX_PARTICLES = 300;
  const RECEIPT_PAPER_WIDTHS = { '58mm': '58mm', '80mm': '80mm', a4: '100%' };
  const RECEIPT_PAPER_FONT_SIZES = { '58mm': '8.5pt', '80mm': '9pt', a4: '10pt' };
  const money = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const byId = (id) => document.getElementById(id);
  function normalizeAppConfig(value) {
    const saved = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const vatPercentage = Number(saved.vatPercentage);
    const config = {
      appMode: saved.appMode === 'retail' || saved.appMode === 'pharmacy' ? saved.appMode : DEFAULT_APP_CONFIG.appMode,
      enableDebt: typeof saved.enableDebt === 'boolean' ? saved.enableDebt : DEFAULT_APP_CONFIG.enableDebt,
      enableExpiry: typeof saved.enableExpiry === 'boolean' ? saved.enableExpiry : DEFAULT_APP_CONFIG.enableExpiry,
      enableLowStock: typeof saved.enableLowStock === 'boolean' ? saved.enableLowStock : DEFAULT_APP_CONFIG.enableLowStock,
      enableVat: typeof saved.enableVat === 'boolean' ? saved.enableVat : DEFAULT_APP_CONFIG.enableVat,
      vatPercentage: Number.isFinite(vatPercentage) && vatPercentage >= 0 && vatPercentage <= 100
        ? vatPercentage
        : DEFAULT_APP_CONFIG.vatPercentage
    };
    if (config.appMode === 'pharmacy') config.enableDebt = false;
    return config;
  }
  function loadAppConfig() {
    let rawConfig;
    try { rawConfig = localStorage.getItem(APP_CONFIG_KEY); }
    catch (error) {
      console.error('Application mode configuration could not be read.', error);
      return { ...DEFAULT_APP_CONFIG };
    }
    if (!rawConfig) {
      const defaultConfig = { ...DEFAULT_APP_CONFIG };
      try { localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(defaultConfig)); }
      catch (error) { console.error('Default Retail application mode could not be saved.', error); }
      return defaultConfig;
    }
    let savedConfig = null;
    if (rawConfig) {
      try { savedConfig = JSON.parse(rawConfig); }
      catch (error) { console.error('Stored application mode configuration is invalid.', error); }
    }
    const config = normalizeAppConfig(savedConfig);
    if (rawConfig !== JSON.stringify(config)) {
      try { localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(config)); }
      catch (error) { console.error('Default application mode configuration could not be saved.', error); }
    }
    return config;
  }
  let appConfig = loadAppConfig();
  function getOrCreateInstallMetadata() {
    try {
      let installedAt = Number(localStorage.getItem(INSTALL_TIMESTAMP_KEY));
      if (!Number.isFinite(installedAt) || installedAt <= 0) {
        installedAt = Date.now();
        localStorage.setItem(INSTALL_TIMESTAMP_KEY, String(installedAt));
      }
      let deviceId = localStorage.getItem(DEVICE_ID_KEY);
      if (!deviceId) {
        const bytes = new Uint8Array(8);
        window.crypto.getRandomValues(bytes);
        const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
        deviceId = `HEFZ-${hex.match(/.{4}/g).join('-')}`;
        localStorage.setItem(DEVICE_ID_KEY, deviceId);
      }
      return { installedAt, deviceId };
    } catch (error) {
      console.error('Installation metadata could not be read or saved.', error);
      throw error;
    }
  }
  const installMetadata = getOrCreateInstallMetadata();
  byId('adminRecoveryCode').insertAdjacentHTML('afterend', '<button id="copyAdminRecoveryCode" class="button button-outline" type="button">📋 Kwafi Lambar Sirri (Copy Code)</button>');
  byId('adminRecoverySetupFeedback').insertAdjacentHTML('beforebegin', '<label class="field" for="adminSecurityQuestion">Tambayar Tsaro (Security Question)<select id="adminSecurityQuestion" class="input"><option value="">Zaɓi tambaya (na zaɓi)</option><option value="Wane gari aka haife ka?">Wane gari aka haife ka?</option><option value="Menene sunan dabbar da ka fi so?">Menene sunan dabbar da ka fi so?</option><option value="Mene ne sunan makarantarku ta fari?">Mene ne sunan makarantarku ta fari?</option></select></label><label class="field" for="adminSecurityAnswer">Amsar Tambayar Tsaro<input id="adminSecurityAnswer" class="input" type="text" autocomplete="off"></label>');
  byId('adminRecoveryCodeInput').closest('label').insertAdjacentHTML('afterend', '<p id="adminRecoverySecurityQuestion" class="pin-feedback" role="status"></p><label class="field" for="adminRecoverySecurityAnswer">Ko kuma amsa Tambayar Tsaro<input id="adminRecoverySecurityAnswer" class="input" type="text" autocomplete="off"></label>');
  const backupReminder = document.createElement('dialog');
  backupReminder.id = 'backupReminder';
  backupReminder.className = 'app-dialog';
  backupReminder.dataset.adminOnly = '';
  backupReminder.setAttribute('aria-labelledby', 'backupReminderTitle');
  backupReminder.innerHTML = '<span class="section-kicker">AJIYAR BAYANAI</span><h2 id="backupReminderTitle">⚠️ GARGAƊI</h2><p>⚠️ GARGAƊI: Ba ka yi ajiyar bayanan kasuwancinka na yau ba tukunna. Danna madannin da ke ƙasa don kare bayananka daga bacewa.</p><button id="backupReminderExport" class="button button-primary" type="button">⇩ Ajiye Bayanai a Waje Yanzu</button>';
  document.body.appendChild(backupReminder);
  const ui = {
    appShell: byId('appShell'), sidebarToggle: byId('sidebarToggle'), sidebarBackdrop: byId('sidebarBackdrop'), pageTitle: byId('pageTitle'), pageSubtitle: byId('pageSubtitle'),
    canvas: byId('artCanvas'), itemForm: byId('itemForm'), search: byId('productSearch'), qty: byId('itemQty'), price: byId('itemPrice'), discount: byId('itemDiscount'), productOptions: byId('productOptions'),
    invoiceItems: byId('invoiceItems'), emptyCart: byId('emptyCart'), cartCount: byId('cartCount'), clearCart: byId('clearCart'), calcSubtotal: byId('calcSubtotal'), calcDiscount: byId('calcDiscount'), calcTotal: byId('calcTotal'),
    paymentRadios: document.querySelectorAll('input[name="paymentType"]'), debtorFields: byId('debtorFields'), debtorName: byId('debtorName'), debtorPhone: byId('debtorPhone'), cashDeposit: byId('cashDeposit'), checkout: byId('btnGenerate'), productForm: byId('inventoryForm') || byId('productForm'), checkoutForm: byId('checkoutForm'),
    newProductName: byId('newProductName'), newProductPrice: byId('newProductPrice'), newProductCost: byId('newProductCost'), newProductStock: byId('newProductStock'), newProductExpiry: byId('newProductExpiry'), newProductAlert: byId('newProductAlert'), productAlerts: byId('productAlerts'), inventoryRows: byId('inventoryRows'), emptyInventory: byId('emptyInventory'), inventoryCount: byId('inventoryCount'), inventoryTotal: byId('inventoryTotal'), lowStockCount: byId('lowStockCount'), expiryCount: byId('expiryCount'),
    creditRows: byId('creditRows'), emptyCredit: byId('emptyCredit'), creditCount: byId('creditCount'), ledgerCount: byId('ledgerCount'), statSales: byId('statSales'), statDocs: byId('statDocs'), statDebt: byId('statDebt'), ledgerDebtTotal: byId('ledgerDebtTotal'), statCashCard: byId('statCashCard'), statReceiptsCard: byId('statReceiptsCard'), statDebtCard: byId('statDebtCard'), statProfitCard: byId('statProfitCard'),
    historyButton: byId('openHistory'), historyCount: byId('historyCount'), historyModal: byId('historyModal'), historyList: byId('historyList'), installModal: byId('installModal'), installButton: byId('installAppButton'), installLater: byId('installLaterButton'),
    receiptId: byId('receiptId'), receiptDate: byId('receiptDate'), receiptPayment: byId('receiptPayment'), receiptCustomer: byId('receiptCustomer'), receiptLines: byId('receiptLineItems'), rSubtotal: byId('rSubtotal'), rDiscount: byId('rDiscount'), rTotal: byId('rTotal'), rPaidRow: byId('rPaidRow'), rPaid: byId('rPaid'), rBalanceRow: byId('rBalanceRow'), rBalance: byId('rBalance'), receiptSeal: byId('receiptSeal'), receiptContainer: byId('receiptContainer'), receiptDialog: byId('receiptDialog'), closeReceiptDialog: byId('closeReceiptDialog'), exportButton: byId('btnExport'), printButton: byId('btnPrint'), exportStatus: byId('exportStatus'), mobileCartBar: byId('mobileCartBar'), mobileCartCount: byId('mobileCartCount'), mobileCartTotal: byId('mobileCartTotal'), openCartReceipt: byId('openCartReceipt'),
    roleBadge: byId('roleBadge'), roleSwitch: byId('roleSwitch'), roleModal: byId('roleModal'), adminLoginForm: byId('adminLoginForm'), adminPinInput: byId('adminPinInput'), adminLoginFeedback: byId('adminLoginFeedback'), forgotAdminPin: byId('forgotAdminPin'), adminRecoveryForm: byId('adminRecoveryForm'), adminRecoveryCodeInput: byId('adminRecoveryCodeInput'), adminRecoverySecurityQuestion: byId('adminRecoverySecurityQuestion'), adminRecoverySecurityAnswer: byId('adminRecoverySecurityAnswer'), adminRecoveryNewPin: byId('adminRecoveryNewPin'), adminRecoveryConfirmPin: byId('adminRecoveryConfirmPin'), adminRecoveryFeedback: byId('adminRecoveryFeedback'), adminRecoverySetup: byId('adminRecoverySetup'), adminRecoveryCode: byId('adminRecoveryCode'), copyAdminRecoveryCode: byId('copyAdminRecoveryCode'), saveAdminRecoveryCode: byId('saveAdminRecoveryCode'), adminSecurityQuestion: byId('adminSecurityQuestion'),     adminSecurityAnswer: byId('adminSecurityAnswer'), adminRecoverySetupFeedback: byId('adminRecoverySetupFeedback'), cancelAdminRecovery: byId('cancelAdminRecovery'), exportBackup: byId('exportBackup'), backupReminder: byId('backupReminder'), backupReminderExport: byId('backupReminderExport'), chooseBackup: byId('chooseBackup'), backupFile: byId('backupFile'), importMode: byId('importMode'), statProfit: byId('statProfit'),
    adminSettings: byId('adminSettings'), openAdminSettings: byId('openAdminSettings'), closeAdminSettings: byId('closeAdminSettings'),
    appModeConfigForm: byId('appModeConfigForm'), appMode: byId('appMode'), enableDebt: byId('enableDebt'), enableDebtLabel: byId('enableDebtLabel'), enableExpiry: byId('enableExpiry'), enableLowStock: byId('enableLowStock'), enableVat: byId('enableVat'), vatPercentage: byId('vatPercentage'), vatPercentageField: byId('vatPercentageField'), appModeConfigFeedback: byId('appModeConfigFeedback'),
    trialBanner: byId('trialBanner'), trialReceiptsRemaining: byId('trialReceiptsRemaining'), activateLicenseButton: byId('activateLicenseButton'), activationDialog: byId('activationDialog'), activationForm: byId('activationForm'), activationKeyInput: byId('activationKeyInput'), activationMessage: byId('activationMessage'),
    storeName: byId('storeName'), storeLocation: byId('storeLocation'), brandMark: byId('brandMark'), receiptLogo: byId('receiptLogo'), receiptStoreName: byId('receiptStoreName'), receiptStoreAddress: byId('receiptStoreAddress'), receiptStorePhone: byId('receiptStorePhone'), storeSettingsForm: byId('storeSettingsForm'), settingStoreName: byId('settingStoreName'), settingStoreAddress: byId('settingStoreAddress'), settingStorePhone: byId('settingStorePhone'), settingPaperWidth: byId('settingPaperWidth'), adminPinForm: byId('adminPinForm'), currentAdminPin: byId('currentAdminPin'), newAdminPin: byId('newAdminPin'), confirmAdminPin: byId('confirmAdminPin'), pinFeedback: byId('pinFeedback'),
    profitDialog: byId('profitDialog'), closeProfitDialog: byId('closeProfitDialog'), profitMonthlyTotals: byId('profitMonthlyTotals'), profitDailyHistory: byId('profitDailyHistory')
  };
  ui.historyButton.removeAttribute('data-admin-only');
  const barcodeField = document.createElement('label');
  barcodeField.className = 'field full-field';
  barcodeField.innerHTML = 'Barcode / Scanner <span>Scan a barcode or type its code, then press Enter</span><input id="productBarcodeLookup" class="input" type="text" inputmode="none" autocomplete="off" placeholder="Scan barcode…"><button id="openBarcodeCamera" class="button button-outline" type="button">📷 Scan with camera</button>';
  ui.itemForm.querySelector('.full-field').before(barcodeField);
  const inventoryBarcodeField = document.createElement('label');
  inventoryBarcodeField.className = 'field';
  inventoryBarcodeField.innerHTML = 'Barcode <span>Optional product barcode</span><input id="newProductBarcode" class="input" type="text" autocomplete="off" placeholder="Enter barcode">';
  ui.newProductName.closest('label').after(inventoryBarcodeField);
  const transferOption = document.createElement('label');
  transferOption.className = 'payment-option';
  transferOption.innerHTML = '<input type="radio" name="paymentType" value="transfer"><span class="payment-radio"></span><span><strong>Transfer / POS</strong><small>Bank payment</small></span><b>⇄</b>';
  ui.paymentRadios[0].closest('.payment-option').after(transferOption);
  ui.paymentRadios = document.querySelectorAll('input[name="paymentType"]');
  const dashboardStats = byId('statCashCard');
  dashboardStats.querySelector('small').textContent = 'Cash received';
  dashboardStats.querySelector('.stat-caption').textContent = 'Cash received today';
  dashboardStats.insertAdjacentHTML('beforebegin', '<button class="stat-card" id="statTotalSalesCard" data-admin-only type="button"><span class="stat-icon cyan">∑</span><div><small>Total sales</small><strong id="statTotalSales">₦0.00</strong><span class="stat-caption">Gross sales today</span></div></button>');
  dashboardStats.insertAdjacentHTML('afterend', '<button class="stat-card" id="statBankCard" data-admin-only type="button"><span class="stat-icon cyan">⇄</span><div><small>Bank / transfer received</small><strong id="statBank">₦0.00</strong><span class="stat-caption">Transfer / POS received</span></div></button>');
  byId('btnExport').insertAdjacentHTML('afterend', '<button id="btnShareWhatsApp" class="button button-outline" type="button">Tura a WhatsApp (Share image)</button><button id="btnWhatsAppText" class="button button-outline" type="button">Send text via WhatsApp</button>');
  const languageButton = document.createElement('button');
  languageButton.id = 'languageToggle';
  languageButton.className = 'button button-outline';
  languageButton.type = 'button';
  languageButton.setAttribute('aria-label', 'Switch language');
  languageButton.textContent = localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'EN | HA' : 'HA | EN';
  byId('roleSwitch').before(languageButton);
  const drivePanel = document.createElement('div');
  drivePanel.className = 'drive-backup-setup';
  drivePanel.innerHTML = '<label class="field" for="driveClientId">Google OAuth Client ID <span>Optional. Configure a Google Web OAuth client with Drive API enabled.</span><input id="driveClientId" class="input" type="text" autocomplete="off" placeholder="xxxx.apps.googleusercontent.com"></label><button id="connectDriveBackup" class="button button-outline" type="button">Connect Google Drive Auto-Backup</button><span id="driveBackupStatus" role="status" aria-live="polite"></span>';
  byId('adminTools').querySelector('.backup-actions').appendChild(drivePanel);
  const backupBanner = document.createElement('section');
  backupBanner.id = 'backupReminderBanner';
  backupBanner.className = 'trial-banner backup-reminder-banner';
  backupBanner.setAttribute('data-admin-only', '');
  backupBanner.setAttribute('role', 'status');
  backupBanner.innerHTML = '<p>It has been 3 days since the last backup. Export a copy to protect your shop data.</p><button id="backupBannerExport" class="button button-outline" type="button">Export backup</button>';
  byId('adminTools').before(backupBanner);
  const trainingButton = document.createElement('button');
  trainingButton.id = 'trainingModeToggle';
  trainingButton.className = 'button button-outline training-mode-toggle';
  trainingButton.type = 'button';
  trainingButton.setAttribute('aria-pressed', 'false');
  trainingButton.textContent = 'Yanayin Koyo / Training Mode';
  byId('roleBadge').after(trainingButton);
  const salesArchiveButton = document.createElement('button');
  salesArchiveButton.id = 'salesReceiptArchiveButton';
  salesArchiveButton.className = 'button button-outline sales-archive-button';
  salesArchiveButton.type = 'button';
  salesArchiveButton.textContent = 'Rasitin Yau / Receipt Archive';
  byId('roleBadge').after(salesArchiveButton);
  const trainingBanner = document.createElement('section');
  trainingBanner.id = 'trainingModeBanner';
  trainingBanner.className = 'trial-banner training-mode-banner';
  trainingBanner.hidden = true;
  trainingBanner.innerHTML = '<p>YANAYIN KOYO — Ba a lissafa wannan a kuɗin shago ba / TRAINING MODE — Practice Only</p>';
  byId('trialBanner').after(trainingBanner);
  const receiptStatus = document.createElement('div');
  receiptStatus.id = 'receiptRecordStatus';
  receiptStatus.className = 'receipt-record-status';
  receiptStatus.hidden = true;
  byId('receiptContainer').querySelector('.receipt-meta').before(receiptStatus);
  const voidButton = document.createElement('button');
  voidButton.id = 'voidReceiptButton';
  voidButton.className = 'button button-danger';
  voidButton.type = 'button';
  voidButton.textContent = 'Soke Rasiti / Void receipt';
  byId('receiptDialog').querySelector('.receipt-actions').appendChild(voidButton);
  const auditLog = document.createElement('section');
  auditLog.id = 'voidAuditLog';
  auditLog.className = 'void-audit-log';
  auditLog.dataset.adminOnly = '';
  auditLog.innerHTML = '<h3>VOID AUDIT LOG / TARIHIN SOKE RASITI</h3><div id="voidAuditEntries"></div>';
  byId('historyModal').appendChild(auditLog);
  const voidAuditEntries = byId('voidAuditEntries');
  const actionConfirm = document.createElement('dialog');
  actionConfirm.id = 'actionConfirmDialog';
  actionConfirm.className = 'app-dialog action-confirm-dialog';
  actionConfirm.innerHTML = '<h2 id="actionConfirmTitle"></h2><p id="actionConfirmMessage"></p><div class="action-confirm-buttons"><button id="actionConfirmCancel" class="button button-safe" type="button">A’a / Cancel</button><button id="actionConfirmAccept" class="button button-danger" type="button">Tabbatar / Confirm</button></div>';
  document.body.appendChild(actionConfirm);
  const voidReasonDialog = document.createElement('dialog');
  voidReasonDialog.id = 'voidReasonDialog';
  voidReasonDialog.className = 'app-dialog void-reason-dialog';
  voidReasonDialog.innerHTML = '<form id="voidReasonForm" class="entry-form"><h2>Soke Rasiti / Void receipt</h2><p>Zaɓi ko shigar da dalili / Select or enter a reason.</p><label class="field" for="voidReasonSelect">Dalili / Reason<select id="voidReasonSelect" class="input" required><option value="">Zaɓi dalili / Select a reason</option><option value="wrong-quantity">Kuskuren Adadi / Wrong Quantity</option><option value="customer-cancelled">Kwastoma ya fasa / Customer Cancelled</option><option value="wrong-item">Kuskuren Kaya / Wrong Item</option><option value="duplicate-sale">An rubuta sau biyu / Duplicate Sale</option><option value="other">Wani dalili / Other</option></select></label><label class="field" for="voidReasonDetails">Ƙarin bayani ko dalili / Details or reason<input id="voidReasonDetails" class="input" type="text" maxlength="160" autocomplete="off"></label><p id="voidReasonError" class="pin-feedback" role="alert" hidden></p><div class="action-confirm-buttons"><button id="voidReasonCancel" class="button button-safe" type="button">A’a / Cancel</button><button class="button button-danger" type="submit">Soke Rasiti / Void receipt</button></div></form>';
  document.body.appendChild(voidReasonDialog);
  byId('profitDialog').setAttribute('data-admin-only', '');
  const cameraDialog = document.createElement('dialog');
  cameraDialog.id = 'barcodeCameraDialog';
  cameraDialog.className = 'app-dialog';
  cameraDialog.innerHTML = '<div class="dialog-head"><div><span class="section-kicker">BARCODE SCANNER</span><h2>Scan product barcode</h2><p>Keep the barcode inside the camera frame.</p></div><button id="closeBarcodeCamera" class="dialog-close" type="button" aria-label="Close camera">×</button></div><video id="barcodeVideo" playsinline muted style="width:100%;max-height:55vh;border-radius:12px;background:#000"></video><p id="barcodeScanStatus" role="status" aria-live="polite"></p>';
  document.body.appendChild(cameraDialog);
  ui.cameraDialog = cameraDialog;
  const adminSetupDialog = document.createElement('dialog');
  adminSetupDialog.id = 'adminFirstRunDialog';
  adminSetupDialog.className = 'app-dialog activation-dialog';
  adminSetupDialog.innerHTML = '<div class="activation-content"><span class="section-kicker">FIRST-TIME SECURITY SETUP</span><h2>Create your Admin PIN</h2><p>Set a private 4-digit PIN. Your one-time recovery code will be shown after saving.</p><form id="firstAdminPinForm" class="entry-form" novalidate><label class="field">New 4-digit PIN<input id="firstAdminPin" class="input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label><label class="field">Confirm PIN<input id="confirmFirstAdminPin" class="input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label><button class="button button-primary" type="submit">Create PIN</button></form><section id="firstAdminRecovery" hidden><p>Save this per-install Recovery Code somewhere safe. It cannot be shown again.</p><code id="firstAdminRecoveryCode" class="admin-recovery-code"></code><button id="confirmFirstAdminRecovery" class="button button-primary" type="button">I have saved the Recovery Code</button></section><p id="firstAdminSetupFeedback" class="pin-feedback" role="status" aria-live="polite" hidden></p></div>';
  document.body.appendChild(adminSetupDialog);
  document.body.appendChild(ui.roleModal);
  document.body.appendChild(ui.installModal);
  document.body.appendChild(ui.receiptDialog);
  if (!ui.itemForm || !ui.productForm || !ui.checkoutForm || !ui.checkout) {
    throw new Error('Required POS forms are missing. Verify itemForm, inventoryForm, checkoutForm and btnGenerate in the app markup.');
  }
  ui.saveAdminRecoveryCode.disabled = true;
  const localDayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const state = {
    inventory: [], items: [], credits: [], transactions: [], history: [], nextInvoiceNumber: 1, lastReceiptNumber: 0, invoiceCounterReady: false, viewingArchive: false, role: 'sales', trainingMode: false, trainingSavedItems: null, settings: { storeName: 'HEFZ|TECH TRADE HOUSE', address: 'KANO, NIGERIA', phone: '', paperWidth: '58mm' },     stats: { cashRevenue: 0, bankRevenue: 0, receipts: 0, dayKey: localDayKey() }, activeTab: 'pos',
    receipt: { id: '', date: new Date().toISOString(), formattedDate: '', payment: 'cash', customer: null, paidAmount: 0, balanceDue: 0 }
  };
  let barcodeScanPending = false;
  const particleModel = { aura: { color: [76, 190, 255], speed: 1 }, pointer: { x: -1000, y: -1000 } };
  const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
  function encodeFinancialMetrics(value) {
    const copy = JSON.parse(JSON.stringify(value));
    const visit = (entry) => {
      if (Array.isArray(entry)) { entry.forEach(visit); return; }
      if (!entry || typeof entry !== 'object') return;
      Object.keys(entry).forEach((key) => {
        if (['costPrice', 'netProfit'].includes(key) && typeof entry[key] === 'number') {
          entry[key] = OBFUSCATED_METRIC_PREFIX + btoa(String(entry[key]));
        } else visit(entry[key]);
      });
    };
    visit(copy);
    return copy;
  }
  function decodeFinancialMetrics(value) {
    const visit = (entry) => {
      if (Array.isArray(entry)) { entry.forEach(visit); return; }
      if (!entry || typeof entry !== 'object') return;
      Object.keys(entry).forEach((key) => {
        const metric = entry[key];
        if (['costPrice', 'netProfit'].includes(key) && typeof metric === 'string' && metric.startsWith(OBFUSCATED_METRIC_PREFIX)) {
          const decoded = Number(atob(metric.slice(OBFUSCATED_METRIC_PREFIX.length)));
          if (Number.isFinite(decoded)) entry[key] = decoded;
        } else visit(metric);
      });
    };
    visit(value);
    return value;
  }
  const isAdmin = () => state.role === 'admin';
  function syncAppModeControls() {
    const pharmacyMode = ui.appMode.value === 'pharmacy';
    if (pharmacyMode) ui.enableDebt.checked = false;
    ui.enableDebt.disabled = pharmacyMode;
    ui.enableDebtLabel.classList.toggle('app-config-locked', pharmacyMode);
    ui.vatPercentage.disabled = !ui.enableVat.checked;
    ui.vatPercentageField.classList.toggle('app-config-hidden', !ui.enableVat.checked);
  }
  function renderAppModeConfig() {
    ui.appMode.value = appConfig.appMode;
    ui.enableDebt.checked = appConfig.enableDebt;
    ui.enableExpiry.checked = appConfig.enableExpiry;
    ui.enableLowStock.checked = appConfig.enableLowStock;
    ui.enableVat.checked = appConfig.enableVat;
    ui.vatPercentage.value = String(appConfig.vatPercentage);
    syncAppModeControls();
  }
  function applyAppConfig() {
    const debtEnabled = appConfig.enableDebt && appConfig.appMode !== 'pharmacy';
    document.body.classList.toggle('app-config-debt-off', !debtEnabled);
    document.body.classList.toggle('app-config-expiry-off', !appConfig.enableExpiry);
    document.body.classList.toggle('app-config-low-stock-off', !appConfig.enableLowStock);
    document.querySelectorAll('[data-app-config]').forEach((element) => {
      const enabled = appConfig[element.dataset.appConfig] === true;
      element.classList.toggle('app-config-hidden', !enabled);
      element.querySelectorAll('input, select, textarea, button').forEach((control) => { control.disabled = !enabled; });
    });
    document.querySelectorAll('[data-app-debt]').forEach((element) => element.classList.toggle('app-config-hidden', !debtEnabled));
    const debtRadio = Array.from(ui.paymentRadios).find((radio) => radio.value === 'debt');
    let paymentChanged = false;
    if (debtRadio) {
      debtRadio.disabled = !debtEnabled;
      if (!debtEnabled && debtRadio.checked) {
        const cashRadio = Array.from(ui.paymentRadios).find((radio) => radio.value === 'cash');
        if (cashRadio) {
          cashRadio.checked = true;
          paymentChanged = true;
        }
      }
    }
    if (paymentChanged) syncPaymentFields();
    if (!debtEnabled && state.activeTab === 'credit') switchTab('pos', false);
  }
  function showAppModeConfigFeedback(message, kind) {
    ui.appModeConfigFeedback.textContent = message;
    ui.appModeConfigFeedback.dataset.kind = kind;
    ui.appModeConfigFeedback.hidden = false;
  }
  function saveAppModeConfig(config) {
    try { localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(config)); }
    catch (error) {
      console.error('Application mode configuration could not be saved.', error);
      showAppModeConfigFeedback('Ba a iya ajiye saitunan yanayin kasuwanci ba.', 'error');
      return false;
    }
    appConfig = config;
    return true;
  }
  function isLicenseActivated() {
    try { return localStorage.getItem(LICENSE_KEY) === 'true'; }
    catch (error) { console.error('License activation status could not be read.', error); return false; }
  }
  function showActivationLock() {
    if (isLicenseActivated() || ui.activationDialog.open) return;
    let deviceCard = byId('activationDeviceId');
    if (!deviceCard) {
      ui.activationForm.insertAdjacentHTML('beforebegin', `<p class="activation-device">Device ID: <strong id="activationDeviceId">${escapeHtml(installMetadata.deviceId)}</strong></p><p class="trial-expiry" id="trialExpiryText"></p>`);
      deviceCard = byId('activationDeviceId');
    }
    const trialEnds = new Date(installMetadata.installedAt + TRIAL_DURATION_MS);
    byId('trialExpiryText').textContent = `7-day trial ends: ${dateTimeLabel(trialEnds)}`;
    ui.activationKeyInput.placeholder = 'ACT-XXXX-XXXX-XXXX';
    ui.activationDialog.showModal();
    ui.activationKeyInput.focus();
  }
  function renderLicenseState() {
    if (isLicenseActivated()) {
      ui.trialBanner.hidden = true;
      if (ui.activationDialog.open) ui.activationDialog.close();
      return;
    }
    const remaining = Math.max(0, TRIAL_DURATION_MS - (Date.now() - installMetadata.installedAt));
    const days = Math.ceil(remaining / (24 * 60 * 60 * 1000));
    ui.trialReceiptsRemaining.textContent = String(days);
    ui.trialBanner.hidden = remaining === 0;
    ui.trialBanner.querySelector('p').innerHTML = translate(
      `Gwajin cikakken amfani na kwanaki 7: saura <strong>${days}</strong>. Kunna lasisi domin ci gaba bayan gwajin.`,
      `7-day full-access trial: <strong>${days}</strong> day${days === 1 ? '' : 's'} remaining. Activate to continue after the trial.`
    );
    if (remaining === 0) showActivationLock();
  }
  async function createActivationKey(deviceId) {
    if (!window.crypto?.subtle) throw new Error('Web Crypto SHA-256 is unavailable.');
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${deviceId}${LICENSE_SECRET_SALT}`));
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 12).toUpperCase();
    return `ACT-${hash.slice(0, 4)}-${hash.slice(4, 8)}-${hash.slice(8, 12)}`;
  }
  const requireAdmin = () => {
    if (isAdmin()) return true;
    toast('Wannan aiki na Admin ne kawai.', 'error');
    return false;
  };
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const dateTimeLabel = (date) => new Intl.DateTimeFormat(translate('ha-NG', 'en-NG'), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
  const UI_COPY = [
    ['.sidebar-nav-label[data-view=panel-pos]', 'Wurin Siyarwa', 'POS counter'],
    ['.sidebar-nav-label[data-view=panel-inventory]', 'Ma’ajin Kaya', 'Inventory'],
    ['.sidebar-nav-label[data-view=panel-credit]', 'Littafin Bashi', 'Debt book'],
    ['.sidebar-footer', 'An ajiye bayanai a wannan na’ura', 'Data saved on this device'],
    ['.sidebar-footer small', 'AJIYAR NA’URA · A SHIRYE', 'LOCAL STORAGE · READY'],
    ['.connection-badge', 'Ana aiki ba tare da intanet ba', 'Offline-ready'],
    ['#trialBanner button', 'Kunna Manhaja', 'Activate license'],
    ['#adminTools .section-kicker', 'KULAWA DA BAYANAI', 'DATA MANAGEMENT'],
    ['#adminTools h2', 'Ajiyar Bayanai', 'Data backups'],
    ['#adminTools p', 'A fitar ko a dawo da bayanan ciniki, kaya da bashi.', 'Export or restore sales, inventory, and debt data.'],
    ['#exportBackup', 'Ajiye Bayanai a Waje', 'Export data backup'],
    ['#chooseBackup', 'Dawo da Bayanai', 'Import backup'],
    ['.import-mode', 'Yadda za a dawo da bayanai', 'Restore method'],
    ['#newProductName', 'Sunan kaya', 'Product name'],
    ['#newProductBarcode', 'Barcode', 'Barcode'],
    ['#newProductStock', 'Adadin da ke ma’aji', 'Stock quantity'],
    ['#newProductExpiry', 'Ranar ƙarewa', 'Expiry date'],
    ['#newProductAlert', 'Matakin gargaɗin ƙarancin kaya', 'Low-stock alert level'],
    ['#itemQty', 'Adadi', 'Quantity'],
    ['#itemPrice', 'Farashin guda', 'Unit price'],
    ['#itemDiscount', 'Rangwame / Rarrafe (₦)', 'Discount (₦)'],
    ['#itemForm > label:nth-of-type(3) > span', 'Rangwame kan layi guda', 'Discount per item'],
    ['label[for=productSearch] span', 'Neman kaya', 'Search inventory'],
    ['label[for=productBarcodeLookup] span', 'Duba barcode da na’ura ko rubuta lambar, sannan danna Enter', 'Scan or type a barcode, then press Enter'],
    ['#productBarcodeLookup + button', 'Duba da kyamara', 'Scan with camera'],
    ['#productBarcodeLookup', 'Na’urar karanta barcode', 'Barcode scanner'],
    ['#itemForm > label:nth-child(1) > span', 'Duba barcode da na’ura ko rubuta lambar, sannan danna Enter', 'Scan or type a barcode, then press Enter'],
    ['#itemForm > label:nth-child(2) > span', 'Neman kaya daga ma’aji', 'Search inventory'],
    ['.field-row .field:first-child > span', 'Adadin kaya', 'Quantity'],
    ['.field-row .field:last-child > span', 'Farashin guda · ₦', 'Unit price · ₦'],
    ['.form-hint', 'Rangwame yana rage jimillar layin kayan da aka zaɓa.', 'The discount reduces the selected item line total.'],
    ['#inventoryForm .field:nth-of-type(1) > span', 'Sunan kaya', 'Product name'],
    ['#inventoryForm .field:nth-of-type(2) > span', 'Lambar barcode ta kaya (na zaɓi)', 'Optional product barcode'],
    ['#inventoryForm label:nth-of-type(3) > span', 'Farashin sayarwa · ₦', 'Sale price · ₦'],
    ['#inventoryForm .field:nth-of-type(5) > span', 'Bar fanko idan ba a bin diddigin adadi', 'Leave blank to disable stock tracking'],
    ['#inventoryForm .field:nth-of-type(6) > span', 'Zaɓi ranar ƙarewar kaya', 'Set the product expiry date'],
    ['#inventoryForm .field:nth-of-type(7) > span', 'Gargaɗi idan kaya ya kai wannan adadi ko ƙasa', 'Alert when stock reaches this quantity'],
    ['#debtorName', 'Sunan mai bashi', 'Customer name'],
    ['#debtorPhone', 'Lambar waya', 'Phone number'],
    ['#cashDeposit', 'Kuɗin da aka biya yanzu (₦)', 'Cash deposit (₦)'],
    ['#inventoryAlertSummary strong', 'Gargaɗin Ma’aji', 'Inventory alerts'],
    ['#emptyInventory strong', 'Ma’aji babu komai', 'Inventory is empty'],
    ['#emptyInventory p', 'Ƙara kaya domin su bayyana a POS.', 'Add products to make them available at the POS.'],
    ['#panel-credit .credit-card h3', 'Asusun masu bashi', 'Customer debt accounts'],
    ['#panel-credit .credit-card p', 'Tarihin bashi da ragowar kuɗin da ake bi', 'Credit history and outstanding balance'],
    ['#panel-credit .empty-state strong', 'Babu bashin da aka rubuta', 'No debts recorded'],
    ['#historyTitle', 'Bayanai na Baya', 'Transaction history'],
    ['#profitDialogTitle', 'Taƙaitaccen Ribar Kasuwanci', 'Business profit summary'],
    ['#closeProfitDialog', 'Rufe', 'Close'],
    ['#receiptStoreAddress', 'KANO, NIGERIA', 'KANO, NIGERIA'],
    ['#receiptContainer .receipt-meta div:nth-child(1) span', 'RASITI', 'RECEIPT'],
    ['#receiptContainer .receipt-meta div:nth-child(2) span', 'LOKACI', 'DATE'],
    ['#receiptContainer .receipt-meta div:nth-child(3) span', 'BIYA', 'PAYMENT'],
    ['#receiptContainer .receipt-totals > div:nth-child(1) span', 'Jimillar kafin rangwame', 'Gross subtotal'],
    ['#receiptContainer .receipt-totals > div:nth-child(2) span', 'Rangwame duka', 'Total discount'],
    ['#receiptContainer .receipt-net span', 'JIMILLA', 'TOTAL'],
    ['#receiptContainer .receipt-footer > strong', 'MUN GODE DA ZUWA!', 'THANK YOU FOR YOUR VISIT!'],
    ['#receiptContainer .receipt-footer > span', 'Allah ya albarkaci kasuwancinka.', 'We appreciate your business.'],
    ['#receiptContainer .receipt-copy', 'KWAFI GA KWASTOMA', 'CUSTOMER COPY'],
    ['#receiptContainer .receipt-brand p:last-of-type', 'MUN GODE DA KASUWANCI', 'THANK YOU FOR YOUR PATRONAGE'],
    ['#panel-pos .session-tag', 'Sabon ciniki', 'New sale'],
    ['#panel-pos thead th:nth-child(1)', 'Kaya', 'Product'],
    ['#panel-pos thead th:nth-child(2)', 'Adadi', 'Quantity'],
    ['#panel-pos thead th:nth-child(3)', 'Rangwame', 'Discount'],
    ['#panel-pos thead th:nth-child(4)', 'Jimilla', 'Total'],
    ['#panel-pos thead th:nth-child(5) .sr-only', 'Aiki', 'Action'],
    ['#panel-inventory .inventory-form-card h3', 'Rijista sabon kaya', 'Register a product'],
    ['#panel-inventory .inventory-list-card h3', 'Kayan da ke ma’aji', 'Inventory products'],
    ['#panel-inventory .inventory-list-card thead th:nth-child(1)', 'Sunan kaya', 'Product name'],
    ['#panel-inventory .inventory-list-card thead th:nth-child(2)', 'Farashin sayarwa', 'Sale price'],
    ['#panel-inventory .inventory-list-card thead th:nth-child(3)', 'Farashin Sari (₦)', 'Cost price (₦)'],
    ['#panel-inventory .inventory-list-card thead th:nth-child(4)', 'Adadi / Gargaɗi', 'Stock / alert'],
    ['#panel-inventory .inventory-list-card thead th:nth-child(5)', 'Ranar ƙarewa', 'Expiry date'],
    ['#panel-inventory .inventory-list-card thead th:nth-child(6)', 'An ƙara', 'Added'],
    ['#panel-inventory .inventory-list-card thead th:nth-child(7) .sr-only', 'Aiki', 'Action'],
    ['#panel-credit .credit-card .card-heading p', 'Tarihin bashi da ragowar kuɗin da ake bi', 'Credit history and outstanding balance'],
    ['#panel-credit .empty-state p', 'Zaɓi “Saka a Bashi” a wurin POS domin fara rijista.', 'Choose “Credit / Debt” at the POS to record a debt.'],
    ['#panel-credit .credit-table thead th:nth-child(1)', 'Kwastoma', 'Customer'],
    ['#panel-credit .credit-table thead th:nth-child(2)', 'Lambar waya', 'Phone'],
    ['#panel-credit .credit-table thead th:nth-child(3)', 'Rasiti / kwanan wata', 'Receipt / date'],
    ['#panel-credit .credit-table thead th:nth-child(4)', 'Bashi na farko', 'Original debt'],
    ['#panel-credit .credit-table thead th:nth-child(5)', 'An biya', 'Paid'],
    ['#panel-credit .credit-table thead th:nth-child(6)', 'Ragowa', 'Balance'],
    ['#panel-credit .credit-table thead th:nth-child(7)', 'Matsayi', 'Status'],
    ['#panel-credit .credit-table thead th:nth-child(8)', 'Aiki', 'Action'],
    ['#panel-credit .credit-table thead th:nth-child(8) .sr-only', 'Aiki', 'Action'],
    ['#settingStoreName', 'Sunan shago', 'Store name'],
    ['#settingStoreAddress', 'Wuri / Adireshi', 'Location / address'],
    ['#settingStorePhone', 'Lambar waya', 'Phone number'],
    ['#settingPaperWidth', 'Girman takardar rasiti', 'Receipt paper size'],
    ['#settingPaperWidth option[value="58mm"]', '58mm (Ƙaramar na’urar POS ta Bluetooth — Tsoho)', '58mm (Mini Bluetooth POS printer — default)'],
    ['#settingPaperWidth option[value="80mm"]', '80mm (Babbar na’urar POS ta tebur)', '80mm (Standard desktop POS printer)'],
    ['#settingPaperWidth option[value="a4"]', 'A4 / Na’urar buga takarda ta ofis', 'A4 / Standard office printer'],
    ['#adminSettingsTitle', 'Bayanan Shago da Tsaro', 'Store details and security'],
    ['#appModeConfigForm h3', 'Saitunan yanayin kasuwanci', 'Business settings'],
    ['#adminPinForm h3', 'Sauya Lambar Sirri ta Admin', 'Change Admin PIN'],
    ['#pageTitle', 'Shagonka, cikin tsari.', 'Your shop, in order.'],
    ['#pageSubtitle', 'Manhajar Sari da Sayarwa (Wholesale & Retail)', 'Wholesale & retail point of sale'],
    ['#openAdminSettings', '⚙️ Saituna (Settings)', '⚙️ Settings'],
    ['#roleSwitch', 'Canza mai amfani', 'Switch user'],
    ['.sidebar-label', 'TAKAITACCEN RANA', 'TODAY SUMMARY'],
    ['#statTotalSalesCard small', 'Jimillar tallace-tallace', 'Total sales'],
    ['#statCashCard small', 'Kuɗi hannun da aka karɓa', 'Cash received'],
    ['#statBankCard small', 'Kuɗin banki da aka karɓa', 'Bank / transfer received'],
    ['#statDebtCard small', 'Bashi mai jiran biya', 'Outstanding debt'],
    ['#statCashCard .stat-caption', 'Kuɗi hannun da aka karɓa yau', 'Cash received today'],
    ['#statBankCard .stat-caption', 'Transfer / POS', 'Transfer / POS'],
    ['#statTotalSalesCard .stat-caption', 'Jimillar tallace-tallace yau', 'Gross sales today'],
    ['#statDebtCard .stat-caption', 'Ragowar bashi', 'Outstanding balance'],
    ['#statReceiptsCard small', 'Rasitin da aka fitar', 'Receipts issued'],
    ['#statProfitCard small', 'Ribar Yau', 'Net profit today'],
    ['#statProfitCard .stat-caption', 'Ana lissafi daga farashin sari', 'Calculated from product costs'],
    ['#openHistory strong', 'Duba tarihin rasiti', 'Receipt history'],
    ['#openHistory small', 'Rasitin baya', 'Archived receipts'],
    ['.payment-option input[value=cash] + .payment-radio + span strong', 'Kuɗi Hannu', 'Cash'],
    ['.payment-option input[value=cash] + .payment-radio + span small', 'Biyan kuɗi da hannu', 'Cash payment'],
    ['.payment-option input[value=transfer] + .payment-radio + span strong', 'Transfer / POS', 'Transfer / POS'],
    ['.payment-option input[value=transfer] + .payment-radio + span small', 'Kuɗin banki', 'Bank payment'],
    ['.payment-option input[value=debt] + .payment-radio + span strong', 'Saka a Bashi', 'Credit / Debt'],
    ['.payment-option input[value=debt] + .payment-radio + span small', 'Bashi', 'Credit sale'],
    ['#tab-pos', 'Wurin Siyarwa', 'POS counter'],
    ['#tab-inventory', 'Ma’ajin Kaya', 'Inventory'],
    ['#tab-credit', 'Littafin Bashi', 'Debt book'],
    ['#panel-pos .section-heading h2', 'Wurin Siyarwa', 'POS counter'],
    ['#panel-pos .section-kicker', 'SAYARWA', 'SALES'],
    ['#panel-pos .section-heading p', 'Shigar da kaya, saita rangwame, sannan ka fitar da rasiti.', 'Add items, set discounts, then issue a receipt.'],
    ['#entryTitle', 'Ƙara kaya a rasiti', 'Add item to sale'],
    ['#panel-pos .pos-entry .card-heading p', 'Ƙara kaya zuwa wannan ciniki', 'Add an item to this transaction'],
    ['#productBarcodeLookup', 'Na’urar karanta barcode', 'Barcode scanner'],
    ['#productSearch', 'Neman kaya', 'Search products'],
    ['#panel-pos .field-row .field:first-child', 'Adadi', 'Quantity'],
    ['#panel-pos .field-row .field:last-child', 'Farashin guda', 'Unit price'],
    ['#panel-pos .add-button', 'Saka a Cikin Rasiti', 'Add to receipt'],
    ['#manifestTitle', 'Jerin ciniki', 'Current sale'],
    ['#clearCart', 'Goge duka', 'Clear all'],
    ['#emptyCart strong', 'Rasiti babu komai', 'Cart is empty'],
    ['#emptyCart p', 'Zaɓi kaya daga ma’ajinka domin fara ciniki.', 'Select a product from inventory to start a sale.'],
    ['.total-line:nth-child(1) span', 'Jimillar farko', 'Gross subtotal'],
    ['.total-line:nth-child(1) small', 'Kafin rangwame', 'Before discounts'],
    ['.total-line:nth-child(2) span', 'Rangwame duka', 'Total discount'],
    ['.total-line:nth-child(2) small', 'Dukkan rangwame', 'All discounts'],
    ['.grand-total span', 'Abin biya', 'Total due'],
    ['.grand-total small', 'Jimillar biya', 'Final amount'],
    ['#panel-pos .payment-section .field-title', 'YADDA ZA A BIYA', 'PAYMENT TYPE'],
    ['#checkoutForm + .checkout-button', 'Ajiye Ciniki & Fitar da Rasiti', 'Save sale & issue receipt'],
    ['#panel-inventory .section-heading h2', 'Ma’ajin Kaya', 'Inventory'],
    ['#panel-inventory .section-kicker', 'KAYAN SHAGO', 'INVENTORY'],
    ['#panel-inventory .section-heading p', 'Rijistar kayayyaki da farashinsu domin amfani da su a POS.', 'Manage products and prices for use at the POS.'],
    ['#inventoryForm label input#newProductName', 'Sunan kaya', 'Product name'],
    ['#inventoryForm label input#newProductBarcode', 'Barcode', 'Barcode'],
    ['#inventoryForm label input#newProductPrice', 'Farashin sayarwa', 'Sale price'],
    ['#inventoryForm label input#newProductCost', 'Farashin sari', 'Cost price'],
    ['#inventoryForm button[type=submit]', 'Ajiye a Ma’aji', 'Save to inventory'],
    ['#panel-credit .section-heading h2', 'Littafin Bashi', 'Debt book'],
    ['#panel-credit .section-kicker', 'BINCIKEN BASHI', 'DEBT ACCOUNTS'],
    ['#panel-credit .section-heading p', 'Bi sawun bashin kwastomomi da ragowar kuɗin da ake bi.', 'Track customer debts and outstanding balances.'],
    ['#receiptHeading', 'Duba rasiti', 'Receipt preview'],
    ['#closeReceiptDialog', 'Rufe', 'Close'],
    ['#rPaidRow span', 'Kuɗin da aka biya', 'Paid'],
    ['#rBalanceRow span', 'Ragowar bashi', 'Balance due'],
    ['#backupBannerExport', 'Fitar da ajiyar', 'Export backup'],
    ['#btnPrint', 'Buga Rasiti', 'Print receipt'],
    ['#btnExport', 'Fitar Da Rasiti (Hoto)', 'Export receipt image'],
    ['#btnShareWhatsApp', 'Tura a WhatsApp (Share image)', 'Share image to WhatsApp'],
    ['#btnWhatsAppText', 'Aika rubutu ta WhatsApp', 'Send text via WhatsApp'],
    ['#openCartReceipt', 'Duba rasiti 🧾', 'View receipt 🧾']
  ];
  const UI_ATTRIBUTES = [
    ['#productSearch', 'placeholder', 'Rubuta sunan kaya...', 'Type a product name...'],
    ['#productBarcodeLookup', 'placeholder', 'Duba barcode...', 'Scan barcode...'],
    ['#itemPrice', 'placeholder', '0.00', '0.00'],
    ['#itemDiscount', 'placeholder', '0.00', '0.00'],
    ['#newProductStock', 'placeholder', 'Ba a ƙayyade ba', 'Not set'],
    ['#newProductName', 'placeholder', 'Misali: Shinkafa 50kg', 'For example: 50kg rice'],
    ['#newProductPrice', 'placeholder', '0.00', '0.00'],
    ['#newProductBarcode', 'placeholder', 'Shigar da barcode', 'Enter barcode'],
    ['#newProductAlert', 'placeholder', 'Ba dole ba', 'Optional'],
    ['#debtorName', 'placeholder', 'Misali: Musa Abdullahi', 'For example: Musa Abdullahi'],
    ['#debtorPhone', 'placeholder', '080...', '080...'],
    ['#cashDeposit', 'placeholder', '0.00', '0.00'],
    ['#sidebarToggle', 'aria-label', 'Canza menu na gefe', 'Toggle sidebar']
  ];
  function applyLanguage(language) {
    const index = language === 'en' ? 2 : 1;
    UI_COPY.forEach(([selector, hausa, english]) => {
      const selected = document.querySelector(selector);
      if (!selected) return;
      const element = selected instanceof HTMLInputElement || selected instanceof HTMLSelectElement ? selected.closest('label') : selected;
      if (!element) return;
      const value = index === 2 ? english : hausa;
      if (element.matches('.payment-section .field-title')) {
        element.textContent = value;
      } else if (element.children.length) {
        const textNode = Array.from(element.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
        if (textNode) textNode.textContent = ` ${value} `;
      } else element.textContent = value;
    });
    UI_ATTRIBUTES.forEach(([selector, attribute, hausa, english]) => {
      const element = document.querySelector(selector);
      if (element) element.setAttribute(attribute, language === 'en' ? english : hausa);
    });
    ui.roleBadge.textContent = isAdmin() ? 'Admin' : (language === 'en' ? 'Sales Boy' : 'Mai sayarwa');
    if (!isAdmin()) ui.pageSubtitle.textContent = language === 'en' ? `Sales today: ${state.stats.receipts} · POS counter` : `Ciniki yau: ${state.stats.receipts} · POS Counter`;
    document.documentElement.lang = language;
    document.body.dataset.language = language;
    const ariaCopy = language === 'en'
      ? [['.tab-nav', 'Business sections'], ['.sidebar-nav', 'Main navigation'], ['#appSidebar', 'Store overview'], ['#mobileCartBar', 'Items in cart']]
      : [['.tab-nav', 'Sassan tsarin kasuwanci'], ['.sidebar-nav', 'Babban menu'], ['#appSidebar', 'Bayanin shago'], ['#mobileCartBar', 'Kayan da ke cikin rasiti']];
    ariaCopy.forEach(([selector, label]) => document.querySelector(selector)?.setAttribute('aria-label', label));
    document.querySelectorAll('.sidebar-nav-button[data-view]').forEach((button) => {
      const label = button.querySelector('.sidebar-nav-label')?.textContent || '';
      button.setAttribute('aria-label', label);
      button.title = label;
    });
  }
  const translate = (ha, en) => (localStorage.getItem(LANGUAGE_KEY) === 'en' ? en : ha);
  function productWarnings(product) {
    const warnings = [];
    if (product.stockQuantity !== null && product.stockQuantity !== undefined) {
      const quantity = Number(product.stockQuantity);
      if (quantity === 0) warnings.push({ kind: 'out-of-stock', text: translate('🚫 Kaya sun ƙare a ma’aji', '🚫 Out of stock') });
      else if (product.lowStockAlert !== null && product.lowStockAlert !== undefined && quantity <= Number(product.lowStockAlert)) {
        warnings.push({ kind: 'stock-low', text: translate('⚠️ Kaya sun kusa ƙarewa', '⚠️ Low stock') });
      }
    }
    if (product.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(product.expiryDate)) {
      const [year, month, day] = product.expiryDate.split('-').map(Number);
      const expiry = new Date(year, month - 1, day);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const threshold = new Date(today); threshold.setDate(threshold.getDate() + 30);
      if (expiry < today) warnings.push({ kind: 'expired', text: translate('☣️ Ya lalace / ya wuce wa’adi', '☣️ Expired') });
      else if (expiry <= threshold) warnings.push({ kind: 'expiring', text: translate('⏳ Zai lalace nan ba da daɗewa ba', '⏳ Expiring soon') });
    }
    return warnings;
  }
  function visibleProductWarnings(product) {
    return productWarnings(product).filter((warning) => {
      if (warning.kind === 'expired' || warning.kind === 'expiring') return appConfig.enableExpiry;
      if (warning.kind === 'stock-low' || warning.kind === 'out-of-stock') return appConfig.enableLowStock;
      return true;
    });
  }
  function renderProductAlerts() {
    const warnings = state.inventory.flatMap((product) => visibleProductWarnings(product).map((warning) => ({ name: product.name, ...warning })));
    ui.productAlerts.innerHTML = warnings.map((warning) => `<span class="alert-badge ${warning.kind}"><strong>${escapeHtml(warning.name)}:</strong> ${warning.text}</span>`).join('');
    ui.productAlerts.hidden = warnings.length === 0;
    ui.lowStockCount.textContent = String(appConfig.enableLowStock ? state.inventory.filter((product) => productWarnings(product).some((warning) => ['stock-low', 'out-of-stock'].includes(warning.kind))).length : 0);
    ui.expiryCount.textContent = String(appConfig.enableExpiry ? state.inventory.filter((product) => productWarnings(product).some((warning) => ['expiring', 'expired'].includes(warning.kind))).length : 0);
  }
  const receiptTimestamp = (date = new Date()) => {
  const pad = (value) => String(value).padStart(2, '0');
  let hours = date.getHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  
  hours = hours % 12;
  hours = hours ? hours : 12; // Idan karfe 0 (tsakar dare) ne, ya zama 12

  return `${translate('RANAR', 'DATE')}: ${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} // ${translate('LOKACI', 'TIME')}: ${pad(hours)}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${ampm}`;
};

  function receiptNumberFromId(id) {
    const value = String(id);
    const currentFormat = value.match(/^#?AR-(\d{6,})$/);
    if (currentFormat) {
      const currentNumber = Number(currentFormat[1]);
      return Number.isSafeInteger(currentNumber) ? currentNumber : 0;
    }
    const legacyFormat = value.match(/^#?AR-\d{4}-(\d+)$/);
    if (!legacyFormat) return 0;
    const legacyNumber = Number(legacyFormat[1]);
    return Number.isSafeInteger(legacyNumber) ? Math.max(0, legacyNumber - 1000) : 0;
  }
  function syncInvoiceCounter() {
    // Convert legacy year-based serials into the persistent, yearless receipt sequence.
    const savedReceiptCounter = localStorage.getItem(RECEIPT_COUNTER_KEY);
    let lastNumber = savedReceiptCounter === null ? 0 : Number(savedReceiptCounter);
    if (!Number.isSafeInteger(lastNumber) || lastNumber < 0) throw new Error('Saved receipt counter is invalid.');
    const legacyCounter = localStorage.getItem(INVOICE_COUNTER_KEY);
    if (legacyCounter !== null) {
      const legacyNext = Number(legacyCounter);
      if (!Number.isSafeInteger(legacyNext) || legacyNext < 1001) throw new Error('Legacy invoice counter is invalid.');
      lastNumber = Math.max(lastNumber, legacyNext - 1001);
    }
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    const storedHistory = JSON.parse(localStorage.getItem(HISTORY_KEY) || 'null');
    const storedTransactions = Array.isArray(saved?.transactions) ? saved.transactions : [];
    const mergeById = (entries) => Array.from(new Map(entries.filter((entry) => entry?.id).map((entry) => [entry.id, entry])).values());
    state.transactions = mergeById([...storedTransactions, ...state.transactions]);
    state.history = mergeById([...(Array.isArray(saved?.history) ? saved.history : []), ...(Array.isArray(storedHistory) ? storedHistory : []), ...state.history]);
    [...state.transactions, ...state.history].forEach((entry) => {
      lastNumber = Math.max(lastNumber, receiptNumberFromId(entry.id));
    });
    state.lastReceiptNumber = lastNumber;
    state.nextInvoiceNumber = lastNumber + 1;
    localStorage.setItem(RECEIPT_COUNTER_KEY, String(lastNumber));
    state.invoiceCounterReady = true;
    return state.nextInvoiceNumber;
  }
  const newId = (prefix = 'AR') => {
    const bytes = new Uint8Array(3);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes); else bytes.forEach((_, index) => { bytes[index] = Math.floor(Math.random() * 256); });
    return `${prefix}-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  };
  function generateAdminRecoveryCode() {
    if (!window.crypto?.getRandomValues) throw new Error('Secure recovery-code generation is unavailable in this browser.');
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return `HEFZ-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  }
  async function createAdminPinRecord(pin) {
    // Store a salted digest instead of the credential itself; this remains a client-side safeguard.
    if (!window.crypto?.subtle) throw new Error('Secure PIN hashing is unavailable in this browser.');
    const saltBytes = new Uint8Array(16);
    window.crypto.getRandomValues(saltBytes);
    const salt = Array.from(saltBytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return JSON.stringify({ version: 1, salt, hash });
  }
  function isValidAdminPinRecord(record) {
    return record !== null && typeof record === 'object' && !Array.isArray(record)
      && record.version === 1 && /^[a-f0-9]{32}$/.test(record.salt) && /^[a-f0-9]{64}$/.test(record.hash);
  }
  async function verifyAdminSecretRecord(storedRecord, secret) {
    if (!storedRecord) return false;
    let record;
    try { record = JSON.parse(storedRecord); }
    catch (error) { console.error('Stored admin recovery record is invalid.', error); return false; }
    if (!isValidAdminPinRecord(record)) return false;
    if (!window.crypto?.subtle) throw new Error('Secure PIN hashing is unavailable in this browser.');
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${record.salt}:${secret}`));
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return hash === record.hash;
  }
  async function verifyAdminRecoveryCode(code) {
    return verifyAdminSecretRecord(localStorage.getItem(ADMIN_RECOVERY_KEY), code);
  }
  async function verifyAdminSecurityAnswer(answer) {
    return verifyAdminSecretRecord(localStorage.getItem(ADMIN_SECURITY_QUESTION_HASH_KEY), answer.trim().toLowerCase());
  }
  function hasValidAdminRecoveryRecord() {
    const storedRecord = localStorage.getItem(ADMIN_RECOVERY_KEY);
    if (!storedRecord) return false;
    try { return isValidAdminPinRecord(JSON.parse(storedRecord)); }
    catch (error) { console.error('Stored admin recovery record is invalid.', error); return false; }
  }
  async function verifyAdminPin(pin) {
    const storedRecord = localStorage.getItem(ADMIN_PIN_KEY);
    if (!storedRecord) return false;
    let record;
    try { record = JSON.parse(storedRecord); }
    catch (error) { console.error('Stored admin PIN record is invalid.', error); return false; }
    if (record?.version !== 1 || !/^[a-f0-9]{32}$/i.test(record.salt) || !/^[a-f0-9]{64}$/i.test(record.hash)) return false;
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${record.salt}:${pin}`));
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return hash === record.hash;
  }
  function toast(message, kind = 'success') {
    let node = byId('appToast');
    if (!node) { node = document.createElement('div'); node.id = 'appToast'; node.className = 'app-toast'; node.setAttribute('role', 'status'); document.body.appendChild(node); }
    node.textContent = message; node.dataset.kind = kind; node.classList.add('visible'); clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove('visible'), 3000);
  }
  function confirmHighImpact(title, message, confirmLabel = 'Tabbatar / Confirm') {
    byId('actionConfirmTitle').textContent = title;
    byId('actionConfirmMessage').textContent = message;
    byId('actionConfirmAccept').textContent = confirmLabel;
    return new Promise((resolve) => {
      const finish = (confirmed) => {
        actionConfirm.removeEventListener('click', onDialogClick);
        byId('actionConfirmAccept').removeEventListener('click', onAccept);
        byId('actionConfirmCancel').removeEventListener('click', onCancel);
        actionConfirm.removeEventListener('cancel', onNativeCancel);
        if (actionConfirm.open) actionConfirm.close();
        resolve(confirmed);
      };
      const onAccept = () => finish(true);
      const onCancel = () => finish(false);
      const onNativeCancel = (event) => { event.preventDefault(); finish(false); };
      const onDialogClick = (event) => { if (event.target === actionConfirm) finish(false); };
      byId('actionConfirmAccept').addEventListener('click', onAccept);
      byId('actionConfirmCancel').addEventListener('click', onCancel);
      actionConfirm.addEventListener('cancel', onNativeCancel);
      actionConfirm.addEventListener('click', onDialogClick);
      actionConfirm.showModal();
    });
  }
  function requestVoidReason() {
    const form = byId('voidReasonForm');
    const select = byId('voidReasonSelect');
    const details = byId('voidReasonDetails');
    const error = byId('voidReasonError');
    select.value = '';
    details.value = '';
    error.hidden = true;
    return new Promise((resolve) => {
      const finish = (reason) => {
        form.removeEventListener('submit', onSubmit);
        byId('voidReasonCancel').removeEventListener('click', onCancel);
        voidReasonDialog.removeEventListener('cancel', onNativeCancel);
        if (voidReasonDialog.open) voidReasonDialog.close();
        resolve(reason);
      };
      const onSubmit = (event) => {
        event.preventDefault();
        const selected = select.value ? select.selectedOptions[0].textContent : '';
        const note = details.value.trim();
        const reason = selected && selected !== 'other' ? `${selected}${note ? ` — ${note}` : ''}` : note;
        if (!reason) {
          error.textContent = translate('Zaɓi ko shigar da dalilin soke rasiti.', 'Select or enter a reason for voiding this receipt.');
          error.hidden = false;
          return;
        }
        finish(reason);
      };
      const onCancel = () => finish(null);
      const onNativeCancel = (event) => { event.preventDefault(); finish(null); };
      form.addEventListener('submit', onSubmit);
      byId('voidReasonCancel').addEventListener('click', onCancel);
      voidReasonDialog.addEventListener('cancel', onNativeCancel);
      voidReasonDialog.showModal();
    });
  }
  let failedAdminPinAttempts = 0;
  let isRecoveryView = false;
  let pendingAdminRecoveryCode = null;
  let pendingAdminRecoveryRecord = null;
  let firstRunPinRecord = null;
  let firstRunRecoveryRecord = null;
  let recoveryCodeCopied = false;
  function showAdminPinFeedback(message, kind = 'error') {
    ui.adminLoginFeedback.textContent = message;
    ui.adminLoginFeedback.dataset.kind = kind;
    ui.adminLoginFeedback.hidden = false;
  }
  function showAdminRecoveryFeedback(message, kind = 'error') {
    ui.adminRecoveryFeedback.textContent = message;
    ui.adminRecoveryFeedback.dataset.kind = kind;
    ui.adminRecoveryFeedback.hidden = false;
  }
  function resetAdminPinPrompt() {
    failedAdminPinAttempts = 0;
    isRecoveryView = false;
    pendingAdminRecoveryCode = null;
    pendingAdminRecoveryRecord = null;
    recoveryCodeCopied = false;
    ui.adminLoginForm.reset();
    ui.adminRecoveryForm.reset();
    ui.adminSecurityQuestion.value = '';
    ui.adminSecurityAnswer.value = '';
    ui.adminLoginForm.hidden = false;
    ui.adminLoginFeedback.hidden = true;
    ui.forgotAdminPin.hidden = false;
    ui.adminRecoveryForm.hidden = true;
    ui.adminRecoveryFeedback.hidden = true;
    ui.adminRecoverySetup.hidden = true;
    ui.adminRecoveryCode.textContent = '';
    ui.saveAdminRecoveryCode.disabled = true;
    ui.adminRecoverySetupFeedback.hidden = true;
  }
  function completeAdminLogin(message = 'An shiga a matsayin Admin.') {
    resetAdminPinPrompt();
    state.role = 'admin';
    ui.roleModal.hidden = true;
    renderAll();
    toast(message);
  }
  function persist() {
    try {
      const savedState = encodeFinancialMetrics({ inventory: state.inventory, products: state.inventory, items: state.trainingMode ? (state.trainingSavedItems || []) : state.items, credits: state.credits, transactions: state.transactions, history: state.history, stats: state.stats, settings: state.settings, nextInvoiceNumber: state.nextInvoiceNumber, lastReceiptNumber: state.lastReceiptNumber, activeTab: state.activeTab });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedState));
      localStorage.setItem(HISTORY_KEY, JSON.stringify(encodeFinancialMetrics(state.history)));
      return true;
    }
    catch (error) { console.warn('Local persistence failed.', error); toast('Ba a iya ajiye bayanai a wannan browser ba.', 'error'); return false; }
  }
  function saveAutoBackupSnapshot() {
    try {
      localStorage.setItem(AUTO_BACKUP_SNAPSHOT_KEY, JSON.stringify({
        savedAt: new Date().toISOString(),
        storage: {
          [STORAGE_KEY]: localStorage.getItem(STORAGE_KEY),
          [HISTORY_KEY]: localStorage.getItem(HISTORY_KEY)
        }
      }));
      return true;
    } catch (error) {
      console.error('Automatic transaction snapshot could not be saved.', error);
      toast('An ajiye ciniki, amma ba a iya ƙirƙirar ajiyar atomatik ba.', 'error');
      return false;
    }
  }
  function maybeShowBackupReminder(returningToSummary = false) {
    renderBackupReminderBanner();
    if (!returningToSummary) return;
    if (ui.backupReminder.open) return;
    try {
      const lastExportAt = Number(localStorage.getItem(BACKUP_EXPORT_TIMESTAMP_KEY) || installMetadata.installedAt);
      if (Number.isFinite(lastExportAt) && lastExportAt > 0 && Date.now() - lastExportAt < 3 * 24 * 60 * 60 * 1000) return;
    } catch (error) {
      console.error('The last backup export time could not be checked.', error);
      toast('Ba a iya tantance lokacin ajiyar bayanai ta baya ba.', 'error');
      return;
    }
  }
  function renderBackupReminderBanner() {
    try {
      const lastBackupAt = Number(localStorage.getItem(BACKUP_EXPORT_TIMESTAMP_KEY) || installMetadata.installedAt);
      backupBanner.hidden = !isAdmin() || !Number.isFinite(lastBackupAt) || Date.now() - lastBackupAt < 3 * 24 * 60 * 60 * 1000;
    } catch (error) {
      console.error('Backup reminder status could not be read.', error);
      backupBanner.hidden = !isAdmin();
    }
  }
  let driveTokenClient = null;
  let driveAccessToken = '';
  let driveTokenExpiresAt = 0;
  let driveBackupTimer = 0;
  async function connectGoogleDrive() {
    if (!requireAdmin()) return;
    const clientId = byId('driveClientId').value.trim();
    if (!clientId) { byId('driveBackupStatus').textContent = 'Enter your Google OAuth Client ID first.'; return; }
    try { localStorage.setItem('hefz_drive_client_id', clientId); }
    catch (error) {
      console.error('Google Drive client ID could not be stored.', error);
      byId('driveBackupStatus').textContent = 'Could not save the OAuth Client ID in this browser.';
      return;
    }
    try {
      if (!window.google?.accounts?.oauth2) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://accounts.google.com/gsi/client';
          script.onload = resolve;
          script.onerror = () => reject(new Error('Google Identity Services could not be loaded.'));
          document.head.appendChild(script);
        });
      }
      driveTokenClient = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'https://www.googleapis.com/auth/drive.file',
        callback: async (response) => {
          if (response.error || !response.access_token) {
            byId('driveBackupStatus').textContent = `Google authorization failed: ${response.error || 'no access token'}`;
            return;
          }
          driveAccessToken = response.access_token;
          driveTokenExpiresAt = Date.now() + number(response.expires_in) * 1000;
          byId('driveBackupStatus').textContent = 'Google Drive connected. Uploading the latest backup…';
          try { await uploadDriveBackup(); }
          catch (error) {
            console.error('Google Drive backup upload failed.', error);
            byId('driveBackupStatus').textContent = `Drive backup failed: ${error.message}`;
          }
        }
      });
      driveTokenClient.requestAccessToken({ prompt: 'consent' });
    } catch (error) {
      console.error('Google Drive authorization setup failed.', error);
      byId('driveBackupStatus').textContent = `Could not connect Google Drive: ${error.message}`;
    }
  }
  async function driveRequest(url, options = {}) {
    if (!driveAccessToken || Date.now() >= driveTokenExpiresAt) throw new Error('Google Drive authorization expired. Connect Drive again.');
    const response = await fetch(url, { ...options, headers: { Authorization: `Bearer ${driveAccessToken}`, ...(options.headers || {}) } });
    if (!response.ok) throw new Error(`Drive API returned ${response.status}: ${await response.text()}`);
    return response.status === 204 ? null : response.json();
  }
  async function uploadDriveBackup() {
    if (!navigator.onLine) { byId('driveBackupStatus').textContent = 'Offline. Backup queued until the connection returns.'; return; }
    let folderQuery = "name='HEFZTECH POS Backups' and mimeType='application/vnd.google-apps.folder' and trashed=false";
    let folders = await driveRequest(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(folderQuery)}&fields=files(id,name)&spaces=drive`);
    let folderId = folders.files?.[0]?.id;
    if (!folderId) {
      const folder = await driveRequest('https://www.googleapis.com/drive/v3/files?fields=id', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'HEFZTECH POS Backups', mimeType: 'application/vnd.google-apps.folder' })
      });
      folderId = folder.id;
    }
    const fileName = `hefztech_backup_${localDayKey()}.json`;
    const fileQuery = `name='${fileName}' and '${folderId}' in parents and trashed=false`;
    const matches = await driveRequest(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(fileQuery)}&fields=files(id,name)&spaces=drive`);
    const backup = {
      application: 'HEFZ|TECH Retail', schemaVersion: 3, exportedAt: new Date().toISOString(),
      inventory: state.inventory, transactions: state.transactions, credits: state.credits,
      history: state.history, items: state.items, stats: state.stats, settings: state.settings,
      nextInvoiceNumber: state.nextInvoiceNumber, lastReceiptId: state.lastReceiptNumber,
      adminPinRecord: JSON.parse(localStorage.getItem(ADMIN_PIN_KEY) || 'null')
    };
    const json = JSON.stringify(backup, null, 2);
    if (matches.files?.length) {
      await driveRequest(`https://www.googleapis.com/upload/drive/v3/files/${matches.files[0].id}?uploadType=media`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: json
      });
    } else {
      const boundary = `hefz_${Date.now()}`;
      const metadata = JSON.stringify({ name: fileName, parents: [folderId], mimeType: 'application/json' });
      await driveRequest('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
        method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${json}\r\n--${boundary}--`
      });
    }
    localStorage.setItem(BACKUP_EXPORT_TIMESTAMP_KEY, String(Date.now()));
    renderBackupReminderBanner();
    byId('driveBackupStatus').textContent = `Backup saved to Google Drive at ${new Date().toLocaleTimeString()}.`;
  }
  function queueDriveBackup() {
    if (!driveAccessToken || !navigator.onLine) return;
    clearTimeout(driveBackupTimer);
    driveBackupTimer = window.setTimeout(() => {
      uploadDriveBackup().catch((error) => {
        console.error('Automatic Google Drive backup failed.', error);
        byId('driveBackupStatus').textContent = `Automatic backup failed: ${error.message}`;
      });
    }, 700);
  }
  function load() {
    try {
      const storedHistory = decodeFinancialMetrics(JSON.parse(localStorage.getItem(HISTORY_KEY) || 'null'));
      if (Array.isArray(storedHistory)) state.history = storedHistory;
      const saved = decodeFinancialMetrics(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'));
      if (saved && typeof saved === 'object') {
        state.inventory = Array.isArray(saved.inventory) ? saved.inventory : (Array.isArray(saved.products) ? saved.products : []);
        state.items = Array.isArray(saved.items) ? saved.items : (Array.isArray(saved.cart) ? saved.cart : []);
        state.credits = Array.isArray(saved.credits) ? saved.credits : [];
        state.transactions = Array.isArray(saved.transactions) ? saved.transactions : [];
        state.stats = { ...state.stats, ...(saved.stats || {}) };
        if (saved.settings && typeof saved.settings === 'object') {
          state.settings = {
            storeName: typeof saved.settings.storeName === 'string' ? saved.settings.storeName : state.settings.storeName,
            address: typeof saved.settings.address === 'string' ? saved.settings.address : state.settings.address,
            phone: typeof saved.settings.phone === 'string' ? saved.settings.phone : state.settings.phone,
            paperWidth: Object.prototype.hasOwnProperty.call(RECEIPT_PAPER_WIDTHS, saved.settings.paperWidth) ? saved.settings.paperWidth : state.settings.paperWidth
          };
        }
        if (state.stats.dayKey !== localDayKey()) state.stats = { cashRevenue: 0, bankRevenue: 0, receipts: 0, dayKey: localDayKey() };
        if (!Array.isArray(storedHistory)) state.history = Array.isArray(saved.history) ? saved.history : [];
        if (!Array.isArray(state.history)) state.history = [];
        if (state.history.length === 0 && state.transactions.length) {
          state.history = state.transactions.map((transaction) => ({ id: `#${transaction.id}`, timestamp: transaction.createdAt, formattedDate: transaction.formattedDate || dateTimeLabel(transaction.createdAt), payment: transaction.payment, paidAmount: transaction.paidAmount, balanceDue: transaction.balanceDue, customer: transaction.customer, items: transaction.items, gross: transaction.gross, discount: transaction.discount, net: transaction.net, status: transaction.status, voidReason: transaction.voidReason, voidedAt: transaction.voidedAt, voidedBy: transaction.voidedBy }));
        }
        state.history.forEach((entry) => {
          const transaction = state.transactions.find((candidate) => `#${String(candidate.id).replace(/^#/, '')}` === entry.id);
          if (transaction?.status === 'voided') {
            entry.status = 'voided';
            entry.voidReason = transaction.voidReason;
            entry.voidedAt = transaction.voidedAt;
            entry.voidedBy = transaction.voidedBy;
          }
        });
        state.activeTab = 'pos';
      }
      syncInvoiceCounter();
    } catch (error) { state.invoiceCounterReady = false; console.warn('Saved register data could not be read.', error); }
  }
  function totals() {
    const gross = state.items.reduce((sum, item) => sum + item.qty * item.price, 0);
    const discount = state.items.reduce((sum, item) => sum + item.discount, 0);
    return { gross, discount, net: Math.max(0, gross - discount) };
  }
  const paymentType = () => document.querySelector('input[name="paymentType"]:checked')?.value || 'cash';
  function renderStoreProfile() {
    const storeName = state.settings.storeName.trim();
    ui.storeName.textContent = storeName || 'HEFZ|TECH TRADE HOUSE';
    ui.storeLocation.textContent = state.settings.address;
    ui.receiptStoreName.textContent = state.settings.storeName;
    ui.receiptStoreAddress.textContent = state.settings.address;
    const words = storeName ? storeName.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean) : [];
    const initials = words.length >= 2
      ? `${words[0][0]}${words[1][0]}`
      : words.length === 1
        ? words[0].slice(0, 2)
        : 'HT';
    ui.brandMark.textContent = initials || 'HT';
    ui.receiptLogo.textContent = initials || 'HT';
    ui.receiptStorePhone.textContent = state.settings.phone ? `TEL: ${state.settings.phone}` : '';
    ui.receiptStorePhone.hidden = !state.settings.phone;
    ui.settingStoreName.value = state.settings.storeName;
    ui.settingStoreAddress.value = state.settings.address;
    ui.settingStorePhone.value = state.settings.phone;
    ui.settingPaperWidth.value = state.settings.paperWidth;
    document.documentElement.style.setProperty('--receipt-paper-width', RECEIPT_PAPER_WIDTHS[state.settings.paperWidth] || RECEIPT_PAPER_WIDTHS['58mm']);
    document.documentElement.style.setProperty('--receipt-print-font-size', RECEIPT_PAPER_FONT_SIZES[state.settings.paperWidth] || RECEIPT_PAPER_FONT_SIZES['58mm']);
  }
  function syncPaymentFields() {
    // Keep payment selection, customer fields, and receipt preview in sync.
    const debt = paymentType() === 'debt';
    ui.debtorFields.hidden = !debt;
    ui.debtorName.disabled = !debt;
    ui.debtorName.required = debt;
    ui.debtorPhone.disabled = !debt;
    ui.cashDeposit.disabled = !debt;
    ui.paymentRadios.forEach((radio) => radio.closest('.payment-option').classList.toggle('selected', radio.checked));
    renderReceipt();
  }
  function renderReceipt() {
    const live = state.items.length > 0 && !state.viewingArchive;
    const items = live ? state.items : (state.receipt.items || []);
    const sums = live ? totals() : (state.receipt.totals || { gross: 0, discount: 0, net: 0 });
    const method = live ? paymentType() : (state.receipt.payment || 'cash');
    const paidAmount = live ? (method === 'debt' ? number(ui.cashDeposit.value) : sums.net) : number(state.receipt.paidAmount ?? sums.paidAmount ?? (method === 'debt' ? 0 : sums.net));
    const balanceDue = live ? (method === 'debt' ? Math.max(0, sums.net - paidAmount) : 0) : number(state.receipt.balanceDue ?? sums.balanceDue ?? (method === 'debt' ? Math.max(0, sums.net - paidAmount) : 0));
    const customer = live ? (method === 'debt' ? { name: ui.debtorName.value.trim(), phone: ui.debtorPhone.value.trim() } : null) : state.receipt.customer;
    const receiptTransaction = findTransaction(state.receipt.id);
    const status = receiptTransaction?.status || state.receipt.status || 'active';
    const isSample = live ? state.trainingMode : Boolean(state.receipt.sample);
    const isVoided = status === 'voided';
    ui.receiptId.textContent = live ? '#DRAFT' : state.receipt.id;
    ui.receiptDate.textContent = live ? receiptTimestamp() : (state.receipt.formattedDate || dateTimeLabel(state.receipt.date));
    const statusText = isSample
      ? 'SAMPLE / GWAJI'
      : isVoided
        ? `${translate('AN SOKE / VOIDED', 'VOIDED / AN SOKE')} · ${state.receipt.voidReason || receiptTransaction?.voidReason || ''} · ${state.receipt.voidedAt || receiptTransaction?.voidedAt || ''}`
        : '';
    receiptStatus.textContent = statusText;
    receiptStatus.hidden = !statusText;
    receiptStatus.classList.toggle('is-voided', isVoided);
    receiptStatus.classList.toggle('is-sample', isSample);
    const canVoid = !isSample && !isVoided && !live && canVoidReceipt(state.receipt);
    voidButton.hidden = !canVoid;
    ui.receiptContainer.classList.toggle('receipt-voided', isVoided);
    ui.receiptContainer.classList.toggle('receipt-sample', isSample);
    ui.receiptLines.innerHTML = items.length ? items.map((item) => `<div class="receipt-item"><div class="receipt-item-details"><strong class="receipt-item-label">${escapeHtml(item.name)} (${item.qty} x ${money.format(item.price)})</strong>${item.discount > 0 ? `<small class="receipt-item-discount">−${money.format(item.discount)}</small>` : ''}</div><strong class="receipt-item-total">${money.format(Math.max(0, item.qty * item.price - item.discount))}</strong></div>`).join('') : '<p class="receipt-empty">Abubuwan rasiti za su bayyana a nan.</p>';
    ui.rSubtotal.textContent = money.format(sums.gross); ui.rDiscount.textContent = `−${money.format(sums.discount)}`; ui.rTotal.textContent = money.format(sums.net);
    ui.rPaid.textContent = money.format(paidAmount); ui.rBalance.textContent = money.format(balanceDue);
    ui.rPaidRow.hidden = method !== 'debt'; ui.rBalanceRow.hidden = method !== 'debt';
    ui.receiptPayment.textContent = method === 'debt'
      ? translate('BASHI', 'CREDIT / DEBT')
      : method === 'transfer' ? translate('KUƊIN BANKI / POS', 'TRANSFER / POS') : translate('KUƊI HANNU', 'CASH');
    if (customer?.name) { ui.receiptCustomer.hidden = false; ui.receiptCustomer.textContent = `${translate('KWASTOMA', 'CUSTOMER')}: ${customer.name}${customer.phone ? ` · ${customer.phone}` : ''}`; }
    else { ui.receiptCustomer.hidden = true; ui.receiptCustomer.textContent = ''; }
  }
  function updateAura(amount = totals().net) {
    if (amount > 100000) particleModel.aura = { color: [255, 190, 80], speed: 2.25 };
    else if (amount > 0) particleModel.aura = { color: [70, 221, 159], speed: 1.35 };
    else particleModel.aura = { color: [76, 190, 255], speed: 1 };
  }
  function renderMobileCartBar(sums = totals()) {
    const count = state.items.reduce((total, item) => total + item.qty, 0);
    ui.mobileCartBar.hidden = count === 0;
    ui.mobileCartCount.textContent = translate(`${count} kaya a rasiti`, `${count} items in cart`);
    ui.mobileCartTotal.textContent = money.format(sums.net);
    document.body.classList.toggle('has-cart-bar', count > 0);
  }
  function openReceiptDialog(archived = false) {
    if (!archived) state.viewingArchive = false;
    renderReceipt();
    if (!ui.receiptDialog.open) ui.receiptDialog.showModal();
  }
  function renderCart() {
    const sums = totals();
    ui.invoiceItems.innerHTML = state.items.map((item, index) => `<tr><td><strong>${escapeHtml(item.name)}</strong><small>${money.format(item.price)} / ${translate('guda', 'unit')}</small></td><td><div class="cart-quantity"><button class="button button-small quantity-minus" type="button" data-index="${index}" aria-label="${translate('Rage adadin', 'Decrease quantity')} ${escapeHtml(item.name)}" ${item.qty <= 1 ? 'disabled' : ''}>−</button><strong>${item.qty}</strong><button class="button button-small quantity-plus" type="button" data-index="${index}" aria-label="${translate('Ƙara adadin', 'Increase quantity')} ${escapeHtml(item.name)}">+</button></div></td><td class="discount-cell">${item.discount ? `−${money.format(item.discount)}` : '—'}</td><td><strong>${money.format(Math.max(0, item.qty * item.price - item.discount))}</strong></td><td><button class="icon-button remove-line" type="button" data-index="${index}" aria-label="${translate('Cire', 'Remove')} ${escapeHtml(item.name)} ${translate('daga rasiti', 'from cart')}">×</button></td></tr>`).join('');
    ui.emptyCart.hidden = state.items.length > 0; ui.clearCart.disabled = state.items.length === 0;
    const count = state.items.reduce((sum, item) => sum + item.qty, 0);
    ui.cartCount.textContent = count ? translate(`${count} abu a cikin rasiti`, `${count} items in cart`) : translate('Babu kaya tukuna', 'No items yet');
    ui.calcSubtotal.textContent = money.format(sums.gross); ui.calcDiscount.textContent = `−${money.format(sums.discount)}`; ui.calcTotal.textContent = money.format(sums.net);
    updateAura(sums.net); renderReceipt(); renderMobileCartBar(sums);
  }
  function renderProducts() {
    ui.productOptions.innerHTML = state.inventory.map((product) => {
      const label = [money.format(product.price), ...visibleProductWarnings(product).map((warning) => warning.text)].join(' · ');
      return `<option value="${escapeHtml(product.name)}" label="${escapeHtml(label)}"></option>`;
    }).join('');
    ui.inventoryRows.innerHTML = state.inventory.map((product) => {
      const warnings = visibleProductWarnings(product).map((warning) => `<span class="alert-badge ${warning.kind}">${warning.text}</span>`).join(' ');
      const stock = product.stockQuantity === null || product.stockQuantity === undefined ? translate('Ba a ƙayyade ba', 'Not set') : escapeHtml(product.stockQuantity);
      const cost = Number.isFinite(product.costPrice) ? money.format(product.costPrice) : '—';
      const adminCells = isAdmin() ? `<td>${cost}</td><td><button class="button button-small adjust-stock" type="button" data-id="${escapeHtml(product.id)}">${translate('Gyara adadi', 'Adjust stock')}</button> <button class="button button-small adjust-cost" type="button" data-id="${escapeHtml(product.id)}">${translate('Gyara farashin sari', 'Adjust cost price')}</button> <button class="icon-button delete-product" type="button" data-id="${escapeHtml(product.id)}" aria-label="${translate('Goge', 'Delete')} ${escapeHtml(product.name)}">×</button></td>` : '';
      return `<tr><td><strong>${escapeHtml(product.name)}</strong>${product.barcode ? `<small>Barcode: ${escapeHtml(product.barcode)}</small>` : ''}${warnings ? `<div class="product-warnings">${warnings}</div>` : ''}</td><td><strong>${money.format(product.price)}</strong></td>${adminCells}<td>${stock}</td><td data-app-config="enableExpiry">${product.expiryDate ? escapeHtml(product.expiryDate) : '—'}</td><td>${dateTimeLabel(product.createdAt)}</td></tr>`;
    }).join('');
    ui.emptyInventory.hidden = state.inventory.length > 0; ui.inventoryCount.textContent = state.inventory.length; ui.inventoryTotal.textContent = state.inventory.length;
    renderProductAlerts();
  }
  const detachedAdminNodes = [];
  function setAdminDomVisible(visible) {
    if (visible) {
      detachedAdminNodes.splice(0).reverse().forEach(({ node, parent, nextSibling }) => {
        if (nextSibling?.parentNode === parent) parent.insertBefore(node, nextSibling);
        else parent.appendChild(node);
      });
      return;
    }
    const adminNodes = Array.from(document.querySelectorAll('[data-admin-only]'))
      .filter((node) => !node.parentElement?.closest('[data-admin-only]'));
    adminNodes.forEach((node) => {
      if (!node.parentNode) return;
      detachedAdminNodes.push({ node, parent: node.parentNode, nextSibling: node.nextSibling });
      node.remove();
    });
  }
  function applyRole() {
    const admin = isAdmin();
    if (admin && state.trainingMode) {
      state.items = state.trainingSavedItems || [];
      state.trainingSavedItems = null;
      state.trainingMode = false;
    }
    if (!admin && ui.profitDialog.open) ui.profitDialog.close();
    setAdminDomVisible(admin);
    salesArchiveButton.hidden = admin;
    trainingButton.hidden = admin;
    trainingButton.setAttribute('aria-pressed', String(state.trainingMode));
    trainingButton.classList.toggle('is-active', state.trainingMode);
    trainingBanner.hidden = !state.trainingMode;
    ui.roleBadge.textContent = admin ? 'Admin' : 'Sales Boy';
    document.body.classList.toggle('sales-mode', !admin);
    ui.pageTitle.textContent = admin ? 'Shagonka, cikin tsari.' : '⚡ Wurin Siyarwa';
    ui.pageSubtitle.textContent = admin
      ? 'Manhajar Sari da Sayarwa (Wholesale & Retail)'
      : `Ciniki yau: ${state.stats.receipts} · POS Counter`;
    ui.price.readOnly = !admin;
    ui.discount.closest('.field').hidden = !admin;
    if (!admin) ui.discount.value = '0';
    if (!admin && state.activeTab !== 'pos') state.activeTab = 'pos';
  }
  function renderCredits() {
    const activeCredits = state.credits.filter((credit) => !credit.voided);
    ui.creditRows.innerHTML = activeCredits.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map((credit) => {
      const balance = Math.max(0, credit.amount - credit.paid); const settled = balance <= 0;
      return `<tr><td><strong>${escapeHtml(credit.name)}</strong></td><td>${escapeHtml(credit.phone || '—')}</td><td><strong>${escapeHtml(credit.receiptId)}</strong><small>${dateTimeLabel(credit.createdAt)}</small></td><td>${money.format(credit.amount)}</td><td>${money.format(credit.paid)}</td><td class="${settled ? 'paid-cell' : 'debt-cell'}"><strong>${money.format(balance)}</strong></td><td><span class="debt-status ${settled ? 'settled' : ''}">${settled ? translate('An biya', 'Paid') : translate('Akwai bashi', 'Outstanding')}</span></td><td>${settled ? '—' : `<button class="button button-small mark-paid" type="button" data-id="${escapeHtml(credit.id)}">${translate('An biya', 'Record payment')}</button>`}</td></tr>`;
    }).join('');
    ui.emptyCredit.hidden = activeCredits.length > 0; ui.creditCount.textContent = activeCredits.filter((credit) => credit.amount > credit.paid).length; ui.ledgerCount.textContent = activeCredits.length;
    const debt = activeCredits.reduce((sum, credit) => sum + Math.max(0, credit.amount - credit.paid), 0); ui.ledgerDebtTotal.textContent = money.format(debt); ui.statDebt.textContent = money.format(debt);
  }
  function calculateNetProfit(items) {
    return items.reduce((profit, item) => {
      const costPrice = Number.isFinite(item.costPrice) ? item.costPrice : 0;
      if (costPrice <= 0) return profit;
      const discount = Number.isFinite(item.discount) ? item.discount : 0;
      return profit + (item.price - costPrice) * item.qty - discount;
    }, 0);
  }
  function openProfitBreakdown() {
    if (!isAdmin()) return;
    const receiptsById = new Map();
    state.history.forEach((receipt, index) => receiptsById.set(String(receipt.id || `history-${index}`).replace(/^#/, ''), receipt));
    state.transactions.forEach((receipt, index) => receiptsById.set(String(receipt.id || `transaction-${index}`).replace(/^#/, ''), receipt));
    const receipts = Array.from(receiptsById.values());
    const dailyTotals = new Map();
    const monthlyTotals = new Map();
    receipts.filter((receipt) => receipt.status !== 'voided').forEach((receipt) => {
      const timestamp = new Date(receipt.createdAt || receipt.timestamp);
      const hasValidDate = Number.isFinite(timestamp.getTime());
      const items = Array.isArray(receipt.items) ? receipt.items : [];
      const dayKey = hasValidDate ? localDayKey(timestamp) : 'Unknown Date';
      const monthKey = hasValidDate ? dayKey.slice(0, 7) : 'Unknown Date';
      const gross = Number.isFinite(receipt.gross) ? receipt.gross : items.reduce((sum, item) => sum + number(item.qty) * number(item.price), 0);
      const cogs = items.reduce((sum, item) => sum + number(item.qty) * (Number.isFinite(item.costPrice) ? number(item.costPrice) : 0), 0);
      const netProfit = calculateNetProfit(items);
      const daily = dailyTotals.get(dayKey) || { gross: 0, cogs: 0, netProfit: 0 };
      daily.gross += gross;
      daily.cogs += cogs;
      daily.netProfit += netProfit;
      dailyTotals.set(dayKey, daily);
      monthlyTotals.set(monthKey, (monthlyTotals.get(monthKey) || 0) + netProfit);
    });
    const monthLabel = new Intl.DateTimeFormat('en-NG', { month: 'long', year: 'numeric' });
    ui.profitMonthlyTotals.innerHTML = Array.from(monthlyTotals.entries())
      .sort(([a], [b]) => a === 'Unknown Date' ? 1 : b === 'Unknown Date' ? -1 : b.localeCompare(a))
      .map(([month, profit]) => {
        const [year, monthNumber] = month.split('-').map(Number);
        const label = month === 'Unknown Date' ? month : monthLabel.format(new Date(year, monthNumber - 1, 1));
        return `<div class="profit-month-card"><span>${escapeHtml(label)}</span><strong>${money.format(profit)}</strong></div>`;
      }).join('') || '<p class="profit-history-empty">Babu bayanan riba na wata tukuna.</p>';
    const dateLabel = new Intl.DateTimeFormat('en-NG', { day: '2-digit', month: 'short', year: 'numeric' });
    ui.profitDailyHistory.innerHTML = Array.from(dailyTotals.entries())
      .sort(([a], [b]) => a === 'Unknown Date' ? 1 : b === 'Unknown Date' ? -1 : b.localeCompare(a))
      .map(([day, totals]) => {
        if (day === 'Unknown Date') return `<tr><td>${day}</td><td>${money.format(totals.gross)}</td><td>${money.format(totals.cogs)}</td><td class="profit-daily-net">${money.format(totals.netProfit)}</td></tr>`;
        const [year, month, date] = day.split('-').map(Number);
        return `<tr><td>${dateLabel.format(new Date(year, month - 1, date))}</td><td>${money.format(totals.gross)}</td><td>${money.format(totals.cogs)}</td><td class="profit-daily-net">${money.format(totals.netProfit)}</td></tr>`;
      }).join('') || '<tr><td class="profit-history-empty" colspan="4">Babu bayanan ciniki tukuna.</td></tr>';
    if (!ui.profitDialog.open) ui.profitDialog.showModal();
  }
  function renderStats() {
    const todayTransactions = state.transactions.filter((transaction) => transaction.status !== 'voided' && localDayKey(new Date(transaction.createdAt)) === localDayKey());
    if (isAdmin()) {
      ui.statSales.textContent = money.format(state.stats.cashRevenue);
      byId('statBank').textContent = money.format(number(state.stats.bankRevenue));
      byId('statTotalSales').textContent = money.format(todayTransactions.reduce((sum, transaction) => sum + number(transaction.net), 0));
      ui.statDocs.textContent = String(state.stats.receipts);
      const todayLabel = byId('todayLabel');
      if (todayLabel) todayLabel.textContent = new Intl.DateTimeFormat('en-NG', { day: '2-digit', month: 'short' }).format(new Date()).toUpperCase();
      ui.statProfit.textContent = money.format(todayTransactions.reduce((sum, transaction) => sum + calculateNetProfit(Array.isArray(transaction.items) ? transaction.items : []), 0));
    }
    if (!isAdmin()) ui.pageSubtitle.textContent = `Ciniki yau: ${state.stats.receipts} · POS Counter`;
    ui.historyCount.textContent = String(state.history.length);
    const headerDate = byId('headerDate');
    if (headerDate) headerDate.textContent = new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()).toUpperCase();
  }
  function switchTab(activeTabId, save = true) {
    const previousTab = state.activeTab;
    const requestedId = String(activeTabId || '');
    const targetId = requestedId.startsWith('panel-') ? requestedId : `panel-${requestedId.replace(/^tab-/, '')}`;
    const tabName = targetId.slice('panel-'.length);
    if (!isAdmin() && tabName !== 'pos') {
      toast('Sales Boy na iya amfani da POS Counter kawai.', 'error');
      activeTabId = 'pos';
    }
    const safeTargetId = String(activeTabId || '').startsWith('panel-') ? String(activeTabId) : `panel-${String(activeTabId || '').replace(/^tab-/, '').replace(/^panel-/, '')}`;
    const targetPanel = byId(safeTargetId);
    if (!targetPanel || !targetPanel.classList.contains('tab-panel')) return;
    const safeTabName = safeTargetId.slice('panel-'.length);
    if (safeTabName === 'credit' && (!appConfig.enableDebt || appConfig.appMode === 'pharmacy')) {
      toast('An kashe Littafin Bashi a saitunan yanayin kasuwanci.', 'error');
      return;
    }
    state.activeTab = safeTabName;
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      const active = panel === targetPanel;
      panel.classList.toggle('hidden', !active);
      panel.hidden = !active;
      panel.classList.toggle('active', active);
    });
    document.querySelectorAll('.tab-button').forEach((button) => {
      const active = button.dataset.tab === safeTabName;
      button.classList.toggle('active', active);
      button.classList.toggle('inactive', !active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('.sidebar-nav-button[data-view]').forEach((button) => {
      const active = button.dataset.view === safeTargetId;
      button.classList.toggle('is-active', active);
      button.classList.toggle('is-inactive', !active);
      button.setAttribute('aria-current', active ? 'page' : 'false');
    });
    if (save) {
      persist();
      if (safeTabName === 'pos' && previousTab !== 'pos') maybeShowBackupReminder(true);
    }
  }
  window.switchTab = switchTab;
  const setTab = switchTab;
  function renderAll() { applyRole(); renderStoreProfile(); renderProducts(); renderCart(); renderCredits(); renderStats(); renderHistory(); setTab(state.activeTab, false); renderBackupReminderBanner(); applyLanguage(localStorage.getItem(LANGUAGE_KEY) || 'ha'); }
  function findTransaction(receiptId) {
    const id = String(receiptId || '').replace(/^#/, '');
    return state.transactions.find((transaction) => String(transaction.id || '').replace(/^#/, '') === id);
  }
  function canVoidReceipt(receipt) {
    if (!receipt || receipt.sample) return false;
    const transaction = findTransaction(receipt.id);
    if (!transaction || transaction.status === 'voided') return false;
    const age = Date.now() - new Date(transaction.createdAt).getTime();
    if (!Number.isFinite(age) || age < 0 || age > 24 * 60 * 60 * 1000) return false;
    const credit = state.credits.find((entry) => entry.transactionId === transaction.id && !entry.voided);
    if (credit && number(credit.paid) > number(transaction.paidAmount)) return false;
    return transaction.items.every((item) => !item.productId || state.inventory.some((product) => product.id === item.productId));
  }
  function renderHistory() {
    ui.historyCount.textContent = String(state.history.length);
    ui.historyList.innerHTML = state.history.length ? state.history.slice().reverse().map((entry) => {
      const voided = entry.status === 'voided';
      return `<button class="history-entry${voided ? ' history-entry-voided' : ''}" type="button" data-history-id="${escapeHtml(entry.id)}"><span class="history-entry-main"><strong>${escapeHtml(entry.id)}${voided ? ` · ${translate('AN SOKE', 'VOIDED')}` : ''}</strong><small>${escapeHtml(entry.customer?.name || translate('Sayarwa ta kuɗi', 'Cash sale'))} · ${escapeHtml(entry.formattedDate)}</small>${voided ? `<small class="history-void-reason">${translate('Dalili', 'Reason')}: ${escapeHtml(entry.voidReason || '')}</small>` : ''}</span><span class="history-entry-side"><strong>${money.format(entry.net)}</strong><small>${voided ? translate('AN SOKE / VOIDED', 'VOIDED / AN SOKE') : entry.payment === 'debt' ? translate('BASHI', 'CREDIT') : entry.payment === 'transfer' ? translate('BANKI', 'TRANSFER') : translate('CASH', 'CASH')}</small></span></button>`;
    }).join('') : `<div class="history-empty"><span>↺</span><strong>${translate('Babu rasitin baya tukuna', 'No archived receipts yet')}</strong><p>${translate('Rasitin da aka fitar za su bayyana a nan.', 'Issued receipts will appear here.')}</p></div>`;
    const voidedEntries = state.history.filter((entry) => entry.status === 'voided').slice().reverse();
    auditLog.hidden = !isAdmin();
    voidAuditEntries.innerHTML = voidedEntries.length
      ? voidedEntries.map((entry) => `<article class="void-audit-entry"><strong>${escapeHtml(entry.id)} · ${translate('AN SOKE', 'VOIDED')}</strong><span>${translate('Dalili', 'Reason')}: ${escapeHtml(entry.voidReason || '')}</span><small>${escapeHtml(entry.voidedAt || '')} · ${escapeHtml(entry.voidedBy || 'Sales Boy')}</small></article>`).join('')
      : `<p>${translate('Babu rasitin da aka soke tukuna.', 'No voided receipts yet.')}</p>`;
  }
  function showArchivedReceipt(entry) {
    if (!entry) return;
    state.viewingArchive = true;
    const creditRecord = state.credits.find((credit) => credit.receiptId === entry.id && !credit.voided);
    const paidAmount = creditRecord?.paid ?? entry.paidAmount ?? (entry.payment === 'debt' ? 0 : entry.net);
    const balanceDue = creditRecord ? Math.max(0, creditRecord.amount - creditRecord.paid) : (entry.balanceDue ?? (entry.payment === 'debt' ? Math.max(0, entry.net - paidAmount) : 0));
    state.receipt = { id: entry.id, date: entry.timestamp, formattedDate: entry.formattedDate || receiptTimestamp(new Date(entry.timestamp)), payment: entry.payment, customer: entry.customer, items: entry.items, totals: { gross: entry.gross, discount: entry.discount, net: entry.net }, paidAmount, balanceDue, archived: true, status: entry.status || 'active', voidReason: entry.voidReason, voidedAt: entry.voidedAt };
    ui.receiptId.textContent = entry.id; ui.receiptDate.textContent = state.receipt.formattedDate; ui.receiptSeal.textContent = `SEALED ${entry.id.replace('#', '')}`;
    renderReceipt(); ui.historyModal.hidden = true; setTab('pos'); openReceiptDialog(true);
  }
  async function voidCurrentReceipt() {
    if (!state.receipt?.archived || state.receipt.sample) return;
    const transaction = findTransaction(state.receipt.id);
    if (!canVoidReceipt(state.receipt) || !transaction) {
      toast(translate('Ba za a iya soke wannan rasiti ba. Biyan bashi ya riga ya karɓu, ko kayan ba sa ma’aji.', 'This receipt can no longer be voided. A debt payment may have been collected or an item is no longer in inventory.'), 'error');
      renderReceipt();
      return;
    }
    const reason = await requestVoidReason();
    if (!reason) return;
    const paidAmount = number(transaction.paidAmount);
    const inventoryBefore = state.inventory.map((product) => ({ ...product }));
    const creditsBefore = state.credits.map((credit) => ({ ...credit }));
    const transactionsBefore = state.transactions.map((entry) => ({ ...entry }));
    const historyBefore = state.history.map((entry) => ({ ...entry }));
    const statsBefore = { ...state.stats };
    const now = new Date();
    const voidedAt = dateTimeLabel(now);
    transaction.status = 'voided';
    transaction.voidReason = reason;
    transaction.voidedAt = voidedAt;
    transaction.voidedBy = state.role === 'admin' ? 'Admin' : 'Sales Boy';
    const historyEntry = state.history.find((entry) => entry.id === state.receipt.id);
    const auditEntry = historyEntry || {
      id: state.receipt.id, timestamp: transaction.createdAt, formattedDate: transaction.formattedDate,
      payment: transaction.payment, paidAmount: transaction.paidAmount, balanceDue: transaction.balanceDue,
      customer: transaction.customer, items: transaction.items, gross: transaction.gross,
      discount: transaction.discount, net: transaction.net
    };
    if (!historyEntry) state.history.push(auditEntry);
    auditEntry.status = 'voided';
    auditEntry.voidReason = reason;
    auditEntry.voidedAt = voidedAt;
    auditEntry.voidedBy = transaction.voidedBy;
    transaction.items.forEach((item) => {
      if (!item.productId) return;
      const product = state.inventory.find((entry) => entry.id === item.productId);
      if (product && product.stockQuantity !== null && product.stockQuantity !== undefined) {
        product.stockQuantity = Number(product.stockQuantity) + Number(item.qty);
      }
    });
    const credit = state.credits.find((entry) => entry.transactionId === transaction.id && !entry.voided);
    if (credit) credit.voided = true;
    if (localDayKey(new Date(transaction.createdAt)) === state.stats.dayKey && state.stats.dayKey === localDayKey(now)) {
      state.stats.receipts = Math.max(0, number(state.stats.receipts) - 1);
      if (transaction.payment === 'transfer') state.stats.bankRevenue = Math.max(0, number(state.stats.bankRevenue) - paidAmount);
      else state.stats.cashRevenue = Math.max(0, number(state.stats.cashRevenue) - paidAmount);
    }
    state.receipt = { ...state.receipt, status: 'voided', voidReason: reason, voidedAt, voidedBy: transaction.voidedBy };
    if (!persist()) {
      state.inventory = inventoryBefore;
      state.credits = creditsBefore;
      state.transactions = transactionsBefore;
      state.history = historyBefore;
      state.stats = statsBefore;
      state.receipt = { ...state.receipt, status: 'active', voidReason: '', voidedAt: '', voidedBy: '' };
      renderAll();
      return;
    }
    renderAll();
    renderReceipt();
    saveAutoBackupSnapshot();
    queueDriveBackup();
    toast(translate('An soke rasiti, an mayar da kaya ma’aji, kuma an rubuta dalili.', 'Receipt voided, stock restored, and reason recorded.'));
  }
  function toggleTrainingMode() {
    if (isAdmin()) return;
    if (!state.trainingMode) {
      state.trainingSavedItems = state.items.map((item) => ({ ...item }));
      state.items = [];
      state.trainingMode = true;
    } else {
      state.items = state.trainingSavedItems || [];
      state.trainingSavedItems = null;
      state.trainingMode = false;
    }
    state.viewingArchive = false;
    renderAll();
  }
  function addItem(event) {
    event.preventDefault(); state.viewingArchive = false; const name = ui.search.value.trim(); const qty = Math.floor(number(ui.qty.value)); let price = number(ui.price.value); const discount = isAdmin() ? number(ui.discount.value) : 0;
    const product = state.inventory.find((entry) => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (!isAdmin() && !product) { toast('Sales Boy na iya sayar da kayan da ke ma’aji kawai.', 'error'); return; }
    if (!isAdmin() && product) price = number(product.price);
    const costPrice = Number.isFinite(product?.costPrice) && product.costPrice >= 0 ? product.costPrice : 0;
    if (!name || qty < 1 || price < 0 || discount < 0 || discount > qty * price) { toast('Duba sunan kaya, adadi, farashi da rangwame.', 'error'); return; }
    if (!state.trainingMode && product && product.stockQuantity !== null && product.stockQuantity !== undefined) {
      const inCart = state.items.filter((item) => item.productId === product.id).reduce((sum, item) => sum + item.qty, 0);
      if (qty + inCart > Number(product.stockQuantity)) { toast(`Adadin ${product.name} a ma’aji bai isa ba.`, 'error'); return; }
    }
    const matchingLine = state.items.find((item) => (product ? item.productId === product.id : !item.productId && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())
      && item.costPrice === costPrice && item.price === price && (item.discountEach ?? item.discount) === discount);
    if (matchingLine) {
      matchingLine.qty += qty;
      matchingLine.discount += discount;
    } else {
      state.items.push({ id: newId('LINE'), ...(product ? { productId: product.id } : {}), name, qty, price, costPrice, discount, discountEach: discount });
    }
    renderCart(); persist(); triggerEntryShockwave();
    ui.itemForm.reset(); ui.qty.value = '1'; ui.discount.value = '0';
    if (barcodeScanPending) byId('productBarcodeLookup').focus();
    else ui.search.focus();
    barcodeScanPending = false;
    toast('An saka kaya a rasiti.');
  }
  async function checkout() {
    if (!state.trainingMode && !isLicenseActivated() && Date.now() - installMetadata.installedAt >= TRIAL_DURATION_MS) { renderLicenseState(); return; }
    if (!state.items.length) { toast('Saka kaya a rasiti kafin ka ajiye ciniki.', 'error'); return; }
    const soldQuantities = state.items.reduce((quantities, item) => {
      if (item.productId) quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.qty);
      return quantities;
    }, new Map());
    for (const [productId, quantity] of soldQuantities) {
      const product = state.inventory.find((entry) => entry.id === productId);
      if (!state.trainingMode && product && product.stockQuantity !== null && product.stockQuantity !== undefined && quantity > Number(product.stockQuantity)) {
        toast(`Adadin ${product.name} a ma’aji bai isa ba.`, 'error');
        return;
      }
    }
    const payment = paymentType(); const customerName = ui.debtorName.value.trim(); const customerPhone = ui.debtorPhone.value.trim();
    const sums = totals();
    const deposit = payment === 'debt' ? Number(ui.cashDeposit.value || 0) : 0;
    if (payment === 'debt' && !customerName) { ui.debtorName.focus(); toast('Shigar da sunan mai bashi.', 'error'); return; }
    if (!Number.isFinite(deposit) || deposit < 0 || deposit > sums.net) { ui.cashDeposit.focus(); toast('Kuɗin da aka biya yanzu ya zama tsakanin sifili da jimillar ciniki.', 'error'); return; }
    if (payment === 'debt' && !await confirmHighImpact(
      translate('Tabbatar da cinikin bashi', 'Confirm credit sale'),
      'Tabbatar da saka wannan cinikin a Bashi? / Confirm recording this transaction as Credit/Debt?',
      translate('Saka a Bashi / Confirm', 'Record as debt / Confirm')
    )) return;
    if (state.trainingMode) {
      const now = new Date();
      const transactionItems = state.items.map((item) => ({ ...item }));
      const balanceDue = payment === 'debt' ? sums.net - deposit : 0;
      const sampleId = `#SAMPLE-${now.getTime()}`;
      state.receipt = {
        id: sampleId, date: now.toISOString(), formattedDate: receiptTimestamp(now), payment,
        customer: payment === 'debt' ? { name: customerName, phone: customerPhone } : null,
        items: transactionItems, totals: sums, paidAmount: payment === 'debt' ? deposit : sums.net,
        balanceDue, archived: true, sample: true, status: 'active'
      };
      state.items = [];
      state.viewingArchive = true;
      renderAll();
      openReceiptDialog(true);
      toast(translate('An ƙirƙiri rasitin gwaji; ba a canza bayanan shago ba.', 'Sample receipt created; shop data was not changed.'));
      return;
    }
    let serialNumber;
    try { serialNumber = syncInvoiceCounter(); }
    catch (error) { console.error('Invoice serial could not be synchronized.', error); toast('Ba a iya tabbatar da lambar rasiti ba. Babu ciniki da aka ajiye.', 'error'); return; }
    const now = new Date(); const createdAt = now.toISOString(); const formattedDate = receiptTimestamp(now);
    if (state.stats.dayKey !== localDayKey(now)) state.stats = { cashRevenue: 0, bankRevenue: 0, receipts: 0, dayKey: localDayKey(now) };
    const id = `AR-${String(serialNumber).padStart(6, '0')}`;
    // A credit sale records its deposit as cash received and leaves only the remainder in the ledger.
    const balanceDue = payment === 'debt' ? sums.net - deposit : 0;
    const transactionItems = state.items.map((item) => {
      const product = item.productId ? state.inventory.find((entry) => entry.id === item.productId) : null;
      const costPrice = Number.isFinite(item.costPrice) && item.costPrice >= 0
        ? item.costPrice
        : Number.isFinite(product?.costPrice) && product.costPrice >= 0 ? product.costPrice : 0;
      return { ...item, costPrice };
    });
    const netProfit = calculateNetProfit(transactionItems);
    const transaction = { id, createdAt, formattedDate, payment, paidAmount: payment === 'debt' ? deposit : sums.net, balanceDue, items: transactionItems, netProfit, ...sums, customer: payment === 'debt' ? { name: customerName, phone: customerPhone } : null };
    const historyEntry = { id: `#${id}`, timestamp: createdAt, formattedDate, payment, paidAmount: transaction.paidAmount, balanceDue, customer: transaction.customer, items: transaction.items.map((item) => ({ ...item })), gross: sums.gross, discount: sums.discount, net: sums.net };
    state.history.push(historyEntry);
    state.transactions.push(transaction); state.stats.receipts += 1;
    soldQuantities.forEach((quantity, productId) => {
      const product = state.inventory.find((entry) => entry.id === productId);
      if (product && product.stockQuantity !== null && product.stockQuantity !== undefined) product.stockQuantity = Number(product.stockQuantity) - quantity;
    });
    if (payment === 'transfer') state.stats.bankRevenue = number(state.stats.bankRevenue) + transaction.paidAmount;
    else state.stats.cashRevenue += transaction.paidAmount;
    if (payment === 'debt') state.credits.push({ id: newId('DEBT'), receiptId: `#${id}`, createdAt, name: customerName, phone: customerPhone, amount: sums.net, paid: deposit, transactionId: id });
    state.lastReceiptNumber = serialNumber;
    state.nextInvoiceNumber = serialNumber + 1;
    state.receipt = { id: `#${id}`, date: createdAt, formattedDate, payment, customer: transaction.customer, items: transaction.items, totals: sums, paidAmount: transaction.paidAmount, balanceDue, archived: true }; state.viewingArchive = false;
    ui.receiptId.textContent = state.receipt.id; ui.receiptSeal.textContent = `SEALED ${id}`;
    state.items = [];
    if (!persist()) {
      state.invoiceCounterReady = false;
      toast('Ba a tabbatar da ajiyar ciniki ba. Duba ma’ajin browser kafin sake gwadawa.', 'error');
      renderAll();
      return;
    }
    try {
      localStorage.setItem(RECEIPT_COUNTER_KEY, String(serialNumber));
      state.invoiceCounterReady = true;
    } catch (error) {
      state.invoiceCounterReady = false;
      console.error('Invoice was archived but the next serial could not be saved.', error);
      toast('An ajiye ciniki, amma ba a iya sabunta lambar rasiti ta gaba ba.', 'error');
    }
    renderAll();
    openReceiptDialog(true);
    renderLicenseState();
    if (state.invoiceCounterReady) toast(payment === 'debt' ? 'An ajiye ciniki kuma an rubuta bashin.' : 'An ajiye ciniki cikin nasara.');
    saveAutoBackupSnapshot();
    queueDriveBackup();
    maybeShowBackupReminder();
  }
  function addProduct(event) {
    event.preventDefault(); if (!requireAdmin()) return;
    const name = ui.newProductName.value.trim(); const price = number(ui.newProductPrice.value); const costPrice = Number(ui.newProductCost.value);
    if (!name || price <= 0) { toast('Shigar da sunan kaya da ingantaccen farashi.', 'error'); return; }
    if (!Number.isFinite(costPrice) || costPrice < 0) { toast('Shigar da ingantaccen farashin sari.', 'error'); return; }
    if (state.inventory.some((product) => product.name.toLocaleLowerCase() === name.toLocaleLowerCase())) { toast('Wannan kaya yana cikin ma’aji tuni.', 'error'); return; }
    const stockText = ui.newProductStock.value.trim(); const alertText = ui.newProductAlert.value.trim();
    const stockQuantity = stockText === '' ? null : Number(stockText);
    const lowStockAlert = alertText === '' ? null : Number(alertText);
    if ((stockQuantity !== null && (!Number.isSafeInteger(stockQuantity) || stockQuantity < 0)) || (lowStockAlert !== null && (!Number.isSafeInteger(lowStockAlert) || lowStockAlert < 0))) {
      toast('Adadin kaya da matakin gargaɗi su zama cikakkun lambobi marasa ƙasa da sifili.', 'error'); return;
    }
    const barcode = byId('newProductBarcode').value.trim();
    if (barcode && state.inventory.some((product) => product.barcode && product.barcode.toLowerCase() === barcode.toLowerCase())) {
      toast('This barcode is already assigned to another product.', 'error'); return;
    }
    state.inventory.push({ id: newId('SKU'), name, barcode, price, costPrice, stockQuantity, expiryDate: ui.newProductExpiry.value || null, lowStockAlert, createdAt: new Date().toISOString() });
    ui.productForm.reset(); renderProducts(); persist(); toast('An ƙara kaya a ma’aji.');
  }
  function exportDataBackup() {
    if (!requireAdmin()) return false;
    let adminPinRecord;
    try { adminPinRecord = JSON.parse(localStorage.getItem(ADMIN_PIN_KEY) || 'null'); }
    catch (error) {
      console.error('Stored admin PIN record could not be exported.', error);
      toast('Ba a iya karanta PIN ɗin Admin domin fitar da ajiyar bayanai ba.', 'error');
      return false;
    }
    if (adminPinRecord !== null && !isValidAdminPinRecord(adminPinRecord)) {
      toast('Bayanan PIN na Admin sun lalace; ba a iya fitar da ajiyar ba.', 'error');
      return false;
    }
    const backup = {
      application: 'HEFZ|TECH Retail',
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      inventory: state.inventory,
      transactions: state.transactions,
      credits: state.credits,
      history: state.history,
      items: state.items,
      stats: state.stats,
      settings: state.settings,
      nextInvoiceNumber: state.nextInvoiceNumber,
      lastReceiptId: state.lastReceiptNumber,
      adminPinRecord
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hefztech_backup_${localDayKey()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    try {
      localStorage.setItem(BACKUP_EXPORT_TIMESTAMP_KEY, String(Date.now()));
      renderBackupReminderBanner();
      toast('An sauke ajiyar bayanai cikin nasara.');
    } catch (error) {
      console.error('Backup export time could not be saved.', error);
      toast('An sauke ajiyar bayanai, amma ba a iya adana lokacin fitarwar ba.', 'error');
    }
    return true;
  }
  function validateBackup(backup) {
    const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
    const validAdminPinRecord = (value) => value === null || isValidAdminPinRecord(value);
    const validDate = (value) => {
      if (value === undefined || value === null) return true;
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const [year, month, day] = value.split('-').map(Number);
      const date = new Date(Date.UTC(year, month - 1, day));
      return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    };
    const validTimestamp = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));
    const validLine = (item) => isRecord(item) && typeof item.name === 'string' && Number.isSafeInteger(item.qty) && item.qty > 0
      && Number.isFinite(item.price) && item.price >= 0
      && (item.discount === undefined || (Number.isFinite(item.discount) && item.discount >= 0))
      && (item.discountEach === undefined || (Number.isFinite(item.discountEach) && item.discountEach >= 0))
      && (item.costPrice === undefined || item.costPrice === null || (Number.isFinite(item.costPrice) && item.costPrice >= 0));
    if (!isRecord(backup) || backup.application !== 'HEFZ|TECH Retail' || ![1, 2, 3].includes(backup.schemaVersion)) return false;
    if (!['inventory', 'transactions', 'credits', 'history', 'items'].every((key) => Array.isArray(backup[key]))) return false;
    if (!isRecord(backup.stats) || !Number.isFinite(backup.stats.cashRevenue) || !Number.isFinite(backup.stats.receipts) || typeof backup.stats.dayKey !== 'string') return false;
    if (!Number.isSafeInteger(backup.nextInvoiceNumber) || backup.nextInvoiceNumber < (backup.schemaVersion === 1 ? 1001 : 1)) return false;
    const validSettings = backup.settings === undefined || (isRecord(backup.settings) && typeof backup.settings.storeName === 'string' && backup.settings.storeName.trim() !== ''
      && typeof backup.settings.address === 'string' && backup.settings.address.trim() !== '' && typeof backup.settings.phone === 'string'
      && (backup.settings.paperWidth === undefined || Object.prototype.hasOwnProperty.call(RECEIPT_PAPER_WIDTHS, backup.settings.paperWidth)));
    if (!validSettings
      || (backup.schemaVersion >= 2 && (!Number.isSafeInteger(backup.lastReceiptId) || backup.lastReceiptId < 0 || !isRecord(backup.settings)))
      || (backup.schemaVersion === 3 && (!Object.prototype.hasOwnProperty.call(backup, 'adminPinRecord') || !validAdminPinRecord(backup.adminPinRecord)))) return false;
    const validTransactions = backup.transactions.every((item) => isRecord(item) && typeof item.id === 'string' && Array.isArray(item.items)
      && item.items.every(validLine) && Number.isFinite(item.gross) && Number.isFinite(item.discount) && Number.isFinite(item.net)
      && ['cash', 'transfer', 'debt'].includes(item.payment) && validTimestamp(item.createdAt)
      && (item.paidAmount === undefined || Number.isFinite(item.paidAmount)) && (item.balanceDue === undefined || Number.isFinite(item.balanceDue))
      && (item.netProfit === undefined || item.netProfit === null || Number.isFinite(item.netProfit)));
    const validInventory = backup.inventory.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.name === 'string' && Number.isFinite(item.price) && item.price > 0
      && (item.costPrice === undefined || item.costPrice === null || (Number.isFinite(item.costPrice) && item.costPrice >= 0))
      && (item.stockQuantity === null || item.stockQuantity === undefined || (Number.isSafeInteger(item.stockQuantity) && item.stockQuantity >= 0))
      && (item.lowStockAlert === null || item.lowStockAlert === undefined || (Number.isSafeInteger(item.lowStockAlert) && item.lowStockAlert >= 0)) && validDate(item.expiryDate));
    const validCredits = backup.credits.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.name === 'string' && Number.isFinite(item.amount) && item.amount >= 0 && Number.isFinite(item.paid) && item.paid >= 0 && item.paid <= item.amount && validTimestamp(item.createdAt));
    const validHistory = backup.history.every((item) => isRecord(item) && typeof item.id === 'string' && Array.isArray(item.items)
      && item.items.every(validLine) && Number.isFinite(item.gross) && Number.isFinite(item.discount) && Number.isFinite(item.net) && validTimestamp(item.timestamp));
    const validCart = backup.items.every(validLine);
    return validInventory && validTransactions && validCredits && validHistory && validCart;
  }
  function mergeById(current, imported) {
    return Array.from(new Map([...current, ...imported].map((entry) => [entry.id, entry])).values());
  }
  function mergeInventory(current, imported) {
    // Prefer stable product IDs, then normalized names to merge duplicate catalogue entries.
    const merged = [];
    const indexesById = new Map();
    const indexesByName = new Map();
    const upsert = (product) => {
      const nameKey = product.name.trim().toLocaleLowerCase();
      const index = indexesById.get(product.id) ?? indexesByName.get(nameKey);
      if (index === undefined) {
        const newIndex = merged.push({ ...product }) - 1;
        indexesById.set(product.id, newIndex);
        indexesByName.set(nameKey, newIndex);
        return;
      }
      const stableId = merged[index].id;
      merged[index] = { ...merged[index], ...product, id: stableId };
      indexesById.set(product.id, index);
      indexesByName.set(nameKey, index);
    };
    current.forEach(upsert);
    imported.forEach(upsert);
    return merged;
  }
  function importedReceiptCounter(backup) {
    let counter = Math.max(state.lastReceiptNumber, backup.schemaVersion >= 2 ? backup.lastReceiptId : Math.max(0, backup.nextInvoiceNumber - 1001));
    [...backup.transactions, ...backup.history].forEach((entry) => {
      counter = Math.max(counter, receiptNumberFromId(entry.id));
    });
    return counter;
  }
  async function importDataBackup(file) {
    if (!requireAdmin()) return;
    if (!file) return;
    let backup;
    try {
      backup = JSON.parse(await file.text());
      if (!validateBackup(backup)) throw new Error('Backup schema or required data is invalid.');
    } catch (error) {
      console.error('Backup file could not be parsed or validated.', error);
      toast('Ba a iya karanta ajiyar ba (Invalid or corrupted JSON backup). Tabbatar da tsarin HEFZ|TECH.', 'error');
      return;
    }
    const mode = ui.importMode.value;
    if (mode === 'replace' && !window.confirm('Wannan zai goge bayanan da ke yanzu ya maye gurbinsu. Ci gaba? (This will replace current data. Continue?)')) return;
    const lastReceiptNumber = importedReceiptCounter(backup);
    const imported = {
      inventory: mode === 'merge' ? mergeInventory(state.inventory, backup.inventory) : backup.inventory,
      transactions: mode === 'merge' ? mergeById(state.transactions, backup.transactions) : backup.transactions,
      credits: mode === 'merge' ? mergeById(state.credits, backup.credits) : backup.credits,
      history: mode === 'merge' ? mergeById(state.history, backup.history) : backup.history,
      items: mode === 'merge' ? state.items : backup.items,
      stats: mode === 'merge' ? state.stats : backup.stats,
      settings: mode === 'merge' ? state.settings : (backup.settings || state.settings),
      lastReceiptNumber,
      nextInvoiceNumber: lastReceiptNumber + 1
    };
    const savedState = { ...imported, products: imported.inventory, activeTab: 'pos' };
    const storageKeys = [STORAGE_KEY, HISTORY_KEY, RECEIPT_COUNTER_KEY, ADMIN_PIN_KEY];
    const oldValues = storageKeys.map((key) => localStorage.getItem(key));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(encodeFinancialMetrics(savedState)));
      localStorage.setItem(HISTORY_KEY, JSON.stringify(encodeFinancialMetrics(imported.history)));
      localStorage.setItem(RECEIPT_COUNTER_KEY, String(imported.lastReceiptNumber));
      if (backup.schemaVersion === 3 && backup.adminPinRecord) {
        localStorage.setItem(ADMIN_PIN_KEY, JSON.stringify(backup.adminPinRecord));
      } else if (mode === 'replace' && backup.schemaVersion === 3) {
        localStorage.removeItem(ADMIN_PIN_KEY);
      }
    } catch (error) {
      console.error('Backup restore could not be committed to local storage.', error);
      storageKeys.forEach((key, index) => {
        try {
          if (oldValues[index] === null) localStorage.removeItem(key);
          else localStorage.setItem(key, oldValues[index]);
        } catch (rollbackError) { console.error(`Could not restore ${key} after failed import.`, rollbackError); }
      });
      toast('Ba a iya dawo da bayanan ba saboda matsalar ajiyar browser.', 'error');
      return;
    }
    toast(mode === 'merge' ? 'An haɗa bayanan ajiyar cikin nasara.' : 'An maye gurbin bayanan da ajiyar cikin nasara.');
    window.setTimeout(() => window.location.reload(), 500);
  }
  async function exportReceipt() {
    if (!state.receipt.archived) { toast('Ajiye ciniki kafin fitar da rasiti.', 'error'); return; }
    if (!window.html2canvas) { toast('Hoton rasiti bai samu ba. Duba haɗin intanet sannan ka sake gwadawa.', 'error'); return; }
    ui.exportButton.disabled = true; ui.exportStatus.textContent = 'Ana shirya hoton rasiti…';
    try {
      document.body.classList.add('receipt-capture');
      const canvas = await window.html2canvas(ui.receiptContainer, { backgroundColor: '#ffffff', width: 400, height: null, scale: 2, windowWidth: 400, useCORS: true, logging: false });
      const blob = await new Promise((resolve, reject) => canvas.toBlob((image) => image ? resolve(image) : reject(new Error('Image encoding failed')), 'image/png'));
      const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `HEFZTECH-RECEIPT-${state.receipt.id.replace('#', '')}.png`; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      ui.exportStatus.textContent = 'An sauke rasiti. Za ka iya aika hoton ta WhatsApp.'; toast('An sauke rasiti a matsayin hoto.');
    } catch (error) { console.error('Receipt export failed.', error); ui.exportStatus.textContent = 'An samu matsala wajen fitar da hoton.'; toast('Ba a iya fitar da hoton rasiti ba.', 'error'); }
    finally { document.body.classList.remove('receipt-capture'); ui.exportButton.disabled = false; }
  }
  function receiptShareText() {
    const receipt = state.receipt;
    const lines = Array.isArray(receipt.items) ? receipt.items : [];
    const sums = receipt.totals || { net: 0 };
    return [
      state.settings.storeName,
      `Receipt: ${receipt.id}`,
      `Date: ${receipt.formattedDate || dateTimeLabel(receipt.date)}`,
      ...lines.map((item) => `${item.name} × ${item.qty} — ${money.format(item.qty * item.price - number(item.discount))}`),
      `Total: ${money.format(sums.net)}`,
      `Paid: ${money.format(receipt.paidAmount || 0)}`,
      `Balance: ${money.format(receipt.balanceDue || 0)}`
    ].join('\n');
  }
  function normalizeNigerianPhone(value) {
    let phone = String(value || '').replace(/\D/g, '');
    if (phone.startsWith('0')) phone = `234${phone.slice(1)}`;
    else if (!phone.startsWith('234')) phone = `234${phone}`;
    return phone;
  }
  function shareReceiptText() {
    const suppliedPhone = window.prompt('Enter customer phone number (Nigeria):', state.receipt.customer?.phone || '');
    if (suppliedPhone === null) return;
    const phone = normalizeNigerianPhone(suppliedPhone);
    if (!/^234\d{10}$/.test(phone)) { toast('Enter a valid Nigerian phone number.', 'error'); return; }
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(receiptShareText())}`, '_blank', 'noopener,noreferrer');
  }
  async function shareReceiptImage() {
    if (!state.receipt.archived) { toast('Ajiye ciniki kafin aika rasiti.', 'error'); return; }
    if (!window.html2canvas) { toast('Receipt image generation is unavailable in this browser.', 'error'); return; }
    try {
      document.body.classList.add('receipt-capture');
      const canvas = await window.html2canvas(ui.receiptContainer, { backgroundColor: '#ffffff', scale: 2, useCORS: true, logging: false });
      const blob = await new Promise((resolve, reject) => canvas.toBlob((image) => image ? resolve(image) : reject(new Error('Receipt PNG encoding failed.')), 'image/png'));
      const file = new File([blob], `HEFZTECH-RECEIPT-${state.receipt.id.replace('#', '')}.png`, { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Receipt' });
        ui.exportStatus.textContent = 'Receipt image shared.';
      } else {
        toast('Image sharing is not supported here. Choose text sharing or export the image.', 'error');
        shareReceiptText();
      }
    } catch (error) {
      if (error.name !== 'AbortError') {
        console.error('Receipt image sharing failed.', error);
        toast('Could not share the receipt image.', 'error');
      }
    } finally { document.body.classList.remove('receipt-capture'); }
  }
  let barcodeStream = null;
  let barcodeScanFrame = 0;
  async function startBarcodeCamera() {
    if (!('BarcodeDetector' in window)) {
      toast('Camera barcode detection is not supported by this browser. Use a USB/Bluetooth scanner in the barcode field.', 'error');
      return;
    }
    try {
      const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'] });
      barcodeStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      const video = byId('barcodeVideo');
      video.srcObject = barcodeStream;
      await video.play();
      byId('barcodeScanStatus').textContent = 'Point the camera at a barcode.';
      ui.cameraDialog.showModal();
      const scan = async () => {
        if (!barcodeStream || ui.cameraDialog.open === false) return;
        try {
          const codes = await detector.detect(video);
          if (codes.length && codes[0].rawValue) {
            byId('productBarcodeLookup').value = codes[0].rawValue;
            byId('productBarcodeLookup').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            stopBarcodeCamera();
            return;
          }
        } catch (error) {
          console.error('Barcode detection failed.', error);
          byId('barcodeScanStatus').textContent = 'Could not read this barcode. Try again or use the scanner field.';
          stopBarcodeCamera();
          return;
        }
        barcodeScanFrame = requestAnimationFrame(scan);
      };
      barcodeScanFrame = requestAnimationFrame(scan);
    } catch (error) {
      console.error('Barcode camera could not be started.', error);
      toast('Could not open the camera. Check camera permission or use a USB/Bluetooth scanner.', 'error');
      stopBarcodeCamera();
    }
  }
  function stopBarcodeCamera() {
    if (barcodeScanFrame) cancelAnimationFrame(barcodeScanFrame);
    barcodeScanFrame = 0;
    if (barcodeStream) barcodeStream.getTracks().forEach((track) => track.stop());
    barcodeStream = null;
    byId('barcodeVideo').srcObject = null;
    if (ui.cameraDialog.open) ui.cameraDialog.close();
  }
  function onTableAction(event) {
    const quantityButton = event.target.closest('.quantity-plus, .quantity-minus');
    if (quantityButton) {
      const item = state.items[Number(quantityButton.dataset.index)];
      if (!item) return;
      const change = quantityButton.classList.contains('quantity-plus') ? 1 : -1;
      const product = item.productId ? state.inventory.find((entry) => entry.id === item.productId) : null;
      const inCart = state.items.filter((entry) => entry.productId === item.productId).reduce((sum, entry) => sum + entry.qty, 0);
      if (change > 0 && product && product.stockQuantity !== null && product.stockQuantity !== undefined && inCart + 1 > Number(product.stockQuantity)) {
        toast(`Adadin ${product.name} a ma’aji bai isa ba.`, 'error'); return;
      }
      if (item.qty + change < 1) return;
      item.qty += change;
      renderCart(); persist(); return;
    }
    const remove = event.target.closest('.remove-line');
    if (remove) { state.items.splice(Number(remove.dataset.index), 1); renderCart(); persist(); return; }
    const removeProduct = event.target.closest('.delete-product');
    if (removeProduct) { if (!requireAdmin()) return; const product = state.inventory.find((entry) => entry.id === removeProduct.dataset.id); if (!product || !confirm(`A goge ${product.name} daga ma'aji?`)) return; state.inventory = state.inventory.filter((entry) => entry.id !== product.id); renderProducts(); persist(); return; }
    const adjustStock = event.target.closest('.adjust-stock');
    if (adjustStock) {
      if (!requireAdmin()) return;
      const product = state.inventory.find((entry) => entry.id === adjustStock.dataset.id);
      if (!product) return;
      const current = product.stockQuantity === null || product.stockQuantity === undefined ? '' : String(product.stockQuantity);
      const entered = window.prompt(`Sabon adadin ${product.name} a ma’aji:`, current);
      if (entered === null) return;
      const quantity = Number(entered);
      if (entered.trim() === '' || !Number.isSafeInteger(quantity) || quantity < 0) { toast('Shigar da cikakken adadi marar ƙasa da sifili.', 'error'); return; }
      product.stockQuantity = quantity;
      renderProducts(); persist(); toast('An sabunta adadin kaya a ma’aji.');
      return;
    }
    const adjustCost = event.target.closest('.adjust-cost');
    if (adjustCost) {
      if (!requireAdmin()) return;
      const product = state.inventory.find((entry) => entry.id === adjustCost.dataset.id);
      if (!product) return;
      const entered = window.prompt(`Sabon farashin sari na ${product.name}:`, Number.isFinite(product.costPrice) ? String(product.costPrice) : '');
      if (entered === null) return;
      const costPrice = Number(entered);
      if (entered.trim() === '' || !Number.isFinite(costPrice) || costPrice < 0) { toast('Shigar da farashin sari mai inganci.', 'error'); return; }
      product.costPrice = costPrice;
      renderProducts(); persist(); toast('An sabunta farashin sari.');
      return;
    }
    const paid = event.target.closest('.mark-paid');
    if (paid) {
      if (!requireAdmin()) return;
      const credit = state.credits.find((entry) => entry.id === paid.dataset.id);
      if (!credit) return;
      const balance = Math.max(0, credit.amount - credit.paid);
      const entered = window.prompt(`Ragowar bashi: ${money.format(balance)}. Nawa aka karɓa yanzu?`, balance.toFixed(2));
      if (entered === null) return;
      const collected = Number(entered);
      if (!Number.isFinite(collected) || collected <= 0 || collected > balance) { toast('Shigar da adadin da ya dace da ragowar bashin.', 'error'); return; }
      credit.paid = Math.min(credit.amount, credit.paid + collected);
      state.stats.cashRevenue += collected;
      if (state.stats.dayKey !== localDayKey()) state.stats = { cashRevenue: collected, bankRevenue: 0, receipts: 0, dayKey: localDayKey() };
      renderCredits(); renderStats(); persist(); queueDriveBackup(); toast(credit.paid >= credit.amount ? 'An biya bashin gaba ɗaya.' : 'An rubuta biyan wani ɓangare na bashi.');
    }
  }

  ui.itemForm.addEventListener('submit', addItem);
  ui.productForm.addEventListener('submit', addProduct);
  ui.checkoutForm.addEventListener('submit', (event) => { event.preventDefault(); void checkout(); });
  ui.exportButton.addEventListener('click', exportReceipt);
  ui.printButton.addEventListener('click', () => window.print());
  voidButton.addEventListener('click', voidCurrentReceipt);
  ui.closeReceiptDialog.addEventListener('click', () => ui.receiptDialog.close());
  ui.receiptDialog.addEventListener('click', (event) => { if (event.target === ui.receiptDialog) ui.receiptDialog.close(); });
  ui.openCartReceipt.addEventListener('click', () => openReceiptDialog(false));
  ui.paymentRadios.forEach((radio) => radio.addEventListener('change', syncPaymentFields));
  [ui.debtorName, ui.debtorPhone, ui.cashDeposit].forEach((input) => input.addEventListener('input', renderReceipt));
  ui.exportBackup.addEventListener('click', exportDataBackup);
  byId('driveClientId').value = localStorage.getItem('hefz_drive_client_id') || '';
  byId('connectDriveBackup').addEventListener('click', connectGoogleDrive);
  byId('backupBannerExport').addEventListener('click', () => exportDataBackup());
  window.addEventListener('online', () => { if (driveAccessToken) queueDriveBackup(); });
  ui.backupReminder.addEventListener('cancel', (event) => event.preventDefault());
  ui.backupReminderExport.addEventListener('click', () => {
    const exported = exportDataBackup();
    if (exported || !isAdmin()) ui.backupReminder.close();
  });
  ui.chooseBackup.addEventListener('click', () => { if (requireAdmin()) ui.backupFile.click(); });
  ui.backupFile.addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    importDataBackup(file);
  });
  ui.activateLicenseButton.addEventListener('click', showActivationLock);
  ui.activationDialog.addEventListener('cancel', (event) => event.preventDefault());
  ui.activationForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const activationKey = ui.activationKeyInput.value.trim().toUpperCase();
    let expectedKey;
    try { expectedKey = await createActivationKey(installMetadata.deviceId); }
    catch (error) {
      console.error('Activation key could not be verified.', error);
      ui.activationMessage.textContent = 'Secure SHA-256 verification is unavailable in this browser.';
      ui.activationMessage.hidden = false;
      return;
    }
    if (activationKey !== expectedKey) {
      ui.activationMessage.textContent = 'Lambar kunnawa ba daidai ba ce. (Invalid activation key.)';
      ui.activationMessage.hidden = false;
      ui.activationKeyInput.focus();
      return;
    }
    try { localStorage.setItem(LICENSE_KEY, 'true'); }
    catch (error) {
      console.error('License activation could not be saved.', error);
      ui.activationMessage.textContent = 'Ba a iya ajiye lasisi a wannan na’ura ba. (Could not save activation.)';
      ui.activationMessage.hidden = false;
      return;
    }
    ui.activationKeyInput.value = '';
    ui.activationMessage.hidden = true;
    ui.activationDialog.close();
    renderLicenseState();
    toast('Manhaja ta kunnu har abada! Na gode da kasuwanci da HEFZ|TECH.');
  });
  ui.roleSwitch.addEventListener('click', () => {
    hideInstallModal();
    resetAdminPinPrompt();
    ui.roleModal.hidden = false;
    ui.adminPinInput.focus();
  });
  ui.openAdminSettings.addEventListener('click', () => {
    if (!requireAdmin()) return;
    ui.adminSettings.hidden = false;
    ui.adminSettings.showModal();
    ui.closeAdminSettings.focus();
  });
  ui.closeAdminSettings.addEventListener('click', () => ui.adminSettings.close());
  ui.adminSettings.addEventListener('click', (event) => {
    if (event.target === ui.adminSettings) ui.adminSettings.close();
  });
  ui.roleModal.querySelector('[data-role="sales"]').addEventListener('click', () => {
    resetAdminPinPrompt();
    state.role = 'sales';
    ui.roleModal.hidden = true;
    renderAll();
    toast('An shiga a matsayin Sales Boy.');
  });
  ui.adminLoginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const pin = ui.adminPinInput.value.trim();
    if (!/^\d{4}$/.test(pin)) { showAdminPinFeedback('PIN na Admin ya ƙunshi lambobi huɗu.', 'error'); return; }
    let pinVerified = false;
    try {
      if (!await verifyAdminPin(pin)) {
        failedAdminPinAttempts = Math.min(3, failedAdminPinAttempts + 1);
        const remainingAttempts = 3 - failedAdminPinAttempts;
        ui.forgotAdminPin.hidden = false;
        showAdminPinFeedback(remainingAttempts
          ? `❌ PIN ba daidai ba ne. Saura gwaji ${remainingAttempts}.`
          : '❌ PIN ba daidai ba ne. Yi amfani da Na manta PIN? domin ci gaba.');
        ui.adminPinInput.select();
        return;
      }
      pinVerified = true;
      failedAdminPinAttempts = 0;
      ui.forgotAdminPin.hidden = true;
      ui.adminLoginFeedback.hidden = true;
      ui.adminPinInput.value = '';
      if (!hasValidAdminRecoveryRecord()) {
        pendingAdminRecoveryCode = generateAdminRecoveryCode();
        pendingAdminRecoveryRecord = await createAdminPinRecord(pendingAdminRecoveryCode);
        ui.adminLoginForm.hidden = true;
        ui.adminRecoveryCode.textContent = pendingAdminRecoveryCode;
        recoveryCodeCopied = false;
        ui.saveAdminRecoveryCode.disabled = true;
        ui.adminRecoverySetupFeedback.hidden = true;
        ui.adminRecoverySetup.hidden = false;
        ui.copyAdminRecoveryCode.focus();
        return;
      }
      completeAdminLogin();
    } catch (error) {
      console.error('Admin PIN verification failed.', error);
      showAdminPinFeedback(pinVerified
        ? 'Ba a iya ƙirƙirar Recovery Code ba. Duba ma’ajin browser sannan a sake gwadawa.'
        : 'Ba a iya tantance PIN ba. Duba ma’ajin browser sannan a sake gwadawa.', 'error');
    }
  });
  ui.forgotAdminPin.addEventListener('click', () => {
    isRecoveryView = true;
    ui.adminLoginForm.hidden = true;
    ui.forgotAdminPin.hidden = true;
    ui.adminRecoveryForm.hidden = false;
    ui.adminRecoveryFeedback.hidden = true;
    const securityQuestion = localStorage.getItem(ADMIN_SECURITY_QUESTION_KEY);
    ui.adminRecoverySecurityQuestion.textContent = securityQuestion || 'Ba a saita Tambayar Tsaro ba a wannan na’ura.';
    if (!hasValidAdminRecoveryRecord()) {
      showAdminRecoveryFeedback('Ba a saita Recovery Code ba tukuna. Shiga da PIN ɗinka sau ɗaya domin ƙirƙirar lambar dawo da asusu.');
    }
    ui.adminRecoveryCodeInput.focus();
  });
  ui.cancelAdminRecovery.addEventListener('click', () => {
    if (!isRecoveryView) {
      ui.roleModal.hidden = true;
      resetAdminPinPrompt();
      return;
    }
    resetAdminPinPrompt();
    ui.adminPinInput.focus();
  });
  ui.adminRecoveryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const recoveryCode = ui.adminRecoveryCodeInput.value.trim().toUpperCase();
    const securityAnswer = ui.adminRecoverySecurityAnswer.value.trim();
    const newPin = ui.adminRecoveryNewPin.value.trim();
    const confirmPin = ui.adminRecoveryConfirmPin.value.trim();
    if (!/^\d{4}$/.test(newPin)) { showAdminRecoveryFeedback('⚠️ Sabon PIN dole ya zama lambobi 4 ne kawai.'); return; }
    if (newPin !== confirmPin) { showAdminRecoveryFeedback('⚠️ Sabon PIN da tabbatarwa ba su yi daidai ba.'); return; }
    try {
      const credentialVerified = securityAnswer
        ? await verifyAdminSecurityAnswer(securityAnswer)
        : await verifyAdminRecoveryCode(recoveryCode);
      if (!credentialVerified) {
        showAdminRecoveryFeedback(securityAnswer
          ? '❌ Amsar Tambayar Tsaro ba daidai ba ce.'
          : '❌ Recovery Code ba daidai ba ne. Tuntuɓi HEFZ|TECH.');
        return;
      }
      localStorage.setItem(ADMIN_PIN_KEY, await createAdminPinRecord(newPin));
      completeAdminLogin('✅ An saita sabon PIN cikin nasara kuma an buɗe Admin!');
    } catch (error) {
      console.error('Admin PIN recovery failed.', error);
      showAdminRecoveryFeedback('Ba a iya sabunta PIN ba. Duba ajiyar browser sannan a sake gwadawa.');
    }
  });
  ui.copyAdminRecoveryCode.addEventListener('click', async () => {
    if (!pendingAdminRecoveryCode) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable in this browser.');
      await navigator.clipboard.writeText(pendingAdminRecoveryCode);
      recoveryCodeCopied = true;
      ui.saveAdminRecoveryCode.disabled = false;
      ui.adminRecoverySetupFeedback.textContent = 'An kwafi Recovery Code. Yanzu za ka iya ci gaba.';
      ui.adminRecoverySetupFeedback.dataset.kind = 'success';
      ui.adminRecoverySetupFeedback.hidden = false;
    } catch (error) {
      console.error('Admin recovery code could not be copied.', error);
      ui.adminRecoverySetupFeedback.textContent = 'Ba a iya kwafi lambar ba. Kunna izinin Clipboard sannan a sake gwadawa.';
      ui.adminRecoverySetupFeedback.dataset.kind = 'error';
      ui.adminRecoverySetupFeedback.hidden = false;
    }
  });
  ui.saveAdminRecoveryCode.addEventListener('click', async () => {
    if (!pendingAdminRecoveryCode || !pendingAdminRecoveryRecord) {
      ui.adminRecoverySetupFeedback.textContent = 'Ba a iya ƙirƙirar Recovery Code ba. Sake shiga da PIN ɗinka.';
      ui.adminRecoverySetupFeedback.dataset.kind = 'error';
      ui.adminRecoverySetupFeedback.hidden = false;
      return;
    }
    if (!recoveryCodeCopied) {
      ui.adminRecoverySetupFeedback.textContent = 'Da farko ka kwafi Recovery Code ɗin zuwa Clipboard.';
      ui.adminRecoverySetupFeedback.dataset.kind = 'error';
      ui.adminRecoverySetupFeedback.hidden = false;
      return;
    }
    const question = ui.adminSecurityQuestion.value;
    const answer = ui.adminSecurityAnswer.value.trim();
    if (Boolean(question) !== Boolean(answer)) {
      ui.adminRecoverySetupFeedback.textContent = 'Zaɓi tambayar tsaro tare da amsarta, ko ka bar su duka babu komai.';
      ui.adminRecoverySetupFeedback.dataset.kind = 'error';
      ui.adminRecoverySetupFeedback.hidden = false;
      return;
    }
    try {
      if (question && answer) {
        const answerRecord = await createAdminPinRecord(answer.toLowerCase());
        localStorage.setItem(ADMIN_SECURITY_QUESTION_HASH_KEY, answerRecord);
        localStorage.setItem(ADMIN_SECURITY_QUESTION_KEY, question);
      }
      localStorage.setItem(ADMIN_RECOVERY_KEY, pendingAdminRecoveryRecord);
      completeAdminLogin();
    } catch (error) {
      console.error('Admin recovery code could not be saved.', error);
      ui.adminRecoverySetupFeedback.textContent = 'Ba a iya ajiye Recovery Code ba. Duba ajiyar browser sannan ka sake gwadawa.';
      ui.adminRecoverySetupFeedback.dataset.kind = 'error';
      ui.adminRecoverySetupFeedback.hidden = false;
    }
  });
  ui.appMode.addEventListener('change', syncAppModeControls);
  ui.enableVat.addEventListener('change', syncAppModeControls);
  ui.appModeConfigForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!requireAdmin()) return;
    const rawVatPercentage = ui.vatPercentage.value.trim();
    const vatPercentage = rawVatPercentage === '' ? appConfig.vatPercentage : Number(rawVatPercentage);
    if (ui.enableVat.checked && (!Number.isFinite(vatPercentage) || vatPercentage < 0 || vatPercentage > 100)) {
      showAppModeConfigFeedback('Adadin Haraji (VAT %) ya zama tsakanin 0 da 100.', 'error');
      ui.vatPercentage.focus();
      return;
    }
    const nextConfig = normalizeAppConfig({
      appMode: ui.appMode.value,
      enableDebt: ui.enableDebt.checked,
      enableExpiry: ui.enableExpiry.checked,
      enableLowStock: ui.enableLowStock.checked,
      enableVat: ui.enableVat.checked,
      vatPercentage
    });
    if (!saveAppModeConfig(nextConfig)) return;
    renderAppModeConfig();
    applyAppConfig();
    renderProducts();
    renderCredits();
    renderStats();
    showAppModeConfigFeedback('An ajiye saitunan yanayin kasuwanci cikin nasara.', 'success');
    toast('An ajiye saitunan yanayin kasuwanci.');
  });
  ui.storeSettingsForm.addEventListener('submit', (event) => {
    event.preventDefault(); if (!requireAdmin()) return;
    const storeName = ui.settingStoreName.value.trim();
    const address = ui.settingStoreAddress.value.trim();
    const phone = ui.settingStorePhone.value.trim();
    const paperWidth = ui.settingPaperWidth.value;
    if (!storeName || !address) { toast('Shigar da sunan shago da adireshi.', 'error'); return; }
    if (!Object.prototype.hasOwnProperty.call(RECEIPT_PAPER_WIDTHS, paperWidth)) { toast('Zaɓi girman takardar rasiti mai inganci.', 'error'); return; }
    state.settings = { storeName, address, phone, paperWidth };
    renderStoreProfile();
    if (persist()) toast('An ajiye bayanan shago; za su bayyana a rasiti.');
  });
  ui.adminPinForm.addEventListener('submit', async (event) => {
    event.preventDefault(); if (!requireAdmin()) return;
    const currentPin = ui.currentAdminPin.value.trim();
    const newPin = ui.newAdminPin.value.trim();
    const confirmPin = ui.confirmAdminPin.value.trim();
    const showPinFeedback = (message, kind) => {
      ui.pinFeedback.textContent = message;
      ui.pinFeedback.dataset.kind = kind;
      ui.pinFeedback.hidden = false;
    };
    if (!/^\d{4}$/.test(newPin)) { showPinFeedback('⚠️ Sabon PIN dole ya zama lambobi 4 ne kawai.', 'error'); return; }
    if (newPin !== confirmPin) { showPinFeedback('⚠️ Sabon PIN da tabbatarwa ba su yi daidai ba.', 'error'); return; }
    try {
      if (!/^\d{4}$/.test(currentPin) || !await verifyAdminPin(currentPin)) {
        showPinFeedback('❌ Tsohon PIN ba daidai ba ne.', 'error');
        return;
      }
      const newPinRecord = await createAdminPinRecord(newPin);
      localStorage.setItem(ADMIN_PIN_KEY, newPinRecord);
      ui.adminPinForm.reset();
      showPinFeedback('✅ An sauya PIN cikin nasara! Sabon PIN ɗinka ya fara aiki.', 'success');
    } catch (error) {
      console.error('Admin PIN update failed.', error);
      showPinFeedback('Ba a iya sabunta PIN ba. Duba ajiyar browser sannan a sake gwadawa.', 'error');
    }
  });
  byId('firstAdminPinForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const pin = byId('firstAdminPin').value.trim();
    const confirmPin = byId('confirmFirstAdminPin').value.trim();
    const feedback = byId('firstAdminSetupFeedback');
    if (!/^\d{4}$/.test(pin) || pin !== confirmPin) {
      feedback.textContent = 'Enter and confirm the same 4-digit PIN.';
      feedback.hidden = false;
      return;
    }
    try {
      const recoveryCode = generateAdminRecoveryCode();
      const [pinRecord, recoveryRecord] = await Promise.all([createAdminPinRecord(pin), createAdminPinRecord(recoveryCode)]);
      firstRunPinRecord = pinRecord;
      firstRunRecoveryRecord = recoveryRecord;
      byId('firstAdminRecoveryCode').textContent = recoveryCode;
      byId('firstAdminPinForm').hidden = true;
      byId('firstAdminRecovery').hidden = false;
      feedback.hidden = true;
    } catch (error) {
      console.error('First-run admin security setup failed.', error);
      feedback.textContent = 'Could not save your PIN or recovery code. Check browser storage and retry.';
      feedback.hidden = false;
    }
  });
  byId('confirmFirstAdminRecovery').addEventListener('click', () => {
    if (!firstRunPinRecord || !firstRunRecoveryRecord) return;
    try {
      localStorage.setItem(ADMIN_PIN_KEY, firstRunPinRecord);
      localStorage.setItem(ADMIN_RECOVERY_KEY, firstRunRecoveryRecord);
    } catch (error) {
      console.error('First-run PIN and recovery records could not be saved.', error);
      try {
        localStorage.removeItem(ADMIN_PIN_KEY);
        localStorage.removeItem(ADMIN_RECOVERY_KEY);
      } catch (rollbackError) {
        console.error('Incomplete first-run security records could not be rolled back.', rollbackError);
      }
      byId('firstAdminSetupFeedback').textContent = 'Could not save your security setup. Check browser storage and retry.';
      byId('firstAdminSetupFeedback').hidden = false;
      return;
    }
    firstRunPinRecord = null;
    firstRunRecoveryRecord = null;
    byId('firstAdminRecoveryCode').textContent = '';
    adminSetupDialog.close();
    state.role = 'admin';
    renderAll();
    toast('Admin PIN created. Keep your recovery code in a safe place.');
  });
  adminSetupDialog.addEventListener('cancel', (event) => event.preventDefault());
  languageButton.addEventListener('click', () => {
    const language = localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'ha' : 'en';
    localStorage.setItem(LANGUAGE_KEY, language);
    languageButton.textContent = language === 'en' ? 'EN | HA' : 'HA | EN';
    document.documentElement.lang = language;
    document.body.dataset.language = language;
    renderAll();
    renderLicenseState();
  });
  byId('productBarcodeLookup').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const code = event.currentTarget.value.trim().toLowerCase();
    const product = state.inventory.find((entry) => entry.barcode && entry.barcode.toLowerCase() === code);
    event.currentTarget.value = '';
    if (!product) { toast('No product found for this barcode.', 'error'); return; }
    ui.search.value = product.name;
    ui.price.value = String(product.price);
    ui.qty.value = '1';
    ui.discount.value = '0';
    barcodeScanPending = true;
    ui.itemForm.requestSubmit();
  });
  byId('openBarcodeCamera').addEventListener('click', startBarcodeCamera);
  byId('closeBarcodeCamera').addEventListener('click', stopBarcodeCamera);
  cameraDialog.addEventListener('cancel', (event) => { event.preventDefault(); stopBarcodeCamera(); });
  cameraDialog.addEventListener('close', stopBarcodeCamera);
  byId('btnShareWhatsApp').addEventListener('click', shareReceiptImage);
  byId('btnWhatsAppText').addEventListener('click', shareReceiptText);
  byId('statTotalSalesCard').addEventListener('click', () => { if (!requireAdmin()) return; renderHistory(); ui.historyModal.hidden = false; });
  byId('statBankCard').addEventListener('click', () => { if (!requireAdmin()) return; renderHistory(); ui.historyModal.hidden = false; });
  ui.search.addEventListener('input', () => {
    if (!isAdmin()) {
      const product = state.inventory.find((entry) => entry.name.toLocaleLowerCase() === ui.search.value.trim().toLocaleLowerCase());
      if (product) ui.price.value = String(product.price);
    }
  });
  [ui.invoiceItems, ui.inventoryRows, ui.creditRows].forEach((table) => table.addEventListener('click', onTableAction));
  ui.clearCart.addEventListener('click', async () => {
    if (!state.items.length) return;
    const confirmed = await confirmHighImpact(
      translate('Goge kayan rasiti?', 'Clear this cart?'),
      'Ka tabbata kana son goge dukkan kayan da ke cikin rasitin nan? / Are you sure you want to clear all items in this cart?',
      translate('Goge kayan / Clear items', 'Clear items / Confirm')
    );
    if (!confirmed) return;
    state.items = [];
    state.viewingArchive = false;
    renderCart();
    persist();
  });
  trainingButton.addEventListener('click', toggleTrainingMode);
  ui.historyButton.addEventListener('click', () => { renderHistory(); ui.historyModal.hidden = false; });
  salesArchiveButton.addEventListener('click', () => { renderHistory(); ui.historyModal.hidden = false; });
  ui.statReceiptsCard?.addEventListener('click', () => { if (!requireAdmin()) return; renderHistory(); ui.historyModal.hidden = false; });
  ui.statCashCard?.addEventListener('click', () => {
    if (!requireAdmin()) return;
    renderHistory();
    ui.historyModal.hidden = false;
  });
  ui.statDebtCard?.addEventListener('click', () => {
    if (!requireAdmin()) return;
    switchTab('credit');
    if (isMobileSidebar()) closeSidebarDrawer(false);
  });
  ui.statProfitCard?.addEventListener('click', () => {
    if (state.role !== 'admin') return;
    openProfitBreakdown();
  });
  ui.closeProfitDialog?.addEventListener('click', () => ui.profitDialog.close());
  ui.profitDialog?.addEventListener('click', (event) => { if (event.target === ui.profitDialog) ui.profitDialog.close(); });
  ui.historyList.addEventListener('click', (event) => { const button = event.target.closest('[data-history-id]'); if (button) showArchivedReceipt(state.history.find((entry) => entry.id === button.dataset.historyId)); });
  document.querySelectorAll('.tab-button[data-tab]').forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
    button.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const tabs = Array.from(document.querySelectorAll('.tab-button[data-tab]')).filter((tab) => !tab.hidden);
      const nextIndex = (tabs.indexOf(button) + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[nextIndex].focus();
      switchTab(tabs[nextIndex].dataset.tab);
    });
  });
  const isMobileSidebar = () => window.matchMedia('(max-width: 767px)').matches;
  function syncSidebarToggle() {
    const mobile = isMobileSidebar();
    const expanded = mobile ? ui.appShell.classList.contains('sidebar-drawer-open') : !ui.appShell.classList.contains('sidebar-collapsed');
    document.body.classList.toggle('sidebar-drawer-open', mobile && expanded);
    ui.sidebarToggle.setAttribute('aria-expanded', String(expanded));
    ui.sidebarToggle.setAttribute('aria-label', mobile ? (expanded ? 'Rufe menu' : 'Buɗe menu') : (expanded ? 'Rufe sidebar' : 'Buɗe sidebar'));
    ui.sidebarToggle.title = mobile ? (expanded ? 'Rufe menu' : 'Buɗe menu') : (expanded ? 'Rufe sidebar' : 'Buɗe sidebar');
    ui.sidebarBackdrop.hidden = !mobile || !expanded;
  }
  function closeSidebarDrawer(restoreFocus = true) {
    if (!ui.appShell.classList.contains('sidebar-drawer-open')) return;
    ui.appShell.classList.remove('sidebar-drawer-open');
    syncSidebarToggle();
    if (restoreFocus) ui.sidebarToggle.focus();
  }
  ui.sidebarToggle.addEventListener('click', () => {
    if (isMobileSidebar()) {
      ui.appShell.classList.toggle('sidebar-drawer-open');
      syncSidebarToggle();
      if (ui.appShell.classList.contains('sidebar-drawer-open')) {
        ui.appShell.querySelector('.sidebar-nav-button:not([hidden])')?.focus();
      }
      return;
    }
    ui.appShell.classList.toggle('sidebar-collapsed');
    syncSidebarToggle();
  });
  ui.sidebarBackdrop.addEventListener('click', () => closeSidebarDrawer());
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && ui.appShell.classList.contains('sidebar-drawer-open')) closeSidebarDrawer();
  });
  window.addEventListener('resize', () => {
    if (isMobileSidebar()) ui.appShell.classList.remove('sidebar-collapsed');
    else ui.appShell.classList.remove('sidebar-drawer-open');
    syncSidebarToggle();
  }, { passive: true });
  syncSidebarToggle();
  document.querySelectorAll('.sidebar-nav-button[data-view]').forEach((button) => button.addEventListener('click', () => {
    switchTab(button.dataset.view);
    if (isMobileSidebar()) closeSidebarDrawer(false);
  }));
  document.querySelectorAll('[data-close-dialog]').forEach((button) => button.addEventListener('click', () => {
    const dialog = button.closest('[role="dialog"]');
    dialog.hidden = true;
    if (dialog === ui.roleModal) resetAdminPinPrompt();
  }));
  [ui.historyModal, ui.roleModal, ui.installModal].forEach((dialog) => dialog.addEventListener('click', (event) => {
    if (event.target === dialog && (dialog === ui.historyModal || dialog === ui.roleModal)) {
      dialog.hidden = true;
      if (dialog === ui.roleModal) resetAdminPinPrompt();
    }
  }));
  let deferredInstallPrompt = null;
  const hideInstallModal = () => { ui.installModal.classList.add('hidden'); ui.installModal.setAttribute('aria-hidden', 'true'); };
  const showInstallModal = () => { ui.installModal.classList.remove('hidden'); ui.installModal.removeAttribute('aria-hidden'); };
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (localStorage.getItem(ADMIN_PIN_KEY)) showInstallModal();
  });
  window.addEventListener('appinstalled', () => { deferredInstallPrompt = null; hideInstallModal(); toast('An shigar da HEFZ|TECH Wholesale & Retail POS a na’urarka.'); });
  ui.installButton.addEventListener('click', async () => {
    if (!deferredInstallPrompt) { toast('Domin shigarwa, yi amfani da Install app / Add to Home Screen daga menu na browser.'); return; }
    const promptEvent = deferredInstallPrompt; deferredInstallPrompt = null; await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') { document.querySelectorAll('[role="dialog"]').forEach((modal) => { modal.hidden = true; modal.classList.add('hidden'); }); }
    else { toast('Za ka iya shigar da manhajar daga menu na browser daga baya.'); }
  });
  ui.installLater.addEventListener('click', hideInstallModal);
  if (!window.matchMedia('(display-mode: standalone)').matches && !window.navigator.standalone && localStorage.getItem(ADMIN_PIN_KEY)) showInstallModal();

  // Keep the original vanilla 3D field self-contained and independent from POS state.
  const context = ui.canvas.getContext('2d', { alpha: true });
  let canvasWidth = 0, canvasHeight = 0, pixelRatio = 1, particles = [], rotationX = 0, rotationY = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  class Particle3D {
    constructor() { this.theta = Math.random() * Math.PI * 2; this.phi = Math.acos(Math.random() * 2 - 1); this.radius = 150 + Math.random() * Math.max(150, Math.min(innerWidth, innerHeight) * .45); this.size = .55 + Math.random() * 1.8; this.phase = Math.random() * Math.PI * 2; }
    project(time) {
      const radius = this.radius + Math.sin(time * .00035 + this.phase) * 16;
      const x = radius * Math.sin(this.phi) * Math.cos(this.theta + time * .00008), y = radius * Math.sin(this.phi) * Math.sin(this.theta + time * .00008), z = radius * Math.cos(this.phi);
      const cosX = Math.cos(rotationX), sinX = Math.sin(rotationX), y1 = y * cosX - z * sinX, z1 = z * cosX + y * sinX;
      const cosY = Math.cos(rotationY), sinY = Math.sin(rotationY), x2 = x * cosY + z1 * sinY, z2 = z1 * cosY - x * sinY;
      const focalLength = Math.max(360, canvasWidth * .48), perspective = focalLength / (focalLength + z2 + 300);
      let screenX = canvasWidth / 2 + x2 * perspective, screenY = canvasHeight / 2 + y1 * perspective;
      const dx = screenX - particleModel.pointer.x, dy = screenY - particleModel.pointer.y, distance = Math.hypot(dx, dy);
      if (distance < 155 && distance > 0) { const push = ((155 - distance) / 155) ** 2 * 28, angle = Math.atan2(dy, dx); screenX += Math.cos(angle) * push; screenY += Math.sin(angle) * push; }
      this.screen = { x: screenX, y: screenY, size: Math.max(.35, this.size * perspective * 2.3), alpha: Math.max(.035, Math.min(.58, (.8 - z2 / 1050) * perspective * 1.35)) };
    }
    draw() {
      const point = this.screen;
      if (!point || point.x < -8 || point.x > canvasWidth + 8 || point.y < -8 || point.y > canvasHeight + 8) return;
      const [red, green, blue] = particleModel.aura.color;
      context.beginPath(); context.arc(point.x, point.y, point.size, 0, Math.PI * 2);
      context.fillStyle = `rgba(${red},${green},${blue},${point.alpha})`; context.shadowColor = context.fillStyle; context.shadowBlur = point.size * 7; context.fill(); context.shadowBlur = 0;
    }
  }
  function resizeCanvas() {
    pixelRatio = Math.min(2, devicePixelRatio || 1); canvasWidth = innerWidth; canvasHeight = innerHeight;
    ui.canvas.width = Math.floor(canvasWidth * pixelRatio); ui.canvas.height = Math.floor(canvasHeight * pixelRatio);
    ui.canvas.style.width = `${canvasWidth}px`; ui.canvas.style.height = `${canvasHeight}px`; context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }
  function triggerEntryShockwave(x = innerWidth * .65, y = innerHeight * .42) {
    for (let index = 0; index < 72; index += 1) { const angle = Math.random() * Math.PI * 2, force = 1.5 + Math.random() * 5.5; particles.push({ x, y, vx: Math.cos(angle) * force, vy: Math.sin(angle) * force, life: 1, size: 1 + Math.random() * 3, burst: true }); }
  }
  function animateCanvas(time = 0) {
    context.clearRect(0, 0, canvasWidth, canvasHeight); rotationX += .00055 * particleModel.aura.speed; rotationY += .00072 * particleModel.aura.speed;
    particles.forEach((particle) => {
      if (particle.burst) { particle.x += particle.vx; particle.y += particle.vy; particle.vx *= .975; particle.vy *= .975; particle.life -= .018; context.beginPath(); context.arc(particle.x, particle.y, Math.max(0, particle.size * particle.life), 0, Math.PI * 2); context.fillStyle = `rgba(255,222,155,${Math.max(0, particle.life)})`; context.shadowColor = '#ffcd79'; context.shadowBlur = 12; context.fill(); context.shadowBlur = 0; }
      else { particle.project(time); particle.draw(); }
    });
    particles = particles.filter((particle) => !particle.burst || particle.life > 0);
    if (!reducedMotion) requestAnimationFrame(animateCanvas);
  }
  window.addEventListener('mousemove', (event) => { particleModel.pointer.x = event.clientX; particleModel.pointer.y = event.clientY; }, { passive: true });
  window.addEventListener('mouseleave', () => { particleModel.pointer.x = -1000; particleModel.pointer.y = -1000; });
  window.addEventListener('resize', resizeCanvas, { passive: true });
  window.addEventListener('storage', (event) => {
    if (event.key === LICENSE_KEY) { renderLicenseState(); return; }
    if (event.key === STORAGE_KEY || event.key === HISTORY_KEY || event.key === INVOICE_COUNTER_KEY || event.key === RECEIPT_COUNTER_KEY) { load(); renderAll(); renderLicenseState(); }
  });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('Service worker registration failed.', error));
  load();
  renderAppModeConfig();
  applyAppConfig();
  const latestTransaction = state.transactions[state.transactions.length - 1];
  if (latestTransaction) {
    const latestCredit = state.credits.find((credit) => credit.receiptId === `#${latestTransaction.id}`);
    const paidAmount = latestCredit?.paid ?? latestTransaction.paidAmount ?? (latestTransaction.payment === 'debt' ? 0 : latestTransaction.net);
    state.receipt = { id: `#${latestTransaction.id}`, date: latestTransaction.createdAt, formattedDate: latestTransaction.formattedDate || receiptTimestamp(new Date(latestTransaction.createdAt)), payment: latestTransaction.payment, customer: latestTransaction.customer, items: latestTransaction.items, totals: { gross: latestTransaction.gross, discount: latestTransaction.discount, net: latestTransaction.net }, paidAmount, balanceDue: latestCredit ? Math.max(0, latestCredit.amount - latestCredit.paid) : (latestTransaction.balanceDue ?? 0), archived: true };
  }
  else state.receipt.id = '#AR-000000';
  ui.receiptId.textContent = state.receipt.id; ui.receiptDate.textContent = dateTimeLabel(state.receipt.date); ui.receiptSeal.textContent = `SEALED ${state.receipt.id.replace('#', '')}`;
  renderAll(); renderLicenseState(); syncPaymentFields(); resizeCanvas(); particles = Array.from({ length: MAX_PARTICLES }, () => new Particle3D()); animateCanvas();
  renderBackupReminderBanner();
  try {
    if (!localStorage.getItem(ADMIN_PIN_KEY)) {
      hideInstallModal();
      adminSetupDialog.showModal();
    }
  } catch (error) {
    console.error('First-run PIN status could not be checked.', error);
    toast('Could not check the Admin PIN setup status.', 'error');
  }
  persist();
})();
