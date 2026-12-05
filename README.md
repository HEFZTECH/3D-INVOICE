# 🧾 HEFZ|TECH Retail — Offline-First POS, Inventory & Debt Management System

**HEFZ|TECH Retail** is a modern, bilingual (**Hausa & English**) offline-first Point of Sale (POS), inventory tracking, and customer debt ledger web application built specifically for local commerce and retail businesses.

🔗 **Live Demo:** [(https://hefztech.github.io/3D-INVOICE/)

---

## ✨ Key Features

### ⚡ Point of Sale (POS) & Invoicing
- **Fast Checkout Counter:** Add items from inventory, adjust quantities, apply line-item discounts, and calculate gross/net totals automatically.
- **Unique Monotonic Receipt IDs:** Persistent counter (`#AR-XXXXXX`) stored in `localStorage` ensures zero ID collisions across sessions and backups.
- **12-Hour Timestamp Formatting:** Clear, localized date and 12-hour (`AM/PM`) time formatting on all customer receipts.
- **Thermal & A4 Print Ready + Image Export:** Dedicated `@media print` styling for clean paper printing alongside one-click receipt image generation for easy sharing via WhatsApp.

### 📦 Inventory & Stock Control
- **Product Registration:** Manage product names, selling prices (`₦`), stock quantities, expiry dates, and low-stock alert thresholds.
- **Automated Stock Deduction:** Automatically deducts sold quantities from inventory upon checkout and alerts store owners when stock runs low.

### 📓 Customer Debt Ledger (*Littafin Bashi*)
- **Credit Sales Tracking:** Seamless toggle between **Cash** (*Kudi Hannu*) and **Credit/Debt** (*Saka a Bashi*) during checkout.
- **Debt History & Balances:** Tracks customer names, phone numbers, initial debt, partial/full payments, and remaining balances.

### 🔐 Role-Based Access & Security
- **Admin vs. Sales Boy Modes:** Restricts sensitive store configurations and inventory edits to the Admin role while giving Sales Boys streamlined access to the POS counter.
- **Customizable 4-Digit PIN:** Admin mode is protected by a 4-digit PIN stored locally and included in encrypted/structured backups, with a dedicated **Admin Settings Modal** to update store details and PIN anytime.

### 💾 Offline Persistence & Smart Data Backup
- **100% Offline-Ready:** Powered by browser `localStorage` so businesses can operate smoothly without internet connectivity.
- **Export & Smart Restore (Merge / Replace):** Export all sales, inventory, debt records, and store settings to a `.json` backup file, and restore them using either **Smart Merge** (deduplicating records) or **Full Replace** with schema validation.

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

> **Default Admin PIN:** `contact me` *(Can be changed anytime inside **⚙️ Saituna / Settings** while in Admin mode).*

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
