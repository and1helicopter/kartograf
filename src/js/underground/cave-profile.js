// A longitudinal section exposes places where a straight bore breaks through a valley.
function caveProfile(route) {
  const c = $('profile'),
    g = c.getContext('2d');
  const samples = [],
    vertical = route.points.map(caveHeight);
  let length = 0,
    low = Infinity,
    high = -Infinity;
  for (let j = 1; j < route.points.length; j++) {
    const a = route.points[j - 1],
      b = route.points[j],
      d = Math.hypot(a.x - b.x, a.y - b.y) * meta.km;
    const steps = Math.max(2, Math.ceil(d / mppNow()));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        h = caveHeight({x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), depth: 0}),
        z = lerp(vertical[j - 1], vertical[j], t),
        radius = lerp(a.radius || route.radius, b.radius || route.radius, t);
      samples.push([length + t * d, h, z, radius]);
      low = Math.min(low, h, z - radius);
      high = Math.max(high, h, z + radius);
    }
    length += d;
  }
  const X = (x) => 6 + (x * 488) / Math.max(0.001, length),
    Y = (h) => 150 - (140 * (h - low)) / Math.max(0.001, high - low);
  g.beginPath();
  g.moveTo(6, 160);
  for (const [x, h] of samples) g.lineTo(X(x), Y(h));
  g.lineTo(494, 160);
  g.fillStyle = '#42645b';
  g.fill();
  g.lineWidth = 4;
  g.lineCap = 'round';
  for (let i = 1; i < samples.length; i++) {
    const [x, h, z, radius] = samples[i],
      prev = samples[i - 1];
    g.strokeStyle = z + radius > h ? '#fa7773' : '#f9ce86';
    g.beginPath();
    g.moveTo(X(prev[0]), Y(prev[2]));
    g.lineTo(X(x), Y(z));
    g.stroke();
  }
  bindLowerRoute(samples, route);
  $('spanLength').textContent = fmtLen(length);
}

function bindLowerRoute(samples, route) {
  const offset = Math.ceil(
    samples.reduce((m, [, h, z, radius]) => Math.max(m, z + radius - h + 1), 0),
  );
  $('lowerRoute').hidden = !offset;
  $('lowerRoute').disabled = route.points.some((p) => p.depth + offset > 9000);
  $('lowerRoute').onclick = () => {
    pushUndo();
    for (const pt of route.points) pt.depth += offset;
    commitCave();
  };
}
