# Datamak Technologies E-Commerce System

A full-stack e-commerce platform for Datamak Technologies with three frontends:

| App | Description | Local URL |
|---|---|---|
| **Admin Panel** | Inventory, orders, queries, sales dashboard | http://localhost:5175 |
| **Customer Web App** | React storefront for browsing and ordering | http://localhost:5173 |
| **Mobile Web App** | Mobile-optimised customer experience | http://localhost:5174 |

---

## Requirements

- **Node.js** v18 or newer — download from https://nodejs.org
- A terminal (Command Prompt, PowerShell, or macOS Terminal)

Check you have Node installed:
```bash
node -v   # should print v18.x.x or higher
npm -v    # should print 9.x.x or higher
```

---

## Quick Start (first time)

### 1. Install dependencies
Open your terminal in this folder and run:
```bash
npm install
```

### 2. Start all three apps at once (recommended)

**On Windows:**
```
start-all.bat
```

**On macOS / Linux:**
```bash
./start-all.sh
```

This opens three browser tabs automatically.

---

## Start each app individually

### Admin Panel (http://localhost:5175)
```bash
npm run dev:admin
```
Then open http://localhost:5175 in your browser.

### Customer Web App (http://localhost:5173)
```bash
npm run dev:web
```
Then open http://localhost:5173 in your browser.

### Mobile App (http://localhost:5174)
```bash
npm run dev:mobile
```
Then open http://localhost:5174 in your browser.

---

## First-time login

### Admin Panel
1. Open http://localhost:5175
2. Fill in **Register admin** with your details
3. Password must be at least 6 characters with a number and special character
4. Click **Register admin**, then **Already have account, login**
5. Login with the same details

### Customer Web App & Mobile App
1. Open http://localhost:5173 (web) or http://localhost:5174 (mobile)
2. Register a customer account on the login page
3. Login to browse inventory and place orders

---

## Firebase (optional)

Firebase is pre-configured and **optional** — all three apps run fully offline without it. When Firebase is not connected, data is stored locally in the browser (localStorage / sessionStorage).

To connect Firebase:
- The config in `firebase/config.js` is already set up for the `ict-ecommerce` project
- If you have access to the Firebase project, the apps will automatically sync data

---

## Inventory photos

All product photos are stored in:
```
Admin/assets/inventory-photos/
```
These are referenced directly by filename and must stay in that location. Do **not** move or rename the photos folder.

---

## Project structure

```
ict-commerce-suite/
├── Admin/                  Admin panel (Vite, plain JS)
│   ├── admin.js            Main dashboard logic
│   ├── auth.js             Login & registration
│   ├── validations.js      Input validation utilities
│   ├── admin.css           Styles
│   ├── dashboard.html      Main dashboard page
│   ├── login.html          Admin login page
│   └── assets/
│       └── inventory-photos/   Product images
├── Client/                 Mobile web app (Vite, plain JS)
│   ├── mobile.js           Main mobile app logic
│   ├── mobile.css          Mobile styles
│   ├── index.html          App shell
│   └── mobile-login.html   Login page
├── React App/              Customer web app (Vite + React)
│   └── src/
│       ├── App.jsx         Main React app
│       ├── Login.jsx       Customer login/register
│       └── styles.css      App styles
├── firebase/               Shared Firebase config & catalog
│   ├── config.js           Firebase project config
│   ├── catalog.js          Product categories and utilities
│   └── seed.mjs            Optional: seed Firestore with demo data
├── start-all.sh            Start all three apps (macOS/Linux)
├── start-all.bat           Start all three apps (Windows)
├── package.json            Root scripts
└── README.md               This file
```

---

## Troubleshooting

**Port already in use?**
```bash
# Kill the process on a port (replace 5175 with your port)
npx kill-port 5175
```

**Blank page / no data?**
- The app works without Firebase — data is local to your browser session
- Try a hard refresh: Ctrl+Shift+R (Windows) / Cmd+Shift+R (Mac)

**"Cannot find module" error?**
```bash
npm install
```

**Photos not showing?**
- Make sure you're running via `npm run dev:admin`, not by opening the HTML file directly
- Direct file opening (`file://`) doesn't work with Vite-served assets

---

## Available npm scripts

| Command | Description |
|---|---|
| `npm run dev:admin` | Admin panel on port 5175 |
| `npm run dev:web` | Customer web app on port 5173 |
| `npm run dev:mobile` | Mobile app on port 5174 |
| `npm run build:admin` | Build admin for production |
| `npm run build:web` | Build web app for production |
| `npm run build:mobile` | Build mobile app for production |
