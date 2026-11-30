import * as THREE from 'three';

// Decorative only. Navigation remains in the HTML links, including without WebGL.
const blue = 0x47d8ff;
const violet = 0xb277fa;
const ember = 0xf5a75e;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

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
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(room ? 2.1 : 2.45, 4), new THREE.MeshPhysicalMaterial({ color: 0x2284d0, emissive: 0x153783, emissiveIntensity: 1.1, metalness: .67, roughness: .19, clearcoat: 1, clearcoatRoughness: .12, flatShading: true }));
  core.add(shell);
  const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(room ? 2.16 : 2.51, 1), new THREE.MeshBasicMaterial({ color: blue, wireframe: true, transparent: true, opacity: .16 }));
  core.add(inner);
  for (const [radius, angle, color] of [[3.5, .42, blue], [3.85, -.57, violet], [4.15, .95, ember]]) {
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(radius, .018, 5, 120), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .7 }));
    orbit.rotation.set(Math.PI / 2 + angle, angle, angle / 2);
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

  const resize = () => {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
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
  let pointer = 0;
  if (!room && !reduced.matches) canvas.parentElement.addEventListener('pointermove', event => {
    pointer = (event.clientX / innerWidth - .5) * .28;
  }, { passive: true });
  let frame;
  const animate = time => {
    if (!document.hidden && visible && !reduced.matches) {
      core.rotation.y = time * .00016;
      core.position.y = (room ? .55 : .45) + Math.sin(time * .0007) * .16;
      camera.position.x += (pointer - camera.position.x) * .015;
      camera.lookAt(0, room ? .4 : -1, 0);
      renderer.render(scene, camera);
    }
    frame = requestAnimationFrame(animate);
  };
  if (!reduced.matches) frame = requestAnimationFrame(animate);
  reduced.addEventListener('change', () => {
    if (reduced.matches) { cancelAnimationFrame(frame); core.position.y = room ? .55 : .45; core.rotation.y = 0; resize(); }
    else frame = requestAnimationFrame(animate);
  });
}

sceneOn(document.getElementById('world-canvas'));
sceneOn(document.getElementById('room-canvas'), true);
