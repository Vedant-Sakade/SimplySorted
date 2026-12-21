# Simply Sorted

**550 small tools for pictures, PDFs, writing, numbers and code. They run inside your browser, so what you open stays with you.**

**[Open the website](https://simplysorted.vercel.app)**

Free, with no sign-up, ads or analytics. Nothing to install.

![The home page: search, categories and a box to drop a file into](docs/web/home.webp)

## What you can do

| Category | Tools | What it covers | A few examples |
|---|---:|---|---|
| [Images](https://simplysorted.vercel.app/images/) | 87 | Convert, resize, filter and clean up pictures. | Image converter, Image compressor, Image resizer, Remove image metadata |
| [PDF](https://simplysorted.vercel.app/pdf/) | 62 | Join, split, stamp and inspect PDF files. | Merge PDFs, Compress PDF, Sign PDF, Redact PDF |
| [Data](https://simplysorted.vercel.app/data/) | 25 | Work with CSV, JSON and lists of numbers. | CSV workbench, JSON workbench, CSV chart maker |
| [Developer](https://simplysorted.vercel.app/developer/) | 91 | Encoders, formatters, converters and references. | Regular expression tester, JWT decoder, SQL formatter |
| [Text and writing](https://simplysorted.vercel.app/text/) | 61 | Count, clean, compare and restyle writing. | Markdown editor, Word counter, Text cleaner |
| [Design and CSS](https://simplysorted.vercel.app/design/) | 33 | Colours, CSS effects, patterns and type sizes. | Palette generator, Contrast checker, Gradient generator |
| [Files](https://simplysorted.vercel.app/files/) | 12 | Pack, rename, compare and look inside files. | Create ZIP, Batch rename, Duplicate file finder |
| [Calculators and everyday](https://simplysorted.vercel.app/utilities/) | 79 | Money, units, dates, codes and timers. | QR code generator, Loan calculator, Unit converter |
| [Business](https://simplysorted.vercel.app/business/) | 23 | Invoices, margins and campaign numbers. | Invoice generator, Receipt generator, Profit margin calculator |
| [Social media](https://simplysorted.vercel.app/social/) | 17 | Post images in the right sizes and tidy captions. | Social image maker, Instagram story picture |
| [Privacy and security](https://simplysorted.vercel.app/security/) | 20 | Passwords, keys, encryption and hidden details. | Password generator, EXIF remover, Encrypt file |
| [Audio and video](https://simplysorted.vercel.app/media/) | 40 | Trim, record, convert and inspect sound and video. | Audio trimmer, Screen recorder, Video to GIF |

[All tools in one list](https://simplysorted.vercel.app/tools/)

## Finding your way around

- **Drop a file** on the home page, choose one or paste a picture, and the site shows which tools can work with it.
- **Search** from any page with the box at the top, or press `⌘K` (`Ctrl K` on Windows and Linux).
- **Star** a tool to keep it under Favorites. Recent lists what you used last.
- **Light and dark**: switch with the button in the header, or let it follow your device.
- **Phones** get the same tools, with full-width sliders.
- **Settings** has one button that erases everything the site saved in your browser.

<table>
  <tr>
    <td width="50%"><img src="docs/web/category.webp" alt="The Images category page"><br><b>Category pages</b>: every tool in a group, with a filter box</td>
    <td width="50%"><img src="docs/web/tool.webp" alt="The QR code generator in dark mode"><br><b>A tool</b>: settings on one side, the result on the other</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/web/home-dark.webp" alt="The home page in dark mode"><br><b>Dark mode</b></td>
    <td width="50%"><img src="docs/web/faq.webp" alt="The questions and answers page"><br><b><a href="https://simplysorted.vercel.app/faq/">Questions and answers</a></b>: price, privacy, file limits and more</td>
  </tr>
</table>

<p align="center"><img src="docs/web/phone.webp" alt="The home page on a phone" width="300"></p>

## Privacy

![Nothing you open leaves your device](docs/web/privacy.webp)

- The tools read your files and text inside the browser tab and make the results there too. Nothing is uploaded.
- A security rule sent with the pages tells the browser to refuse connections to other sites. The one exception is the HTTP request sender, which sends the request you write to the address you type.
- Saved in your browser only: your theme, starred and recent tools, the names and sizes of files you opened (you can switch this off), and the last draft of each business document with your details and logo. A file dropped on the home page is held briefly so the next tool can open it.
- The company that hosts the site can see ordinary visit details such as your IP address, as with any website.

The full page: [simplysorted.vercel.app/privacy](https://simplysorted.vercel.app/privacy/).

## Good to know

- The main limit on file size is your device's memory. Converted and resized pictures stop at 16,000 pixels on a side.
- Your original file is never changed. You download a new one.
- HEIC photos (the iPhone default) open only in browsers that can read them, such as Safari.
- Video and recording tools depend on the browser's own codecs. They are tested in Chrome only.
- Background removal works on plain backgrounds only.
- Word, PowerPoint and web pages turned into PDF are laid out again, so they will not look identical.
- PDF redaction turns every page into a picture, so that nothing hidden survives.
- A signature placed on a PDF is a picture, not a cryptographic signature. PDF restrictions are a request that some readers ignore.
- Text and file encryption use this site's own file format: decrypt it here.
- Generated SSH keys are not protected by a passphrase.

## Run it yourself

You need [Node.js](https://nodejs.org).

```bash
git clone https://github.com/Vedant-Sakade/SimplySorted.git
cd SimplySorted/website
npm install
npm run dev
```

Then open http://localhost:4321.

Check the tools:

```bash
node test/run.mjs
```

This runs the tools that work without a browser and compares their answers. Tools that need a browser (pictures, drawing, video, recording) are not covered by this command.

## How it is built

Plain HTML, CSS and JavaScript, with no framework. A small build script writes every page ahead of time.

| Path (inside `website/`) | What is there |
|---|---|
| `src/assets/js/kits/` | The tools. Each file exports a list of them and is picked up on its own. |
| `src/registry.mjs` | Collects the tools and defines the categories. Pages, menus and search are generated from this. |
| `src/layout.mjs` | The page templates: home, category, tool, privacy, questions and the rest. |
| `src/assets/css/` | `tokens.css` (colours, type, spacing), `base.css` and `site.css`. |
| `build.mjs` | Writes the site into `dist/` and copies the libraries there, so the site loads nothing from other servers. |
| `serve.mjs` | The local preview server. |
| `test/` | The checks. |
| `vercel.json` | Build settings and security headers. |

**To add a tool**, add an entry to the list in any file in `kits/`, set its `cat` field to a category, and run the build. It appears on that category page, in the full list and in search.

**To publish**, push to `main`. Vercel builds the site with the project's root directory set to `website`.

## Feedback

Found a bug or want a tool that is missing? [Open an issue](https://github.com/Vedant-Sakade/SimplySorted/issues/new/choose) or start a conversation in [Discussions](https://github.com/Vedant-Sakade/SimplySorted/discussions). If the site saved you time, a star helps other people find it.

## Libraries

pdf-lib, @pdf-lib/fontkit, marked, KaTeX, js-yaml, sql-formatter, turndown, exifr, fflate, gifenc, qrcode-generator, @scure/bip39 (MIT), PDF.js and jsQR (Apache-2.0), Mediabunny (MPL-2.0), Lucide icons (ISC), and the Figtree, Bricolage Grotesque and JetBrains Mono fonts (SIL Open Font License). Licence texts are copied into `dist/assets/vendor/licences/`.

## Licence

MIT, see [LICENSE](LICENSE).
