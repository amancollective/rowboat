<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/rowboat-logo.svg">
    <img src="assets/brand/rowboat-logo-on-light.svg" alt="Rowboat" width="320">
  </picture>
</p>

<p align="center"><b>PDF bank statements in, clean spreadsheets out.</b><br>Every balance checked. Runs entirely in your browser, so your statements are never uploaded.</p>

<p align="center">
  <a href="https://amancollective.github.io/rowboat/"><b>Open Rowboat</b></a> ·
  <a href="#use-it">Use it</a> ·
  <a href="#host-your-own-copy">Host your own copy</a> ·
  <a href="#when-a-statement-doesnt-add-up">When a statement doesn't add up</a>
</p>

## What it does

Bookkeepers, accountants and small business owners spend hours retyping bank statements that only came as PDFs. Rowboat reads them for you.

- **Drop in PDF statements**, as many as you like, and get a spreadsheet with Date, Description, Money out, Money in and Balance.
- **Every row is checked.** Rowboat adds each transaction to the balance before it and tells you if anything doesn't match: "All 84 rows add up" or "Row 12 is off by 40.00". Most converters skip this, which is how a missed row ends up in someone's accounts.
- **Fix it in place.** Edit any cell and the check runs again straight away.
- **Excel, CSV or OFX.** One sheet per statement, or all of them on one sheet. OFX files import into QuickBooks, Xero, Wave and most other accounting apps.
- **Reads the layouts banks really use:** separate money in and out columns or one signed amount, `(45.00)` and `45.00 CR`, day-first or month-first dates, descriptions that wrap onto a second line, statements that span many pages, and statements listed newest first.
- **Also tidies CSV, OFX, QFX and QIF exports**, so every bank you deal with ends up in the same columns.
- **Private by design.** The PDF is read by code running in your own browser tab. Nothing is sent anywhere, there are no accounts and no tracking, and closing the tab forgets everything.

## Use it

1. Open **[Rowboat](https://amancollective.github.io/rowboat/)**.
2. Drag your statement PDFs onto the box, or press **Choose files**.
3. Look at the line next to each file. A green "All rows add up" means the statement was read completely.
4. Press **Excel**, **CSV** or **OFX for accounting apps** to download.

If a PDF has a password, Rowboat asks for it. The password stays in your browser too.

If a date looks wrong, for example March read as May, change **Dates on these statements are** to **day first** or **month first**. Rowboat usually works this out on its own from the other dates in the file.

## When a statement doesn't add up

A red line such as "Row 12 is off by 40.00" means the balance on that row isn't what the rows before it add up to. It's usually one of these:

- **A transaction Rowboat missed or read twice.** Open **Check and edit the rows**, compare the highlighted row with the PDF, and fix or delete it.
- **Money in read as money out**, or the other way round. Move the amount to the right column.
- **A gap in the statement itself**, such as a page missing from the PDF.

When the line turns green, the spreadsheet matches the statement.

"Looks like a scan" means the PDF is a photo of paper, with no text inside it. Download the statement from your bank's website instead. Rowboat doesn't read scans yet.

## Host your own copy

Firms that would rather run their own copy can host it for free. The `app` folder is the whole app: plain files with no server code.

### Netlify, in one click

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/amancollective/rowboat)

Netlify copies this project into your GitHub account and publishes it at a web address of your own.

### GitHub Pages

1. Sign in to GitHub and press **Fork** at the top of this page.
2. In your copy, go to **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Open the **Actions** tab, choose **Publish to GitHub Pages** and press **Run workflow**. Your copy appears at `https://your-name.github.io/rowboat/`.

### Any web server

Copy everything inside the `app` folder to your web server. It needs no database and no server code.

### On your own computer

You need [Node.js](https://nodejs.org) 22 or newer. Nothing else gets installed.

```bash
git clone https://github.com/amancollective/rowboat.git
cd rowboat
npm run dev
```

Then open http://localhost:4321. Once the page has loaded, it keeps working without an internet connection.

## Privacy

Rowboat is a web page that does its work inside your browser. The PDF never leaves your computer: there is no server to send it to. The page loads nothing from other companies (fonts and the PDF reader are part of the app), sets no cookies and keeps nothing after you close the tab. Its security policy stops it from contacting any other site.

## Questions

**Which banks does it work with?** Any bank whose PDF statement has a table of transactions with dates and amounts, which is most of them. If one doesn't read well, [open an issue](https://github.com/amancollective/rowboat/issues/new/choose) and describe the layout. Please don't attach a real statement.

**Is it really free?** Yes. Rowboat is open source and runs in your browser, so there's nothing to pay for.

**Can it read credit card statements?** Often, yes. They follow the same pattern of dates, descriptions and amounts.

**Does it categorise transactions?** Not yet. It gives you clean rows that your accounting app or spreadsheet can categorise.

## Want help?

Rowboat is made by **Aman Dudeja**. If you'd like it set up for your firm, adjusted for a bank layout you use a lot, or a tool like this built for your business, get in touch at **[amandudeja.com](https://amandudeja.com)**.

## Contributing

Bug reports, bank layouts and fixes are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Brand files and rules for the logo are in [docs/brand.md](docs/brand.md).

## Licence

Rowboat is released under the [GNU Affero General Public Licence, version 3](LICENSE). You can use it, change it and host it for free, including at work. If you change it and offer it to other people as a service, you share your changes under the same licence. That keeps every hosted version as open and private as this one.

It includes Mozilla's [pdf.js](https://github.com/mozilla/pdf.js) under the Apache Licence 2.0 (see `app/vendor/pdfjs`). The fonts in `app/fonts` keep their own [SIL Open Font Licence](app/fonts/README.md). The Rowboat name and logo are covered by the rules in [docs/brand.md](docs/brand.md#using-the-name-and-logo).
