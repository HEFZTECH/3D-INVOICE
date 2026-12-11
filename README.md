# 🧾 HEFZ|TECH Retail — Offline-First POS, Inventory & Debt Management System

**HEFZ|TECH Retail** is a modern, bilingual (**Hausa & English**) offline-first Point of Sale (POS), inventory tracking, and customer debt ledger web application built specifically for local commerce and retail businesses.

🔗 **Live Demo:** [(https://hefztech.github.io/3D-INVOICE/)

---

## ✨ Key Features

### ⚡ Point of Sale (POS) & Invoicing
- **Fast Checkout Counter:** Add items from inventory, scan product barcodes with a camera or keyboard-wedge scanner, adjust quantities in the cart, apply line-item discounts, and calculate gross/net totals automatically.
- **Three-way reconciliation:** Record cash, bank transfer/POS, and credit separately; the dashboard shows total sales, cash received, bank received, and outstanding debt.
- **Unique Monotonic Receipt IDs:** Persistent counter (`#AR-XXXXXX`) stored in `localStorage` ensures zero ID collisions across sessions and backups.
- **12-Hour Timestamp Formatting:** Clear, localized date and 12-hour (`AM/PM`) time formatting on all customer receipts.
- **Thermal & A4 Print Ready + Image Export:** Dedicated `@media print` styling for clean paper printing alongside one-click receipt image generation for easy sharing via WhatsApp.

### 📦 Inventory & Stock Control
- **Product Registration:** Manage product names, barcodes, selling prices (`₦`), stock quantities, expiry dates, and low-stock alert thresholds.
- **Automated Stock Deduction:** Automatically deducts sold quantities from inventory upon checkout and alerts store owners when stock runs low.
- **Actionable alerts and edits:** Low-stock badges show units remaining, expiry badges show days and date, and Admins can update an item's sale price and stock from its inventory row. Products with zero tracked stock cannot be added to a real sale.

### 📓 Customer Debt Ledger (*Littafin Bashi*)
- **Credit Sales Tracking:** Track cash and transfer transactions alongside **Credit/Debt** (*Saka a Bashi*) during checkout.
- **Debt History & Balances:** Tracks customer names, phone numbers, initial debt, partial/full repayments, and remaining balances. Initial deposits and later repayments can be recorded as Cash or Transfer and reconcile to the matching daily total.

### 🔐 Role-Based Access & Security
- **Admin vs. Sales Boy Modes:** Administrative controls are removed from the Sales Boy view. Sales Boys can use the POS and daily receipt archive without accessing settings, backups, product deletion, cost prices, or profit metrics.
- **Receipt voiding and audit trail:** Recent receipts can be voided with a required reason. Voids restore tracked stock, reverse the sale from current-day totals, remain in the archive, and appear in the Admin audit log. Credit receipts with later collections cannot be voided.
- **High-impact confirmations:** Clearing a cart and recording a credit sale require explicit bilingual confirmation.
- **Training mode:** Sales Boys can practice in a separate in-memory cart and print sample-watermarked receipts without recording sales, changing stock, or consuming real receipt numbers.
- **First-run Admin PIN:** Create a private 4-digit PIN on first launch and save the one-time per-install recovery code. There is no shared/default PIN.
- **Device activation:** A seven-day full-access trial is tied to a persistent installation timestamp and Device ID. `keygen.html` generates the matching offline SHA-256 activation key.

### 💾 Offline Persistence & Smart Data Backup
- **100% Offline-Ready:** Powered by browser `localStorage` so businesses can operate smoothly without internet connectivity.
- **Export & Smart Restore (Merge / Replace):** Export all sales, inventory, debt records, and store settings to a `.json` backup file, and restore them using either **Smart Merge** (deduplicating records) or **Full Replace** with schema validation.
- **Quick Share Backup:** Create a JSON backup and share it through the device's native share sheet, or download it for WhatsApp/email when file sharing is unavailable. A reminder appears every three days without a backup.
- **WhatsApp sharing:** Share a receipt image through the native share sheet where supported, or send formatted receipt text to a Nigerian phone number.

---

## 🛠️ Tech Stack

- **Frontend:** HTML5, CSS3 (Custom Responsive UI & `@media print` optimization), Vanilla JavaScript (ES6+)
- **Storage & Persistence:** Browser `localStorage` API with JSON serialization
- **Hosting & Deployment:** Netlify

---

## 🚀 Getting Started (Local Setup)

1. **Clone the repository:**
   ```bash
   git clone https://github.com
   ```
2. **Navigate to the project directory:**
   ```bash
   cd YOUR-REPO-NAME
   ```
3. **Run the application:**
   Open `index.html` directly in any modern web browser (Chrome, Edge, Firefox, Safari) or serve it using a local server like VS Code Live Server.

> On first launch, create your own Admin PIN and keep the displayed Recovery Code outside this device. The PIN is not reset to a shared default.

> **Local-only security note:** Financial cost/profit values are obfuscated in the localStorage JSON, but this is not encryption against a determined user with DevTools or access to the running app. Offline device activation is also client-side: the salt must be present in both `app.js` and `keygen.html`, so production-grade license enforcement requires a server-side verifier and a private server-held secret.

---

## 📸 Screenshots

*(Tip: Upload 2–3 screenshots of your Dashboard, POS Receipt, and Inventory/Debt Ledger into an `assets/` folder in your repo and link them here)*
```markdown
![Dashboard Preview](./assets/dashboard.png)
![Receipt Preview](./assets/receipt.png)
```

---

## 👨‍💻 Author

**HEFZ|TECH** — *Web & Mobile App Developer (Kano, Nigeria)*  
Building practical, offline-resilient software solutions tailored for real-world commerce.
