// Business name, logo and other settings.
const CLAW_LOGO = 'logo.png';
function renderBrand() {
  const name = settings.business || '';
  $('brandLogo').src = settings.logo || CLAW_LOGO;
  $('brandLogo').classList.toggle('own', Boolean(settings.logo));
  $('brandName').textContent = name || 'Claw & Order';
  $('brandTag').textContent = name ? 'Powered by Claw & Order' : 'Inventory & store management';
  document.title = name ? `${name} · Claw & Order` : 'Claw & Order';
}

const readFile = (file, how) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result); r.onerror = () => rej(new Error('That file could not be read.'));
  r[how](file);
});
// Shrinks a picture so it doesn't bloat the data file and backups.
async function logoFrom(file) {
  const img = new Image();
  img.src = await readFile(file, 'readAsDataURL');
  try { await img.decode(); } catch { throw new Error("That file isn't a picture the app can open. Try a PNG or JPG."); }
  const k = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

$('openSettings').addEventListener('click', () => form('Settings', [
  { id: 'business', label: 'Business name (optional)', value: settings.business || '', ph: "e.g. Joe's Arcade", hint: 'Shows at the top of the app and on printed reports and receipts.' },
  { id: 'logo', label: 'Logo (optional)', type: 'file', accept: 'image/*', hint: settings.logo ? 'You have a logo. Pick a file to replace it.' : 'Shows next to the name.' },
  ...(settings.logo ? [{ id: 'dropLogo', label: 'Current logo', options: [['no', 'Keep it'], ['yes', 'Remove it']], value: 'no' }] : []),
  { id: 'partCosts', label: 'Count part costs in profit?', options: [['no', 'No'], ['yes', 'Yes, take parts used off profit']], value: settings.partCosts ? 'yes' : 'no',
    hint: 'Part costs are recorded either way, so you can switch this at any time.' },
], 'Save', async v => {
  const logo = v.logo ? await logoFrom(v.logo) : v.dropLogo === 'yes' ? '' : settings.logo || '';
  settings = { ...settings, business: v.business, logo, partCosts: v.partCosts === 'yes' };
  await commit();
}));
