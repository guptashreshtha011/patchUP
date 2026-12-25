# patchUP

> **115+ everyday Android tools in one app, because nobody wants 17 different ad-filled apps just to scan a PDF and compress a passport photo.**

Built by **OCT8\*** (mostly fueled by caffeine, USB-C debugging, and refusing to pay ₹499/month for a PDF signer).

---

## Why does this exist?

You know the drill:
- You need to merge 2 PDFs → Google it → upload your ID to a shady website → get 4 popups → close tab.
- You need to scan a QR code → accidentally open 3 wrong apps.
- You need to make a quick invoice → suddenly you're in a spreadsheet fighting borders at 1 AM.

**patchUP** fixes that. It’s an offline-first Android utility belt packed into a single clean app with zero ads and zero sketchy uploads.

*(Okay, fine—Background Remover needs internet to load. We're honest about it.)*

---

## What's Inside (115+ Tools & Counting)

- **Document & PDF Studio** — Scan docs, merge/split/organize pages, sign PDFs, convert Images ↔ PDF.
- **Camera & QR / Barcode Scanner** — Live native scanning with working torch (yes, we actually fixed it), UPI/Wi-Fi/URL detection, and readable City/State/Country location stamps.
- **Invoice Generator** — Create clean PDF invoices with GST/tax splits, custom templates, and a **Pay via UPI QR code** so clients have fewer excuses.
- **NFC Studio** — Read, write, and copy NFC tags right from your phone (assuming your phone actually has an NFC chip).
- **Private Wallet Vault** — Keep cards, IDs, UPI IDs, and notes locked locally on your phone with a sleek stacked-card deck UI.
- **Image, Media & Everyday Tools** — Compress to exact KB, resize, crop, memes, stickers, passport photos, background remover *(needs internet)*, text & security utilities, calculators, and more.

---

## Tech Stack

- **Frontend:** React + TypeScript + Vite
- **Mobile Shell:** Capacitor (Android)
- **Native Goodies:** ML Kit Barcode Scanning, NFC, Geolocation, Camera, Filesystem, Share
- **UI Vibe:** Neo-brutalist (sharp borders, offset shadows, Dark & Light mode)
- **Error Messages:** Written for actual humans, not stack-trace enthusiasts.

---

## Run It Yourself

```bash
# 1. Install dependencies
npm install

# 2. Build the web app
npm run build

# 3. Sync with Android
npx cap sync android

# 4. Open in Android Studio & hit Run
npx cap open android
