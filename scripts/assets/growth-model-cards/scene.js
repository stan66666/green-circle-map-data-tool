import * as THREE from 'three';

const { model, textures: images, unitUi } = window.ASSET;
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(640, 720);
renderer.setClearColor(0, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const subject = new THREE.Group();
subject.rotation.x = -Math.PI / 2;
scene.add(subject);
const loader = new THREE.TextureLoader();
const textures = await Promise.all(images.map(image => loader.loadAsync(image)));
textures.forEach((texture, index) => {
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = model.textures[index].Flags & 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.wrapT = model.textures[index].Flags & 2 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
});
const solidPoints = [];
const isUnsupportedOpaqueStar = layer => {
  const texturePath = model.textures[layer.texture]?.Image ?? '';
  return layer.filterMode === 0 && /(?:^|[\\/])yellow_star(?:_dim)?\.blp$/i.test(texturePath);
};
for (const mesh of model.meshes) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(mesh.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(mesh.uv, 2));
  geometry.setIndex(mesh.faces);
  if (mesh.layers.some(layer => layer.filterMode <= 1 && layer.alpha > .5 && !isUnsupportedOpaqueStar(layer))) {
    for (let i = 0; i < mesh.positions.length; i += 3) solidPoints.push(new THREE.Vector3(mesh.positions[i], mesh.positions[i + 2], -mesh.positions[i + 1]));
  }
  mesh.layers.forEach((layer, layerIndex) => {
    if (isUnsupportedOpaqueStar(layer)) return;
    const texturePath = model.textures[layer.texture]?.Image ?? '';
    const luminousOpaqueLayer = layer.filterMode === 0 && /(?:glow|star)/i.test(texturePath);
    const additive = layer.filterMode === 3 || layer.filterMode === 4 || luminousOpaqueLayer;
    const translucent = layer.filterMode >= 2 || layer.alpha < 1 || luminousOpaqueLayer;
    const parameters = {
      map: textures[layer.texture],
      color: new THREE.Color().setRGB(Number(unitUi.red ?? 255) / 255, Number(unitUi.green ?? 255) / 255, Number(unitUi.blue ?? 255) / 255),
      side: layer.shading & 16 ? THREE.DoubleSide : THREE.FrontSide,
      alphaTest: layer.filterMode === 1 ? .75 : 0,
      opacity: layer.alpha,
      transparent: translucent,
      depthWrite: !translucent && !(layer.shading & 128),
      depthTest: !(layer.shading & 64),
      polygonOffset: layerIndex > 0,
      polygonOffsetFactor: -layerIndex,
      polygonOffsetUnits: -layerIndex,
    };
    const material = additive || layer.shading & 1
      ? new THREE.MeshBasicMaterial(parameters)
      : new THREE.MeshStandardMaterial({ ...parameters, roughness: .82, metalness: .03 });
    if (additive) {
      // A PNG is later composited with source-over, so encode light as straight
      // RGB plus coverage rather than accumulating opaque black effect quads.
      material.blending = THREE.NormalBlending;
      material.toneMapped = false;
      material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          float lightCoverage = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          diffuseColor.a *= smoothstep(0.0, 1.0, lightCoverage);
        `);
      };
    } else if (layer.filterMode === 5 || layer.filterMode === 6) {
      material.blending = THREE.CustomBlending;
      material.blendSrc = layer.filterMode === 6 ? THREE.DstColorFactor : THREE.ZeroFactor;
      material.blendDst = THREE.SrcColorFactor;
      material.blendSrcAlpha = THREE.ZeroFactor;
      material.blendDstAlpha = THREE.OneFactor;
    }
    const object = new THREE.Mesh(geometry, material);
    object.renderOrder = mesh.index * 3 + layerIndex;
    subject.add(object);
  });
}
scene.add(new THREE.HemisphereLight(0xdfeeff, 0x676171, 1.9));
for (const [color, intensity, position] of [[0xffedda, 2.2, [160, 220, 200]], [0x9ad7e6, 2.1, [-140, 140, -150]], [0xe6d9f5, 1.1, [160, 75, -100]]]) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(...position);
  scene.add(light);
}
if (!solidPoints.length) throw new Error('No visible solid geometry to frame.');
const bounds = new THREE.Box3().setFromPoints(solidPoints);
const center = bounds.getCenter(new THREE.Vector3());
const camera = new THREE.OrthographicCamera(-100, 100, 112.5, -112.5, .1, 10000);
const angle = (window.ASSET.angle ?? -25) * Math.PI / 180;
const elevation = (window.ASSET.elevation ?? 12) * Math.PI / 180;
camera.position.copy(center).add(new THREE.Vector3(Math.cos(angle) * 1000, Math.sin(elevation) * 1000, Math.sin(angle) * 1000));
camera.lookAt(center);
camera.updateMatrixWorld();
const projected = new THREE.Box3().setFromPoints(solidPoints.map(point => point.clone().applyMatrix4(camera.matrixWorldInverse)));
const width = projected.max.x - projected.min.x, height = projected.max.y - projected.min.y;
const frameHeight = Math.max(height / .72, width / (.80 * 640 / 720));
const midpointX = (projected.min.x + projected.max.x) / 2;
const midpointY = (projected.min.y + projected.max.y) / 2;
function render(padding = 1) {
  const halfHeight = frameHeight * padding / 2, halfWidth = halfHeight * 640 / 720;
  camera.left = midpointX - halfWidth;
  camera.right = midpointX + halfWidth;
  camera.top = midpointY + halfHeight + frameHeight * padding * .06;
  camera.bottom = midpointY - halfHeight + frameHeight * padding * .06;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
}
render();
window.renderAsset = render;
window.assetReady = true;
