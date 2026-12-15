# Personal website — energy trading risk management

Static site (plain HTML, CSS and JavaScript, no build step), hosted on GitHub Pages.

## Structure

```
index.html            Home page, English (all sections)
legal.html            Legal notice and privacy, English
fr/index.html         Home page, French
fr/mentions-legales.html  Legal notice and privacy, French
assets/css/style.css  Styles (colours and fonts are tokens at the top)
assets/js/main.js     Mobile menu, footer year, contact form
assets/js/charts.js   Hero carousel, risk cycle, and the "Risk views" dashboard (P&L, VaR, stop-loss, P&L explain)
                      on a simulated multi-product book: overview, then tabs by desk / product / geography
assets/img/icons.svg  Product and instrument pictograms (drawn for the site, no third-party logos), <use href="...#i-gas">
assets/img/           Favicon and future images
.nojekyll             Tells GitHub Pages to serve the files as they are
```

## Before publishing

Every value still to fill in is a highlighted `[To complete: ...]` placeholder.
List them with:

```powershell
Select-String -Path *.html -Pattern "To complete"
```

The site must show none of them once live.

## Content rules

- The site is bilingual: English at the root, French under `fr/`. Any change to one page goes to its
  counterpart in the other language in the same commit. The EN/FR switch and the `hreflang` links
  in each page's head point to the counterpart.

- Personal, non-commercial site: no consulting offer, no prices. A services section and the company details
  in `legal.html` (name, legal form, RCS, SIRET, VAT) come back only once the company exists.
- Career content (employers, roles, results) comes from the owner's CV only. No client name and no
  internal figure of the current employer beyond what the CV states.
- Charts use simulated data only (seeded generator in `charts.js`: every visitor first sees the same year, and the "New scenario" button draws a fresh one) and say
  so on the page. Never real book, P&L or limit figures from any employer. Every scope of the dashboard is a
  sum of the same eight simulated sub-books, so desks, products and regions add up to the overview.
- Order of magnitude, kept on purpose different from any employer's set-up: amounts in EUR millions, a whole book
  earning EUR 100m to 1bn a year (the default year makes about EUR 500m; "New scenario" redraws until it is inside
  that range), historical VaR 99% 1 day on a 250-day window, alerts at 90% of a limit, limit status in green
  (within limit), orange (alert) and red (breach), always with the word next to the colour.
- "Risk views" shows 20 example views in three carousels: Essentials (7) in view, Recommended (7) and Tailored (6)
  behind a "Discover 13 more views" button. Each row plays by itself while in view (first move after 3.5 s, then one
  card every 6 s, looping) and stops for good once the reader uses the arrows, dots, a swipe or the keyboard; it waits
  while the mouse moves over it or focus is inside, and never runs with reduced motion. Dots under each row, next card peeking. The P&L explain bridge shows new trades first, then price, time, vol, FX, residual.
  Credit, PFE, liquidity, REMIT/EMIR reconciliation and confirmations are entity-wide and say "All businesses";
  the other views follow the scope tabs. The hero carousel reuses five essential views, always on the whole book.
  Charts outside a carousel's view redraw when they slide in. Labels were checked on about 1,100 random
  scope/scenario combinations, EN and FR, at desktop, tablet and mobile widths: no overlap, no overflow.
- No personal P&L figures, and never "trading inside a framework I designed".
- Product pictograms are drawn for the site. No exchange, hub or company logos (trademarks).
- Writing style: trading vocabulary, short sentences, no marketing superlatives.
- No cookies, analytics or third-party resources (fonts are system fonts), so no cookie banner is needed.

## Contact form

The form on both home pages posts to Formspree (free plan), which forwards each message to the
owner's mailbox. The endpoint is set once, in `FORM_ENDPOINT` at the top of the contact-form block
in `assets/js/main.js`. While it is empty the form shows "not active yet". The hidden `_gotcha`
field is Formspree's honeypot against spam bots.

## Preview locally

Open `index.html` in a browser, or run a local server from this folder:

```powershell
py -m http.server 8000
```

then open http://localhost:8000.

## Publish

Every push to the `main` branch of the GitHub repository is published by GitHub Pages within a minute or two.

GitHub Pages lets browsers cache files for 10 minutes. When `style.css` or `main.js` changes, bump the
`?v=` tag on their links in all four pages in the same commit, so visitors get the new files at once:

```bash
V=$(date +%Y%m%d%H%M); sed -i -E "s#(assets/css/style\.css|assets/js/main\.js)(\?v=[A-Za-z0-9]+)?\"#\1?v=$V\"#g" index.html legal.html fr/index.html fr/mentions-legales.html
```

## Articles

Taken off the site on 15/12/2026 (Insights section, nav link and the 8 pages). They are kept in git history:
`git checkout b342f88 -- insights fr/articles` brings them back; the Insights section is in index.html of that commit.
