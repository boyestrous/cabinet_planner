// 3D view of the cabinet run (three.js, loaded on demand from vendor/three).
(function (root) {
  const CAB = (root.CAB = root.CAB || {});
  let loading = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load ' + src));
      document.head.append(s);
    });
  }

  CAB.loadThree = function () {
    if (root.THREE && root.THREE.OrbitControls) return Promise.resolve();
    if (!loading) loading = loadScript('vendor/three/three.min.js').then(() => loadScript('vendor/three/OrbitControls.js'));
    return loading;
  };

  // One viewer for the page; its canvas is moved into whichever container the UI renders,
  // so the camera position survives re-renders.
  let V = null;

  function create() {
    const THREE = root.THREE;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, root.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eae6df');
    const camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.screenSpacePanning = true;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8c8070, 0.55));
    const sun = new THREE.DirectionalLight(0xffffff, 0.65);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0xffffff, 0.2);
    fill.position.set(-1, 0.5, 1);
    scene.add(fill);

    const group = new THREE.Group();
    scene.add(group);
    const unit = new THREE.BoxGeometry(1, 1, 1);
    unit.translate(0.5, 0.5, 0.5);
    const unitEdges = new THREE.EdgesGeometry(unit);

    V = { THREE, renderer, scene, camera, controls, sun, group, unit, unitEdges, fitKey: null, meshes: [], selBox: null, onSelect: null, layout: null };
    controls.addEventListener('change', draw);

    // click (not drag) selects a cabinet
    let down = null;
    renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    renderer.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(V.meshes, false).find((h) => h.object.userData.cabId);
      if (V.onSelect) V.onSelect(hit ? hit.object.userData.cabId : null);
    });

    new ResizeObserver(() => resize()).observe(renderer.domElement);
  }

  function resize() {
    const el = V.renderer.domElement.parentElement;
    if (!el) return;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    V.renderer.setSize(w, h, false);
    V.camera.aspect = w / h;
    V.camera.updateProjectionMatrix();
    draw();
  }

  function draw() {
    if (V) V.renderer.render(V.scene, V.camera);
  }

  function materials(opts) {
    const T = V.THREE;
    const std = (color, extra) => new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.75, metalness: 0 }, extra || {}));
    return {
      carcass: std('#ead6b2'),
      shelf: std('#e5cfa6'),
      back: std('#d8c29a'),
      kick: std('#4b443d'),
      frame: std(opts.finish),
      front: std(opts.finish),
      pull: std('#2f2f2f', { metalness: 0.6, roughness: 0.35 }),
      counter: std(opts.counterColor, { roughness: 0.45 }),
      floor: std('#b9ae9f', { roughness: 0.95 }),
      wall: std('#e9e4dc', { roughness: 1 }),
    };
  }

  function clear() {
    for (const c of [...V.group.children]) {
      V.group.remove(c);
      if (c.material && c.material.dispose && !c.userData.sharedMat) c.material.dispose();
      if (c.geometry && c.geometry !== V.unit && c.geometry !== V.unitEdges) c.geometry.dispose();
    }
    if (V.mats) Object.values(V.mats).forEach((m) => m.dispose());
    V.meshes = [];
  }

  function fit(bounds, view) {
    const T = V.THREE;
    const cx = (bounds.x0 + bounds.x1) / 2, cy = bounds.y1 / 2, cz = bounds.z1 / 2;
    const span = Math.max(bounds.x1 - bounds.x0, bounds.y1, 40);
    const dist = (span / 2 / Math.tan((V.camera.fov * Math.PI) / 360)) * (V.camera.aspect < 1.3 ? 1.6 : 1.25);
    V.controls.target.set(cx, cy, cz);
    if (view === 'front') V.camera.position.set(cx, cy + span * 0.05, cz + dist);
    else V.camera.position.copy(new T.Vector3(cx + dist * 0.45, cy + dist * 0.35, cz + dist * 0.85));
    V.camera.near = Math.max(0.5, dist / 200);
    V.camera.far = dist * 20;
    V.camera.updateProjectionMatrix();
    V.controls.update();
  }

  // container: element to fill. layout: CAB.layoutScene result. opts: { finish, counterColor, selectedId, onSelect }
  CAB.mount3d = function (container, layout, opts) {
    if (!V) create();
    const T = V.THREE;
    container.append(V.renderer.domElement);
    V.onSelect = opts.onSelect;
    V.layout = layout;
    clear();
    const mats = (V.mats = materials(opts));
    const edgeMat = new T.LineBasicMaterial({ color: 0x5b4a36, transparent: true, opacity: 0.35 });

    const b = layout.bounds;
    const margin = Math.max(144, (b.x1 - b.x0) * 1.5);
    const floor = new T.Mesh(new T.PlaneGeometry(b.x1 - b.x0 + margin * 2, b.z1 + margin * 2), mats.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((b.x0 + b.x1) / 2, 0, (b.z1 + margin * 2) / 2 - margin * 0.1);
    floor.receiveShadow = true;
    V.group.add(floor);
    const wall = new T.Mesh(new T.PlaneGeometry(b.x1 - b.x0 + margin * 2, Math.max(96, b.y1 + 12)), mats.wall);
    wall.position.set((b.x0 + b.x1) / 2, Math.max(96, b.y1 + 12) / 2, -0.05);
    wall.receiveShadow = true;
    V.group.add(wall);

    for (const box of layout.boxes) {
      const m = new T.Mesh(V.unit, mats[box.mat] || mats.carcass);
      m.position.set(box.x0, box.y0, box.z0);
      m.scale.set(box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0);
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData = { cabId: box.cabId, sharedMat: true };
      V.group.add(m);
      V.meshes.push(m);
      if (box.mat !== 'pull' && box.mat !== 'counter') {
        const e = new T.LineSegments(V.unitEdges, edgeMat);
        e.position.copy(m.position);
        e.scale.copy(m.scale);
        e.userData = { sharedMat: true };
        V.group.add(e);
      }
    }
    V.mats.edge = edgeMat;

    // highlight the selected cabinet(s)
    for (const c of layout.cabinets) {
      if (c.id !== opts.selectedId) continue;
      const box = new T.Box3(new T.Vector3(c.x - 0.25, c.y - 0.25, -0.25), new T.Vector3(c.x + c.w + 0.25, c.y + c.h + 0.25, c.d + 0.25));
      const helper = new T.Box3Helper(box, new T.Color('#c4701f'));
      V.group.add(helper);
    }

    // light & shadow camera sized to the run
    const cx = (b.x0 + b.x1) / 2;
    const span = Math.max(b.x1 - b.x0, b.y1, 60);
    V.sun.position.set(cx + span * 0.4, span * 1.2, span * 0.9);
    V.sun.target.position.set(cx, 0, b.z1 / 2);
    const sc = V.sun.shadow.camera;
    sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span;
    sc.near = 1; sc.far = span * 4;
    sc.updateProjectionMatrix();

    resize();
    const key = [Math.round(b.x1), Math.round(b.y1), Math.round(b.z1)].join(',');
    if (V.fitKey !== key) { fit(b); V.fitKey = key; }
    draw();
  };

  CAB.view3dReset = function (view) {
    if (!V || !V.layout) return;
    fit(V.layout.bounds, view);
    draw();
  };

  CAB.view3dSnapshot = function () {
    if (!V) return null;
    draw();
    return V.renderer.domElement.toDataURL('image/png');
  };
})(typeof window !== 'undefined' ? window : globalThis);
