# Ajay Katta — Portfolio

Static portfolio site. Pure HTML/CSS/JS — **no build step, no framework, no dependencies.**
Fully responsive (phone / tablet / desktop). This folder is the **whole site** — push it to
GitHub and Vercel serves it as-is.

---

## What's in this folder

| File / folder | What it is |
|---|---|
| `index.html` | Home / landing page |
| `project-ui-ux.html` · `project-gen-ai.html` · `project-3d.html` | Category pages (case studies) |
| `resume.html` | Résumé page (+ downloadable PDF) |
| `about.html` | About page (story, timeline, photo ring, interests) — every About image lives in `media/home/` (one WebP per photo, no duplicates); the Interests clips are MP4 (`about-mp4-<n>.mp4`, shown over one shared black "Loading" placeholder `about-mp4-loading.svg`) |
| `404.html` | Not-found page (Vercel serves it for any missing path) |
| `portfolio-data.json` | All case-study + home-page data — visitors load this |
| `media/` | Every image / PDF / video / 3D model the site uses |
| `admin.js` | Renders the case studies; also their editor (admin only) |
| `site-content.js` | Tiny admin loader on every page (~1 KB). Visitors: does nothing |
| `site-edit.js` | **The admin mode** — login, admin bar, publish panel. Admin only |
| `site-package.js` | The publish pipeline + image optimiser. Admin only, loaded on demand |
| `layout-studio.js`, `studio-templates.js` | Layout Studio, loaded on demand by the editor |
| `compare.js` | Before / after slider used by case-study blocks, Layout Studio and the case pages (loaded only where one is shown) |
| `cover-studio.js` | UI/UX Cover Studio, admin only, loaded on demand |
| `tl-admin.js` | About timeline editor, admin only |
| `case-admin.js`, `case-import.js` | Case-page tools + "New case study page" wizard; `case-import.js` = Import a PDF or images (pdf.js + Tesseract.js from CDN, on this device), admin only, on demand |
| `svg-embed.js`, `anim-webp.js` | Upload helpers (SVG fonts, animated GIF → WebP), admin only |
| `gif-mp4.js`, `mp4-muxer.js` | About · Interests: GIF upload → MP4 clip (asks first; Keep original GIF is offered), admin only. `mp4-muxer.js` = mp4-muxer 5.1.3, MIT |
| `theme-ripple.js` | Shared light/dark toggle transition |
| `resume-viewer.js` | Home + About Resume button: full PDF viewer on computers, Open in new tab / Download sheet on phones + tablets; admin Replace / Use published |
| `scroll-open.js` | Phones/tablets: the case-study row at mid-screen takes the hover look while scrolling |
| `scroll-progress.js` | Reading-progress bar inside an opened project |
| `vercel.json` | `/resume`-style URLs, cache headers (scripts cached for a year — every page loads them with `?v=`, so bump it on any change) |
| `robots.txt` | Allows all crawlers |

> **After you point a domain at this site**, make the social-preview URLs absolute so
> LinkedIn / WhatsApp / X can fetch the image: in each HTML file change
> `content="media/home/profile-photo.webp"` to `content="https://YOURDOMAIN.com/media/home/profile-photo.webp"`
> (`og:image` and `twitter:image`).

---

## Admin mode — one login, one bar, one publish

**Log in / log out:** the admin (cog) button in the header. Locked (grey) → click to log in;
unlocked (orange, green dot) → click to log out. Or add `#edit` to any page URL.
Enter your password. The page reloads in admin mode and stays unlocked for this browser tab
on every page.

The **admin bar** (bottom-right) is the only admin control:

| Button | What it does |
|---|---|
| **Edit** | Tap any text to retype it, tap any photo to swap it. Tap again to preview. |
| **Add** | On a category page's project grid: add a new project. Inside a project use **Add content** (header) — Layout Studio is in that menu. |
| **Undo** | Steps back through page edits (⌘Z / Ctrl-Z). |
| **Admin** | Opens the panel on its Publish tab: Publish · Sections · Theme · SEO · Links & files · Code & data · Versions · Tools. The badge counts everything not yet published. |

**Publish** links to Optimise images; **Tools** holds Restore case studies from a file and Change password.

Everything you change is saved **in this browser** as a draft. Nobody sees it until you publish.

### Publishing

1. Admin bar → **Admin** → **Publish N changes** → re-enter your password.
2. You get **one ZIP with only the files that differ from the live site**. Unzip it and copy
   everything inside `Ajaykatta_Website/GitRepo` into this repo (same folders, replacing files).
3. Push to GitHub. Vercel redeploys in about a minute. ✅

`WHAT-CHANGED.txt` in the ZIP lists every file, and any files the site **no longer uses** —
delete those from the repo after pushing so nothing is stored twice.

How it works:

- **Page edits are written straight into the HTML** (text, photos, links, hidden/reordered
  sections, colours, title/description/social tags). Visitors get plain static pages — no
  content file to fetch, nothing patched in after load, and crawlers see your real SEO tags.
- **Case studies and home-page data** go into `portfolio-data.json` (minified).
- **Uploads get readable names** — `media/<folder>/<project>-cover.webp`, `-image-<n>`, `-media-<n>`,
  `-model-<n>` (no hashes). Numbered names are never overwritten; a replaced cover / profile
  photo / certificate keeps its name and every reference gets `?v=<n>` so caches refresh.
  An upload identical to a file already live reuses that file.
- Once a publish is live, the editor notices (the page matches what it wrote) and retires
  those drafts, so the next ZIP only carries what's new.

---

## Speed

- **WebP only, and it asks first.** Drop a PNG/JPEG/HEIC and a dialog offers **Convert to
  WebP** or **Keep original**, with both sizes. GIF and SVG are left alone — an SVG's fonts
  are embedded inside the file on upload (`svg-embed.js`) so its text never falls back.
- **Uploads are never resized automatically** — no size cap; Convert to WebP keeps full
  resolution. Canvas output (crops, Cover Studio) is WebP at the size it's drawn.
- **Optimise images** (from Publish) re-checks published and not-yet-published files (by
  category or single project), downscales on request, and the fixed files **ship with your
  next Publish** — no separate download.
- Visitors never download any admin code: `admin.js` carries only what renders the case
  studies plus their editor, and the whole admin mode (`site-edit.js`, `site-package.js`,
  Layout Studio) loads only after login.
- Category covers are `<link rel="preload">`ed; three.js and GSAP load after the home page
  paints; `media/` is cached for 30 days; scripts are cached for a year (versioned with `?v=`);
  pages and `portfolio-data.json` revalidate (a 304) each visit.

---

## Missing media (as of this snapshot)

None — every file `portfolio-data.json` references is in this folder (26.11.2026). If one ever
goes missing, visitors never see a gap: the block folds away. In admin mode it shows a
"File not found" placeholder with Replace.

---

## First-time deploy to Vercel

1. Push this folder to a new GitHub repo.
2. Vercel: **Add New → Project**, import the repo, Framework Preset **Other** (no build).
3. Deploy.

## Run locally

`portfolio-data.json` is loaded with `fetch`, so serve the folder instead of opening the file:

```
npx serve .
```

## Notes

- Keep editing in the **same browser** between publishes — that's where your drafts live.
- Light/dark mode is shared across pages via `localStorage['ak-theme']`.
- Canvas is the default view on tablet/desktop, Grid on phones; the switch is session-only.
- Changing a script? Bump its `?v=` in the pages that load it.
