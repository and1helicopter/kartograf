function atlasPaper() {
  const a = active.atlas,
    version = [editVer, a.style, a.ornament, a.labels].join(':');
  if (paperCanvas && paperVersion === version) return paperCanvas;
  const p = papers[a.style],
    c = document.createElement('canvas'),
    w = 1400;
  c.width = c.height = w;
  const g = c.getContext('2d'),
    img = g.createImageData(w, w),
    rand = seeded(17);
  paintPaper(g, p, w, img, rand);
  g.scale(w / 1000, w / 1000);
  g.lineJoin = 'round';
  for (const lines of [lakes, rivers, roads]) {
    g.strokeStyle = lines === roads ? p.line : '#477e96';
    g.fillStyle = 'rgb(' + p.sea + ')';
    g.lineWidth = 1.6;
    g.setLineDash(lines === roads ? [5, 4] : []);
    for (const line of lines) {
      g.beginPath();
      line.pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((x * 1000) / N, (y * 1000) / N));
      if (lines === lakes) {
        g.closePath();
        g.fill();
      }
      g.stroke();
    }
  }
  g.setLineDash([]);
  g.strokeStyle = p.ink;
  g.fillStyle = p.ink;
  if (a.ornament) engrave(g, p, rand);
  if (a.labels) paperLabels(g, p);
  if (a.ornament) {
    g.lineWidth = 2;
    g.strokeRect(12, 12, 976, 976);
    g.lineWidth = 0.8;
    g.strokeRect(17, 17, 966, 966);
  }
  paperCanvas = c;
  paperVersion = version;
  return c;
}
// Pen strokes follow the elevation field. The seed keeps print and preview identical.
function engrave(g, p, rand) {
  const sea = seaLevel();
  g.save();
  g.strokeStyle = p.ink;
  g.lineWidth = 1.3;
  g.lineCap = 'round';
  g.fillStyle = 'rgb(' + p.land + ')';
  for (let row = 34; row < 970; row += 18)
    for (let col = 35; col < 970; col += 22) {
      const x = col + rand() * 16,
        y = row + rand() * 14;
      const i = Math.floor((y * N) / 1000) * N + Math.floor((x * N) / 1000),
        h = elev[i] - sea;
      if (h > 1150) {
        const s = clamp(h / 130, 9, 26);
        engravedPeak(g, x, y, s);
      } else if (h > 80 && h < 500 && FOREST.has(resolvedBiome(i)) && rand() < 0.48) {
        g.save();
        g.globalAlpha = 0.65;
        for (let k = 0; k < 3; k++) {
          const tx = x + rand() * 17,
            ty = y + rand() * 10;
          g.beginPath();
          g.moveTo(tx, ty);
          g.lineTo(tx, ty + 4);
          g.moveTo(tx - 4, ty);
          g.lineTo(tx, ty - 10);
          g.lineTo(tx + 4, ty);
          g.closePath();
          g.fill();
          g.stroke();
        }
        g.restore();
      } else if (h < -600 && rand() < 0.08) {
        g.save();
        g.globalAlpha = 0.24;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 4, y - 3, x + 8, y);
        g.quadraticCurveTo(x + 12, y + 3, x + 16, y);
        g.stroke();
        g.restore();
      }
    }
  compassRose(g, p);
  g.restore();
}

function paintPaper(g, p, w, img, rand) {
  const sea = seaLevel();
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const i = Math.floor((y * N) / w) * N + Math.floor((x * N) / w),
        h = elev[i] - sea,
        o = (y * w + x) * 4;
      const land = h > 0,
        coast = land && [i + 1, i - 1, i - N, i + N].some((k) => elev[k] < sea);
      const color = land ? p.land : p.sea;
      const tone =
        (rand() - 0.5) * 13 +
        (land ? -Math.min(4, Math.floor(h / 500)) * 7 : 24 * Math.exp(h / 200)) -
        (coast ? 92 : 0);
      for (let j = 0; j < 3; j++) img.data[o + j] = color[j] + tone;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
}

function paperLabels(g, p) {
  for (const q of pois) {
    const x = (q.x * 1000) / N,
      y = (q.y * 1000) / N;
    g.save();
    if (q.type === 'label') {
      g.textAlign = 'center';
      g.font = 'italic 20px ' + p.font;
      g.letterSpacing = '2px';
      g.fillText(writtenName('pois', q), x, y);
    } else {
      g.beginPath();
      g.arc(x, y, 4, 0, Math.PI * 2);
      g.fill();
      g.font = 'bold 17px ' + p.font;
      g.lineWidth = 3;
      g.strokeStyle = 'rgb(' + p.land + ')';
      g.strokeText(writtenName('pois', q), x + 7, y + 4);
      g.fillText(writtenName('pois', q), x + 7, y + 4);
    }
    g.restore();
  }
}

function compassRose(g, p) {
  g.translate(110, 865);
  g.fillStyle = p.ink;
  g.font = 'bold 22px ' + p.font;
  g.textAlign = 'center';
  g.fillText('N', 0, -66);
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 60 : 36;
    g.rotate(Math.PI / 4);
    g.beginPath();
    g.moveTo(-8, 0);
    g.lineTo(0, -r);
    g.lineTo(8, 0);
    g.stroke();
    g.beginPath();
    g.moveTo(-8, 0);
    g.lineTo(0, -r);
    g.lineTo(0, 0);
    g.fill();
  }
  g.beginPath();
  g.arc(0, 0, 40, 0, 2 * Math.PI);
  g.stroke();
}

function engravedPeak(g, x, y, s) {
  g.beginPath();
  g.moveTo(x - s, y);
  g.lineTo(x - s * 0.36, y - s * 0.55);
  g.lineTo(x, y - s);
  g.lineTo(x + s * 0.42, y - s * 0.6);
  g.lineTo(x + s, y);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(x, y - s);
  g.lineTo(x - s * 0.14, y - s * 0.58);
  g.lineTo(x + s * 0.08, y - s * 0.36);
  g.lineTo(x - s * 0.12, y);
  g.stroke();
  for (let k = 0; k < 5; k++) {
    g.beginPath();
    g.moveTo(x + s * (0.04 + k * 0.145), y - s * (0.89 - k * 0.145));
    g.lineTo(x + s * (0.18 + k * 0.15), y - s * (0.43 - k * 0.09));
    g.stroke();
  }
}
