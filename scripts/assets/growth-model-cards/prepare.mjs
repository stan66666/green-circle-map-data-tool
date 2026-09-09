import fs from 'node:fs';
import path from 'node:path';
import { parseMDX, ModelRenderer } from 'war3-model';
import * as THREE from 'three';

const work = path.resolve(process.argv[2]);
const manifest = JSON.parse(fs.readFileSync(path.join(work, 'sources.json'), 'utf8'));
for (const record of manifest.records) {
  const bytes = fs.readFileSync(path.join(work, record.model.output));
  const model = parseMDX(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  let sequence = model.Sequences.findIndex(value => value.Name === 'Stand');
  if (sequence < 0) sequence = model.Sequences.findIndex(value => /^Stand(?!.*Alternate)/i.test(value.Name));
  if (sequence < 0) throw new Error(`No ordinary standing sequence: ${record.towerId}`);
  const pose = new ModelRenderer(model);
  pose.setSequence(sequence);
  pose.update(Math.min(600, (model.Sequences[sequence].Interval[1] - model.Sequences[sequence].Interval[0]) / 2));
  const data = pose.rendererData;
  const meshes = [];
  for (let index = 0; index < model.Geosets.length; index++) {
    const geoset = model.Geosets[index];
    const alpha = data.geosetAlpha[index];
    if (alpha < 0.01) continue;
    const positions = [], normals = [];
    for (let vertex = 0; vertex < geoset.Vertices.length / 3; vertex++) {
      const nodes = geoset.Groups[geoset.VertexGroup[vertex]];
      if (!nodes?.length) throw new Error(`Empty skin group: ${record.towerId}/${index}`);
      const matrix = new THREE.Matrix4();
      matrix.elements.fill(0);
      for (const node of nodes) for (let i = 0; i < 16; i++) matrix.elements[i] += data.nodes[node].matrix[i] / nodes.length;
      positions.push(...new THREE.Vector3().fromArray(geoset.Vertices, vertex * 3).applyMatrix4(matrix).toArray());
      normals.push(...new THREE.Vector3().fromArray(geoset.Normals, vertex * 3).transformDirection(matrix).toArray());
    }
    const layers = model.Materials[geoset.MaterialID].Layers.map((layer, layerIndex) => ({
      texture: data.materialLayerTextureID[geoset.MaterialID][layerIndex],
      filterMode: layer.FilterMode,
      shading: layer.Shading,
      alpha: alpha * (typeof layer.Alpha === 'number' ? layer.Alpha : (pose.interp.num(layer.Alpha) ?? 1)),
      textureAnimation: layer.TVertexAnimId,
    })).filter(layer => layer.alpha >= 0.01);
    if (layers.length) meshes.push({ index, positions, normals, uv: [...geoset.TVertices[0]], faces: [...geoset.Faces], layers });
  }
  if (!meshes.length) throw new Error(`Empty pose: ${record.towerId}`);
  const result = { towerId: record.towerId, textures: model.Textures, meshes, animation: { sequence: model.Sequences[sequence].Name, frame: pose.getFrame() }, emitters: model.ParticleEmitters2.length + model.ParticleEmitters.length + model.RibbonEmitters.length };
  fs.writeFileSync(path.join(work, `${record.towerId}.json`), JSON.stringify(result));
  console.log(`${record.towerId} ${record.towerName}: ${meshes.length} meshes, ${model.Textures.length} textures`);
}
