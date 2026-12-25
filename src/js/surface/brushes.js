/* ================= Brushes ================= */
function terraced(h, step, riser = 0.22){
  const k = h / step; const b = Math.floor(k); const f = k - b;
  const g = f < 1 - riser ? 0 : smooth((f - (1 - riser)) / riser);
  return (b + g) * step;
}
