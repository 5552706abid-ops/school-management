# School Portal — School Management System

A complete, standalone school management website. It runs on your own hosting
with your own web address. No third-party branding anywhere — the name
"School Portal" is just the default; change it to your school's name in
**Settings** after first login.

## What is inside

- **Two separate portions:** Boys and Girls (opens on Boys,
  "All Portions" shows combined totals). Every list, count and report
  follows the selected portion. Old records from a removed portion are
  kept safely as Unassigned for Admin to place into Boys/Girls.
- **Modules:** Dashboard, Students, Teachers, Fees, Attendance,
  Staff Attendance, Exams & Results, Timetable, Library, Transport,
  Payroll, Accounts, Homework, Admission Inquiries,
  Calendar & Events, Notice Board, Leave Applications,
  Messages & Requests, Reports, Settings.
- **Logins:** click your name tile on the login screen (Office and
  Teachers), then enter your password. Admin, Principal, Accountant,
  Reception, plus an individual
  username/password for every teacher, created in the Add Teacher form
  together with the teacher's in-charge class(es) and teaching
  classes/subjects. Passwords are stored hashed, never in plain text.
- **Teacher account:** sees only their in-charge class students,
  present/absent, that class's fees, results of classes they teach,
  their own timetable and messages. Teachers mark their own attendance
  (check-in/check-out, automatic Present/Late) after logging in.
- **Timetable:** Admin/Principal manage it class-wise and teacher-wise.
  A saved period appears in that teacher's account automatically with a
  notification. Clash warning included.
- **Messages & Requests:** teachers and Admin/Principal message each
  other inside the system; requests can be approved/rejected with a reply.
- **Auto Employee ID:** EMP-001, EMP-002... never reused. Prefix and
  starting number are in Settings.
- **Student photo:** add the student's photo at admission time in the
  Add/Edit Student form (preview shown, auto resized/compressed). The
  photo appears in the student list, student profile and ID card print;
  initials are shown when there is no photo.
- **Printing:** fee challan, report card, student ID card, salary slip
  and reports, each with school logo and portion name. Every document
  has 5 formats; the format you select once in Settings → Printers is
  saved permanently on the server and every print uses that design
  until you change it. The fee challan always prints 3 copies on one
  A4 page — School Copy, Parent Copy, Record Copy — with dashed cut
  lines.
- **Printer add/connect:** Settings → Printers has a prominent
  "Add Printer / Connect Printer (USB Permission)" button. In Chrome,
  give permission and select your USB printer; its name is saved as
  the permanent default printer, with a Test Print button. Honest
  note: a website cannot list all Windows printers or print silently
  without the dialog (browser security) — it only receives the USB
  device you select after permission. For a normal A4/Wi-Fi printer,
  pressing Print opens the dialog and the connected printer shows
  there automatically; just press Print.
- **Settings:** school name, tagline, logo upload, theme colour, classes,
  subjects, school start time and late grace, office logins, sample data,
  one-click backup download/import.

## First run

The first time the site opens, it asks you to create the **Admin account**
(school name, your name, username, password). There are no default
passwords. After that:

1. Settings → upload your school logo, set school name/timing.
2. Settings → create Principal / Accountant / Reception logins.
3. Teachers → Add Teacher (assign in-charge class + teaching classes +
   teacher username/password in the same form).
4. Students → add students, or load **Sample Data** from the Dashboard
   to try everything first (remove it later from Settings; real records
   are not touched).

Sample data teacher logins (only after loading sample data):
`imran.shahid`, `saima.tariq`, `muhammad.bilal`, `rabia.khan`,
`faisal.mehmood` — password `teacher123` for all sample teachers.
Remove sample data before real use.

---

# Going live for FREE — your own web address

You need **one free account in your own name** (Render). Everything else
in this folder is ready to deploy. Nobody can create that account for
you — it must be yours, so the website and data belong to you.

## Route 1 (simplest, fully free): `yourname.onrender.com`

1. Go to **render.com** and create a free account (sign up with Google
   or email).
2. Put this folder on GitHub (free account at github.com → New
   repository → upload these files), **or** use Render's manual deploy
   options. The GitHub way is easiest for future updates.
3. In Render: **New → Web Service** → connect your GitHub repository.
4. Settings: Runtime **Node**, Build Command `npm install`,
   Start Command `npm start`, Instance Type **Free**.
5. Click **Create Web Service**. After a few minutes your website is
   live at an address like `https://school-portal.onrender.com`
   (you choose the name part; if it is taken, pick a variation).
   HTTPS is automatic and free.
6. Open the address, create your Admin account, and start.

### Important free-plan limits (read this)

- The free service **sleeps after ~15 minutes** without visitors. The
  first visit after sleeping takes about 30–60 seconds to wake up.
  After that it is normal speed.
- The free disk is **temporary**: files saved on the server (the JSON
  database) can be **lost when the service restarts or redeploys**.
  Do one of these to protect your data:
  - **Best (free): connect a free Neon database** — see below. Then
    data is permanent even on the free plan.
  - Or download a backup regularly: **Settings → Download Backup**,
    and import it back if ever needed.

### Free permanent database (Neon, ~3 minutes)

1. Go to **neon.tech**, create a free account, create a project.
2. Copy the **connection string** it shows (starts with `postgresql://`).
3. In Render: your service → **Environment** → Add Environment
   Variable: Key `DATABASE_URL`, Value = that connection string.
4. Save — Render restarts the service and your data now lives in Neon
   permanently, shared across all devices and logins.

(Only the `pg` package is used for this; without `DATABASE_URL` the app
stores data in `data/db.json`, which is fine on a VPS or your own PC.)

## Route 2 (free, looks like your own domain): `yourname.pp.ua`

`.pp.ua` domains are free to register and renew. Suggested names to try
(availability is checked at registration — nothing is reserved):
`schoolportal.pp.ua`, `myschoolportal.pp.ua`, or your school's name,
e.g. `brightfutureschool.pp.ua`.

Honest notes first:

- Activation needs **your own phone number / Telegram** — only you can
  do this step.
- Registration details are **publicly visible (WHOIS)**.
- The free registry restricts **commercial use**; for a school office
  system it is commonly used, but if you later sell this software,
  buy a proper domain.
- You still host the website on Render (Route 1); the `.pp.ua` name
  just points to it.

Steps:

1. Register the name at a `.pp.ua` registrar (search "pp.ua domain
   registration"), activate it with your phone/Telegram.
2. In Render: your service → **Settings → Custom Domains → Add** →
   enter your domain (e.g. `schoolportal.pp.ua`).
3. Render shows you a **CNAME target** (like
   `school-portal.onrender.com`). In your domain's DNS panel add:
   - Type: `CNAME`, Host/Name: `@` (or `www`), Value: the Render target.
   - If `@` CNAME is not allowed, use `www` and set a redirect, or use
     the registrar's ALIAS/ANAME option if offered.
4. Wait for DNS (minutes to a few hours). Render issues a free HTTPS
   certificate automatically. Your site now opens at your own address.

## Later: a paid domain (.pk / .com)

When you want a fully professional address (roughly Rs 2,000–4,000/year
for `.pk`, similar for `.com`): buy it from any registrar, then repeat
the Custom Domains steps above — add the domain in Render, create the
CNAME record it shows, wait for DNS, HTTPS is automatic. Nothing in
the code changes.

## Other free subdomain options

`netlify.app` and `pages.dev` addresses are for static sites only; this
system needs a server and database (logins, shared data), so Render
(or Railway / a VPS) is the right free home for it.

---

# Running locally / on a VPS

Requirements: Node.js 18 or newer. No build step.

```bash
npm install
npm start
# open http://localhost:3000
```

Environment variables (see `.env.example`): `PORT`,
`DATABASE_URL` (optional PostgreSQL), `DATA_DIR` (optional JSON folder).

Docker (VPS):

```bash
docker build -t school-portal .
docker run -d -p 3000:3000 -v school-data:/app/data school-portal
```

On a VPS put a reverse proxy (Caddy/Nginx) in front for your domain and
HTTPS, and keep the `data` folder (or use `DATABASE_URL`) backed up.

## Data & safety notes

- All data is in one place: PostgreSQL (`DATABASE_URL`) or
  `data/db.json`. Back it up with Settings → Download Backup.
- Teacher data scoping is enforced on the server: a teacher's browser
  only ever receives their own class/fees/results/timetable/messages.
- Change sample/office passwords after setup; disable logins of staff
  who leave (Settings → Office Logins, Teachers → Edit → Login active).

## Deploy on Vercel (free, server-connected)

This package is Vercel-ready: `api/index.js` is the serverless entry and
`vercel.json` routes every request to it (API + pages + assets), so all
users (Admin, Principal, teachers on mobile/computer) share one live
system. No third-party branding/strip on the site.

1. Push these files to a GitHub repository (keep the folder structure):
   `server.js`, `package.json`, `vercel.json`, `api/index.js`,
   `public/index.html`, `public/app.js`, `public/styles.css`,
   `public/favicon.svg` (README/Dockerfile/render.yaml optional).
2. Create a free Neon database at neon.tech and copy its PostgreSQL
   connection string. This keeps school data permanent — without it,
   serverless storage is temporary and data will be lost.
3. On vercel.com choose **Add New → Project**, import the GitHub repo.
   Framework preset: **Other**. No build command needed.
4. In **Environment Variables** add `DATABASE_URL` with the Neon
   connection string (Production). Never share this value in chat.
5. Click **Deploy**. Open the `*.vercel.app` address, create the Admin
   account on first visit, then set school name/logo in Settings and
   add teachers with their in-charge classes and logins.
6. Optional: add your own domain later in Vercel → Settings → Domains.

Local run stays the same: `npm install` then `npm start`
(http://localhost:3000). Netlify note: this layout targets Vercel;
for Netlify use a Node host (Render/Railway/Hostinger Node) with
`npm start` and the same `DATABASE_URL`.

## Full system (2026-12-31 upgrade)
Matches the full School Management System: login tiles for Admin, Principal, Vice Principal, Head Teacher, Matric/Junior/Female Coordinators, Accountant, Reception, extra office users and teachers (in-charge class label); grouped sidebar; 5 themes + dark mode; Boys/Girls portions; students with admission photo, bulk CSV import and promotion; teachers with auto Employee ID; fees name list with details, auto monthly challans, 3 copies on one A4 (School/Parent/Record), WhatsApp-to-parent; name-wise attendance with Mark All Present; exams with positions and report cards; class/teacher timetable with clash warning; library issue/return with fines; transport capacity/document expiry; salaries Principal-only with absent deduction (Sat/Sun/holidays excluded), Principal approves, Accountant pays; expenses with month-end report; accounts, calendar, notices, leaves, staff attendance with auto-Absent and month-end report, homework, admission inquiries, messages/notifications; student ID cards in 9 formats incl. Classic/Modern Portrait/Landscape with whole-class sheet; permanent print formats; Add/Connect Printer (WebUSB permission); Settings for logo, themes, holidays, module toggles, users/roles, backup and sample data. No Islamic portion, no Inventory, no biometric. Deploy on Vercel with Neon DATABASE_URL (see above); login persists until Logout.
