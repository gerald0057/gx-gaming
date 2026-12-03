import {
  Box3,
  Color,
  MeshBasicMaterial,
  Fog,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  NeutralToneMapping,
  PerspectiveCamera,
  Quaternion,
  Matrix4,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { devices } from './devices.js';
import { orbitLayout, posterPose } from './layout.js';
import { createLampPreview, detailBreathPeriod } from './lighting.js';

function disposeMesh(mesh) {
  mesh.geometry.dispose();
  for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
    material.dispose();
}

function makeFootprint(flat, size) {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      shape: { value: flat ? 7 : 2.3 },
      light: { value: 0 },
      opacity: { value: 1 },
      tint: { value: new Color().setRGB(0.1, 0.75, 0.55) },
    },
    vertexShader: `varying vec2 uvPos;
      void main() { uvPos=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 uvPos; uniform float shape,light,opacity; uniform vec3 tint;
      void main() {
        float radius=pow(pow(abs(uvPos.x),shape)+pow(abs(uvPos.y),shape),1./shape);
        float shadow=.30*(1.-smoothstep(.38,1.,radius));
        float spill=light*.065*exp(-13.*abs(radius-.66));
        float alpha=shadow+spill;
        gl_FragColor=vec4(tint*spill/max(.001,alpha),alpha*opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(size.x * 1.45, size.z * 1.45), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -size.y / 2 - 0.009;
  return mesh;
}

// A showroom model has one rigid pose. Merge the numerous separate keys by
// material for this scene only; keep their authored transforms and normals.
function displayModel(source, index) {
  source.updateMatrixWorld(true);
  const parts = new Map();
  const originals = new Set();
  source.traverse((object) => {
    if (!object.isMesh) return;
    const material = object.material;
    const key =
      material.uuid +
      ':' +
      Object.keys(object.geometry.attributes).sort().join(',') +
      ':' +
      !!object.geometry.index;
    const batch = parts.get(key) ?? { material, geometries: [] };
    batch.geometries.push(object.geometry.clone().applyMatrix4(object.matrixWorld));
    parts.set(key, batch);
    originals.add(object.geometry);
  });
  const shell = new Group();
  const lamps = [];
  const materials = new Map();
  for (const { material, geometries } of parts.values()) {
    const geometry = mergeGeometries(geometries);
    geometries.forEach((item) => item.dispose());
    if (!geometry) throw new Error('Invalid GX product mesh');
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, material);
    mesh.userData.productIndex = index;
    shell.add(mesh);
    if (materials.has(material)) continue;
    materials.set(material, material.opacity);
    // Coverage fading keeps layered shells and keycaps depth-tested as they leave.
    material.alphaHash = true;
    if (material.emissive && material.emissive.getHex() !== 0) {
      const color = material.emissive.clone();
      lamps.push({
        material,
        peak: material.emissiveIntensity,
        color,
        strength: Math.max(color.r, color.g, color.b),
      });
    }
  }
  originals.forEach((item) => item.dispose());
  const bounds = new Box3().setFromObject(shell, true);
  const size = bounds.getSize(new Vector3());
  const unit = 1 / Math.max(size.x, size.y, size.z);
  const center = bounds.getCenter(new Vector3());
  const pose = new Group();
  shell.scale.setScalar(unit);
  shell.position.copy(center).multiplyScalar(-unit);
  size.multiplyScalar(unit);
  const shadow = makeFootprint(index === 1, size);
  pose.add(shell, shadow);
  // The convex hull gives the projected silhouette extents for every camera
  // angle without reprojecting every key, grille perforation, and scroll notch.
  const candidates = [];
  for (const mesh of shell.children) {
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      candidates.push(
        new Vector3().fromBufferAttribute(positions, i).sub(center).multiplyScalar(unit),
      );
    }
  }
  const hull = new ConvexHull().setFromPoints(candidates);
  const boundary = new Set();
  for (const face of hull.faces) {
    let edge = face.edge;
    do {
      boundary.add(edge.head().point);
      edge = edge.next;
    } while (edge !== face.edge);
  }
  return {
    pose,
    shadow,
    meshes: shell.children,
    materials,
    points: [...boundary],
    lamps,
    sampleLamp: createLampPreview(),
  };
}

export async function createOrbitScene(canvas, publicRoot, signal) {
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  if (!context) return null;
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.05, 35);
  const forward = new Vector3(),
    right = new Vector3(),
    up = new Vector3();
  // Transparent background lets the page supply the same surface edge-to-edge.
  scene.fog = new Fog(0x0b1113, 4.8, 13);
  scene.add(new HemisphereLight(0xb9c8d0, 0x20272c, 0.18));

  function environment() {
    // Broad luminous cards in a dark studio give rubber, satin plastic, and
    // metallic trim distinct reflections without point-sized specular spots.
    const studio = new Scene();
    studio.background = new Color().setRGB(0.045, 0.05, 0.055);
    function softbox(x, y, z, width, height, level) {
      const material = new MeshBasicMaterial({
        color: new Color().setRGB(level, level * 1.015, level * 1.035),
      });
      const card = new Mesh(new PlaneGeometry(width, height), material);
      card.position.set(x, y, z);
      card.lookAt(0, 0, 0);
      studio.add(card);
    }
    softbox(-3.3, 3.8, 3.1, 6.8, 3.7, 3.4);
    softbox(2.4, 3.1, -3.5, 5.6, 1.1, 4.0);
    softbox(3.8, 0.7, 2.4, 2.0, 4.3, 0.82);
    const pmrem = new PMREMGenerator(renderer);
    try {
      return pmrem.fromScene(studio, 0.025, 0.1, 100, { size: 64 });
    } finally {
      studio.traverse((o) => {
        if (o.isMesh) disposeMesh(o);
      });
      pmrem.dispose();
    }
  }
  let reflections;
  let models = [];
  try {
    reflections = environment();
    scene.environment = reflections.texture;
    scene.environmentIntensity = 1.4;
    const loader = new GLTFLoader();
    const results = await Promise.allSettled(
      devices.map(async ({ id }, index) => {
        const path = new URL('models/' + id + '/' + id + '.glb', publicRoot);
        const response = await fetch(path, { signal });
        if (!response.ok) throw new Error('Could not load ' + id + ': ' + response.status);
        const gltf = await loader.parseAsync(await response.arrayBuffer(), '');
        const model = displayModel(gltf.scene, index);
        return model;
      }),
    );
    const failure = results.find((item) => item.status === 'rejected');
    models = results.flatMap((item) => (item.status === 'fulfilled' ? [item.value] : []));
    if (failure) throw failure.reason;
  } catch (error) {
    for (const { pose } of models)
      pose.traverse((o) => {
        if (o.isMesh) disposeMesh(o);
      });
    reflections?.dispose();
    renderer.dispose();
    throw error;
  }
  for (const { pose } of models) scene.add(pose);

  const azimuth = [
    Math.atan2(-0.96, -1.12),
    Math.atan2(-0.23, 0.9),
    MathUtils.degToRad(-48),
    Math.atan2(-0.65, 1),
  ];
  const elevationWide = [33.5, 42.6, 13, 15.0];
  const elevationNarrow = [23.0, 29.0, 10.7, 10.7];
  const toCamera = new Quaternion(),
    reference = new Quaternion(),
    roll = new Quaternion();
  const mat = new Matrix4(),
    origin = new Vector3(),
    Y = new Vector3(0, 1, 0),
    Z = new Vector3(0, 0, 1);
  const localEye = new Vector3(),
    point = new Vector3();
  let width = 1,
    height = 1,
    layout = orbitLayout(1, 1),
    phase = 0,
    interaction = { hovered: -1, hover: 0, detailIndex: -1, detail: 0 };
  const raycaster = new Raycaster();
  const cursor = new Vector2();
  const pickable = [];
  const lightColor = new Color(),
    studioColor = new Color();
  const spillColor = new Color().setRGB(0.1, 0.75, 0.55);
  let raf = 0,
    lastDraw = -Infinity,
    pulsing = false,
    disposed = false,
    onScreen = true,
    lost = false;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pixelBudget =
    window.matchMedia('(pointer: coarse)').matches || navigator.hardwareConcurrency <= 4 ? 1 : 1.45;

  function fitProduct(model, index) {
    const pose = posterPose(width, height, index, phase, layout, interaction);
    model.pose.visible = pose.opacity > 0.001;
    model.opacity = pose.opacity;
    if (!model.pose.visible) return;
    for (const [material, original] of model.materials) material.opacity = original * pose.opacity;
    model.shadow.material.uniforms.opacity.value = pose.opacity;
    const pixels = height / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)));
    const worldPerPixel = pose.depth / pixels;
    const offsetX = (pose.x - width / 2) * worldPerPixel;
    const offsetY = (height / 2 - pose.y) * worldPerPixel;
    const group = model.pose;
    group.position
      .copy(camera.position)
      .addScaledVector(forward, pose.depth)
      .addScaledVector(right, offsetX)
      .addScaledVector(up, offsetY);
    toCamera.setFromRotationMatrix(mat.lookAt(camera.position, group.position, Y));
    const yaw = azimuth[index] - MathUtils.degToRad(pose.yaw);
    const tilt = MathUtils.degToRad(
      MathUtils.lerp(elevationNarrow[index], elevationWide[index], layout.wide),
    );
    localEye.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
    reference.setFromRotationMatrix(mat.lookAt(localEye, origin, Y)).invert();
    roll.setFromAxisAngle(Z, -MathUtils.degToRad(pose.roll));
    group.quaternion.copy(toCamera).multiply(roll).multiply(reference);

    // In perspective the bounding-box center is rarely the center of the visible
    // product. Solve both silhouette width and screen center from its hull.
    let scale = pose.width * worldPerPixel,
      dx = 0,
      dy = 0;
    for (let step = 0; step < 4; step++) {
      let left = Infinity,
        rgt = -Infinity,
        bot = Infinity,
        top = -Infinity;
      for (const vertex of model.points) {
        point.copy(vertex).applyQuaternion(group.quaternion);
        const focal = pixels / (pose.depth + scale * point.dot(forward));
        const x = (offsetX + dx + scale * point.dot(right)) * focal;
        const y = (offsetY + dy + scale * point.dot(up)) * focal;
        left = Math.min(left, x);
        rgt = Math.max(rgt, x);
        bot = Math.min(bot, y);
        top = Math.max(top, y);
      }
      model.screenBox = [width / 2 + left, height / 2 - top, width / 2 + rgt, height / 2 - bot];
      const errorX = pose.x - width / 2 - (left + rgt) / 2;
      const errorY = height / 2 - pose.y - (top + bot) / 2;
      if (Math.abs(rgt - left - pose.width) < 0.18 && Math.abs(errorX) + Math.abs(errorY) < 0.3)
        break;
      scale *= pose.width / (rgt - left);
      dx += errorX * worldPerPixel;
      dy += errorY * worldPerPixel;
    }
    group.scale.setScalar(scale);
    group.position.addScaledVector(right, dx).addScaledVector(up, dy);
    group.updateMatrixWorld(true);
    model.near = pose.near;
  }

  function sizeStage() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    layout = orbitLayout(width, height);
    const elevation = MathUtils.degToRad(layout.elevation);
    camera.position.set(0, 5.5 * Math.sin(elevation), 5.5 * Math.cos(elevation));
    camera.lookAt(origin);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    camera.getWorldDirection(forward);
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    renderer.setPixelRatio(Math.min(pixelBudget, window.devicePixelRatio || 1));
    renderer.setSize(width, height, false);
    models.forEach(fitProduct);
    lastDraw = -Infinity;
    wake();
  }

  function draw(now) {
    const front = MathUtils.euclideanModulo(Math.round(phase), models.length);
    const hovered = interaction.hoverTarget ?? (interaction.hover > 0 ? interaction.hovered : -1);
    pulsing = false;
    for (let i = 0; i < models.length; i++) {
      const { near, lamps, shadow } = models[i];
      const detail = interaction.detailIndex === i ? interaction.detail : 0;
      const gallery = interaction.galleryLights?.[i];
      const light = detail > 0 ? (interaction.light ?? gallery) : null;
      const { level, animated } = models[i].sampleLamp(now, {
        hovered: i === front && i === hovered && !interaction.detail,
        detail,
        gallery,
        light,
        reduced: motion.matches,
        triggeredAt: interaction.triggeredAt,
      });
      if (!models[i].pose.visible || !lamps.length) continue;
      pulsing ||= animated;
      if (light?.color) {
        studioColor.set(light.color);
        if (light.mode === 'spectrum' && !motion.matches)
          studioColor.setHSL((now / detailBreathPeriod(light)) % 1, 0.85, 0.5);
      }
      for (const lamp of lamps) {
        lamp.material.emissive.copy(lamp.color);
        if (gallery?.color) lamp.material.emissive.set(gallery.color).multiplyScalar(lamp.strength);
        if (light?.color)
          lamp.material.emissive.lerp(
            lightColor.copy(studioColor).multiplyScalar(lamp.strength),
            detail,
          );
        lamp.material.emissiveIntensity = lamp.peak * 0.9 * level * (1.32 + 0.56 * near);
      }
      const uniforms = shadow.material.uniforms;
      uniforms.tint.value.copy(spillColor);
      if (gallery?.color) uniforms.tint.value.set(gallery.color);
      if (light?.color) uniforms.tint.value.lerp(studioColor, detail);
      const spill = light ?? gallery;
      uniforms.light.value =
        (spill?.mode === 'off' ? 0 : (spill?.brightness ?? 1)) * 0.9 * (0.45 + 0.55 * near);
    }
    renderer.render(scene, camera);
    lastDraw = now;
  }

  function frame(now) {
    raf = 0;
    if (disposed || lost || document.hidden || !onScreen) return;
    if (!pulsing || now - lastDraw >= 14) draw(now);
    if (pulsing) raf = requestAnimationFrame(frame);
  }

  function wake() {
    if (!raf && !disposed && !lost && !document.hidden && onScreen) {
      raf = requestAnimationFrame(frame);
    }
  }

  function copyLight(light) {
    return (
      light && {
        mode: light.mode,
        brightness: MathUtils.clamp(light.brightness ?? 1, 0, 1),
        color: light.color,
        periodMs: detailBreathPeriod(light),
      }
    );
  }
  function sameLight(a, b) {
    return (
      a?.mode === b?.mode &&
      a?.brightness === b?.brightness &&
      a?.color === b?.color &&
      a?.periodMs === b?.periodMs
    );
  }

  function setView(value, options = {}) {
    if (disposed || !Number.isFinite(value)) return;
    const previous = interaction;
    const next = {
      hovered: options.hovered ?? -1,
      hoverTarget: options.hoverTarget,
      triggeredAt: options.triggeredAt ?? null,
      hover: options.hover || 0,
      detailIndex: options.detailIndex ?? -1,
      detail: options.detail || 0,
      light: copyLight(options.light),
      galleryLights: options.galleryLights?.map(copyLight),
    };
    const orbitChanged = phase !== value;
    const detailChanged =
      previous.detail !== next.detail || previous.detailIndex !== next.detailIndex;
    const hoverChanged = previous.hovered !== next.hovered || previous.hover !== next.hover;
    if (
      !orbitChanged &&
      !detailChanged &&
      !hoverChanged &&
      previous.hoverTarget === next.hoverTarget &&
      previous.triggeredAt === next.triggeredAt &&
      sameLight(previous.light, next.light) &&
      models.every((_, i) => sameLight(previous.galleryLights?.[i], next.galleryLights?.[i]))
    )
      return;
    phase = value;
    interaction = next;
    for (let i = 0; i < models.length; i++)
      if (
        orbitChanged ||
        detailChanged ||
        (hoverChanged && (i === previous.hovered || i === next.hovered))
      )
        fitProduct(models[i], i);
    if (!document.hidden && onScreen && !lost) {
      draw(performance.now());
      if (pulsing) wake();
    }
  }

  function pick(clientX, clientY) {
    if (disposed) return -1;
    const rect = canvas.getBoundingClientRect();
    if (
      !rect.width ||
      !rect.height ||
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    )
      return -1;
    const x = (clientX - rect.left) / rect.width;
    const y = (clientY - rect.top) / rect.height;
    cursor.set(2 * x - 1, 1 - 2 * y);
    raycaster.setFromCamera(cursor, camera);
    pickable.length = 0;
    for (const model of models) {
      if (!model.pose.visible || model.opacity < 0.35) continue;
      const [left, top, rightEdge, bottom] = model.screenBox;
      if (
        x * width >= left - 1 &&
        x * width <= rightEdge + 1 &&
        y * height >= top - 1 &&
        y * height <= bottom + 1
      )
        pickable.push(...model.meshes);
    }
    // Raycaster sorts intersections by actual distance, including overlapping slots.
    return raycaster.intersectObjects(pickable, false)[0]?.object.userData.productIndex ?? -1;
  }

  function activity() {
    if (document.hidden || !onScreen || lost) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else {
      lastDraw = -Infinity;
      wake();
    }
  }
  function motionChange() {
    activity();
  }
  function contextLost(event) {
    event.preventDefault();
    lost = true;
    activity();
  }
  function contextRestored() {
    reflections.dispose();
    reflections = environment();
    scene.environment = reflections.texture;
    lost = false;
    activity();
  }
  const observer = new ResizeObserver(sizeStage);
  observer.observe(canvas);
  const observerVisible = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    activity();
  });
  observerVisible.observe(canvas);
  document.addEventListener('visibilitychange', activity);
  motion.addEventListener('change', motionChange);
  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.addEventListener('webglcontextrestored', contextRestored);

  sizeStage();
  draw(performance.now());
  return {
    setView,
    pick,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      observerVisible.disconnect();
      document.removeEventListener('visibilitychange', activity);
      motion.removeEventListener('change', motionChange);
      canvas.removeEventListener('webglcontextlost', contextLost);
      canvas.removeEventListener('webglcontextrestored', contextRestored);
      for (const { pose } of models)
        pose.traverse((o) => {
          if (o.isMesh) disposeMesh(o);
        });
      reflections.dispose();
      renderer.dispose();
    },
  };
}
