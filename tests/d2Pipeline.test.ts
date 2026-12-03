import test from 'node:test';
import assert from 'node:assert/strict';
import { d2Api } from '../src/api/d2Api';
import { d2Engine } from '../src/services/d2Engine';
import {
  classifyHandling,
  evaluateControllerSafetyGate,
  evaluateDecisionPolicy,
  extractFeatures,
  validateAndAssociateEvent,
} from '../src/services/d2Pipeline';
import { generateSyntheticWindow } from '../src/services/d2Simulator';

test('Component registration prevents duplicate IDs and duplicate BLE MACs', async () => {
  await d2Engine.resetDemoWorkspace();

  assert.throws(
    () =>
      d2Engine.registerComponent({
        componentCode: 'D2-AVN-001',
        name: 'Duplicate Code',
        serialNumber: 'SN-DUP',
        category: 'Test',
        bleSensorMac: 'C4:7C:8D:6A:11:99',
        notes: '',
      }),
    /Duplicate Component ID/
  );

  assert.throws(
    () =>
      d2Engine.registerComponent({
        componentCode: 'D2-NEW-099',
        name: 'Duplicate MAC',
        serialNumber: 'SN-DUP-MAC',
        category: 'Test',
        bleSensorMac: 'C4:7C:8D:6A:11:01',
        notes: '',
      }),
    /already assigned/
  );
});

test('Feature extraction and 3-class classifier separate NORMAL, IMPACT, and REPEATED_ROUGH_HANDLING', async () => {
  await d2Engine.resetDemoWorkspace();
  const state = d2Engine.getState();

  const normalEvt = generateSyntheticWindow(
    'NORMAL_CARRYING',
    'C4:7C:8D:6A:11:01',
    'comp-001',
    state.activeSessionId,
    3000,
    111
  );
  const valNorm = validateAndAssociateEvent(
    normalEvt,
    state.components,
    state.bleDevices,
    state.hardware,
    []
  );
  const featNorm = extractFeatures(normalEvt);
  const predNorm = classifyHandling(normalEvt, valNorm, featNorm);
  assert.equal(valNorm.isValid, true);
  assert.equal(predNorm.predictedClass, 'NORMAL_HANDLING');
  assert.ok(predNorm.score >= 0.9);

  const impactEvt = generateSyntheticWindow(
    'PADDED_IMPACT',
    'C4:7C:8D:6A:11:01',
    'comp-001',
    state.activeSessionId,
    4000,
    222
  );
  const valImp = validateAndAssociateEvent(
    impactEvt,
    state.components,
    state.bleDevices,
    state.hardware,
    []
  );
  const featImp = extractFeatures(impactEvt);
  const predImp = classifyHandling(impactEvt, valImp, featImp);
  assert.equal(predImp.predictedClass, 'IMPACT');
  assert.ok(predImp.score >= 0.8);

  const roughEvt = generateSyntheticWindow(
    'REPEATED_ROUGH_HANDLING',
    'C4:7C:8D:6A:11:01',
    'comp-001',
    state.activeSessionId,
    5000,
    333
  );
  const valRough = validateAndAssociateEvent(
    roughEvt,
    state.components,
    state.bleDevices,
    state.hardware,
    []
  );
  const featRough = extractFeatures(roughEvt);
  const predRough = classifyHandling(roughEvt, valRough, featRough);
  assert.equal(predRough.predictedClass, 'REPEATED_ROUGH_HANDLING');
  assert.ok(predRough.score >= 0.8);
});

test('Incomplete event history, clipped data, stale data, duplicate sequence, and unknown MAC never become NORMAL/ELIGIBLE', async () => {
  await d2Engine.resetDemoWorkspace();
  const state = d2Engine.getState();

  for (const scen of [
    'INCOMPLETE_EVENT_HISTORY',
    'CLIPPED_SENSOR_DATA',
    'UNKNOWN_COMPONENT_IDENTITY',
  ] as const) {
    const evt = generateSyntheticWindow(
      scen,
      'C4:7C:8D:6A:11:01',
      'comp-001',
      state.activeSessionId,
      6000
    );
    const val = validateAndAssociateEvent(
      evt,
      state.components,
      state.bleDevices,
      state.hardware,
      []
    );
    const feat = extractFeatures(evt);
    const pred = classifyHandling(evt, val, feat);
    const pol = evaluateDecisionPolicy(val, feat, pred, null, state.hardware, {
      impactThreshold: 0.8,
      normalThreshold: 0.9,
    });
    assert.equal(val.isValid, false);
    assert.equal(pol.decision, 'INSPECTION_REQUIRED');
  }

  // Stale & duplicate checks
  const freshEvt = generateSyntheticWindow(
    'NORMAL_CARRYING',
    'C4:7C:8D:6A:11:01',
    'comp-001',
    state.activeSessionId,
    7000
  );
  const staleEvt = { ...freshEvt, eventTimestamp: '2020-01-01T00:00:00.000Z' };
  const staleVal = validateAndAssociateEvent(
    staleEvt,
    state.components,
    state.bleDevices,
    state.hardware,
    []
  );
  assert.equal(staleVal.staleData, true);
  assert.equal(staleVal.isValid, false);

  const dupVal = validateAndAssociateEvent(
    { ...freshEvt, id: 'evt-dup-check' },
    state.components,
    state.bleDevices,
    state.hardware,
    [freshEvt]
  );
  assert.equal(dupVal.duplicateSequence, true);
  assert.equal(dupVal.isValid, false);
});

test('Inspection latch persists across subsequent NORMAL_CARRYING readings and clears only via Manual Reset', async () => {
  await d2Engine.resetDemoWorkspace();
  d2Engine.runSimulatorScenario('PADDED_IMPACT');

  let state = d2Engine.getState();
  const latchedSess = state.sessions.find((s) => s.id === state.activeSessionId)!;
  assert.equal(latchedSess.inspectionLatch, true);
  assert.equal(latchedSess.currentDecision, 'INSPECTION_REQUIRED');
  assert.equal(state.hardware.switches.sw1TrayOpenConfirmed, true);

  // Subsequent normal reading must NOT clear latch
  d2Engine.runSimulatorScenario('NORMAL_CARRYING');
  state = d2Engine.getState();
  const stillLatched = state.sessions.find((s) => s.id === latchedSess.id)!;
  assert.equal(stillLatched.inspectionLatch, true);
  assert.equal(stillLatched.currentDecision, 'INSPECTION_REQUIRED');

  // Gate open must be blocked while latched
  const blockedGate = d2Engine.dispatchControllerCommand(
    'SET_RELEASE_GATE',
    'OPEN',
    'Should fail'
  );
  assert.equal(blockedGate.status, 'REJECTED');

  // Manual reset requires notes and opens a new session
  assert.throws(() => d2Engine.performManualReset(latchedSess.id, ''), /notes/);
  const nextSess = d2Engine.performManualReset(
    latchedSess.id,
    'Foam and housing visually inspected; clear to resume.'
  );
  assert.notEqual(nextSess.id, latchedSess.id);
  assert.equal(nextSess.inspectionLatch, false);
});

test('Controller enforces duplicate command ID rejection, missing SW1 feedback timeout, 5s heartbeat timeout, and E-stop interlock', async () => {
  await d2Engine.resetDemoWorkspace();

  const cmd1 = d2Engine.dispatchControllerCommand(
    'OPEN_INSPECTION_TRAY',
    'OPEN',
    'First cmd',
    'Operator',
    { customCommandId: 'CMD-UNIQUE-1' }
  );
  assert.equal(cmd1.status, 'DONE');

  const dup = d2Engine.dispatchControllerCommand(
    'OPEN_INSPECTION_TRAY',
    'OPEN',
    'Duplicate cmd',
    'Operator',
    { customCommandId: 'CMD-UNIQUE-1' }
  );
  assert.equal(dup.status, 'REJECTED');

  // Missing switch feedback
  await d2Engine.resetDemoWorkspace();
  d2Engine.runSimulatorScenario('MISSING_SWITCH_FEEDBACK');
  let state = d2Engine.getState();
  assert.equal(state.commands[0].status, 'TIMEOUT');
  assert.equal(state.hardware.switches.sw1TrayOpenConfirmed, false);
  assert.equal(state.hardware.releaseGateServo.releaseInhibited, true);

  // Heartbeat timeout > 5s blocks actuation
  d2Engine.runSimulatorScenario('CONTROLLER_HEARTBEAT_TIMEOUT');
  state = d2Engine.getState();
  const hbGate = evaluateControllerSafetyGate(
    'OPEN_INSPECTION_TRAY',
    'OPEN',
    state.hardware,
    'ELIGIBLE',
    false
  );
  assert.equal(hbGate.allowed, false);
  assert.match(hbGate.blockReason ?? '', /5\.0s/);

  // E-stop blocks actuation and manual reset
  d2Engine.runSimulatorScenario('ESTOP_ACTIVATED');
  state = d2Engine.getState();
  assert.equal(state.hardware.eStop.active, true);
  assert.throws(
    () => d2Engine.performManualReset(state.activeSessionId, 'Try reset during Estop'),
    /E-STOP/
  );

  // CSV export returns valid header + rows
  const csv = d2Api.exportRecordsCsv(state.records);
  assert.ok(csv.startsWith('recordId,componentCode,'));
});
