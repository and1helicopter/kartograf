// GLB nodes are physical volumes in metres. Reuse two unit meshes across every route.
function prepareCaveMeshes(parts, width) {
  if (!active.caves.length) return () => {};
  const T = window.THREE,
    routes = exportCaves();
  const first = parts.length;
  for (const g of [new T.SphereGeometry(1, 20, 14), new T.CylinderGeometry(1, 1, 1, 16)]) {
    for (const attr of [g.attributes.position, g.attributes.normal, g.index])
      parts.push(new Uint8Array(attr.array.buffer));
    g.dispose();
  }
  return (doc, views) => {
    if (hasPortals()) {
      doc.materials[0].alphaMode = 'MASK';
      doc.materials[0].alphaCutoff = 0.4;
    }
    const material = undergroundMaterial(doc);
    const meshIds = ['chamber', 'passage'].map((name, j) => {
      const start = first + j * 3;
      const [pos, nor, idx] = [start, start + 1, start + 2].map((k, i) => {
        const indices = i === 2;
        const bufferView =
          doc.bufferViews.push({buffer: 0, ...views[k], target: indices ? 34963 : 34962}) - 1;
        const acc = {
          bufferView,
          componentType: indices ? 5123 : 5126,
          type: indices ? 'SCALAR' : 'VEC3',
          count: parts[k].length / (indices ? 2 : 12),
        };
        if (i === 0) {
          const y = j === 0 ? 1 : 0.5;
          acc.min = [-1, -y, -1];
          acc.max = [1, y, 1];
        }
        return doc.accessors.push(acc) - 1;
      });
      return (
        doc.meshes.push({
          name,
          primitives: [{attributes: {POSITION: pos, NORMAL: nor}, indices: idx, material}],
        }) - 1
      );
    });
    appendRouteNodes(doc, routes, meshIds, width, T);
  };
}
function appendRouteNodes(doc, routes, meshIds, width, T) {
  for (const route of routes) {
    const children = [],
      r = route.radius_m;
    let prev;
    for (const p of route.points) {
      const q = new T.Vector3(p.x_m - width / 2, p.y_m, p.z_m - width / 2);
      children.push(
        doc.nodes.push({mesh: meshIds[0], translation: q.toArray(), scale: [r, r, r]}) - 1,
      );
      if (prev && prev.distanceTo(q) > 0.0001) {
        const dir = q.clone().sub(prev),
          length = dir.length();
        const rot = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
        children.push(
          doc.nodes.push({
            mesh: meshIds[1],
            translation: q.clone().lerp(prev, 0.5).toArray(),
            rotation: rot.toArray(),
            scale: [r, length, r],
          }) - 1,
        );
      }
      prev = q;
    }
    doc.scenes[0].nodes.push(doc.nodes.push({name: route.name, children}) - 1);
  }
}

function undergroundMaterial(doc) {
  const material =
    doc.materials.push({
      name: 'underground',
      doubleSided: true,
      pbrMetallicRoughness: {
        baseColorFactor: [0.8, 0.44, 0.12, 1],
        metallicFactor: 0,
        roughnessFactor: 0.8,
      },
    }) - 1;
  return material;
}
