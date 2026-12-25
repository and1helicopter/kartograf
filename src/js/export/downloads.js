/* ================= Downloads ================= */
// The Unity importer travels inside the page, so the export archive can carry it and it can be saved on its own.
const UNITY_PKG_NAME = 'Kartograf_Unity_Importer.unitypackage', UNITY_PKG_B64 = /*@unity-importer*/'';
function unityPackage(){ const b = atob(UNITY_PKG_B64), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
let downloads = null;
(async () => { try { downloads = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch { downloads = null; } })();
// Outside Claude (the page opened from a local build) the browser's own download takes over.
function saveViaBrowser(filename, data){
  const blob = data instanceof Blob ? data : new Blob([data], {type: /\.json$/.test(filename) ? 'application/json' : 'application/octet-stream'});
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000); toast('Файл скачан: ' + filename); return true;
}
async function offerFile(filename, data){
  if (!downloads && !window.claude) return saveViaBrowser(filename, data);
  if (!downloads) { toast('Скачивание недоступно в этом окне. Откройте страницу в Claude.'); return false; }
  try { const r = await downloads.save({filename, data}); toast(r && r.status === 'delivered' ? 'Файл передан' : 'Файл скачан: ' + filename); return true; }
  catch (e) {
    const code = e && e.code;
    if (code === 'declined') toast('Скачивание отменено');
    else if (code === 'rate_limited') toast('Окно сохранения уже открыто — подтвердите его');
    else if (code === 'too_large') toast('Файл слишком большой. Уменьшите разрешение экспорта.');
    else toast('Не удалось скачать файл' + (e && e.message ? ': ' + e.message : ''));
    return false;
  }
}

