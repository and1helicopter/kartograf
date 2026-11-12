/* ================= Dialogs ================= */
function openModal(id){ $(id).hidden = false; const f = $(id).querySelector('button.primary'); if (f) f.focus(); }
function closeModals(){ ['newModal','exportModal','regionModal','setModal','guideModal'].forEach(id => $(id).hidden = true); pendingRect = null; }
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeModals);
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', (e) => { if (e.target === m) closeModals(); }));

