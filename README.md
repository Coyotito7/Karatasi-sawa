# Karatasi Sawa

**Karatasi Sawa** ("Documents in Order") is a mobile-first, ultra-lightweight web platform that gives Kenyans clear checklists for government processes, such as replacing a lost ID or transferring a vehicle logbook. The goal is simple: carry the right documents and the right amount of money the first time, and avoid wasted trips.

> This is a university web development project. It is **not** an official government website. Fees and requirements change, so always confirm with the relevant agency or eCitizen before you travel.

## Features

- **Predictive search** on the home page, with keyboard navigation (arrow keys, Enter, Escape).
- **Dynamic checklist page** that reads `?service=<id>`, loads `data.json` and builds three colour-coded blocks:
  - **What to Carry** (tickable checkboxes, with progress remembered in `localStorage`)
  - **What to Pay** (cost highlighted)
  - **Where to Go & Pro Tips**
- **Share to WhatsApp** button that formats the checklist as text and opens a `wa.me` link.
- **Services directory** grouped by agency, with a live filter.
- **Contact form** with client-side validation (name required, valid email format, subject, message of at least 10 characters).
- **Responsive, sticky navbar** with a hamburger menu on mobile.
- Accessible by default: semantic HTML, visible focus states, ARIA attributes, and reduced-motion support.

## Tech stack

HTML5, vanilla CSS3 and vanilla JavaScript (ES6). There is no framework, no build step and no dependencies. The only external request is the optional Inter font from Google Fonts; the CSS falls back to Roboto and system fonts if it is offline.

## Project structure

```
karatasi-sawa/
├── index.html       Home page: hero, search, 2x2 quick links
├── services.html    Directory of all services, grouped by category
├── checklist.html   Template page filled in from data.json
├── about.html       Project mission
├── contact.html     Feedback form with validation
├── styles.css       All styling (mobile-first)
├── app.js           Search, data loading, WhatsApp sharing, form validation
└── data.json        Local database of services
```

## Running locally

The site loads `data.json` with `fetch()`, which browsers block on `file://` pages. Serve the folder over HTTP instead of double-clicking the HTML files.

1. Put all eight files in one folder.
2. Open a terminal in that folder.
3. Start a local server, using either:
   ```bash
   python -m http.server 8000
   ```
   (on Windows, use `py -m http.server 8000` if `python` is not recognised), or
   ```bash
   npx serve
   ```
4. Open <http://localhost:8000>.

The VS Code **Live Server** extension also works: right-click `index.html` and choose "Open with Live Server".

## How it works

`app.js` is shared by every page. Each page sets `<body data-page="...">`, and on `DOMContentLoaded` the script runs the matching init function:

| `data-page` | What runs |
|-------------|-----------|
| `home` | Predictive search |
| `services` | Grouped directory and filter |
| `checklist` | Reads `?service=`, renders the three blocks, wires up WhatsApp sharing |
| `contact` | Form validation |

The navbar, active-link highlighting and footer year run on every page.

Content from `data.json` is inserted with `textContent` and DOM methods rather than `innerHTML`, so data is never parsed as HTML.

## Data schema

`data.json` is an array of service objects:

```json
{
  "id": "good-conduct",
  "title": "Certificate of Good Conduct",
  "category": "DCI",
  "keywords": ["police clearance", "criminal record"],
  "what_to_carry": ["Original National ID", "2 Printed photocopies of ID"],
  "what_to_pay": "Ksh 1,050 via eCitizen Paybill 222222",
  "cost": "Ksh 1,050",
  "where_to_go": "DCI Headquarters, Kiambu Road or any Huduma Centre.",
  "pro_tips": ["Go early in the morning on a weekday to avoid long queues."]
}
```

| Field | Required | Notes |
|-------|----------|-------|
| `id` | Yes | URL-safe slug, used as `checklist.html?service=<id>` |
| `title` | Yes | Display name |
| `category` | Yes | Agency name; services are grouped by this on the directory page |
| `what_to_carry` | Yes | Array of strings, shown as checkboxes |
| `what_to_pay` | Yes | Full payment instructions |
| `where_to_go` | Yes | Office or portal |
| `keywords` | No | Extra search terms (synonyms, common phrasings) |
| `cost` | No | Short amount shown in the highlighted cost badge |
| `pro_tips` | No | Array of strings |

### Adding a service

Add a new object to `data.json`. It then appears in search, the directory and `checklist.html?service=<id>` with no code changes. Optionally add a quick link on `index.html`.

## Included services

| Service | Category |
|---------|----------|
| Certificate of Good Conduct | DCI |
| Vehicle Logbook Transfer | NTSA |
| Replace a Lost National ID | Immigration |
| Ordinary Passport Application | Immigration |

Only the Good Conduct fee comes from the original project brief. The other fees are approximate placeholders, so verify them against eCitizen and the agencies before demoing or submitting.

## Design notes

- **Mobile-first:** base styles target phones, and media queries at 600px, 768px and 1024px scale up.
- **Palette:** white and light-grey backgrounds, charcoal text `#1f2937`, green accent `#16a34a` for primary actions.
- **Typography:** Inter, falling back to Roboto and system sans-serif.
- Colours, spacing and radii are CSS custom properties at the top of `styles.css`.

## Known limitations

- The contact form has no backend. It validates input and shows a "Message Sent" confirmation, but nothing is actually transmitted.
- Service data is a small local sample, not live data from government systems.
- Social links in the footer point to the platforms' home pages as placeholders. Replace them with real profile URLs.

## Ideas for next steps

- Connect the contact form to a service such as Formspree or a small backend.
- Add more services and a language toggle (English and Kiswahili).
- Add a "last verified" date to each service so users can judge how current the fees are.
- Make the site installable and usable offline as a PWA.

## Licence

Add a licence of your choice (for example MIT) before publishing. As a university project, check your institution's rules on code ownership and attribution first.
