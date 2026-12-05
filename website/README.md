# Simply Sorted, the website

548 small tools for pictures, PDFs, data, code, writing, design, files, everyday sums, business papers,
social media, security, audio and video. They run inside the browser. Files are not uploaded.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:4321.

## Layout

- `src/assets/js/kits/` holds the tools. Every file that exports a list is picked up on its own.
- `src/registry.mjs` collects them. Pages, menus and search are generated from that list.
- `build.mjs` writes the static site into `dist/` and copies the libraries there, so the site loads nothing from other servers.
- `vercel.json` holds the build settings and security headers. On Vercel, set the project's root directory to `website`.

## Check it

```bash
node test/run.mjs
```

This runs the tools that work without a browser and compares their answers. Tools that need a browser
(pictures, drawing, video, recording) are not covered by this command.

## Things to know

- The only tool that contacts another server is the HTTP client, and only with the request you write.
- Text and file encryption use this site's own file format: decrypt here.
- Generated SSH keys are not protected by a passphrase.
- Background removal works on plain backgrounds only.
- HEIC pictures open only in browsers that can read them, such as Safari.
- Word, PowerPoint and web pages turned into PDF are laid out again; they will not look identical.
- PDF redaction turns every page into a picture, so that nothing hidden survives.
- A signature placed on a PDF is a picture, not a cryptographic signature. PDF restrictions are a request that some readers ignore.
- Video and recording tools depend on the browser's own codecs. They are tested in Chrome only.

## Libraries

pdf-lib, @pdf-lib/fontkit, marked, KaTeX, js-yaml, sql-formatter, turndown, exifr, fflate, gifenc,
qrcode-generator, @scure/bip39 (MIT), PDF.js and jsQR (Apache-2.0), Mediabunny (MPL-2.0),
Lucide icons (ISC), and the Figtree, Bricolage Grotesque and JetBrains Mono fonts (SIL Open Font License).
Licence texts are copied into `dist/assets/vendor/licences/`.
