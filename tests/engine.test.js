// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
for (const f of ['units', 'defaults', 'engine', 'optimizer', 'scene']) require(path.join(__dirname, '..', 'js', f + '.js'));
const CAB = globalThis.CAB;

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: expected ${b}, got ${a}`);
const find = (r, name) => r.parts.find((p) => p.name === name);

function simpleProject() {
  const p = CAB.newProject(false);
  // round-number thicknesses so the expected values are easy to check by hand
  const m = Object.fromEntries(p.materials.map((x) => [x.id, x]));
  m.ply34.thickness = 0.75;
  m.ply14.thickness = 0.25;
  m.bb12.thickness = 0.5;
  p.settings.doorStyle = 'slab';
  return p;
}

test('unit parsing', () => {
  const P = CAB.units.parse;
  close(P('34 1/2', 'in'), 34.5, 'mixed');
  close(P('34-1/2"', 'in'), 34.5, 'dash');
  close(P('23/32', 'in'), 0.71875, 'fraction');
  close(P('.5', 'in'), 0.5, 'decimal');
  close(P('25.4mm', 'in'), 1, 'mm suffix');
  close(P('254', 'mm'), 10, 'mm units');
  close(P('12in', 'mm'), 12, 'inch suffix in mm mode');
  assert.ok(Number.isNaN(P('abc', 'in')));
  assert.equal(CAB.units.format(23.71875, 'in', 32), '23 23/32');
  assert.equal(CAB.units.format(0.5, 'in', 16), '1/2');
  assert.equal(CAB.units.format(1, 'mm', 32), '25.4');
});

test('face frame base cabinet', () => {
  const p = simpleProject();
  const c = CAB.makeCabinet('base', 'faceframe'); // 24 x 34.5 x 24, drawer 5" over 2 doors
  const r = CAB.computeCabinet(c, p);
  assert.deepEqual(r.warnings, []);

  const side = find(r, 'Side');
  assert.equal(side.qty, 2);
  close(side.L, 34.5, 'side height');
  close(side.W, 23.25, 'side depth (24 - 3/4 face frame)');

  const bottom = find(r, 'Bottom');
  close(bottom.L, 22.5, 'bottom width');
  close(bottom.W, 23, 'bottom depth (less back)');

  const back = find(r, 'Back');
  // bottom underside = toe 4 + rail 1.5 - 0.75 = 4.75
  close(back.L, 34.5 - 4.75, 'back height');
  close(back.W, 24 - 2 * (0.75 - 0.375), 'back width into rabbets');

  close(find(r, 'Toe kick').W, 4.75, 'toe kick height');
  close(find(r, 'Top stretcher').qty, 2, 'stretchers');

  const shelf = find(r, 'Shelf');
  close(shelf.L, 22.5 - 1 / 16, 'shelf width');
  close(shelf.W, 22.75, 'shelf depth');

  const stile = find(r, 'Face frame stile');
  close(stile.L, 30.5, 'stile length');
  close(find(r, 'Face frame mid rail').L, 21, 'rail length');

  // openings: 30.5 - 1.5*3 = 26 total, drawer 5, doors 21
  close(r.sections[0].open.h, 5, 'drawer opening');
  close(r.sections[1].open.h, 21, 'door opening');
  const df = find(r, 'Drawer front');
  close(df.L, 22, 'drawer front width (21 + 2 x 1/2 overlay)');
  close(df.W, 6, 'drawer front height');
  const door = find(r, 'Door');
  assert.equal(r.parts.filter((x) => x.name === 'Door').length, 2);
  close(door.L, 22, 'door height');
  close(door.W, (22 - 0.125) / 2, 'door width');

  // drawer box: 21 - 1 slide clearance, 5 - 1 height, 23 - 1 rear -> 22" slide
  close(r.sections[0].box.w, 20, 'box width');
  close(r.sections[0].box.h, 4, 'box height');
  close(r.sections[0].box.d, 22, 'box depth');
  close(find(r, 'Drawer front/back').L, 19, 'box front length');
  close(find(r, 'Drawer bottom').L, 19.5, 'box bottom');
  assert.ok(find(r, 'Drawer side').notes.some((n) => n.includes('spacer')), 'spacer note');

  assert.equal(r.hardware.hinges, 4);
  assert.equal(r.hardware.pulls, 3);
  assert.equal(r.hardware.pins, 4);
  assert.equal(r.hardware.slides[22], 1);
});

test('frameless wall cabinet with applied back, no toe kick', () => {
  const p = simpleProject();
  const c = CAB.makeCabinet('wall', 'frameless'); // 30 x 30 x 12
  c.back.style = 'applied';
  const r = CAB.computeCabinet(c, p);
  assert.deepEqual(r.warnings, []);
  close(find(r, 'Side').L, 30, 'side height');
  close(find(r, 'Side').W, 11.75, 'side depth less applied back');
  close(find(r, 'Top').L, 28.5, 'top width');
  close(find(r, 'Back').W, 30, 'applied back covers full width');
  const door = find(r, 'Door');
  close(door.L, 30 - 0.125, 'door height');
  close(door.W, (30 - 0.25) / 2, 'door width');
  assert.ok(r.banding > 0, 'frameless carcass gets edge banding');
  assert.equal(r.parts.some((x) => x.role === 'faceFrame'), false);
});

test('platform base and dadoes', () => {
  const p = simpleProject();
  const c = CAB.makeCabinet('box', 'frameless');
  c.toeKick.style = 'platform';
  c.joinery.style = 'dado';
  const r = CAB.computeCabinet(c, p);
  close(find(r, 'Side').L, 30.5, 'side height above platform');
  close(find(r, 'Bottom').L, 22.5 + 0.5, 'bottom into dadoes');
  close(find(r, 'Base rail (front/back)').W, 4, 'platform height');
});

test('shaker doors', () => {
  const p = simpleProject();
  p.settings.doorStyle = 'shaker';
  const c = CAB.makeCabinet('wall', 'frameless');
  c.sections = [{ kind: 'door', height: null, count: 1 }];
  c.width = 18;
  const r = CAB.computeCabinet(c, p);
  const w = 18 - 0.125, h = 30 - 0.125;
  close(find(r, 'Door stile').L, h, 'stile');
  close(find(r, 'Door rail').L, w - 4.5 + 0.75, 'rail with tenons');
  close(find(r, 'Door panel').W, w - 4.5 + 2 * (0.375 - 1 / 16), 'panel width');
});

test('sheet packing respects bounds, kerf and no overlaps', () => {
  const pieces = [];
  for (let i = 0; i < 30; i++) pieces.push({ L: 10 + (i % 7) * 4, W: 6 + (i % 5) * 3, canRotate: false });
  pieces.push({ L: 120, W: 10, canRotate: false }); // too long
  const kerf = 0.125;
  const res = CAB.packSheets(pieces, { L: 96, W: 48 }, { kerf, trim: 0 });
  assert.equal(res.oversize.length, 1);
  let placed = 0;
  for (const s of res.sheets) {
    const ps = s.placements;
    placed += ps.length;
    for (const a of ps) {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.l <= 96 + 1e-6 && a.y + a.w <= 48 + 1e-6, 'within sheet');
      assert.equal(a.rot, false);
    }
    for (let i = 0; i < ps.length; i++)
      for (let k = i + 1; k < ps.length; k++) {
        const a = ps[i], b = ps[k];
        const sepX = a.x + a.l + kerf <= b.x + 1e-6 || b.x + b.l + kerf <= a.x + 1e-6;
        const sepY = a.y + a.w + kerf <= b.y + 1e-6 || b.y + b.w + kerf <= a.y + 1e-6;
        assert.ok(sepX || sepY, 'no overlap incl. kerf');
      }
  }
  assert.equal(placed, 30);
});

test('example project computes and plans', () => {
  const p = CAB.newProject(true);
  const R = CAB.computeProject(p);
  assert.deepEqual(R.warnings, []);
  const plan = CAB.planMaterials(p, R.parts);
  assert.ok(plan.sheets.length > 0 && plan.lumber.length > 0);
  assert.ok(plan.cost > 0);
  const merged = CAB.consolidate(R.parts, true);
  assert.ok(merged.length < R.parts.length);
});

test('3D layout lines cabinets up along the wall', () => {
  const p = CAB.newProject(true); // B1 36, B2 24, B3 18, W1 30, W2 15
  const R = CAB.computeProject(p);
  const L = CAB.layoutScene(p, R, { wallBottom: 54 });
  const at = (name) => L.cabinets.find((c) => c.name === name);
  close(at('B1').x, 0, 'B1 x'); close(at('B2').x, 36, 'B2 x'); close(at('B3').x, 60, 'B3 x');
  close(at('W1').x, 0, 'W1 starts above B1'); close(at('W2').x, 30, 'W2 x');
  close(at('W1').y, 54, 'wall height');
  close(L.bounds.x1, 78, 'run length');
  // one merged countertop across the three bases, 1.5" thick on top of 34.5" boxes
  const counters = L.boxes.filter((b) => b.mat === 'counter');
  assert.equal(counters.length, 1);
  close(counters[0].x1 - counters[0].x0, 78, 'countertop length');
  close(counters[0].y1, 36, 'counter height');
  // every box has positive size and sits on or above the floor, in front of the wall
  for (const b of L.boxes) assert.ok(b.x1 > b.x0 && b.y1 > b.y0 && b.z1 > b.z0 && b.y0 >= -1e-9 && b.z0 >= -1e-9);

  // a tall cabinet pushes both rows past it; qty makes copies
  const t = CAB.makeCabinet('tall', 'faceframe'); t.name = 'T1'; t.qty = 2;
  p.cabinets.push(t);
  const L2 = CAB.layoutScene(p, CAB.computeProject(p), { countertop: false });
  close(L2.cabinets.find((c) => c.name === 'T1 (1/2)').x, 78, 'tall after the longer row');
  close(L2.cabinets.find((c) => c.name === 'T1 (2/2)').x, 102, 'second copy');
  assert.equal(L2.boxes.some((b) => b.mat === 'counter'), false);
  // hiding fronts removes doors and pulls
  const L3 = CAB.layoutScene(p, CAB.computeProject(p), { showFronts: false });
  assert.equal(L3.boxes.some((b) => b.mat === 'front' || b.mat === 'pull'), false);
});
