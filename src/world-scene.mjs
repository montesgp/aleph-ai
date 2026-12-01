import * as THREE from 'three';

// Decorative only. Navigation remains in the HTML links, including without WebGL.
const blue = 0x47d8ff;
const violet = 0xb277fa;
const ember = 0xf5a75e;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// An original, deliberately non-photoreal holographic presence, not a listening indicator.
function createHumanoid() {
  const figure = new THREE.Group();
  const armor = new THREE.MeshPhysicalMaterial({ color: 0x183554, metalness: .82, roughness: .2, clearcoat: 1, clearcoatRoughness: .08 });
  const titanium = new THREE.MeshStandardMaterial({ color: 0x9bb8cc, metalness: .78, roughness: .25 });
  const light = new THREE.MeshBasicMaterial({ color: 0x55dfff, transparent: true, opacity: .9 });
  const silhouette = [[.53, -1.9], [.7, -1.55], [.75, -1.1], [1.04, -.38], [1.14, .15], [.86, .48], [.42, .66]];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(silhouette.map(([radius, y]) => new THREE.Vector2(radius, y)), 32), armor);
  figure.add(torso);
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(.67, 24, 16), armor);
    shoulder.scale.set(1, .62, .72);
    shoulder.position.set(side * 1.17, .32, 0);
    figure.add(shoulder);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(.29, 1.2, 8, 16), armor);
    arm.position.set(side * 1.4, -.72, .05);
    arm.rotation.z = side * .17;
    figure.add(arm);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(.035, 1.32, .045), light);
    seam.position.set(side * .48, -.52, .77);
    figure.add(seam);
  }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(.38, .47, .35, 16), titanium);
  neck.position.y = .75;
  figure.add(neck);
  const head = new THREE.Mesh(new THREE.CapsuleGeometry(.62, .4, 12, 28), armor);
  head.scale.z = .85;
  head.position.y = 1.62;
  figure.add(head);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(.42, 20, 16), titanium);
  jaw.scale.set(1, .52, .52);
  jaw.position.set(0, 1.15, .35);
  figure.add(jaw);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.15, 16, 12), light);
    eye.scale.set(1.3, .43, .35);
    eye.position.set(side * .27, 1.8, .53);
    figure.add(eye);
  }
  const brow = new THREE.Mesh(new THREE.BoxGeometry(1.04, .045, .09), titanium);
  brow.position.set(0, 1.96, .54);
  figure.add(brow);
  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(.22, 0), light);
  crest.scale.y = 1.5;
  crest.position.set(0, -.35, .91);
  figure.add(crest);
  const chestLight = new THREE.PointLight(blue, 27, 8);
  chestLight.position.set(0, -.3, 1.7);
  figure.add(chestLight);
  return figure;
}

function sceneOn(canvas, room = false) {
  if (!canvas || !window.WebGLRenderingContext) return;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch { return; }
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x07091a, room ? .016 : .023);
  const camera = new THREE.PerspectiveCamera(room ? 42 : 48, 1, .1, 110);
  camera.position.set(0, room ? 1.8 : 9, room ? 13 : 24);
  camera.lookAt(0, room ? .4 : -1, 0);
  scene.add(new THREE.AmbientLight(0x7974b2, 2));
  const light = new THREE.PointLight(blue, 100, 35);
  light.position.set(0, 5, 4);
  scene.add(light);
  const side = new THREE.PointLight(ember, 90, 30);
  side.position.set(-8, 1, 5);
  scene.add(side);

  const floor = new THREE.Mesh(new THREE.CylinderGeometry(room ? 7 : 10, room ? 7.4 : 11, .65, 72), new THREE.MeshStandardMaterial({ color: 0x101733, metalness: .7, roughness: .48, flatShading: true }));
  floor.position.y = room ? -3.4 : -3.5;
  scene.add(floor);
  const floorRing = new THREE.Mesh(new THREE.TorusGeometry(room ? 6.2 : 9.2, .022, 6, 128), new THREE.MeshBasicMaterial({ color: blue, transparent: true, opacity: .42 }));
  floorRing.rotation.x = Math.PI / 2;
  floorRing.position.y = room ? -3.01 : -3.12;
  scene.add(floorRing);

  const core = new THREE.Group();
  if (room) core.add(createHumanoid());
  else {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(2.45, 64, 48), new THREE.MeshPhysicalMaterial({ color: 0x144a83, emissive: 0x153783, emissiveIntensity: .52, metalness: .78, roughness: .16, clearcoat: 1, clearcoatRoughness: .08 }));
    core.add(shell);
    core.add(new THREE.Mesh(new THREE.IcosahedronGeometry(2.51, 1), new THREE.MeshBasicMaterial({ color: blue, wireframe: true, transparent: true, opacity: .16 })));
  }
  for (const [radius, angle, color] of [[3.5, .42, blue], [3.85, -.57, violet], [4.15, .95, ember]]) {
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(radius, .022, 6, 160), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: room ? .7 : .58, depthTest: room }));
    orbit.rotation.set(Math.PI / 2 + angle, angle, angle / 2);
    if (!room) orbit.renderOrder = 4; // HUD orbits remain complete across the core and stage.
    core.add(orbit);
  }
  core.position.y = room ? .55 : .45;
  scene.add(core);
  if (!room) {
    // Islands have real volume, height and parallax. Their labels remain accessible DOM links.
    for (const [x, z, hue, scale] of [[-8, 1, blue, 1], [-5, 5, ember, .75], [0, 7, blue, .55], [5, 5, violet, .8], [8, 1, violet, 1], [-2, -5, blue, .62]]) {
      const isle = new THREE.Mesh(new THREE.CylinderGeometry(scale * 1.5, scale * 2.3, scale * .8, 6), new THREE.MeshStandardMaterial({ color: 0x243251, metalness: .5, roughness: .5, flatShading: true }));
      isle.position.set(x, -2.1, z);
      scene.add(isle);
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(scale * .35), new THREE.MeshBasicMaterial({ color: hue }));
      beacon.position.set(x, -.95, z);
      scene.add(beacon);
      const ray = new THREE.Mesh(new THREE.CylinderGeometry(.015, .08, scale * 2.8, 6, 1, true), new THREE.MeshBasicMaterial({ color: hue, transparent: true, opacity: .23, side: THREE.DoubleSide }));
      ray.position.set(x, .55, z);
      scene.add(ray);
    }
    for (let i = -8; i <= 8; i += 2) {
      const ridge = new THREE.Mesh(new THREE.ConeGeometry(1.9 + Math.abs(i % 3), 5 + Math.abs(i % 4), 5), new THREE.MeshStandardMaterial({ color: 0x121b3e, flatShading: true }));
      ridge.position.set(i * 1.8, -3.8, -13 - (i % 3));
      scene.add(ridge);
    }
  }
  const positions = new Float32Array(180 * 3);
  for (let i = 0; i < 180; i++) {
    positions[i * 3] = Math.sin(i * 73.1) * (room ? 12 : 30);
    positions[i * 3 + 1] = Math.abs(Math.cos(i * 31.9)) * 13 - 2;
    positions[i * 3 + 2] = -Math.abs(Math.sin(i * 17.3)) * 30;
  }
  const stars = new THREE.BufferGeometry();
  stars.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xc6d9ff, size: .065, transparent: true, opacity: .8 })));

  let roomOffset = 0;
  let pointer = 0;
  const resize = () => {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
    roomOffset = room && width >= 760 ? (width < 1200 ? -2.4 : -1.3) : 0;
    if (room) pointer = roomOffset;
    camera.position.x = roomOffset;
    camera.lookAt(roomOffset, room ? .4 : -1, 0);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  resize();
  canvas.parentElement.classList.add('webgl-ready');
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  let visible = true;
  const intersection = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; });
  intersection.observe(canvas);
  let yaw = 0, pitch = 0;
  if (!room) {
    const world = canvas.parentElement;
    let drag;
    let suppressClick = false;
    world.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.pointerType !== 'mouse' || !event.target.closest('.core a')) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
    });
    world.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
      if (!drag.moved) { drag.moved = true; world.setPointerCapture(event.pointerId); }
      yaw += (event.clientX - drag.x) * .008;
      pitch = THREE.MathUtils.clamp(pitch + (event.clientY - drag.y) * .006, -.65, .65);
      drag.x = event.clientX; drag.y = event.clientY;
      core.rotation.set(pitch, yaw, 0);
      renderer.render(scene, camera);
    });
    const endDrag = event => {
      if (!drag || event.pointerId !== drag.id) return;
      if (drag.moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); }
      drag = undefined;
    };
    world.addEventListener('pointerup', endDrag);
    world.addEventListener('pointercancel', endDrag);
    world.addEventListener('click', event => {
      if (!suppressClick) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClick = false;
    }, true);
  }
  if (!room && !reduced.matches) canvas.parentElement.addEventListener('pointermove', event => {
    pointer = (event.clientX / innerWidth - .5) * .28;
  }, { passive: true });
  let frame;
  const animate = time => {
    if (!document.hidden && visible && !reduced.matches) {
      core.rotation.y = room ? Math.sin(time * .00016) * .08 : time * .00016 + yaw;
      core.position.y = (room ? .55 : .45) + Math.sin(time * .0007) * .16;
      camera.position.x += (pointer - camera.position.x) * .015;
      camera.lookAt(roomOffset, room ? .4 : -1, 0);
      renderer.render(scene, camera);
    }
    frame = requestAnimationFrame(animate);
  };
  if (!reduced.matches) frame = requestAnimationFrame(animate);
  reduced.addEventListener('change', () => {
    if (reduced.matches) { cancelAnimationFrame(frame); core.position.y = room ? .55 : .45; core.rotation.y = yaw; resize(); }
    else frame = requestAnimationFrame(animate);
  });
}

sceneOn(document.getElementById('world-canvas'));
sceneOn(document.getElementById('room-canvas'), true);
