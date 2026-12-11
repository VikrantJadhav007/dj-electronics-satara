# DJ Electronic's Satara – Website & Admin Portal

Multilingual (English / हिंदी / मराठी) website with an admin portal to manage all content.

## Requirements
- Node.js 18 or newer (no extra packages needed)

## First-time setup
```
npm run set-password     # choose the admin password (min. 8 characters)
npm start                # starts the website
```
- Website: http://localhost:8080/
- Admin portal: http://localhost:8080/admin/

Use a different port with the `PORT` environment variable.

## What the admin can manage
| Admin section | Controls |
|---|---|
| Enquiry Inbox | Every website enquiry: status (New → Booked → Done), private notes, call/WhatsApp buttons, search, CSV export for Excel, delete old enquiries |
| Booking Calendar | Click dates to mark Available / Few slots left / Booked – visitors see it in “Book a Date” |
| Business Info | Name, owner, phone, WhatsApp, email, address, map, logo, QR code, default language |
| Tabs & Sections | Show/hide and re-order page sections and menu tabs, rename menu items |
| Home Banner | Intro text, main photo, small photos, highlight tags |
| Welcome Sound | First-visit welcome screen, DJ intro, spoken welcome, mantra (text, duration, optional MP3 recordings), on/off, play again for everyone |
| Products | Add/edit/hide/re-order products, photos, categories (filter buttons) |
| Services & Steps | Service cards (with icon) and “How it works” steps |
| Gallery | Photos, captions, tile size |
| Videos | YouTube / Instagram Reel links (section hidden while empty) |
| Reviews | Genuine customer reviews and your Google review link (section hidden while empty) |
| Festivals | Occasion tags beside the enquiry form |
| Website Texts | Every heading, button and WhatsApp message, in all 3 languages |
| Account & Backup | Change password, restore automatic backups, export/import content |

Every text field has English, Hindi and Marathi. Empty Hindi/Marathi falls back to English.

## Files
- `data/content.json` – all website content (written by the admin portal; `data/content.js` is generated from it)
- `data/backups/` – automatic copy before each save (last 30)
- `uploads/` – images uploaded from the admin portal
- `data/enquiries.json` – enquiries from the website form (personal data – never served to visitors; delete old ones regularly)
- `data/admin.json` – password hash (never served to visitors; **do not share or commit**)

## Admin portal on GitHub Pages (GitHub mode)
When the site runs on GitHub Pages there is no server, so the admin portal logs in with a GitHub access token instead of a password.
Every **Save changes** becomes one commit to the repository, and the live site updates in about 1–2 minutes (the admin shows "Live now" when it is).

One-time setup – create a token:
1. GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate new token.
2. Repository access: **Only select repositories** → this website's repository.
3. Permissions → Repository permissions → **Contents: Read and write**. Set an expiry (e.g. 90 days).
4. Open `/admin/` on the live site, paste the repository (`owner/name`) and the token.

**Optional – log in with a password instead of the token:** after logging in with the token, open Account & Backup → 🔑 Admin password and set a password (at least 12 characters, e.g. a short sentence).
The token is then encrypted with that password (AES-256-GCM, PBKDF2 600,000 rounds) and saved as `data/admin-key.json`. Because that file is public, the password must be long and not used anywhere else.
When the token expires, log in once with a new token and set the password again.

Security: the token stays only in that browser and is sent only to api.github.com. Never share it in chat, email or WhatsApp. Use Log out on shared computers. If a token leaks, delete it on GitHub immediately.
In GitHub mode the Enquiry Inbox is not available (no server to store enquiries – WhatsApp still works); password and server backups are replaced by GitHub's version history.

If you also edit locally (`npm start`), run `git pull` before pushing so online admin changes are not overwritten.

## Hosting notes
- The site must run with `npm start` on a host that supports Node.js (VPS, Render, Railway, etc.) for the admin portal to work.
  Static-only hosting shows the website but cannot save admin changes.
- Use HTTPS in production (e.g. behind Nginx/Caddy or the host's built-in TLS) so the admin password is encrypted in transit.
- Back up `data/` and `uploads/` regularly.
- Forgot the password? Run `npm run set-password` again on the server.

## LED Studio extras
- **Name Board** – visitors type their mandal/event name and see it scroll on a pixel LED board.
- **Download image** / **Share design** – saves a branded PNG or shares a link that reopens the exact design.

## Install as app + offline (PWA)
- Visitors see an **Install App** banner (after ~20 s) and a footer button. Android/Chrome installs with one tap; iPhone shows "Share → Add to Home Screen" steps.
- `sw.js` saves the site on the phone: page and `data/` are fetched fresh when online (Admin changes appear at once) and the saved copy is used offline. Admin, API, videos and maps are never stored.
- Works only over HTTPS (GitHub Pages, or the custom domain with "Enforce HTTPS").
- Changing image files that keep the same name: bump `VERSION` in `sw.js` so phones refresh them.

## Welcome sound (first visit)
Browsers block sound until the visitor taps, so first-time visitors see a welcome screen with **“Enter with sound”**.
The sequence is: DJ intro → spoken “Welcome to DJ Electronic's Satara” → “श्री स्वामी समर्थ, जय जय स्वामी समर्थ” for 15 s (adjustable) → fade out.
Without uploaded recordings the device's built-in voice is used (quality depends on the phone/computer).
For the best result upload your own MP3 recordings in **Admin → Welcome Sound**. Test any time by adding `?welcome=1` to the site address.
