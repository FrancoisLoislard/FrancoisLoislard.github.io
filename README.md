# Personal website — energy trading risk management

Static site (plain HTML, CSS and JavaScript, no build step), hosted on GitHub Pages.

## Structure

```
index.html            Home page, English (all sections)
legal.html            Legal notice and privacy, English
fr/index.html         Home page, French
fr/mentions-legales.html  Legal notice and privacy, French
assets/css/style.css  Styles (colours and fonts are tokens at the top)
assets/js/main.js     Mobile menu, footer year, illustrative fan chart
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
- No employer name, client name or internal figure on the site.
- Charts use illustrative data and say so.
- No cookies, analytics or third-party resources (fonts are system fonts), so no cookie banner is needed.

## Preview locally

Open `index.html` in a browser, or run a local server from this folder:

```powershell
py -m http.server 8000
```

then open http://localhost:8000.

## Publish

Every push to the `main` branch of the GitHub repository is published by GitHub Pages within a minute or two.
