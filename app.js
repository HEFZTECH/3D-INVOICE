(() => {
  'use strict';
  const STORAGE_KEY = 'arewa-retail-pos-v1';
  const HISTORY_KEY = 'past_receipts_data';
  const INVOICE_COUNTER_KEY = 'arewa_pos_serial_counter';
  const MAX_PARTICLES = 300;
  const money = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const byId = (id) => document.getElementById(id);
  const ui = {
    canvas: byId('artCanvas'), itemForm: byId('itemForm'), search: byId('productSearch'), qty: byId('itemQty'), price: byId('itemPrice'), discount: byId('itemDiscount'), productOptions: byId('productOptions'),
    invoiceItems: byId('invoiceItems'), emptyCart: byId('emptyCart'), cartCount: byId('cartCount'), clearCart: byId('clearCart'), calcSubtotal: byId('calcSubtotal'), calcDiscount: byId('calcDiscount'), calcTotal: byId('calcTotal'),
    paymentRadios: document.querySelectorAll('input[name="paymentType"]'), debtorFields: byId('debtorFields'), debtorName: byId('debtorName'), debtorPhone: byId('debtorPhone'), checkout: byId('btnGenerate'), productForm: byId('inventoryForm') || byId('productForm'), checkoutForm: byId('checkoutForm'),
    newProductName: byId('newProductName'), newProductPrice: byId('newProductPrice'), newProductStock: byId('newProductStock'), newProductExpiry: byId('newProductExpiry'), newProductAlert: byId('newProductAlert'), productAlerts: byId('productAlerts'), inventoryRows: byId('inventoryRows'), emptyInventory: byId('emptyInventory'), inventoryCount: byId('inventoryCount'), inventoryTotal: byId('inventoryTotal'),
    creditRows: byId('creditRows'), emptyCredit: byId('emptyCredit'), creditCount: byId('creditCount'), ledgerCount: byId('ledgerCount'), statSales: byId('statSales'), statDocs: byId('statDocs'), statDebt: byId('statDebt'), ledgerDebtTotal: byId('ledgerDebtTotal'),
    historyButton: byId('openHistory'), historyCount: byId('historyCount'), historyModal: byId('historyModal'), historyList: byId('historyList'), installModal: byId('installModal'), installButton: byId('installAppButton'), installLater: byId('installLaterButton'),
    receiptId: byId('receiptId'), receiptDate: byId('receiptDate'), receiptPayment: byId('receiptPayment'), receiptCustomer: byId('receiptCustomer'), receiptLines: byId('receiptLineItems'), rSubtotal: byId('rSubtotal'), rDiscount: byId('rDiscount'), rTotal: byId('rTotal'), receiptSeal: byId('receiptSeal'), receiptContainer: byId('receiptContainer'), exportButton: byId('btnExport'), printButton: byId('btnPrint'), exportStatus: byId('exportStatus'),
    roleBadge: byId('roleBadge'), roleSwitch: byId('roleSwitch'), roleModal: byId('roleModal'), exportBackup: byId('exportBackup'), chooseBackup: byId('chooseBackup'), backupFile: byId('backupFile'), importMode: byId('importMode')
  };
  if (!ui.itemForm || !ui.productForm || !ui.checkoutForm || !ui.checkout) {
    throw new Error('Required POS forms are missing. Verify itemForm, inventoryForm, checkoutForm and btnGenerate in the app markup.');
  }
  const localDayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const state = {
    inventory: [], items: [], credits: [], transactions: [], history: [], nextInvoiceNumber: 1001, invoiceCounterReady: false, viewingArchive: false, role: 'admin', stats: { cashRevenue: 0, receipts: 0, dayKey: localDayKey() }, activeTab: 'pos',
    receipt: { id: '', date: new Date().toISOString(), formattedDate: '', payment: 'cash', customer: null }
  };
  const particleModel = { aura: { color: [76, 190, 255], speed: 1 }, pointer: { x: -1000, y: -1000 } };
  const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
  const isAdmin = () => state.role === 'admin';
  const requireAdmin = () => {
    if (isAdmin()) return true;
    toast('Wannan aiki na Admin ne kawai.', 'error');
    return false;
  };
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const dateTimeLabel = (date) => new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
  function productWarnings(product) {
    const warnings = [];
    if (product.stockQuantity !== null && product.stockQuantity !== undefined && product.lowStockAlert !== null && product.lowStockAlert !== undefined && Number(product.stockQuantity) <= Number(product.lowStockAlert)) {
      warnings.push({ kind: 'stock', text: 'Kaya sun kusa karewa' });
    }
    if (product.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(product.expiryDate)) {
      const [year, month, day] = product.expiryDate.split('-').map(Number);
      const expiry = new Date(year, month - 1, day);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const threshold = new Date(today); threshold.setDate(threshold.getDate() + 30);
      if (expiry <= threshold) warnings.push({ kind: 'expiry', text: 'Kayan sun kusa karewa ko sun lalace' });
    }
    return warnings;
  }
  function renderProductAlerts() {
    const warnings = state.inventory.flatMap((product) => productWarnings(product).map((warning) => ({ name: product.name, ...warning })));
    ui.productAlerts.innerHTML = warnings.map((warning) => `<span class="alert-badge ${warning.kind}"><strong>${escapeHtml(warning.name)}:</strong> ${warning.text}</span>`).join('');
    ui.productAlerts.hidden = warnings.length === 0;
  }
  const receiptTimestamp = (date = new Date()) => {
    const pad = (value) => String(value).padStart(2, '0');
    return `RANAR: ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} // LOKACI: ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  };
  function syncInvoiceCounter() {
    const storedCounter = localStorage.getItem(INVOICE_COUNTER_KEY);
    let nextNumber = storedCounter === null ? 1001 : Number(storedCounter);
    if (!Number.isSafeInteger(nextNumber) || nextNumber < 1001) throw new Error('Saved invoice counter is invalid.');
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    const storedHistory = JSON.parse(localStorage.getItem(HISTORY_KEY) || 'null');
    const storedTransactions = Array.isArray(saved?.transactions) ? saved.transactions : [];
    const mergeById = (entries) => Array.from(new Map(entries.filter((entry) => entry?.id).map((entry) => [entry.id, entry])).values());
    state.transactions = mergeById([...storedTransactions, ...state.transactions]);
    state.history = mergeById([...(Array.isArray(saved?.history) ? saved.history : []), ...(Array.isArray(storedHistory) ? storedHistory : []), ...state.history]);
    const invoiceIds = [
      ...state.transactions.map((transaction) => transaction.id),
      ...state.history.map((entry) => entry.id),
    ];
    invoiceIds.forEach((id) => {
      const match = String(id).match(/^#?AR-\d{4}-(\d+)$/);
      if (match) nextNumber = Math.max(nextNumber, Number(match[1]) + 1);
    });
    state.nextInvoiceNumber = nextNumber;
    localStorage.setItem(INVOICE_COUNTER_KEY, String(nextNumber));
    state.invoiceCounterReady = true;
    return nextNumber;
  }
  const newId = (prefix = 'AR') => {
    const bytes = new Uint8Array(3);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes); else bytes.forEach((_, index) => { bytes[index] = Math.floor(Math.random() * 256); });
    return `${prefix}-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  };
  function toast(message, kind = 'success') {
    let node = byId('appToast');
    if (!node) { node = document.createElement('div'); node.id = 'appToast'; node.className = 'app-toast'; node.setAttribute('role', 'status'); document.body.appendChild(node); }
    node.textContent = message; node.dataset.kind = kind; node.classList.add('visible'); clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove('visible'), 3000);
  }
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ inventory: state.inventory, products: state.inventory, items: state.items, credits: state.credits, transactions: state.transactions, history: state.history, stats: state.stats, activeTab: state.activeTab }));
      localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
      return true;
    }
    catch (error) { console.warn('Local persistence failed.', error); toast('Ba a iya ajiye bayanai a wannan browser ba.', 'error'); return false; }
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
        if (state.stats.dayKey !== localDayKey()) state.stats = { cashRevenue: 0, receipts: 0, dayKey: localDayKey() };
        if (!Array.isArray(storedHistory)) state.history = Array.isArray(saved.history) ? saved.history : [];
        if (!Array.isArray(state.history)) state.history = [];
        if (state.history.length === 0 && state.transactions.length) {
          state.history = state.transactions.map((transaction) => ({ id: `#${transaction.id}`, timestamp: transaction.createdAt, formattedDate: transaction.formattedDate || dateTimeLabel(transaction.createdAt), payment: transaction.payment, customer: transaction.customer, items: transaction.items, gross: transaction.gross, discount: transaction.discount, net: transaction.net }));
        }
        state.activeTab = ['pos', 'inventory', 'credit'].includes(saved.activeTab) ? saved.activeTab : 'pos';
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
  function renderReceipt() {
    const live = state.items.length > 0 && !state.viewingArchive;
    const items = live ? state.items : (state.receipt.items || []);
    const sums = live ? totals() : (state.receipt.totals || { gross: 0, discount: 0, net: 0 });
    const method = live ? paymentType() : (state.receipt.payment || 'cash');
    const customer = live ? (method === 'debt' ? { name: ui.debtorName.value.trim(), phone: ui.debtorPhone.value.trim() } : null) : state.receipt.customer;
    ui.receiptDate.textContent = state.receipt.formattedDate || dateTimeLabel(state.receipt.date);
    ui.receiptLines.innerHTML = items.length ? items.map((item) => `<div class="receipt-item"><div><strong>${escapeHtml(item.name)}</strong><small>${item.qty} × ${money.format(item.price)}${item.discount ? ` · discount ${money.format(item.discount)}` : ''}</small></div><strong>${money.format(Math.max(0, item.qty * item.price - item.discount))}</strong></div>`).join('') : '<p class="receipt-empty">Abubuwan rasiti za su bayyana a nan.</p>';
    ui.rSubtotal.textContent = money.format(sums.gross); ui.rDiscount.textContent = `−${money.format(sums.discount)}`; ui.rTotal.textContent = money.format(sums.net);
    ui.receiptPayment.textContent = method === 'debt' ? 'CREDIT / BASHI' : 'CASH / KUDI HANNU';
    if (customer?.name) { ui.receiptCustomer.hidden = false; ui.receiptCustomer.textContent = `CUSTOMER: ${customer.name}${customer.phone ? ` · ${customer.phone}` : ''}`; }
    else { ui.receiptCustomer.hidden = true; ui.receiptCustomer.textContent = ''; }
  }
  function updateAura(amount = totals().net) {
    if (amount > 100000) particleModel.aura = { color: [255, 190, 80], speed: 2.25 };
    else if (amount > 0) particleModel.aura = { color: [70, 221, 159], speed: 1.35 };
    else particleModel.aura = { color: [76, 190, 255], speed: 1 };
  }
  function renderCart() {
    const sums = totals();
    ui.invoiceItems.innerHTML = state.items.map((item, index) => `<tr><td><strong>${escapeHtml(item.name)}</strong><small>${money.format(item.price)} / guda</small></td><td>${item.qty}</td><td class="discount-cell">${item.discount ? `−${money.format(item.discount)}` : '—'}</td><td><strong>${money.format(Math.max(0, item.qty * item.price - item.discount))}</strong></td><td><button class="icon-button remove-line" type="button" data-index="${index}" aria-label="Cire ${escapeHtml(item.name)} daga rasiti">×</button></td></tr>`).join('');
    ui.emptyCart.hidden = state.items.length > 0; ui.clearCart.disabled = state.items.length === 0;
    const count = state.items.reduce((sum, item) => sum + item.qty, 0); ui.cartCount.textContent = count ? `${count} abu a cikin rasiti` : 'Babu kaya tukuna';
    ui.calcSubtotal.textContent = money.format(sums.gross); ui.calcDiscount.textContent = `−${money.format(sums.discount)}`; ui.calcTotal.textContent = money.format(sums.net);
    updateAura(sums.net); renderReceipt();
  }
  function renderProducts() {
    ui.productOptions.innerHTML = state.inventory.map((product) => {
      const label = [money.format(product.price), ...productWarnings(product).map((warning) => warning.text)].join(' · ');
      return `<option value="${escapeHtml(product.name)}" label="${escapeHtml(label)}"></option>`;
    }).join('');
    ui.inventoryRows.innerHTML = state.inventory.map((product) => {
      const warnings = productWarnings(product).map((warning) => `<span class="alert-badge ${warning.kind}">${warning.text}</span>`).join(' ');
      const stock = product.stockQuantity === null || product.stockQuantity === undefined ? 'Ba a ƙayyade ba' : escapeHtml(product.stockQuantity);
      return `<tr><td><strong>${escapeHtml(product.name)}</strong>${warnings ? `<div class="product-warnings">${warnings}</div>` : ''}</td><td><strong>${money.format(product.price)}</strong></td><td>${stock}</td><td>${product.expiryDate ? escapeHtml(product.expiryDate) : '—'}</td><td>${dateTimeLabel(product.createdAt)}</td><td><button class="button button-small adjust-stock" type="button" data-id="${escapeHtml(product.id)}">Gyara adadi</button> <button class="icon-button delete-product" type="button" data-id="${escapeHtml(product.id)}" aria-label="Goge ${escapeHtml(product.name)}">×</button></td></tr>`;
    }).join('');
    ui.emptyInventory.hidden = state.inventory.length > 0; ui.inventoryCount.textContent = state.inventory.length; ui.inventoryTotal.textContent = state.inventory.length;
    renderProductAlerts();
  }
  function applyRole() {
    const admin = isAdmin();
    ui.roleBadge.textContent = admin ? 'Admin' : 'Sales Boy';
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
  function renderStats() {
    ui.statSales.textContent = money.format(state.stats.cashRevenue); ui.statDocs.textContent = String(state.stats.receipts);
    ui.historyCount.textContent = String(state.history.length);
    const now = new Date(); byId('todayLabel').textContent = new Intl.DateTimeFormat('en-NG', { day: '2-digit', month: 'short' }).format(now).toUpperCase();
    byId('headerDate').textContent = new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now).toUpperCase();
  }
  function switchTab(activeTabId, save = true) {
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
    if (save) persist();
  }
  window.switchTab = switchTab;
  const setTab = switchTab;
  function renderAll() { applyRole(); renderProducts(); renderCart(); renderCredits(); renderStats(); renderHistory(); setTab(state.activeTab, false); }
  function renderHistory() {
    ui.historyCount.textContent = String(state.history.length);
    ui.historyList.innerHTML = state.history.length ? state.history.slice().reverse().map((entry) => `<button class="history-entry" type="button" data-history-id="${escapeHtml(entry.id)}"><span class="history-entry-main"><strong>${escapeHtml(entry.id)}</strong><small>${escapeHtml(entry.customer?.name || 'Cash sale')} · ${escapeHtml(entry.formattedDate)}</small></span><span class="history-entry-side"><strong>${money.format(entry.net)}</strong><small>${entry.payment === 'debt' ? 'BASHI' : 'CASH'}</small></span></button>`).join('') : '<div class="history-empty"><span>↺</span><strong>Babu rasitin baya tukuna</strong><p>Rasitin da aka fitar za su bayyana a nan.</p></div>';
  }
  function showArchivedReceipt(entry) {
    if (!requireAdmin()) return;
    if (!entry) return;
    state.viewingArchive = true;
    state.receipt = { id: entry.id, date: entry.timestamp, formattedDate: entry.formattedDate || receiptTimestamp(new Date(entry.timestamp)), payment: entry.payment, customer: entry.customer, items: entry.items, totals: { gross: entry.gross, discount: entry.discount, net: entry.net }, archived: true };
    ui.receiptId.textContent = entry.id; ui.receiptDate.textContent = state.receipt.formattedDate; ui.receiptSeal.textContent = `SEALED ${entry.id.replace('#', '')}`;
    renderReceipt(); ui.historyModal.hidden = true; setTab('pos');
    byId('receiptHeading').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function addItem(event) {
    event.preventDefault(); state.viewingArchive = false; const name = ui.search.value.trim(); const qty = Math.floor(number(ui.qty.value)); let price = number(ui.price.value); const discount = isAdmin() ? number(ui.discount.value) : 0;
    const product = state.inventory.find((entry) => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (!isAdmin() && !product) { toast('Sales Boy na iya sayar da kayan da ke ma’aji kawai.', 'error'); return; }
    if (!isAdmin() && product) price = number(product.price);
    if (!name || qty < 1 || price < 0 || discount < 0 || discount > qty * price) { toast('Duba sunan kaya, adadi, farashi da rangwame.', 'error'); return; }
    if (product && product.stockQuantity !== null && product.stockQuantity !== undefined) {
      const inCart = state.items.filter((item) => item.productId === product.id).reduce((sum, item) => sum + item.qty, 0);
      if (qty + inCart > Number(product.stockQuantity)) { toast(`Adadin ${product.name} a ma’aji bai isa ba.`, 'error'); return; }
    }
    state.items.push({ id: newId('LINE'), ...(product ? { productId: product.id } : {}), name, qty, price, discount }); renderCart(); persist(); triggerEntryShockwave();
    ui.itemForm.reset(); ui.qty.value = '1'; ui.discount.value = '0'; ui.search.focus(); toast('An saka kaya a rasiti.');
  }
  function checkout() {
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
    if (payment === 'debt' && !customerName) { ui.debtorName.focus(); toast('Shigar da sunan mai bashi.', 'error'); return; }
    let serialNumber;
    try { serialNumber = syncInvoiceCounter(); }
    catch (error) { console.error('Invoice serial could not be synchronized.', error); toast('Ba a iya tabbatar da lambar rasiti ba. Babu ciniki da aka ajiye.', 'error'); return; }
    const sums = totals(); const now = new Date(); const createdAt = now.toISOString(); const formattedDate = receiptTimestamp(now);
    const id = `AR-${now.getFullYear()}-${serialNumber}`;
    const transaction = { id, createdAt, formattedDate, payment, items: state.items.map((item) => ({ ...item })), ...sums, customer: payment === 'debt' ? { name: customerName, phone: customerPhone } : null };
    const historyEntry = { id: `#${id}`, timestamp: createdAt, formattedDate, payment, customer: transaction.customer, items: transaction.items.map((item) => ({ ...item })), gross: sums.gross, discount: sums.discount, net: sums.net };
    state.history.push(historyEntry);
    state.transactions.push(transaction); state.stats.receipts += 1;
    soldQuantities.forEach((quantity, productId) => {
      const product = state.inventory.find((entry) => entry.id === productId);
      if (product && product.stockQuantity !== null && product.stockQuantity !== undefined) product.stockQuantity = Number(product.stockQuantity) - quantity;
    });
    if (payment === 'cash') state.stats.cashRevenue += sums.net;
    else state.credits.push({ id: newId('DEBT'), receiptId: `#${id}`, createdAt, name: customerName, phone: customerPhone, amount: sums.net, paid: 0, transactionId: id });
    state.receipt = { id: `#${id}`, date: createdAt, formattedDate, payment, customer: transaction.customer, items: transaction.items, totals: sums, archived: true }; state.viewingArchive = false;
    ui.receiptId.textContent = state.receipt.id; ui.receiptSeal.textContent = `SEALED ${id}`;
    state.items = [];
    if (!persist()) {
      state.invoiceCounterReady = false;
      toast('Ba a tabbatar da ajiyar ciniki ba. Duba ma’ajin browser kafin sake gwadawa.', 'error');
      renderAll();
      return;
    }
    try {
      state.nextInvoiceNumber = serialNumber + 1;
      localStorage.setItem(INVOICE_COUNTER_KEY, String(state.nextInvoiceNumber));
      state.invoiceCounterReady = true;
    } catch (error) {
      state.invoiceCounterReady = false;
      console.error('Invoice was archived but the next serial could not be saved.', error);
      toast('An ajiye ciniki, amma ba a iya sabunta lambar rasiti ta gaba ba.', 'error');
    }
    renderAll();
    if (state.invoiceCounterReady) toast(payment === 'debt' ? 'An ajiye ciniki kuma an rubuta bashin.' : 'An ajiye ciniki cikin nasara.');
    byId('receiptHeading').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function addProduct(event) {
    event.preventDefault(); if (!requireAdmin()) return;
    const name = ui.newProductName.value.trim(); const price = number(ui.newProductPrice.value);
    if (!name || price <= 0) { toast('Shigar da sunan kaya da ingantaccen farashi.', 'error'); return; }
    if (state.inventory.some((product) => product.name.toLocaleLowerCase() === name.toLocaleLowerCase())) { toast('Wannan kaya yana cikin ma’aji tuni.', 'error'); return; }
    const stockText = ui.newProductStock.value.trim(); const alertText = ui.newProductAlert.value.trim();
    const stockQuantity = stockText === '' ? null : Number(stockText);
    const lowStockAlert = alertText === '' ? null : Number(alertText);
    if ((stockQuantity !== null && (!Number.isSafeInteger(stockQuantity) || stockQuantity < 0)) || (lowStockAlert !== null && (!Number.isSafeInteger(lowStockAlert) || lowStockAlert < 0))) {
      toast('Adadin kaya da matakin gargaɗi su zama cikakkun lambobi marasa ƙasa da sifili.', 'error'); return;
    }
    state.inventory.push({ id: newId('SKU'), name, price, stockQuantity, expiryDate: ui.newProductExpiry.value || null, lowStockAlert, createdAt: new Date().toISOString() });
    ui.productForm.reset(); renderProducts(); persist(); toast('An ƙara kaya a ma’aji.');
  }
  function exportDataBackup() {
    if (!requireAdmin()) return;
    const backup = {
      application: 'HEFZ|TECH Retail',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      inventory: state.inventory,
      transactions: state.transactions,
      credits: state.credits,
      history: state.history,
      items: state.items,
      stats: state.stats,
      nextInvoiceNumber: state.nextInvoiceNumber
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
    toast('An sauke ajiyar bayanai cikin nasara.');
  }
  function validateBackup(backup) {
    const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
    if (!isRecord(backup) || backup.application !== 'HEFZ|TECH Retail' || backup.schemaVersion !== 1) return false;
    if (!['inventory', 'transactions', 'credits', 'history', 'items'].every((key) => Array.isArray(backup[key]))) return false;
    if (!isRecord(backup.stats) || !Number.isFinite(backup.stats.cashRevenue) || !Number.isFinite(backup.stats.receipts) || typeof backup.stats.dayKey !== 'string') return false;
    if (!Number.isSafeInteger(backup.nextInvoiceNumber) || backup.nextInvoiceNumber < 1001) return false;
    const validInventory = backup.inventory.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.name === 'string' && Number.isFinite(item.price)
      && (item.stockQuantity === null || item.stockQuantity === undefined || (Number.isSafeInteger(Number(item.stockQuantity)) && Number(item.stockQuantity) >= 0))
      && (item.lowStockAlert === null || item.lowStockAlert === undefined || (Number.isSafeInteger(Number(item.lowStockAlert)) && Number(item.lowStockAlert) >= 0)));
    const validTransactions = backup.transactions.every((item) => isRecord(item) && typeof item.id === 'string' && Array.isArray(item.items));
    const validCredits = backup.credits.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.name === 'string' && Number.isFinite(item.amount) && Number.isFinite(item.paid));
    const validHistory = backup.history.every((item) => isRecord(item) && typeof item.id === 'string' && Array.isArray(item.items));
    const validCart = backup.items.every((item) => isRecord(item) && typeof item.name === 'string' && Number.isFinite(item.qty) && Number.isFinite(item.price));
    return validInventory && validTransactions && validCredits && validHistory && validCart;
  }
  function mergeById(current, imported) {
    return Array.from(new Map([...current, ...imported].map((entry) => [entry.id, entry])).values());
  }
  function importedInvoiceCounter(backup, mode) {
    let counter = mode === 'merge' ? Math.max(state.nextInvoiceNumber, backup.nextInvoiceNumber) : backup.nextInvoiceNumber;
    [...backup.transactions, ...backup.history].forEach((entry) => {
      const match = String(entry.id).match(/^#?AR-\d{4}-(\d+)$/);
      if (match) counter = Math.max(counter, Number(match[1]) + 1);
    });
    return counter;
  }
  async function importDataBackup(file) {
    if (!requireAdmin()) return;
    if (!file) return;
    let backup;
    try {
      backup = JSON.parse(await file.text());
    } catch (error) {
      console.error('Backup file could not be parsed.', error);
      toast('Ba a iya karanta fayil ɗin ba. Tabbatar cewa JSON ɗinsa ya inganta.', 'error');
      return;
    }
    if (!validateBackup(backup)) {
      toast('Tsarin ajiyar bayanan bai dace da HEFZ|TECH ba ko kuma bayanansa sun lalace.', 'error');
      return;
    }
    const mode = ui.importMode.value;
    const imported = {
      inventory: mode === 'merge' ? mergeById(state.inventory, backup.inventory) : backup.inventory,
      transactions: mode === 'merge' ? mergeById(state.transactions, backup.transactions) : backup.transactions,
      credits: mode === 'merge' ? mergeById(state.credits, backup.credits) : backup.credits,
      history: mode === 'merge' ? mergeById(state.history, backup.history) : backup.history,
      items: mode === 'merge' ? state.items : backup.items,
      stats: mode === 'merge' ? state.stats : backup.stats,
      nextInvoiceNumber: importedInvoiceCounter(backup, mode)
    };
    const savedState = { ...imported, products: imported.inventory, activeTab: 'pos' };
    const oldValues = [STORAGE_KEY, HISTORY_KEY, INVOICE_COUNTER_KEY].map((key) => localStorage.getItem(key));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedState));
      localStorage.setItem(HISTORY_KEY, JSON.stringify(imported.history));
      localStorage.setItem(INVOICE_COUNTER_KEY, String(imported.nextInvoiceNumber));
    } catch (error) {
      console.error('Backup restore could not be committed to local storage.', error);
      [STORAGE_KEY, HISTORY_KEY, INVOICE_COUNTER_KEY].forEach((key, index) => {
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
      const canvas = await window.html2canvas(ui.receiptContainer, { backgroundColor: '#ffffff', scale: Math.min(3, Math.max(2, devicePixelRatio || 1)), useCORS: true, logging: false });
      const blob = await new Promise((resolve, reject) => canvas.toBlob((image) => image ? resolve(image) : reject(new Error('Image encoding failed')), 'image/png'));
      const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `Arewa-Receipt-${state.receipt.id.replace('#', '')}.png`; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      ui.exportStatus.textContent = 'An sauke rasiti. Za ka iya aika hoton ta WhatsApp.'; toast('An sauke rasiti a matsayin hoto.');
    } catch (error) { console.error('Receipt export failed.', error); ui.exportStatus.textContent = 'An samu matsala wajen fitar da hoton.'; toast('Ba a iya fitar da hoton rasiti ba.', 'error'); }
    finally { ui.exportButton.disabled = false; }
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
  ui.exportBackup.addEventListener('click', exportDataBackup);
  ui.chooseBackup.addEventListener('click', () => { if (requireAdmin()) ui.backupFile.click(); });
  ui.backupFile.addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    importDataBackup(file);
  });
  ui.roleSwitch.addEventListener('click', () => { ui.roleModal.hidden = false; });
  ui.roleModal.querySelectorAll('[data-role]').forEach((button) => {
    button.addEventListener('click', () => {
      state.role = button.dataset.role === 'sales' ? 'sales' : 'admin';
      ui.roleModal.hidden = true;
      applyRole();
      renderAll();
      toast(state.role === 'admin' ? 'An shiga a matsayin Admin.' : 'An shiga a matsayin Sales Boy.');
    });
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
  document.querySelectorAll('.sidebar-nav-button[data-view]').forEach((button) => button.addEventListener('click', () => switchTab(button.dataset.view)));
  document.querySelectorAll('[data-close-dialog]').forEach((button) => button.addEventListener('click', () => { button.closest('[role="dialog"]').hidden = true; }));
  [ui.historyModal, ui.roleModal, ui.installModal].forEach((dialog) => dialog.addEventListener('click', (event) => { if (event.target === dialog && (dialog === ui.historyModal || dialog === ui.roleModal)) dialog.hidden = true; }));
  let deferredInstallPrompt = null;
  const hideInstallModal = () => { ui.installModal.classList.add('hidden'); ui.installModal.setAttribute('aria-hidden', 'true'); };
  const showInstallModal = () => { ui.installModal.classList.remove('hidden'); ui.installModal.removeAttribute('aria-hidden'); };
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); deferredInstallPrompt = event; showInstallModal(); });
  window.addEventListener('appinstalled', () => { deferredInstallPrompt = null; hideInstallModal(); toast('An shigar da HEFZ|TECH Retail a na’urarka.'); });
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
  window.addEventListener('storage', (event) => { if (event.key === STORAGE_KEY || event.key === HISTORY_KEY || event.key === INVOICE_COUNTER_KEY) { load(); renderAll(); } });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('Service worker registration failed.', error));
  load();
  const latestTransaction = state.transactions[state.transactions.length - 1];
  if (latestTransaction) state.receipt = { id: `#${latestTransaction.id}`, date: latestTransaction.createdAt, formattedDate: latestTransaction.formattedDate || receiptTimestamp(new Date(latestTransaction.createdAt)), payment: latestTransaction.payment, customer: latestTransaction.customer, items: latestTransaction.items, totals: { gross: latestTransaction.gross, discount: latestTransaction.discount, net: latestTransaction.net }, archived: true };
  else state.receipt.id = '#AR-000000';
  ui.receiptId.textContent = state.receipt.id; ui.receiptDate.textContent = dateTimeLabel(state.receipt.date); ui.receiptSeal.textContent = `SEALED ${state.receipt.id.replace('#', '')}`;
  renderAll(); resizeCanvas(); particles = Array.from({ length: MAX_PARTICLES }, () => new Particle3D()); animateCanvas();
})();
