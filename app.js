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
  const MAX_TRIAL_RECEIPTS = 10;
  const VALID_ACTIVATION_KEYS = new Set(['HEFZ-2026-PRO', 'HEFZ-KANO-001', 'HEFZ-VIP-8899', 'HEFZ-TRADE-5050']);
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
  byId('adminRecoveryCode').insertAdjacentHTML('afterend', '<button id="copyAdminRecoveryCode" class="button button-outline" type="button">📋 Kwafi Lambar Sirri (Copy Code)</button>');
  byId('adminRecoverySetupFeedback').insertAdjacentHTML('beforebegin', '<label class="field" for="adminSecurityQuestion">Tambayar Tsaro (Security Question)<select id="adminSecurityQuestion" class="input"><option value="">Zaɓi tambaya (na zaɓi)</option><option value="Wane gari aka haife ka?">Wane gari aka haife ka?</option><option value="Menene sunan dabbar da ka fi so?">Menene sunan dabbar da ka fi so?</option><option value="Mene ne sunan makarantarku ta fari?">Mene ne sunan makarantarku ta fari?</option></select></label><label class="field" for="adminSecurityAnswer">Amsar Tambayar Tsaro<input id="adminSecurityAnswer" class="input" type="text" autocomplete="off"></label>');
  byId('adminRecoveryCodeInput').closest('label').insertAdjacentHTML('afterend', '<p id="adminRecoverySecurityQuestion" class="pin-feedback" role="status"></p><label class="field" for="adminRecoverySecurityAnswer">Ko kuma amsa Tambayar Tsaro<input id="adminRecoverySecurityAnswer" class="input" type="text" autocomplete="off"></label>');
  const backupReminder = document.createElement('dialog');
  backupReminder.id = 'backupReminder';
  backupReminder.className = 'app-dialog';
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
    roleBadge: byId('roleBadge'), roleSwitch: byId('roleSwitch'), roleModal: byId('roleModal'), adminLoginForm: byId('adminLoginForm'), adminPinInput: byId('adminPinInput'), adminLoginFeedback: byId('adminLoginFeedback'), forgotAdminPin: byId('forgotAdminPin'), adminRecoveryForm: byId('adminRecoveryForm'), adminRecoveryCodeInput: byId('adminRecoveryCodeInput'), adminRecoverySecurityQuestion: byId('adminRecoverySecurityQuestion'), adminRecoverySecurityAnswer: byId('adminRecoverySecurityAnswer'), adminRecoveryNewPin: byId('adminRecoveryNewPin'), adminRecoveryConfirmPin: byId('adminRecoveryConfirmPin'), adminRecoveryFeedback: byId('adminRecoveryFeedback'), adminRecoverySetup: byId('adminRecoverySetup'), adminRecoveryCode: byId('adminRecoveryCode'), copyAdminRecoveryCode: byId('copyAdminRecoveryCode'), saveAdminRecoveryCode: byId('saveAdminRecoveryCode'), adminSecurityQuestion: byId('adminSecurityQuestion'), adminSecurityAnswer: byId('adminSecurityAnswer'), adminRecoverySetupFeedback: byId('adminRecoverySetupFeedback'), cancelAdminRecovery: byId('cancelAdminRecovery'), defaultAdminPinHint: byId('defaultAdminPinHint'), exportBackup: byId('exportBackup'), backupReminder: byId('backupReminder'), backupReminderExport: byId('backupReminderExport'), chooseBackup: byId('chooseBackup'), backupFile: byId('backupFile'), importMode: byId('importMode'), statProfit: byId('statProfit'),
    adminSettings: byId('adminSettings'), openAdminSettings: byId('openAdminSettings'), closeAdminSettings: byId('closeAdminSettings'),
    appModeConfigForm: byId('appModeConfigForm'), appMode: byId('appMode'), enableDebt: byId('enableDebt'), enableDebtLabel: byId('enableDebtLabel'), enableExpiry: byId('enableExpiry'), enableLowStock: byId('enableLowStock'), enableVat: byId('enableVat'), vatPercentage: byId('vatPercentage'), vatPercentageField: byId('vatPercentageField'), appModeConfigFeedback: byId('appModeConfigFeedback'),
    trialBanner: byId('trialBanner'), trialReceiptsRemaining: byId('trialReceiptsRemaining'), activateLicenseButton: byId('activateLicenseButton'), activationDialog: byId('activationDialog'), activationForm: byId('activationForm'), activationKeyInput: byId('activationKeyInput'), activationMessage: byId('activationMessage'),
    storeName: byId('storeName'), storeLocation: byId('storeLocation'), brandMark: byId('brandMark'), receiptLogo: byId('receiptLogo'), receiptStoreName: byId('receiptStoreName'), receiptStoreAddress: byId('receiptStoreAddress'), receiptStorePhone: byId('receiptStorePhone'), storeSettingsForm: byId('storeSettingsForm'), settingStoreName: byId('settingStoreName'), settingStoreAddress: byId('settingStoreAddress'), settingStorePhone: byId('settingStorePhone'), settingPaperWidth: byId('settingPaperWidth'), adminPinForm: byId('adminPinForm'), currentAdminPin: byId('currentAdminPin'), newAdminPin: byId('newAdminPin'), confirmAdminPin: byId('confirmAdminPin'), pinFeedback: byId('pinFeedback'),
    profitDialog: byId('profitDialog'), closeProfitDialog: byId('closeProfitDialog'), profitMonthlyTotals: byId('profitMonthlyTotals'), profitDailyHistory: byId('profitDailyHistory')
  };
  document.body.appendChild(ui.roleModal);
  document.body.appendChild(ui.installModal);
  document.body.appendChild(ui.receiptDialog);
  if (!ui.itemForm || !ui.productForm || !ui.checkoutForm || !ui.checkout) {
    throw new Error('Required POS forms are missing. Verify itemForm, inventoryForm, checkoutForm and btnGenerate in the app markup.');
  }
  ui.saveAdminRecoveryCode.disabled = true;
  const localDayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const state = {
    inventory: [], items: [], credits: [], transactions: [], history: [], nextInvoiceNumber: 1, lastReceiptNumber: 0, invoiceCounterReady: false, viewingArchive: false, role: 'sales', settings: { storeName: 'HEFZ|TECH TRADE HOUSE', address: 'KANO, NIGERIA', phone: '', paperWidth: '58mm' }, stats: { cashRevenue: 0, receipts: 0, dayKey: localDayKey() }, activeTab: 'pos',
    receipt: { id: '', date: new Date().toISOString(), formattedDate: '', payment: 'cash', customer: null, paidAmount: 0, balanceDue: 0 }
  };
  const particleModel = { aura: { color: [76, 190, 255], speed: 1 }, pointer: { x: -1000, y: -1000 } };
  const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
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
    ui.activationDialog.showModal();
    ui.activationKeyInput.focus();
  }
  function renderLicenseState() {
    if (isLicenseActivated()) {
      ui.trialBanner.hidden = true;
      if (ui.activationDialog.open) ui.activationDialog.close();
      return;
    }
    const remaining = Math.max(0, MAX_TRIAL_RECEIPTS - state.lastReceiptNumber);
    ui.trialReceiptsRemaining.textContent = String(remaining);
    ui.trialBanner.hidden = remaining === 0;
    if (remaining === 0) showActivationLock();
  }
  const requireAdmin = () => {
    if (isAdmin()) return true;
    toast('Wannan aiki na Admin ne kawai.', 'error');
    return false;
  };
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const dateTimeLabel = (date) => new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
  function productWarnings(product) {
    const warnings = [];
    if (product.stockQuantity !== null && product.stockQuantity !== undefined) {
      const quantity = Number(product.stockQuantity);
      if (quantity === 0) warnings.push({ kind: 'out-of-stock', text: "🚫 Kaya sun ƙare a ma'aji (Out of Stock)" });
      else if (product.lowStockAlert !== null && product.lowStockAlert !== undefined && quantity <= Number(product.lowStockAlert)) {
        warnings.push({ kind: 'stock-low', text: '⚠️ Kaya sun kusa ƙarewa (Low Stock)' });
      }
    }
    if (product.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(product.expiryDate)) {
      const [year, month, day] = product.expiryDate.split('-').map(Number);
      const expiry = new Date(year, month - 1, day);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const threshold = new Date(today); threshold.setDate(threshold.getDate() + 30);
      if (expiry < today) warnings.push({ kind: 'expired', text: '☣️ Ya lalace / Ya wuce wa’adi (Expired)' });
      else if (expiry <= threshold) warnings.push({ kind: 'expiring', text: '⏳ Zai lalace nan ba da daɗewa ba (Expiring Soon)' });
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

  return `RANAR: ${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} // LOKACI: ${pad(hours)}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${ampm}`;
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
    let storedRecord = localStorage.getItem(ADMIN_PIN_KEY);
    if (!storedRecord) {
      storedRecord = await createAdminPinRecord('1234');
      localStorage.setItem(ADMIN_PIN_KEY, storedRecord);
    }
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
  let failedAdminPinAttempts = 0;
  let isRecoveryView = false;
  let pendingAdminRecoveryCode = null;
  let pendingAdminRecoveryRecord = null;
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ inventory: state.inventory, products: state.inventory, items: state.items, credits: state.credits, transactions: state.transactions, history: state.history, stats: state.stats, settings: state.settings, nextInvoiceNumber: state.nextInvoiceNumber, lastReceiptNumber: state.lastReceiptNumber, activeTab: state.activeTab }));
      localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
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
    if (ui.backupReminder.open) return;
    const receiptsToday = state.transactions.filter((transaction) => localDayKey(new Date(transaction.createdAt)) === localDayKey()).length;
    if (!returningToSummary && (receiptsToday === 0 || receiptsToday % 5 !== 0)) return;
    try {
      const lastExportAt = Number(localStorage.getItem(BACKUP_EXPORT_TIMESTAMP_KEY));
      if (Number.isFinite(lastExportAt) && lastExportAt > 0 && Date.now() - lastExportAt < 4 * 60 * 60 * 1000) return;
    } catch (error) {
      console.error('The last backup export time could not be checked.', error);
      toast('Ba a iya tantance lokacin ajiyar bayanai ta baya ba.', 'error');
      return;
    }
    ui.backupReminder.showModal();
    ui.backupReminderExport.focus();
  }
  function load() {
    try {
      const storedHistory = JSON.parse(localStorage.getItem(HISTORY_KEY) || 'null');
      if (Array.isArray(storedHistory)) state.history = storedHistory;
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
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
        if (state.stats.dayKey !== localDayKey()) state.stats = { cashRevenue: 0, receipts: 0, dayKey: localDayKey() };
        if (!Array.isArray(storedHistory)) state.history = Array.isArray(saved.history) ? saved.history : [];
        if (!Array.isArray(state.history)) state.history = [];
        if (state.history.length === 0 && state.transactions.length) {
          state.history = state.transactions.map((transaction) => ({ id: `#${transaction.id}`, timestamp: transaction.createdAt, formattedDate: transaction.formattedDate || dateTimeLabel(transaction.createdAt), payment: transaction.payment, customer: transaction.customer, items: transaction.items, gross: transaction.gross, discount: transaction.discount, net: transaction.net }));
        }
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
    ui.receiptId.textContent = live ? '#DRAFT' : state.receipt.id;
    ui.receiptDate.textContent = live ? receiptTimestamp() : (state.receipt.formattedDate || dateTimeLabel(state.receipt.date));
    ui.receiptLines.innerHTML = items.length ? items.map((item) => `<div class="receipt-item"><div class="receipt-item-details"><strong class="receipt-item-label">${escapeHtml(item.name)} (${item.qty} x ${money.format(item.price)})</strong>${item.discount > 0 ? `<small class="receipt-item-discount">−${money.format(item.discount)}</small>` : ''}</div><strong class="receipt-item-total">${money.format(Math.max(0, item.qty * item.price - item.discount))}</strong></div>`).join('') : '<p class="receipt-empty">Abubuwan rasiti za su bayyana a nan.</p>';
    ui.rSubtotal.textContent = money.format(sums.gross); ui.rDiscount.textContent = `−${money.format(sums.discount)}`; ui.rTotal.textContent = money.format(sums.net);
    ui.rPaid.textContent = money.format(paidAmount); ui.rBalance.textContent = money.format(balanceDue);
    ui.rPaidRow.hidden = method !== 'debt'; ui.rBalanceRow.hidden = method !== 'debt';
    ui.receiptPayment.textContent = method === 'debt' ? 'CREDIT / BASHI' : 'CASH / KUDI HANNU';
    if (customer?.name) { ui.receiptCustomer.hidden = false; ui.receiptCustomer.textContent = `CUSTOMER: ${customer.name}${customer.phone ? ` · ${customer.phone}` : ''}`; }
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
    ui.mobileCartCount.textContent = `${count} kaya a rasiti`;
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
    ui.invoiceItems.innerHTML = state.items.map((item, index) => `<tr><td><strong>${escapeHtml(item.name)}</strong><small>${money.format(item.price)} / guda</small></td><td>${item.qty}</td><td class="discount-cell">${item.discount ? `−${money.format(item.discount)}` : '—'}</td><td><strong>${money.format(Math.max(0, item.qty * item.price - item.discount))}</strong></td><td><button class="icon-button remove-line" type="button" data-index="${index}" aria-label="Cire ${escapeHtml(item.name)} daga rasiti">×</button></td></tr>`).join('');
    ui.emptyCart.hidden = state.items.length > 0; ui.clearCart.disabled = state.items.length === 0;
    const count = state.items.reduce((sum, item) => sum + item.qty, 0); ui.cartCount.textContent = count ? `${count} abu a cikin rasiti` : 'Babu kaya tukuna';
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
      const stock = product.stockQuantity === null || product.stockQuantity === undefined ? 'Ba a ƙayyade ba' : escapeHtml(product.stockQuantity);
      const cost = Number.isFinite(product.costPrice) ? money.format(product.costPrice) : '—';
      return `<tr><td><strong>${escapeHtml(product.name)}</strong>${warnings ? `<div class="product-warnings">${warnings}</div>` : ''}</td><td><strong>${money.format(product.price)}</strong></td><td data-admin-only>${cost}</td><td>${stock}</td><td data-app-config="enableExpiry">${product.expiryDate ? escapeHtml(product.expiryDate) : '—'}</td><td>${dateTimeLabel(product.createdAt)}</td><td><button class="button button-small adjust-stock" type="button" data-id="${escapeHtml(product.id)}">Gyara adadi</button> <button class="button button-small adjust-cost" data-admin-only type="button" data-id="${escapeHtml(product.id)}">Gyara farashin sari</button> <button class="icon-button delete-product" type="button" data-id="${escapeHtml(product.id)}" aria-label="Goge ${escapeHtml(product.name)}">×</button></td></tr>`;
    }).join('');
    ui.emptyInventory.hidden = state.inventory.length > 0; ui.inventoryCount.textContent = state.inventory.length; ui.inventoryTotal.textContent = state.inventory.length;
    renderProductAlerts();
  }
  function applyRole() {
    const admin = isAdmin();
    if (!admin && ui.profitDialog.open) ui.profitDialog.close();
    ui.roleBadge.textContent = admin ? 'Admin' : 'Sales Boy';
    document.body.classList.toggle('sales-mode', !admin);
    ui.pageTitle.textContent = admin ? 'Shagonka, cikin tsari.' : '⚡ Wurin Siyarwa';
    ui.pageSubtitle.textContent = admin
      ? 'Manhajar Sari da Sayarwa (Wholesale & Retail)'
      : `Ciniki yau: ${state.stats.receipts} · POS Counter`;
    document.querySelectorAll('[data-admin-only]').forEach((element) => { element.hidden = !admin; });
    ui.price.readOnly = !admin;
    ui.discount.closest('.field').hidden = !admin;
    if (!admin) ui.discount.value = '0';
    if (!admin && state.activeTab !== 'pos') state.activeTab = 'pos';
  }
  function renderCredits() {
    ui.creditRows.innerHTML = state.credits.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map((credit) => {
      const balance = Math.max(0, credit.amount - credit.paid); const settled = balance <= 0;
      return `<tr><td><strong>${escapeHtml(credit.name)}</strong></td><td>${escapeHtml(credit.phone || '—')}</td><td><strong>${escapeHtml(credit.receiptId)}</strong><small>${dateTimeLabel(credit.createdAt)}</small></td><td>${money.format(credit.amount)}</td><td>${money.format(credit.paid)}</td><td class="${settled ? 'paid-cell' : 'debt-cell'}"><strong>${money.format(balance)}</strong></td><td><span class="debt-status ${settled ? 'settled' : ''}">${settled ? 'An biya' : 'Akwai bashi'}</span></td><td>${settled ? '—' : `<button class="button button-small mark-paid" type="button" data-id="${escapeHtml(credit.id)}">An biya</button>`}</td></tr>`;
    }).join('');
    ui.emptyCredit.hidden = state.credits.length > 0; ui.creditCount.textContent = state.credits.filter((credit) => credit.amount > credit.paid).length; ui.ledgerCount.textContent = state.credits.length;
    const debt = state.credits.reduce((sum, credit) => sum + Math.max(0, credit.amount - credit.paid), 0); ui.ledgerDebtTotal.textContent = money.format(debt); ui.statDebt.textContent = money.format(debt);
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
    receipts.forEach((receipt) => {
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
    ui.statSales.textContent = money.format(state.stats.cashRevenue); ui.statDocs.textContent = String(state.stats.receipts);
    if (!isAdmin()) ui.pageSubtitle.textContent = `Ciniki yau: ${state.stats.receipts} · POS Counter`;
    const todayTransactions = state.transactions.filter((transaction) => localDayKey(new Date(transaction.createdAt)) === localDayKey());
    const todayProfit = todayTransactions.reduce((sum, transaction) => sum + calculateNetProfit(Array.isArray(transaction.items) ? transaction.items : []), 0);
    ui.statProfit.textContent = money.format(todayProfit);
    ui.historyCount.textContent = String(state.history.length);
    const now = new Date(); byId('todayLabel').textContent = new Intl.DateTimeFormat('en-NG', { day: '2-digit', month: 'short' }).format(now).toUpperCase();
    byId('headerDate').textContent = new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now).toUpperCase();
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
  function renderAll() { applyRole(); renderStoreProfile(); renderProducts(); renderCart(); renderCredits(); renderStats(); renderHistory(); setTab(state.activeTab, false); }
  function renderHistory() {
    ui.historyCount.textContent = String(state.history.length);
    ui.historyList.innerHTML = state.history.length ? state.history.slice().reverse().map((entry) => `<button class="history-entry" type="button" data-history-id="${escapeHtml(entry.id)}"><span class="history-entry-main"><strong>${escapeHtml(entry.id)}</strong><small>${escapeHtml(entry.customer?.name || 'Cash sale')} · ${escapeHtml(entry.formattedDate)}</small></span><span class="history-entry-side"><strong>${money.format(entry.net)}</strong><small>${entry.payment === 'debt' ? 'BASHI' : 'CASH'}</small></span></button>`).join('') : '<div class="history-empty"><span>↺</span><strong>Babu rasitin baya tukuna</strong><p>Rasitin da aka fitar za su bayyana a nan.</p></div>';
  }
  function showArchivedReceipt(entry) {
    if (!requireAdmin()) return;
    if (!entry) return;
    state.viewingArchive = true;
    const creditRecord = state.credits.find((credit) => credit.receiptId === entry.id);
    const paidAmount = creditRecord?.paid ?? entry.paidAmount ?? (entry.payment === 'debt' ? 0 : entry.net);
    const balanceDue = creditRecord ? Math.max(0, creditRecord.amount - creditRecord.paid) : (entry.balanceDue ?? (entry.payment === 'debt' ? Math.max(0, entry.net - paidAmount) : 0));
    state.receipt = { id: entry.id, date: entry.timestamp, formattedDate: entry.formattedDate || receiptTimestamp(new Date(entry.timestamp)), payment: entry.payment, customer: entry.customer, items: entry.items, totals: { gross: entry.gross, discount: entry.discount, net: entry.net }, paidAmount, balanceDue, archived: true };
    ui.receiptId.textContent = entry.id; ui.receiptDate.textContent = state.receipt.formattedDate; ui.receiptSeal.textContent = `SEALED ${entry.id.replace('#', '')}`;
    renderReceipt(); ui.historyModal.hidden = true; setTab('pos'); openReceiptDialog(true);
  }
  function addItem(event) {
    event.preventDefault(); state.viewingArchive = false; const name = ui.search.value.trim(); const qty = Math.floor(number(ui.qty.value)); let price = number(ui.price.value); const discount = isAdmin() ? number(ui.discount.value) : 0;
    const product = state.inventory.find((entry) => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (!isAdmin() && !product) { toast('Sales Boy na iya sayar da kayan da ke ma’aji kawai.', 'error'); return; }
    if (!isAdmin() && product) price = number(product.price);
    const costPrice = Number.isFinite(product?.costPrice) && product.costPrice >= 0 ? product.costPrice : 0;
    if (!name || qty < 1 || price < 0 || discount < 0 || discount > qty * price) { toast('Duba sunan kaya, adadi, farashi da rangwame.', 'error'); return; }
    if (product && product.stockQuantity !== null && product.stockQuantity !== undefined) {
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
    ui.itemForm.reset(); ui.qty.value = '1'; ui.discount.value = '0'; ui.search.focus(); toast('An saka kaya a rasiti.');
  }
  function checkout() {
    if (!isLicenseActivated() && state.lastReceiptNumber >= MAX_TRIAL_RECEIPTS) { renderLicenseState(); return; }
    if (!state.items.length) { toast('Saka kaya a rasiti kafin ka ajiye ciniki.', 'error'); return; }
    const soldQuantities = state.items.reduce((quantities, item) => {
      if (item.productId) quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.qty);
      return quantities;
    }, new Map());
    for (const [productId, quantity] of soldQuantities) {
      const product = state.inventory.find((entry) => entry.id === productId);
      if (product && product.stockQuantity !== null && product.stockQuantity !== undefined && quantity > Number(product.stockQuantity)) {
        toast(`Adadin ${product.name} a ma’aji bai isa ba.`, 'error');
        return;
      }
    }
    const payment = paymentType(); const customerName = ui.debtorName.value.trim(); const customerPhone = ui.debtorPhone.value.trim();
    const sums = totals();
    const deposit = payment === 'debt' ? Number(ui.cashDeposit.value || 0) : 0;
    if (payment === 'debt' && !customerName) { ui.debtorName.focus(); toast('Shigar da sunan mai bashi.', 'error'); return; }
    if (!Number.isFinite(deposit) || deposit < 0 || deposit > sums.net) { ui.cashDeposit.focus(); toast('Kuɗin da aka biya yanzu ya zama tsakanin sifili da jimillar ciniki.', 'error'); return; }
    let serialNumber;
    try { serialNumber = syncInvoiceCounter(); }
    catch (error) { console.error('Invoice serial could not be synchronized.', error); toast('Ba a iya tabbatar da lambar rasiti ba. Babu ciniki da aka ajiye.', 'error'); return; }
    const now = new Date(); const createdAt = now.toISOString(); const formattedDate = receiptTimestamp(now);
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
    state.stats.cashRevenue += transaction.paidAmount;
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
    state.inventory.push({ id: newId('SKU'), name, price, costPrice, stockQuantity, expiryDate: ui.newProductExpiry.value || null, lowStockAlert, createdAt: new Date().toISOString() });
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
      && ['cash', 'debt'].includes(item.payment) && validTimestamp(item.createdAt)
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedState));
      localStorage.setItem(HISTORY_KEY, JSON.stringify(imported.history));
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
  function onTableAction(event) {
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
      renderCredits(); renderStats(); persist(); toast(credit.paid >= credit.amount ? 'An biya bashin gaba ɗaya.' : 'An rubuta biyan wani ɓangare na bashi.');
    }
  }

  ui.itemForm.addEventListener('submit', addItem);
  ui.productForm.addEventListener('submit', addProduct);
  ui.checkoutForm.addEventListener('submit', (event) => { event.preventDefault(); checkout(); });
  ui.exportButton.addEventListener('click', exportReceipt);
  ui.printButton.addEventListener('click', () => window.print());
  ui.closeReceiptDialog.addEventListener('click', () => ui.receiptDialog.close());
  ui.receiptDialog.addEventListener('click', (event) => { if (event.target === ui.receiptDialog) ui.receiptDialog.close(); });
  ui.openCartReceipt.addEventListener('click', () => openReceiptDialog(false));
  ui.paymentRadios.forEach((radio) => radio.addEventListener('change', syncPaymentFields));
  [ui.debtorName, ui.debtorPhone, ui.cashDeposit].forEach((input) => input.addEventListener('input', renderReceipt));
  ui.exportBackup.addEventListener('click', exportDataBackup);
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
  ui.activationForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const activationKey = ui.activationKeyInput.value.trim().toUpperCase();
    if (!VALID_ACTIVATION_KEYS.has(activationKey)) {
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
    ui.defaultAdminPinHint.hidden = Boolean(localStorage.getItem(ADMIN_PIN_KEY));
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
      ui.defaultAdminPinHint.hidden = true;
    } catch (error) {
      console.error('Admin PIN update failed.', error);
      showPinFeedback('Ba a iya sabunta PIN ba. Duba ajiyar browser sannan a sake gwadawa.', 'error');
    }
  });
  ui.search.addEventListener('input', () => {
    if (!isAdmin()) {
      const product = state.inventory.find((entry) => entry.name.toLocaleLowerCase() === ui.search.value.trim().toLocaleLowerCase());
      if (product) ui.price.value = String(product.price);
    }
  });
  [ui.invoiceItems, ui.inventoryRows, ui.creditRows].forEach((table) => table.addEventListener('click', onTableAction));
  ui.clearCart.addEventListener('click', () => { state.items = []; state.viewingArchive = false; renderCart(); persist(); });
  ui.historyButton.addEventListener('click', () => { if (!requireAdmin()) return; renderHistory(); ui.historyModal.hidden = false; });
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
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); deferredInstallPrompt = event; showInstallModal(); });
  window.addEventListener('appinstalled', () => { deferredInstallPrompt = null; hideInstallModal(); toast('An shigar da HEFZ|TECH Wholesale & Retail POS a na’urarka.'); });
  ui.installButton.addEventListener('click', async () => {
    if (!deferredInstallPrompt) { toast('Domin shigarwa, yi amfani da Install app / Add to Home Screen daga menu na browser.'); return; }
    const promptEvent = deferredInstallPrompt; deferredInstallPrompt = null; await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') { document.querySelectorAll('[role="dialog"]').forEach((modal) => { modal.hidden = true; modal.classList.add('hidden'); }); }
    else { toast('Za ka iya shigar da manhajar daga menu na browser daga baya.'); }
  });
  ui.installLater.addEventListener('click', hideInstallModal);
  if (!window.matchMedia('(display-mode: standalone)').matches && !window.navigator.standalone) showInstallModal();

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
})();
