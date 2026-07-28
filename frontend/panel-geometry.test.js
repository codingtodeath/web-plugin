const assert = require("node:assert/strict");
const {
  isIndependent,
  geometryForTab,
  toggleIndependence,
  updateGeometry,
  removeTab,
} = require("./panel-geometry.js");

const shared = {
  position: { left: 10, top: 20 },
  size: { width: 760, height: 680 },
  independentGeometryTabIds: [],
  tabGeometries: {},
};

function testIndependentTabStartsFromSharedGeometry() {
  const state = toggleIndependence(shared, 11);
  assert.equal(isIndependent(state, 11), true);
  assert.deepEqual(geometryForTab(state, 11), {
    position: shared.position,
    size: shared.size,
  });
}

function testIndependentUpdatesDoNotChangeSharedGeometry() {
  let state = toggleIndependence(shared, 11);
  state = updateGeometry(state, 11, { position: { left: 300, top: 40 } });
  assert.deepEqual(state.position, shared.position);
  assert.deepEqual(geometryForTab(state, 11).position, { left: 300, top: 40 });
  assert.deepEqual(geometryForTab(state, 12).position, shared.position);
}

function testSharedUpdatesDoNotOverwriteIndependentTab() {
  let state = toggleIndependence(shared, 11);
  state = updateGeometry(state, 11, { size: { width: 600, height: 500 } });
  state = updateGeometry(state, 12, { size: { width: 900, height: 700 } });
  assert.deepEqual(geometryForTab(state, 11).size, { width: 600, height: 500 });
  assert.deepEqual(geometryForTab(state, 12).size, { width: 900, height: 700 });
}

function testDisablingReturnsToSharedGeometry() {
  let state = toggleIndependence(shared, 11);
  state = updateGeometry(state, 11, { position: { left: 400, top: 100 } });
  state = toggleIndependence(state, 11);
  assert.equal(isIndependent(state, 11), false);
  assert.deepEqual(geometryForTab(state, 11), {
    position: shared.position,
    size: shared.size,
  });
}

function testClosingTabCleansIndependentState() {
  const state = removeTab(toggleIndependence(shared, 11), 11);
  assert.equal(isIndependent(state, 11), false);
  assert.equal(Object.hasOwn(state.tabGeometries, "11"), false);
}

testIndependentTabStartsFromSharedGeometry();
testIndependentUpdatesDoNotChangeSharedGeometry();
testSharedUpdatesDoNotOverwriteIndependentTab();
testDisablingReturnsToSharedGeometry();
testClosingTabCleansIndependentState();
console.log("panel geometry tests passed");
