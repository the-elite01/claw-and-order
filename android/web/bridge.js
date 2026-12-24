// Stands in for preload.js: gives the pages window.store, backed by MainActivity.java.
let fileDone = null;
window.fileSaved = (ok, error) => { const d = fileDone; fileDone = null; if (error) d?.reject(new Error(error)); else d?.resolve(ok); };
const toBase64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
const MIMES = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', json: 'application/json' };
const printPaper = async () => Android.print(typeof paper === 'object' && paper ? paper.name : 'Claw & Order');
window.store = {
  load: async () => Android.load(),
  save: async text => { const error = Android.save(text); if (error) throw new Error(error); },
  // Resolves false if the person backs out of picking a place.
  saveFile: (name, bytes) => new Promise((resolve, reject) => {
    fileDone?.resolve(false); fileDone = { resolve, reject };
    Android.saveFile(name, MIMES[name.split('.').pop()] || 'application/octet-stream', toBase64(new Uint8Array(bytes)));
  }),
  savePdf: printPaper,
  print: printPaper,
  onReload: () => {},
};
