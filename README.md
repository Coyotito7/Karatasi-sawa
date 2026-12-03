# Karatasi Sawa

**Karatasi Sawa** ("Documents in Order") is a mobile-first web platform that gives Kenyans clear checklists for government processes, such as replacing a lost ID or transferring a vehicle logbook. Each checklist covers what to carry, what to pay and where to go.

> This is a university web development project. It is **not** an official government website. Fees and requirements change, so always confirm with the relevant agency or eCitizen before you pay or travel.

## What changed in version 2

| | Version 1 | Version 2 (this version) |
|---|---|---|
| Data | `data.json` fetched by the browser | SQLite database behind a JSON API |
| Server | Any static file server | Node.js + Express |
| Contact form | Validated, nothing sent | Validated in the browser **and** on the server, then stored |
| Editing services | Edit the file by hand | Admin API (token protected) |
| Front end | Plain, app-style | Public-service portal style: flag-colour stripe, serif headings, bordered panels, breadcrumbs, print layout |

## Tech stack

- **Front end:** HTML5, vanilla CSS3, vanilla JavaScript (ES6). No framework, no build step.
- **Back end:** Node.js 18+, [Express 5](https://expressjs.com/), [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) (SQLite), [helmet](https://helmetjs.github.io/) (security headers) and [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit).

## Project structure

```
karatasi-sawa/
├── package.json
├── server/
│   ├── server.js          Express app: static files + /api routes
│   ├── db.js              SQLite schema and all SQL queries
│   ├── validate.js        Server-side input validation
│   ├── seed.js            Loads services.json into the database
│   └── data/
│       └── services.json  Seed data (the starting set of services)
└── public/                Everything the browser downloads
    ├── index.html         Home: hero, search, quick links
    ├── services.html      Directory with search and agency filter
    ├── checklist.html     Template filled from the API (?service=<id>)
    ├── about.html
    ├── contact.html
    ├── 404.html
    ├── favicon.svg
    ├── css/styles.css
    └── js/app.js
```

The SQLite file (`server/data/karatasi.db`) is created on first run and is not part of the download.

## Running it

You need [Node.js](https://nodejs.org/) 18 or newer.

```bash
npm install
npm start
```

Then open <http://localhost:3000>.

On the first start the server creates the database and loads the four sample services from `server/data/services.json`. Use `npm run dev` to restart automatically when you edit server files.

### Configuration (environment variables)

| Variable | Default | Purpose |
|----------|---------|---------|
| `PORT` | `3000` | Port to listen on |
| `ADMIN_TOKEN` | *(unset)* | Enables the admin API. Pick a long random string. |
| `DB_PATH` | `server/data/karatasi.db` | Where the SQLite file lives |
| `TRUST_PROXY` | *(unset)* | Set to `1` when deployed behind a reverse proxy so rate limiting sees real visitor IPs |

Examples:

```bash
# macOS / Linux
ADMIN_TOKEN=change-me-to-something-long npm start

# Windows PowerShell
$env:ADMIN_TOKEN="change-me-to-something-long"; npm start
```

### If `npm install` fails

`better-sqlite3` ships ready-made binaries for common Node versions. If your Node version has none, npm builds it from source, which needs Python and a C++ compiler (on Windows, the "Desktop development with C++" workload from Visual Studio Build Tools). Installing the current LTS version of Node usually avoids this.

## API

All responses are JSON. Errors look like `{ "error": "message" }`, and validation errors add a `fields` object.

### Public

| Method and path | Description |
|-----------------|-------------|
| `GET /api/health` | `{ "status": "ok", "services": 4 }` |
| `GET /api/categories` | Agencies with service counts |
| `GET /api/services` | List of services (id, title, category, summary, cost). Optional `?q=` search and `?category=` filter |
| `GET /api/services/:id` | Full checklist for one service |
| `POST /api/contact` | Store a feedback message. Body: `name`, `email`, `subject`, `message` |

Search matches the **start of words** in the title, agency, summary and keywords, so `pass` finds Passport and `car` finds the logbook transfer. Every typed word must match.

### Admin

Send the token as `Authorization: Bearer <ADMIN_TOKEN>`. If `ADMIN_TOKEN` is not set, these routes return `503`.

| Method and path | Description |
|-----------------|-------------|
| `POST /api/services` | Create a service |
| `PUT /api/services/:id` | Replace a service's details |
| `DELETE /api/services/:id` | Delete a service |
| `GET /api/messages?limit=50&offset=0` | Read stored contact messages, newest first |

Add a service:

```bash
curl -X POST http://localhost:3000/api/services \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "kra-pin",
    "title": "KRA PIN Registration",
    "category": "KRA",
    "summary": "Register for a personal tax PIN.",
    "what_to_carry": ["National ID", "Active email address"],
    "what_to_pay": "Free",
    "cost": "Free",
    "where_to_go": "Online on the KRA iTax portal."
  }'
```

Read messages:

```bash
curl http://localhost:3000/api/messages -H "Authorization: Bearer $ADMIN_TOKEN"
```

### Service fields

| Field | Required | Notes |
|-------|----------|-------|
| `id` | Yes | Lowercase slug such as `good-conduct`. Used in `checklist.html?service=<id>` |
| `title` | Yes | |
| `category` | Yes | Agency name. Services are grouped by this |
| `what_to_carry` | Yes | Non-empty array of strings |
| `what_to_pay` | Yes | Full payment instructions |
| `where_to_go` | Yes | |
| `summary` | No | One-line description shown in lists |
| `cost` | No | Short amount shown in the highlighted fee box |
| `keywords` | No | Array of extra search terms |
| `pro_tips` | No | Array of strings |
| `official_link` | No | Must start with `https://` |
| `last_verified` | No | `YYYY-MM-DD`. When set, the checklist shows when details were last checked |

To reset the database to the contents of `server/data/services.json`, run `npm run seed`. This **replaces all services**, including any added through the admin API.

## How it fits together

1. The browser loads a static page from `public/`.
2. `app.js` calls the API: the home search calls `/api/services?q=...`, the directory calls `/api/services` and `/api/categories`, and the checklist page reads `?service=<id>` from the address and calls `/api/services/<id>`.
3. `server.js` validates the request and `db.js` queries SQLite.
4. `app.js` builds the page with `textContent` and DOM methods, never `innerHTML`, so stored data is never parsed as HTML.

## Security notes

- **Headers:** helmet sets a Content-Security-Policy that allows scripts and styles only from this site, plus Google Fonts. For that reason the HTML has no inline `<script>` or `style=""`.
- **Validation:** the browser checks the contact form for convenience. The server repeats every check and is the one that counts.
- **Rate limits:** 120 API requests per minute, and 5 contact messages per 15 minutes, per visitor.
- **Spam trap:** the contact form has a hidden field that real visitors never fill in. Bots that do are quietly ignored.
- **SQL:** every query uses bound parameters.
- **Admin token:** compared in constant time. Keep it out of the repository and out of the front end.
- **Privacy:** contact messages store name, email, subject and message. IP addresses are not saved.

## Deploying

Any host that runs Node works (Render, Railway, Fly.io, a VPS). Two things matter:

1. **Persistent storage for the database.** SQLite is a file. On hosts with temporary disks, attach a persistent volume and point `DB_PATH` at it, or the database resets on every deploy.
2. **Environment variables.** Set `ADMIN_TOKEN`, and set `TRUST_PROXY=1` if the host puts a proxy in front of the app.

## Included services

| Service | Agency |
|---------|--------|
| Certificate of Good Conduct | DCI |
| Vehicle Logbook Transfer | NTSA |
| Replace a Lost National ID | Immigration |
| Ordinary Passport Application | Immigration |

Only the Good Conduct fee came from the original brief. The other fees are approximate placeholders and `last_verified` is empty for every service, so the site says "Not yet verified". Check each fee against the agency or eCitizen and set `last_verified` before you demo or submit.

## Known limitations

- Contact messages are stored, but there is no admin web page and no email notification. Read them through `GET /api/messages`.
- Social links in the footer point to each platform's home page. Replace them with real profile URLs.
- The footer uses a flag-colour stripe as a design nod. The site deliberately does not use the coat of arms or any official government branding.
- There are no automated tests yet.

## Ideas for next steps

- A small admin page for editing services and reading messages.
- A Kiswahili version of the interface and checklists.
- Email notifications for new messages.
- Installable offline mode (PWA), so saved checklists open without data.
- Automated API tests with Node's built-in test runner.

## Licence

Add a licence of your choice before publishing. As a university project, check your institution's rules on code ownership first.
