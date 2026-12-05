// Putting passwords on PDFs and taking them off.
import { password, check } from './f.js';
import { pdf, one, made, named } from './pdfcore.js';
import { unlock, lock, lockOf, allowed, permissionBits, PERMS } from './pdfcrypt.js';

const asBlob = bytes => new Blob([bytes], { type: 'application/pdf' });
const read = async f => new Uint8Array(await f.arrayBuffer());
const newPassword = (v, key = 'password') => {
  if (!v[key]) throw new Error('Type a password.');
  if (v[key] !== v.again) throw new Error('The two passwords do not match.');
  return v[key];
};
const weak = text => text.length < 10 ? { note: 'A short password can be guessed by trying many. Use a long one for anything that matters.' } : {};
async function notLocked(bytes) {
  if (await lockOf(bytes)) throw new Error('This PDF already has a lock. Remove it with Unlock PDF first.');
}
const allow = () => PERMS.map(([key, label]) => check(key, `Allow: ${label.toLowerCase()}`, key === 'print'));
const permissionRows = P => PERMS.map(([key, label]) => [label, allowed(P)[key] ? 'Allowed' : 'Not allowed']);

export default [
  pdf('pdf-unlock', 'lock-open', 'Unlock PDF', 'Remove the password from a PDF you can open.', {
    fields: [one(), password('password', 'Its password (leave empty if it opens without one)')],
    manual: true, button: 'Unlock',
    run: async v => {
      const done = await unlock(await read(v.files), v.password);
      if (!done) throw new Error('This PDF has no password or restrictions. There is nothing to remove.');
      return made(asBlob(done.bytes), named(v.files, 'unlocked'), [['The old lock', done.method], ...permissionRows(done.permissions).map(([a, b]) => [`${a}, before`, b])], done.free && !(done.matched && done.role === 'owner') ? { note: 'This file opened without a password and only carried restrictions. Remove them only from documents you are allowed to change.' } : {});
    },
  }),
  pdf('pdf-protect', 'lock', 'Password-protect PDF', 'Encrypt a PDF so it only opens with your password.', {
    fields: [one(), password('password', 'Password to open it'), password('again', 'The same password again')],
    manual: true, button: 'Protect', help: 'There is no way to recover a forgotten password. Keep it somewhere safe.',
    run: async v => {
      const secret = newPassword(v), bytes = await read(v.files);
      await notLocked(bytes);
      const out = await lock(bytes, { user: secret, owner: secret });
      return made(asBlob(out), named(v.files, 'protected'), [['Lock', 'AES, 256-bit']], weak(secret));
    },
  }),
  pdf('pdf-change-password', 'key-round', 'Change PDF password', 'Swap the password on a protected PDF for a new one.', {
    fields: [one(), password('old', 'Current password'), password('password', 'New password'), password('again', 'New password again')],
    manual: true, button: 'Change the password',
    run: async v => {
      const secret = newPassword(v);
      if (!v.old) throw new Error('Type the current password.');
      const done = await unlock(await read(v.files), v.old);
      if (!done) throw new Error('This PDF has no password yet. Use Password-protect PDF instead.');
      if (!done.matched) throw new Error('That password is not right.');
      const out = await lock(done.bytes, { user: secret, owner: secret, permissions: permissionBits(allowed(done.permissions)) });
      return made(asBlob(out), named(v.files, 'new-password'), [['Old lock', done.method], ['New lock', 'AES, 256-bit']], weak(secret));
    },
  }),
  pdf('pdf-restrict', 'shield-ban', 'Restrict PDF', 'Ask PDF readers to block printing, copying or editing.', {
    fields: [one(), ...allow(), password('password', 'Password for lifting the restrictions (optional)')],
    manual: true, button: 'Apply restrictions', help: 'Anyone can still open the file. Restrictions are a request that well-behaved readers follow; they are not security.',
    run: async v => {
      const bytes = await read(v.files);
      await notLocked(bytes);
      const P = permissionBits(v), out = await lock(bytes, { user: '', owner: v.password, permissions: P });
      return made(asBlob(out), named(v.files, 'restricted'), permissionRows(P), v.password ? {} : { after: 'No password was set for lifting the restrictions, so a random one was used and not kept.' });
    },
  }),
];
