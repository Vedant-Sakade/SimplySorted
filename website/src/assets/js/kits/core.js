// Tools that bring their own script in assets/js/tools (engine = file name, mode = which job).
const IMG = 'image/*';
const PDF = '.pdf,application/pdf';

const own = (engine) => (id, cat, mode, icon, name, desc, accept, keywords = '') => ({ id, cat, engine, mode, icon, name, desc, accept, keywords });
const img = own('images'), pdf = own('pdf'), files = own('files'), details = own('details');

export default [
  img('image-convert', 'images', 'convert', 'repeat', 'Image converter', 'Change pictures to JPEG, PNG or WebP, one or many at once.', IMG, 'jpg jpeg png webp format change'),
  img('image-compress', 'images', 'compress', 'minimize-2', 'Image compressor', 'Make pictures take less space and see how much you saved.', IMG, 'smaller size reduce optimise optimize'),
  img('image-resize', 'images', 'resize', 'scaling', 'Image resizer', 'Scale by percent or pixels, with jumps to 2K, 4K and 8K.', IMG, 'upscale scale dimensions resolution bigger smaller'),
  img('image-rotate', 'images', 'rotate', 'rotate-cw', 'Rotate image', 'Turn pictures a quarter or half turn, or mirror them.', IMG, 'turn orientation'),
  img('remove-metadata', 'images', 'clean', 'eraser', 'Remove image metadata', 'Strip location, camera and other hidden details before sharing.', IMG, 'exif gps location privacy'),
  details('image-metadata', 'images', 'image', 'info', 'Image metadata viewer', 'Read the size, camera and location data stored inside a picture.', IMG, 'exif gps camera details'),

  pdf('images-to-pdf', 'pdf', 'from-images', 'file-plus', 'Images to PDF', 'Put pictures into one PDF, one per page.', IMG, 'jpg png photo scan combine'),
  pdf('pdf-merge', 'pdf', 'merge', 'combine', 'Merge PDFs', 'Join several PDFs into one, in the order you choose.', PDF, 'join combine append'),
  pdf('pdf-split', 'pdf', 'split', 'split', 'Split PDF', 'Break a PDF into single pages or equal parts.', PDF, 'separate divide pages'),
  pdf('pdf-delete-pages', 'pdf', 'delete', 'file-minus', 'Delete PDF pages', 'Click the pages you do not want and save the rest.', PDF, 'remove pages'),
  pdf('pdf-extract', 'pdf', 'extract', 'file-output', 'Extract PDF pages', 'Pick pages and save only those as a new PDF.', PDF, 'keep select pages'),
  pdf('pdf-rotate', 'pdf', 'rotate', 'rotate-cw-square', 'Rotate PDF', 'Turn all pages, or only the ones you pick.', PDF, 'turn orientation'),
  pdf('pdf-compress', 'pdf', 'compress', 'file-archive', 'Compress PDF', 'Shrink scanned or picture-heavy PDFs. Pages become pictures.', PDF, 'smaller reduce size'),
  pdf('pdf-to-images', 'pdf', 'to-images', 'images', 'PDF to images', 'Save every page as a JPEG or PNG picture.', PDF, 'jpg png export pages'),
  pdf('pdf-to-text', 'pdf', 'to-text', 'file-type', 'PDF to text', 'Copy out the selectable text of a PDF.', PDF, 'extract words copy'),

  img('exif-remover', 'security', 'clean', 'shield-off', 'EXIF remover', 'Take location and camera details out of photos before you send them.', IMG, 'metadata gps privacy'),
  details('exif-viewer', 'security', 'image', 'scan-eye', 'EXIF viewer', 'See where and how a photo was taken, from what is stored inside it.', IMG, 'metadata gps camera privacy'),
  files('zip-create', 'files', 'zip', 'package', 'Create ZIP', 'Pack several files into one ZIP.', '', 'compress archive pack'),
  files('zip-browser', 'files', 'unzip', 'package-open', 'ZIP browser', 'See what is inside a ZIP and save the files you want.', '.zip,application/zip', 'unzip extract unpack open'),
  files('file-hash', 'security', 'hash', 'fingerprint-pattern', 'File hash checker', 'Get SHA-1, SHA-256 and SHA-512 fingerprints and compare them.', '', 'checksum sha verify'),
];
