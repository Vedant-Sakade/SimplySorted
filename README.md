# Simply Sorted

**One Mac app that tidies up your files.** Sort a messy Downloads folder into neat type folders with one click, then use a few everyday tools built in: image converter, PDF tools, text from screenshots, an app uninstaller and quick "move to" folders.

Free and open source. Runs entirely on your Mac. Nothing is uploaded anywhere, and the app has no network code.

**Also on the web:** [simplysorted.vercel.app](https://simplysorted.vercel.app) has 548 tools that run in your browser.

![Simply Sorted](docs/screenshots/sort.png)

## Install

1. Download **SimplySorted.dmg** from the [latest release](https://github.com/Vedant-Sakade/SimplySorted/releases/latest).
2. Open it and drag **Simply Sorted** onto the **Applications** folder.
3. Open **Applications**, **right-click Simply Sorted, choose Open**, then click **Open** again.

Step 3 is only needed the first time. macOS asks because Simply Sorted isn't from the App Store and isn't notarised by Apple. After that it opens like any other app.

If macOS still blocks it, go to System Settings > Privacy & Security and click **Open Anyway** next to Simply Sorted.

**Needs:** macOS 14 (Sonoma) or newer. Works on Apple Silicon and Intel Macs.

The first time it touches Downloads, Desktop or Documents, macOS asks for permission. Click Allow, or Simply Sorted can't see those folders.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/images.png" alt="Images tab: scale a picture up to 8K"><br><b>Images</b>: convert, shrink or enlarge, with a live size line and 2K / 4K / 8K jump buttons</td>
    <td width="50%"><img src="docs/screenshots/pdf-delete-pages.png" alt="PDF tab: delete pages"><br><b>PDF</b>: merge, split, delete pages or compress. Click pages to pick them</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/move-to.png" alt="Move to tab"><br><b>Move to</b>: favourite folders, send files there in one click</td>
    <td width="50%"><img src="docs/screenshots/text-from-screen.png" alt="Text from Screen tab"><br><b>Text from Screen</b>: copy the text out of any screenshot</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/sort-dark.png" alt="Sort tab in dark mode"><br><b>Dark mode</b>: one switch, and the app remembers your choice</td>
    <td width="50%"><img src="docs/screenshots/images-dark.png" alt="Images tab in dark mode"><br><b>Dark mode</b>: every screen has a matching dark look</td>
  </tr>
</table>

All screenshots use made-up demo files.

## Feedback

Found a bug or have an idea? [Open an issue](https://github.com/Vedant-Sakade/SimplySorted/issues/new/choose), or start a conversation in [Discussions](https://github.com/Vedant-Sakade/SimplySorted/discussions). If you like the app, a star on GitHub helps other people find it.

## What is it for?

Downloads and Desktop fill up with screenshots, PDFs, installers, zips and files with no name you recognise. Simply Sorted puts each file in a folder for its type, shows you what it will do first, and lets you undo it. The extra tools cover small jobs that normally need several separate apps or websites, such as shrinking photos, merging PDFs or removing an app properly.

### Who it's useful for

- **Anyone with a messy Downloads or Desktop folder**, which is most people.
- **Students**: merge notes into one PDF, cut pages out of a scan, pull the text out of a slide screenshot.
- **Designers and creatives**: font folders, mockups and design source files are kept together instead of being scattered.
- **Photographers and content creators**: convert photos to JPEG, PNG or HEIC, shrink them for email and the web, and remove GPS location before sharing.
- **Office and freelance work**: sort invoices, spreadsheets and presentations, move files into client or project folders in one drag.
- **People who want to free up space**: remove apps along with the files they leave behind.
- **Privacy-minded users**: everything runs on your Mac, with no accounts, sign-ups or cloud.

## Features

### Sort

- **One-click sorting.** Switch on the folders you want tidied (Downloads and Desktop are the usual ones) and press **Sort now**. Files move into type folders: Images, Videos, Audio, Documents, Spreadsheets, Presentations, Design, Ebooks, Archives, Installers, Code, Fonts and Other.
- **Preview before anything moves.** A dial shows how many files are ready. A bar chart and a list show how many files go to each type, and you can expand a type to see the files.
- **Undo.** Put the last sort back exactly as it was.
- **Files with no extension.** Files saved without a name ending (some Instagram or app downloads) are opened and recognised as images, PDFs, videos, audio or archives, so they don't pile up in Other.
- **Group font and mockup folders (optional).** Folders of fonts go into Fonts, and mockup folders go into Mockups. Other folders stay where they are. Folders that hold design source files (for example Illustrator packages) are never mistaken for font folders.
- **Auto sort.** Run the sort daily or weekly at a time you choose. Simply Sorted can also open when you log in. Auto sort works while Simply Sorted is open, and it lives in the menu bar.
- **Menu bar.** Sort now, undo, switch between light and dark, or capture text from the screen without opening the window.

### Move to

- Save the folders you move files to most, like a client or project folder.
- Drag files onto a saved destination to move them there in one step.

### Images

- Convert to **JPEG, PNG or HEIC**.
- **Quality** slider up to 100%, so you pick the balance between file size and sharpness.
- **Scale the resolution** three ways: keep the original size, **Scale** by a percentage (10% to 400%), or set exact **Pixels** by width, height or both. Quick picks cover 800 px up to **2K, QHD, 4K and 8K**. The shape is always kept, and a live line shows the result with its everyday name, for example `1448 × 1086 → 2896 × 2172 px · between QHD and 4K`. In Scale mode, **Jump to** buttons (2K, QHD, 4K, 8K) set the slider so the longest side hits that size. Phone photos that are stored sideways are measured the way you see them.
- **Remove location and camera info** (GPS and other hidden photo data) before you share a picture.
- **Enlarge** small pictures up to 4× or to 2K, 4K or 8K, using high-quality (Lanczos) resampling. An optional **Sharpen after enlarging** switch counters the softness. Enlarging makes a picture bigger, not more detailed: the new pixels are estimated from the old ones. Output is limited to 16,000 px on the longest side, with a warning for very large results. In Pixels mode, "Also grow smaller images" can be switched off so a batch only shrinks.
- A preview of your picture, with its size and file size, appears next to the settings.
- Shows how much space you saved. Your original pictures are never replaced.

### PDF

- **Merge** several PDFs into one.
- **Split** a PDF into separate files.
- **Delete pages.** Pick pages by clicking their thumbnails or typing ranges like `1-3, 7`. Simply Sorted won't delete every page.
- **Compress** a large PDF. The smaller file is saved only if it really is smaller.
- The original PDF is never changed. Results are saved as new files next to it.

### Text from screen

- Drag over any part of the screen and Simply Sorted copies the text to your clipboard (OCR).
- Recognition happens on your Mac using Apple's built-in Vision framework.

### Uninstall apps

- Pick an app and see the leftover files it created, like settings and caches.
- Everything goes to the **Trash**, so you can get it back.
- Items found only by name start unticked, so you check them before removing.
- Apple's own apps and Simply Sorted itself can't be removed.

### Always know what is happening

- **Progress.** Sorting, moving, converting and compressing show a progress bar ("Converting 3 of 12…"), and batches have a **Cancel** button. A single small picture finishes in a blink, so you will mostly see the bar on batches.
- **Done.** When a job finishes cleanly the button turns into a **Done** tick for a moment, and the Images tab shows a **Result** card with the saved size.
- **Fix a wrong pick.** Every picked file has a cross to take it out again, and there is a **Clear all** button.
- **Tabs remember.** Switching tabs no longer loses a picked image or a running job.

### Look and feel

- Calm sage-and-ink design with rounded cards and pill buttons.
- **Light and dark mode** with a switch in the header. Simply Sorted remembers your choice.

## Safe by design

Simply Sorted is built so a sort can't lose your work.

- **It never overwrites.** If a file with the same name already exists, the new one is renamed ("report 2.pdf").
- **It leaves some things alone:** folders (unless you turn on grouping), hidden files, partial downloads, and files changed in the last 30 seconds.
- **The file ending decides the type.** Contents are only checked when a file has no known ending.
- **Everything is undoable.** Each sort is logged so it can be reversed.
- **Removed apps go to the Trash**, not straight to deletion.
- **Private.** No network code, no account, no analytics.

## FAQ

**Is it free?** Yes, MIT licensed.

**macOS says "Simply Sorted can't be opened".** Right-click the app, choose Open, then click Open. This is needed once because the app isn't notarised by Apple.

**Where do sorted files go?** Into type folders inside the folder you sorted. For example, `Downloads/Images`.

**Can I undo a sort?** Yes. Use **Undo last sort** in the Sort tab or the menu bar. You can only undo the most recent sort.

**Does auto sort work when Simply Sorted is closed?** No. It runs while Simply Sorted is open. Turn on "Open Simply Sorted when I log in" and it stays in the menu bar.

**Does it work on Intel Macs?** Yes. The app is universal.

**Does it work on older macOS?** No. It needs macOS 14 or newer.

## Build it yourself

```bash
scripts/build_app.sh --open   # universal app in build/Simply Sorted.app
scripts/make_dmg.sh           # also packs build/SimplySorted.dmg
scripts/make_icon.sh          # only after replacing Resources/IconSource.png
swift test                    # engine, app-model and real-click control tests
```

Requires macOS 14+ and Xcode (or its command-line tools). `SimplySorted --render-preview <folder>` draws every screen to PNG for checking the design, and `SimplySorted --render-screenshots <folder>` makes the README screenshots from demo data.

## Credits

Typeset in Geist Mono (SIL Open Font License, bundled in `Resources/Fonts`).

## Licence

MIT, see [LICENSE](LICENSE). The bundled Geist Mono font keeps its own SIL Open Font License (`Resources/Fonts/OFL.txt`).
