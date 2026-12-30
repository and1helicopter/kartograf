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
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
/**
 * Asks the browser, or Claude around the page, to download a file. Nobody tells the page whether the file has arrived.
 * @returns {Promise<{status: 'requested'|'declined'|'failed', text: string}>}
 */
async function requestDownload(filename, data) {
  const requested = {status: 'requested', text: `Скачивание запущено: ${filename}`};
  if (!window.claude) {
    try {
      saveViaBrowser(filename, data);
      return requested;
    } catch (error) {
      return {status: 'failed', text: `Не удалось скачать файл: ${error.message}`};
    }
  }
  if (!downloads) {
    const text = 'Скачивание недоступно в этом окне. Откройте страницу в Claude.';
    return {status: 'failed', text};
  }
  try {
    await downloads.save({filename, data});
    return requested;
  } catch (error) {
    if (error?.code === 'declined') return {status: 'declined', text: 'Скачивание отменено'};
    return {status: 'failed', text: downloadProblem(error)};
  }
}

function downloadProblem(error) {
  if (error?.code === 'rate_limited') return 'Окно сохранения уже открыто — подтвердите его';
  if (error?.code === 'too_large') return 'Файл слишком большой. Уменьшите разрешение экспорта.';
  return 'Не удалось скачать файл' + (error?.message ? ': ' + error.message : '');
}

/** For exports, pictures and styles. @returns {Promise<boolean>} whether the download was requested */
async function offerFile(filename, data) {
  const {status, text} = await requestDownload(filename, data);
  toast(text);
  return status === 'requested';
}
