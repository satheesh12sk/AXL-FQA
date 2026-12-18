# AXL Program — Help Center (Multilingual FAQ)

A static, multilingual help center built from the **"AXL Program — Field Visit FAQ"** document.
It uses plain HTML, CSS and JavaScript, with no backend, database, login, build step or external API.
Problems can be added by non-technical staff in a **content sheet** (Google Sheets); the site reads it automatically. See [Content sheet](#5a-content-sheet-add-problems-without-editing-files). Without a sheet, content comes from the JSON files in `data/`.

Languages: **English** (default), **Telugu**, **Kannada**, **Tamil** and **Hindi**.

**Designed for primary school teachers**, who mostly use a phone and are not IT specialists:
- Each problem has a **plain-language title** (for example "Blank white screen"). The original FAQ heading is still shown under it.
- Teachers can **find a problem by picture**: the home page shows the real screenshots under "What do you see on your screen?".
- Each problem has **its own page**: *The problem* → *Does your screen look like this?* → *How to fix it*.
- **The reference video is easy to spot.** On each problem page, a big yellow **Watch the video** button sits right under the title. Lists and picture cards stay plain: the video is offered once the teacher opens a problem.
- **"How to fix it"** starts with a large yellow video card ("Shows how to fix it, step by step"), then large numbered steps the teacher can **tap to tick off**. When every step is ticked, a message asks them to check whether the problem is solved.
- **Language buttons** sit under the search box on every page, so there is no dropdown to find.
- Text is large (17–18 px) and everything tappable is at least 44–52 px high.
- A **Listen** button, shown in every language, reads the problem and steps aloud using the device's own text-to-speech. The site itself sends nothing to any server. If the device has no voice for the selected language, Android phones try their own speech engine. If that also fails, or on a computer, the button shows short instructions in that language: install the voice on Android (*Settings → Text-to-speech → Speech Services by Google → Install voice data*), or open the page in Microsoft Edge, whose online voices include Telugu, Kannada, Tamil and Hindi. Those Edge voices are a Microsoft service and need internet.

---

## 1. Folder structure

```
faq-website/
├── index.html              Page shell (header, search, content area, footer, image viewer)
├── css/
│   ├── style.css           All site styles (responsive)
│   └── fonts.css           Self-hosted Noto Sans fonts for Latin, Telugu, Kannada, Tamil and Devanagari
├── js/
│   ├── app.js              Rendering, routing, search, language switching, image viewer
│   └── sheet.js            Reads the content sheet (CSV) into the same shape as data/*.json
├── data/
│   ├── config.json         Languages, content-sheet links, category order and icons, "frequently accessed" list
│   ├── en.json             English source content (source of truth)
│   ├── te.json             Telugu
│   ├── kn.json             Kannada
│   ├── ta.json             Tamil
│   └── hi.json             Hindi
├── assets/
│   ├── images/             Screenshots from the FAQ document (original files, not recompressed)
│   ├── icons/              Logo and category icons (SVG)
│   └── fonts/              Noto Sans woff2 files (SIL Open Font License)
├── tools/
│   ├── validate-data.mjs   Checks the JSON files for missing or mismatched content
│   ├── make-sheet.py       Builds the starting content sheet (.xlsx) from data/*.json
│   ├── sheet-sync.mjs      Copies the content sheet into data/*.json (the offline backup)
│   └── e2e.mjs             Browser tests (Playwright); see the testing summary for how to run them
├── .github/workflows/
│   └── sheet-sync.yml      Optional: runs sheet-sync once a day on GitHub
└── README.md
```

---

## 2. Run locally

The site loads its JSON with `fetch()`, so it must be served over HTTP. Opening `index.html`
directly from disk (`file://`) shows a "could not load" message.

Use any static server from inside the `faq-website` folder:

```bash
# Python 3 (preinstalled on most systems)
python3 -m http.server 8080
# or Node.js
npx serve .
```

Then open <http://localhost:8080>.

---

## 3. Deploy

The folder is ready to deploy as it is; there is no build step.

**GitHub Pages**
1. Push the contents of `faq-website/` to a repository, either at the root or in `/docs`.
2. Go to *Settings → Pages → Build and deployment*, choose *Deploy from a branch*, then select the branch and folder.
3. The site appears at `https://<org>.github.io/<repo>/`. All paths are relative, so it works under a sub-path.

**Netlify**
- Drag and drop the `faq-website` folder onto <https://app.netlify.com/drop>, or
- Connect the repository with *Build command* left empty and *Publish directory* set to `faq-website`.

**Any other static host** (S3, Azure Static Web Apps, Nginx, Apache, an internal server): upload the folder as it is.

---

## 4. Using the site

| Feature | How it works |
|---|---|
| Language | Tap a language button. The buttons appear under the search box on every page (with a "Choose language" label on the home page). The choice is saved in the browser. Links can force a language with `?lang=te` (or `kn`, `ta`, `hi`, `en`). |
| Search | Results update as you type. The search covers titles, questions, issues, error messages, resolution steps, captions and reference names in the selected language, plus the English text, so English technical terms such as `UDISE` or `Ctrl + Shift + R` work in every language. Typing `couldnt` matches "Couldn't". |
| Home page | Search box and language buttons, then "Most common problems", then "What do you see on your screen?" (one picture card per FAQ that has a screenshot), then a **See all problems** button. That page lists all 11 problems with topic buttons at the top. (Topic cards were removed from the home page to keep it short: the lists above already cover 10 of the 11 problems.) |
| Topics | Topic buttons sit above every list, so switching topic takes one tap. |
| Problem page | Back button and topic link; plain title with the original heading under it; *The problem* (issue and the exact on-screen error message); *Does your screen look like this?* (screenshots); *How to fix it* (video or guide button, tappable steps, extra steps); other problems in the same topic. The FAQ ID is shown at the bottom as **Reference number** so teachers can quote it to support staff. |
| Screenshots | Tap a screenshot to view it full size. Close it with Esc, the × button or a tap outside the image. |
| Direct links | Every problem page has a **Copy link to share** button, for example `…/#/faq/FAQ_006`. Other pages: `#/all`, `#/category/<id>`, `#/search/<words>`. |

---

## 5a. Content sheet: add problems without editing files

**Who:** support or field staff. No coding, Git or JSON needed.
**How it works:** the sheet is the source of truth. The website downloads the published sheet each time it opens, so a new row appears on the site within about 5 minutes (Google refreshes published sheets about every 5 minutes).

```
Staff edit the Google Sheet ──► "Publish to web" (CSV) ──► website reads it on every visit
                                                         └► if the sheet can't be reached: the copy saved on that
                                                            phone, otherwise the data/*.json copy shipped with the site
```

### Why Google Sheets and not an Excel file
A website can only read a sheet that is online and public. An `.xlsx` on someone's computer can't be read at all, and Excel Online / OneDrive / SharePoint files need a login, so a static site can't read them. Google Sheets works like Excel, opens `.xlsx` files and can download as `.xlsx` again at any time.

### One-time setup (about 10 minutes)
1. Upload **`AXL-FAQ-content-sheet.xlsx`** (made by `python3 tools/make-sheet.py`; it already holds all 11 problems in all 5 languages) to Google Drive, in an organisation account.
2. Open it with Google Sheets → **File → Save as Google Sheets**. Use that copy from now on.
3. **Share** it (edit access) with the staff who will add problems.
4. **File → Share → Publish to web**: choose the **Problems** tab and **Comma-separated values (.csv)** → Publish, and copy the link. Do the same for the **Topics** tab.
5. Paste both links in `data/config.json`:
   ```json
   "sheet": {
     "problems_csv": "https://docs.google.com/spreadsheets/d/e/…/pub?gid=…&single=true&output=csv",
     "topics_csv":   "https://docs.google.com/spreadsheets/d/e/…/pub?gid=…&single=true&output=csv"
   }
   ```
6. Publish the site once with this change. From then on, nobody needs to touch the website files to add a problem.

Publishing to the web makes the sheet's content readable by anyone with the link. That is fine here because the same content is on the public help site. Keep the **Notes** column free of private information.

### Adding a problem (staff)
The sheet's **How to use** tab explains this for staff. In short:
1. **Problems** tab → new row: `ID` = next number (e.g. `FAQ_012`), `Language` = English, `Show on site` = Yes, pick a `Topic`.
2. Fill in **Plain title**, **Problem** and **Steps**: one step per line (Alt+Enter in a cell); a line starting with `-` is a sub-point of the step above.
3. Optional: original heading, message on screen, extra steps, video and guide links, screenshot links and captions, step pictures (`3: https://…`), `Most common` (1, 2, 3… = position on the home page).
4. The problem appears in all languages, in English with the **EN** marker, until it is translated.

**Translation is a separate, later step.** Add a row with the same ID and `Language` = Telugu / Kannada / Tamil / Hindi, and translate only the text columns. Empty cells show English. If the number of steps doesn't match English, the English steps are shown and the check page says so.

**Hide, don't delete:** `Show on site` = No takes a problem off the site but keeps it in the sheet.

**Pictures and videos:** upload to Google Drive, set sharing to *Anyone with the link*, paste the link. Picture links from Drive are converted automatically so they show on the page. (This uses Google's public thumbnail link. It worked in testing with a simulated link; check it once with a real Drive picture.)

### Checking a change: `#/sheet-check`
Open the site address followed by `#/sheet-check` (e.g. `https://…/#/sheet-check`). It is not linked anywhere teachers can see. It says whether the content came live from the sheet, from the device's saved copy or from the shipped files, and lists every row that could not be shown, with the reason, for example:
- `Problems row 14 (FAQ_013): topic "Mic" is not in the Topics tab — this problem is not shown.`
- `Problems row 15 (FAQ_014): the guide link is not a web link (it must start with https://) — it is left out.`

Rows with mistakes are skipped or trimmed, never shown half-broken, and a sheet with no usable rows never blanks the site.

### Safety nets
- **Sheet unreachable or Google slow:** after 8 seconds the site uses the last copy saved on that device, otherwise the `data/*.json` files shipped with the site.
- **Backup copy:** `node tools/sheet-sync.mjs` copies the sheet into `data/*.json` and `config.json` and runs the data checks (`--check` only reports). On GitHub, `.github/workflows/sheet-sync.yml` does this every day and commits any change, so the shipped backup stays current.
- **Only web links:** links that don't start with `https://` (or `assets/`) are dropped.
- **UI text** (buttons, labels) stays in `data/<lang>.json`; it is not in the sheet.

### Who looks after what
| Task | Who | Where |
|---|---|---|
| Add or edit a problem in English | Support / field staff | Problems tab |
| Translate a problem | Translators, later | Same tab, one row per language |
| Hide a problem | Support lead | `Show on site` = No |
| New topic | Support lead | Topics tab (Topic ID: one short word, never changed) |
| Button and label text, new language | Developer | `data/<lang>.json`, `config.json` |

---

## 5. Editing content (JSON files)

If the content sheet is set up, problems and topics come from the sheet, and editing `faqs` or `categories` in the JSON files has no effect on the live site (they are overwritten by the next sync). The JSON format below is still what the sheet is converted into.

### FAQ format (`data/<lang>.json`)

```json
{
  "faq_id": "FAQ_006",
  "category": "loading",
  "question": "“Something went wrong” Error",
  "simple_title": "“Something went wrong” screen",
  "description": "(optional)",
  "issue": "While accessing the application, …",
  "error_message": "Something went wrong.",
  "resolution_title": "(optional heading above the steps)",
  "resolution": [
    "Open the application in Chrome.",
    { "text": "Enter the required student details:", "substeps": ["Student Name", "Student ID"] }
  ],
  "additional_steps": { "title": "If the issue still occurs — perform a hard refresh:", "steps": ["…"] },
  "references": [ { "type": "video", "label": "Something went wrong", "url": "https://…" } ],
  "images": [ { "src": "assets/images/faq-006-something-went-wrong.png", "caption": "…" } ],
  "step_images": { "3": { "src": "assets/images/faq-006-step-3.png", "caption": "Screenshot: “Cookies and site data” in the site settings menu" } }
}
```

- `faq_id` links the same FAQ across languages. Never change or reuse an ID.
- `simple_title` is the short, plain title teachers see. `question` is the original heading from the FAQ document and is shown under it. If `simple_title` is missing, `question` is used as the title.
- `category` is a category **id** (`microphone`, `loading`, `onboarding`, `display`, `connectivity`). Category names are translated in each file's `categories` block. Category order and icons are set in `config.json`.
- `error_message` is kept **in English in every language** because it is the exact text the application shows.
- `references[].type` is `video` or `document`.
- Interface labels are in each file's `ui` block.

### Add a screenshot to a step
Any step can show its own picture under the step text. Teachers can tap the picture to see it full size.
1. Take the screenshot on a real computer or phone. Pausing a reference video and capturing the frame also works (on Windows, **Win + Shift + S**).
   **Crop it to the part that matters** (the menu or button the step talks about), so it is readable on a phone screen. A width of about 800–1400 px is enough.
2. Save it as `assets/images/faq-0NN-step-N.png`, for example `faq-001-step-2.png`.
3. In **`data/en.json` only**, add it to that FAQ's `step_images`, keyed by the step number:
   ```json
   "step_images": {
     "2": { "src": "assets/images/faq-001-step-2.png", "caption": "Screenshot: Site settings → Microphone in Chrome" }
   }
   ```
   The picture then appears in every language. To translate the caption (it is also the image's alt text), add `"step_images": { "2": { "caption": "…" } }` to that FAQ in the other language file. Without it, the English caption is shown.
4. Run `node tools/validate-data.mjs`. It reports wrong step numbers, missing files and missing captions.

**Step screenshots still needed.** The FAQ document has none, and they must come from the real application and a real computer:

| FAQ | Steps that would most benefit from a screenshot |
|---|---|
| FAQ_001 Microphone check fails | 1 Chrome ⋮ menu → Settings · 2 Privacy and security → Site settings → microphone permission for the app · 3 the "Allow" microphone prompt |
| FAQ_002 School-hours screen | 1 Date & time settings · 2 Time zone set to IST (UTC+05:30) · 3 Sync / set time |
| FAQ_003 Microphone (computer) | 1 Sound settings → Input · 2 choosing another input device · 3 the microphone test page |
| FAQ_004 Add a student | 1 Admin Portal on the login page · 2 UDISE ID and Password · 3 Manual (Add Manually) · 4 student details form · 5 Add / Submit |
| FAQ_005 / FAQ_009 Screen cut off | 1–2 the zoom level in Chrome after Ctrl + - / Ctrl + 0 |
| FAQ_006 Something went wrong | 2 site settings icon left of the address bar · 3 Cookies and site data · 4 Manage on-device site data · 5 delete |
| FAQ_007 Couldn't connect | 3 the "Try Again" button |
| FAQ_008 Blank white screen | 2 ⋮ menu · 4 Privacy and security → Delete browsing data · 5 Cached images and files · 6 Delete data |
| FAQ_011 Security verification | 2 connecting to Wi-Fi or a mobile hotspot |

### Add a new FAQ
With the content sheet set up, add a row to the sheet instead (see 5a). Without it:
1. Copy a screenshot, if there is one, to `assets/images/`.
2. Add the FAQ to `data/en.json` with the next free ID, for example `FAQ_012`.
3. Add the translated version to the other language files. You can do this later: until then the site shows the English text with an **EN / "Not yet translated"** marker.
4. Optionally, add the ID to `frequently_accessed` in `config.json`.
5. Run `node tools/validate-data.mjs`.

### Translation fallback rules
- If a FAQ, a field, a category name or a UI label is missing or empty in a language file, the English text is shown in its place.
- FAQs that fall back are marked with an **EN** tag in lists and a "Not yet translated — shown in English" badge on the problem page.
- If a whole language file fails to load, the site shows English and keeps working.
- When a language file has `"translation_status": "draft"` in its `meta` block, the footer shows a note that the translations are pending review. After review, change it to `"reviewed"` to remove the note.

### Validate after editing
```bash
node tools/validate-data.mjs
```
The script reports JSON errors, unknown or missing IDs, step or image count mismatches, missing image files, and fields that are not yet translated.

---

## 6. How the source document was converted

| Source document | Website |
|---|---|
| 11 numbered FAQs | `FAQ_001` – `FAQ_011`, same order and numbering |
| Headings | `question` (spacing cleaned up; see notes below). A plain-language `simple_title` was added for teachers. |
| "Issue:" text | `issue` |
| "Resolution:" numbered lists, including the sub-list in #4 | `resolution` (with `substeps`) |
| #6 "If the issue still occurs — hard refresh" | `additional_steps` |
| #8 "Resolution: Clear the Chrome browser cache" | `resolution_title` |
| "Reference Video" links (Google Drive) and the #10 Google Doc link | `references` (opened in a new tab) |
| 9 embedded screenshots | `assets/images/faq-0NN-*.png/jpg` (original files, original resolution) |

**Notes for content owners:**
1. **Categories were added.** The document has no categories, so the FAQs were grouped by topic. Each FAQ appears in exactly one category, and you can change the grouping in the JSON:
   - Microphone problems: #1, #3
   - Error or blank screen: #2, #6, #8
   - Adding students: #4, #10
   - Screen is cut off: #5, #9
   - Internet and login problems: #7, #11
2. **#5 and #9 ("Screen Resolution") are duplicates** in the source, with the same text but different screenshots. Both are kept because no FAQ was to be removed. Consider merging them.
3. **#11's title was clarified.** The source heading is only "Something went Wrong", which is easy to confuse with #6. It is shown as "Something went wrong (security verification error at login)", taken from its own issue text.
4. **#10 contains only a link** to the Google Doc "How to Add Students – Telangana (for Headmasters)". The steps are not reproduced because they are not in the FAQ document.
5. **Plain titles (`simple_title`) were written for teachers.** They restate each FAQ heading in everyday words without changing its meaning, and the original heading stays visible. For example, #1 "Microphone Diagnostic Not Working (Application Level)" becomes "Microphone check fails in the app", and #2 "Fallback Screen Appears During Application Working Hours" becomes "“Available during school hours” screen appears during school time". #9's plain title adds "on the monitor" (from its photo) to tell it apart from #5. Please review them together with the translations.
6. **#2's reference video** is labelled "Timestamp", as in the source.
7. **Screenshot captions** were written for accessibility (alt text) and only describe what each image shows.
8. **"Most common problems"** (frequently accessed questions) is a list you set by hand: the `Most common` column in the content sheet, or `config.json` without a sheet (currently #1, #6, #7, #2, #4). A static site has no analytics, so update the list from field feedback.
9. **The reference links point to Google Drive and Google Docs.** Users can open them only if the files are shared appropriately, for example as "Anyone with the link".

---

## 7. Testing summary

Testing was automated with Playwright in **three browser engines: Chromium (Chrome and Android), WebKit (Safari and iOS) and Firefox**. Each engine ran at phone (360×740), tablet (768×1024) and desktop (1366×900) sizes in all 5 languages. **820 of 820 checks passed in each engine.** The data validator reports 0 errors and 0 warnings.

To run the tests again (Playwright is only needed for testing, not for the site):
The content-sheet checks also need `python3` with `openpyxl` (`pip install openpyxl`).
```bash
npm install --no-save playwright && npx playwright install chromium webkit firefox
python3 -m http.server 8099 &          # inside faq-website/
node tools/e2e.mjs chromium            # or webkit / firefox
```

### Completed ✅
| Area | What was verified |
|---|---|
| Content completeness | All 11 problems appear in every language and in "All problems"; 9 picture cards; every problem page shows its reference number; all 9 screenshots load; #4's sub-steps, #6's extra hard-refresh steps and error message, and #10's guide link are all present. |
| Teacher flow | Tapping a picture card opens the right problem; Back returns to the previous page, or to home when the page was opened from a shared link; ticking every step shows the "All steps done" message, and unticking a step removes it; the original heading is shown under the plain title. |
| Language switching | The language buttons work on the home page and on problem pages (the teacher stays on the same problem); `<html lang>` updates; the choice is remembered after reload. |
| Translation fallback | A missing title, steps or whole FAQ shows English with the EN tag or badge; a missing language file falls back to English. |
| Search | Plain words ("blank"), error text without the apostrophe ("couldnt connect"), shortcuts ("Ctrl + Shift + R"), Tamil-script words, English terms in a translated language (UDISE), highlighting with a "found in" line, the no-results message with topic buttons, and clearing the search. |
| Listen (read aloud) | Simulated in four cases: (1) a Telugu voice installed: reads the title, the problem and each numbered step in Telugu, and the button switches to Stop and back; (2) a computer without the voice: shows how to get one; (3) an Android phone without a listed voice: hands Telugu (te-IN) to the phone's speech engine; (4) an Android engine that cannot speak it: shows the instructions after 3 seconds. |
| Image viewer | Opens the full-size image and closes again. |
| Reference videos | The top *Watch the video* button appears only on problems with a video, links to the same video as the card in "How to fix it", and opens in a new tab. Lists and picture cards show no video tag. |
| Step screenshots | With a test picture injected for step 2 of FAQ_001: it appears only under step 2, in English and in Telugu; tapping it opens the full-size viewer without ticking the step; no horizontal scrolling on a phone. |
| Content sheet | The sheet built from today's content produces exactly the same pages as the JSON files, in all 5 languages (home, all problems, and problems #4, #6, #10). A new row appears with its steps, sub-points (typed numbers removed), video button, Drive picture and Most common position; a Telugu row translates only its title and the rest is marked English; Kannada shows English; `Show on site = No` hides a problem; a wrong topic and a `javascript:` link are reported on `#/sheet-check`; when the sheet goes down the device's saved copy is used, or the shipped files on a new device; an empty sheet never blanks the site. `sheet-sync.mjs` turns the sheet back into JSON files identical to today's English data and config, and the validator passes. |
| Responsive layout | No horizontal scrolling on any page, in any language, at any size, in any engine. |
| Console | No JavaScript errors or failed requests. |

### Pending / recommended ⏳
| Item | Why |
|---|---|
| **Try it with a few teachers** | Watch 3–5 teachers find and fix a problem on their own phones. This is the best check of the new design. |
| **Native-speaker review of the te, kn, ta and hi translations**, including the new plain titles and labels | The translations are drafts. Technical terms, Chrome menu names and on-screen error messages were deliberately kept in English. |
| Check access to the Google Drive and Docs reference links | Access depends on each file's sharing settings, which can't be checked from here. |
| Test on real devices | The browser engines were tested, but not real phones. Check low-end Android phones on slow networks, and whether Listen speaks Telugu, Kannada, Tamil and Hindi on teachers' phones (the speech tests used a simulated engine, not real voices). |
| **Add step screenshots** | See "Add a screenshot to a step" for how, and which steps need them. They have to be captured from the real application. |
| **Set up the content sheet** | Follow 5a: upload `AXL-FAQ-content-sheet.xlsx`, publish the two tabs, paste the links in `config.json`. Then add one test problem and check it on a phone and on `#/sheet-check`. Check one real Google Drive picture link. |
| Decide on duplicate FAQ #5 / #9 | See note 2 above. |
| Confirm the topic grouping and the "Most common problems" list | Both are editorial choices; see notes 1 and 8. |
| Optional: optimise screenshots for slow networks | Two PNGs are about 780 KB each and were kept at original quality. Home-page pictures load only when scrolled into view. |
