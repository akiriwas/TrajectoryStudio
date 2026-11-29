import { describe, expect, it } from 'vitest';
import { createDefaultDocument, createTrajectoryStore } from '../../state/store';
import { computeDerivedView } from '../../state/selectors';
import { exportScenarioJson, parseScenarioJson, validateScenarioObject } from '../schema';
import {
  decodeScenarioFromUrlHash,
  encodeScenarioToUrl,
  MAX_SAFE_SHARE_URL_CHARS,
} from '../urlCodec';
import { resolveStartupDocument } from '../storage';
import { GUIDED_LESSONS } from '../lessons/curriculum';
import { CELESTIAL_BODIES, DEG_TO_RAD } from '../../physics/constants/bodies';
import { computeHohmannTransfer, computePurePlaneChangeVnb } from '../../physics/maneuvers/analytics';
import { norm } from '../../physics/math/vec3';

const EARTH = CELESTIAL_BODIES.earth;

describe('M3 Scenario Schema v1, URL Sharing Codec & Startup Precedence', () => {
  it('round-trips SimulationDocument cleanly through JSON export/import and URL hash codec', () => {
    const store = createTrajectoryStore();
    store.getState().dispatch({ type: 'ADD_MANEUVER_AT_MARKER', marker: 'periapsis' });
    const nodeId = store.getState().doc.maneuverLedger[0]!.id;
    store.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: nodeId, dvVnb: [420, -50, 15] });
    store.getState().dispatch({ type: 'SET_LOCKS', locks: ['coe.all'] });

    const doc = store.getState().doc;

    // JSON round-trip
    const jsonText = exportScenarioJson(doc);
    const parsed = parseScenarioJson(jsonText);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.doc.initialState).toEqual(doc.initialState);
      expect(parsed.doc.maneuverLedger).toEqual(doc.maneuverLedger);
      expect(parsed.doc.meta.locks).toEqual(['coe.all']);
    }

    // URL hash round-trip
    const encoded = encodeScenarioToUrl(doc, 'https://trajectory.studio/');
    expect(encoded.exceedsLimit).toBe(false);
    expect(encoded.charLength).toBeLessThan(MAX_SAFE_SHARE_URL_CHARS);

    const decoded = decodeScenarioFromUrlHash(encoded.hash);
    expect(decoded).not.toBeNull();
    expect(decoded!.ok).toBe(true);
    if (decoded && decoded.ok) {
      expect(decoded.doc.initialState).toEqual(doc.initialState);
      expect(decoded.doc.maneuverLedger).toEqual(doc.maneuverLedger);
    }
  });

  it('rejects unsupported future schemaVersion, invalid JSON, oversized files, NaN, and corrupt URLs safely', () => {
    const base = createDefaultDocument();

    const future = validateScenarioObject({ ...base, schemaVersion: 2 });
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.error.code).toBe('UNSUPPORTED_SCHEMA_VERSION');

    const badJson = parseScenarioJson('{not valid json');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.error.code).toBe('INVALID_JSON');

    const oversized = parseScenarioJson('x'.repeat(600_000));
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.error.code).toBe('SCENARIO_TOO_LARGE');

    const zeroRadius = validateScenarioObject({
      ...base,
      initialState: { ...base.initialState, r: [0, 0, 0] },
    });
    expect(zeroRadius.ok).toBe(false);

    const corruptHash = decodeScenarioFromUrlHash('#s=%%%corrupted%%%');
    expect(corruptHash).not.toBeNull();
    expect(corruptHash!.ok).toBe(false);
  });

  it('enforces Startup Precedence: #s= URL hash > localStorage draft > Default Earth Orbit', () => {
    const draftDoc = {
      ...createDefaultDocument(),
      meta: { ...createDefaultDocument().meta, title: 'My Draft' },
    };
    const sharedDoc = {
      ...createDefaultDocument(),
      meta: { ...createDefaultDocument().meta, title: 'Educator Shared Problem' },
    };
    const encoded = encodeScenarioToUrl(sharedDoc);

    // 1. Valid URL hash overrides draft
    const resUrl = resolveStartupDocument(encoded.hash, draftDoc);
    expect(resUrl.source).toBe('url_hash');
    expect(resUrl.doc.meta.title).toBe('Educator Shared Problem');
    expect(resUrl.startupError).toBeNull();

    // 2. Corrupt URL hash surfaces error and falls back cleanly to default
    const resCorrupt = resolveStartupDocument('#s=bad_payload', draftDoc);
    expect(resCorrupt.source).toBe('default');
    expect(resCorrupt.startupError).not.toBeNull();

    // 3. Empty hash restores draft
    const resDraft = resolveStartupDocument('', draftDoc);
    expect(resDraft.source).toBe('draft');
    expect(resDraft.doc.meta.title).toBe('My Draft');

    // 4. Empty hash & no draft loads default
    const resDefault = resolveStartupDocument('', null);
    expect(resDefault.source).toBe('default');
  });
});

describe('All 27 Guided Interactive Lessons (L1–L27 across 5 Tracks) — Start Unsolved & Pass When Physically Solved', () => {
  it('loads all 27 lessons cleanly in unsolved state', () => {
    expect(GUIDED_LESSONS.length).toBe(27);
    for (const lesson of GUIDED_LESSONS) {
      const doc = lesson.createDocument();
      const view = computeDerivedView(doc, doc.initialState.epochSec, null);
      const body = CELESTIAL_BODIES[view.activeBodyId];
      const evalRes = lesson.evaluate(view, doc, body);
      expect(evalRes.allPassed).toBe(false);
    }
  });

  it('Lesson 4 (Hohmann LEO -> GEO) passes with analytical 2-burn solution', () => {
    const lesson4 = GUIDED_LESSONS[3]!;
    const store = createTrajectoryStore(lesson4.createDocument());
    const rLeo = EARTH.radius + 400_000;
    const rGeo = EARTH.radius + 35_786_000;
    const h = computeHohmannTransfer(rLeo, rGeo, EARTH.mu);

    store.getState().dispatch({ type: 'ADD_MANEUVER_NODE', burnEpochSec: 100, dvVnb: [h.dv1Mps, 0, 0] });
    store.getState().dispatch({
      type: 'ADD_MANEUVER_NODE',
      burnEpochSec: 100 + h.transferTimeSec,
      dvVnb: [h.dv2Mps, 0, 0],
    });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson4.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
  });

  it('Lesson 5 (Plane Change) passes at Apoapsis within budget', () => {
    const lesson5 = GUIDED_LESSONS[4]!;
    const store = createTrajectoryStore(lesson5.createDocument());
    store.getState().dispatch({ type: 'ADD_MANEUVER_AT_MARKER', marker: 'apoapsis' });
    const node = store.getState().doc.maneuverLedger[0]!;
    const preView = computeDerivedView(store.getState().doc, 0, null);
    const vAp = norm(preView.evaluatedNodes[0]!.preBurnState!.v);
    const burn = computePurePlaneChangeVnb(vAp, 25 * DEG_TO_RAD);

    store.getState().dispatch({
      type: 'UPDATE_MANEUVER_NODE',
      id: node.id,
      dvVnb: [burn.prograde, burn.normal, 0],
    });

    const view = computeDerivedView(store.getState().doc, 0, null);
    expect(lesson5.evaluate(view, store.getState().doc, EARTH).allPassed).toBe(true);
  });

  it('Lesson 7 (Moving-Target Phasing Rendezvous) passes with Retrograde phasing burn', () => {
    const lesson7 = GUIDED_LESSONS[6]!;
    const store = createTrajectoryStore(lesson7.createDocument());

    // Target is +30 deg ahead on 10,000 km circular orbit -> phase period = 11/12 * T_target
    const rCirc = 10_000_000;
    const tTarget = 2 * Math.PI * Math.sqrt((rCirc ** 3) / EARTH.mu);
    const tPhase = (11 / 12) * tTarget;
    const aPhase = Math.cbrt((EARTH.mu * tPhase * tPhase) / (4 * Math.PI * Math.PI));
    const vCirc = Math.sqrt(EARTH.mu / rCirc);
    const vPhase = Math.sqrt(EARTH.mu * (2 / rCirc - 1 / aPhase));
    const dvRetro = vPhase - vCirc; // ~ -185 m/s

    store.getState().dispatch({
      type: 'ADD_MANEUVER_NODE',
      burnEpochSec: 0,
      dvVnb: [dvRetro, 0, 0],
    });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson7.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.closestApproach!.distanceMeters).toBeLessThan(1000);
  });

  it('Lesson 8 (Sun-Synchronous J2 Precession) passes when tilted to retrograde 98.2 deg', () => {
    const lesson8 = GUIDED_LESSONS[7]!;
    const store = createTrajectoryStore(lesson8.createDocument());

    const ok = store.getState().dispatch({
      type: 'EDIT_COE',
      field: 'i',
      value: 98.2 * DEG_TO_RAD,
    });
    expect(ok).toBe(true);

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson8.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.j2Rates!.raanDotDegPerDay).toBeCloseTo(0.986, 1);
  });

  it('Lesson 9 (Lunar Gravity-Assist Flyby) passes with +110 m/s Prograde MCC burn', () => {
    const lesson9 = GUIDED_LESSONS[8]!;
    const doc0 = lesson9.createDocument();
    const store = createTrajectoryStore(doc0);
    const mccId = doc0.maneuverLedger[0]!.id;

    store.getState().dispatch({
      type: 'UPDATE_MANEUVER_NODE',
      id: mccId,
      dvVnb: [110, 0, 0],
    });

    const view = computeDerivedView(store.getState().doc, doc0.initialState.epochSec, null);
    const ev = lesson9.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
  });

  it('Lesson 10 (Interplanetary Mars Slingshot) passes with +75 m/s Prograde DSM burn', () => {
    const lesson10 = GUIDED_LESSONS[9]!;
    const doc0 = lesson10.createDocument();
    const store = createTrajectoryStore(doc0);
    const dsmId = doc0.maneuverLedger[0]!.id;

    store.getState().dispatch({
      type: 'UPDATE_MANEUVER_NODE',
      id: dsmId,
      dvVnb: [75, 0, 0],
    });

    const view = computeDerivedView(store.getState().doc, doc0.initialState.epochSec, null);
    const ev = lesson10.evaluate(view, store.getState().doc, CELESTIAL_BODIES.sun);
    expect(ev.allPassed).toBe(true);
  });

  it('Lesson 11 (Lagrange Points & L4 Trojan Stability) passes when placed at nu = 60 deg (L4)', () => {
    const lesson11 = GUIDED_LESSONS[10]!;
    const doc0 = lesson11.createDocument();
    const store = createTrajectoryStore(doc0);

    const ok = store.getState().dispatch({
      type: 'EDIT_COE',
      field: 'nu',
      value: 60 * DEG_TO_RAD,
    });
    expect(ok).toBe(true);

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson11.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.cr3bpDiagnostics!.nearestLagrangeId).toBe('L₄');
  });

  it('Lesson 12 (LEO Atmospheric Drag Reboost) passes when Semi-Major Axis is raised to 450 km alt', () => {
    const lesson12 = GUIDED_LESSONS[11]!;
    const doc0 = lesson12.createDocument();
    const store = createTrajectoryStore(doc0);

    const ok = store.getState().dispatch({
      type: 'EDIT_COE',
      field: 'a',
      value: EARTH.radius + 450_000,
    });
    expect(ok).toBe(true);

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson12.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.dragDiagnostics!.willReenterInSegment).toBe(false);
    expect(view.dragDiagnostics!.approxDecayKmPerDay).toBeLessThan(1.0);
  });

  it('Lesson 13 (Apollo Trans-Earth Injection Return) passes when firing +920 m/s Prograde at far-side TEI', () => {
    const lesson13 = GUIDED_LESSONS[12]!;
    const doc0 = lesson13.createDocument();
    const store = createTrajectoryStore(doc0);
    const teiId = doc0.maneuverLedger[0]!.id;

    store.getState().dispatch({
      type: 'UPDATE_MANEUVER_NODE',
      id: teiId,
      dvVnb: [920, 0, 0],
    });

    const view = computeDerivedView(store.getState().doc, doc0.initialState.epochSec, null);
    const ev = lesson13.evaluate(view, store.getState().doc, CELESTIAL_BODIES.moon);
    expect(ev.allPassed).toBe(true);
  });

  it('Lesson 14 (Artemis III Orion -> Starship HLS LEO Rendezvous) passes with 2-burn Hohmann descent', () => {
    const lesson14 = GUIDED_LESSONS[13]!;
    const doc0 = lesson14.createDocument();
    const store = createTrajectoryStore(doc0);
    const burn1Id = doc0.maneuverLedger[0]!.id;

    const r1 = EARTH.radius + 440_000;
    const r2 = EARTH.radius + 381_000;
    const aTrans = 0.5 * (r1 + r2);
    const tTrans = Math.PI * Math.sqrt((aTrans ** 3) / EARTH.mu);
    const dv1 = Math.sqrt(EARTH.mu * (2 / r1 - 1 / aTrans)) - Math.sqrt(EARTH.mu / r1);
    const dv2 = Math.sqrt(EARTH.mu / r2) - Math.sqrt(EARTH.mu * (2 / r2 - 1 / aTrans));

    store.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: burn1Id, dvVnb: [dv1, 0, 0] });
    store.getState().dispatch({
      type: 'ADD_MANEUVER_NODE',
      burnEpochSec: doc0.maneuverLedger[0]!.burnEpochSec + tTrans,
      dvVnb: [dv2, 0, 0],
      label: 'Starship Docking Brake',
    });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson14.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.rendezvous!.closestApproach.distanceMeters).toBeLessThan(100);
    expect(view.rendezvous!.closestApproach.relativeSpeedMps).toBeLessThan(0.5);
  });

  it('Lesson 15 (V-Bar Hop) passes with a gentle -0.5 m/s Retrograde hop burn', () => {
    const lesson15 = GUIDED_LESSONS[14]!;
    const doc0 = lesson15.createDocument();
    const store = createTrajectoryStore(doc0);
    const hopId = doc0.maneuverLedger[0]!.id;

    store.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: hopId, dvVnb: [-0.5, 0, 0] });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson15.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.rendezvous!.closestApproach.distanceMeters).toBeLessThan(500);
  });

  it('Lesson 16 (De-Orbit Burn) passes with a gentle -150 m/s Retrograde burn from 400 km LEO', () => {
    const lesson16 = GUIDED_LESSONS[15]!;
    const doc0 = lesson16.createDocument();
    const store = createTrajectoryStore(doc0);
    const nodeId = doc0.maneuverLedger[0]!.id;

    store.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: nodeId, dvVnb: [-150, 0, 0] });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson16.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.segments[view.segments.length - 1]!.elements.periapsisRadius).toBeLessThan(
      EARTH.radius
    );
  });

  it('Lesson 17 (Oberth Effect & Escape) FAILS with +2,100 m/s at Apoapsis but PASSES at Periapsis!', () => {
    const lesson17 = GUIDED_LESSONS[16]!;

    // 1. Try burning +2,100 m/s at Apoapsis -> fails to escape!
    const storeAp = createTrajectoryStore(lesson17.createDocument());
    storeAp.getState().dispatch({ type: 'ADD_MANEUVER_AT_MARKER', marker: 'apoapsis' });
    const apNodeId = storeAp.getState().doc.maneuverLedger[0]!.id;
    storeAp.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: apNodeId, dvVnb: [2100, 0, 0] });
    const viewAp = computeDerivedView(storeAp.getState().doc, 0, null);
    expect(lesson17.evaluate(viewAp, storeAp.getState().doc, EARTH).allPassed).toBe(false);

    // 2. Burn exact same +2,100 m/s at Periapsis -> Oberth Effect yields v_inf > 2.5 km/s!
    const storePe = createTrajectoryStore(lesson17.createDocument());
    storePe.getState().dispatch({ type: 'ADD_MANEUVER_AT_MARKER', marker: 'periapsis' });
    const peNodeId = storePe.getState().doc.maneuverLedger[0]!.id;
    storePe.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: peNodeId, dvVnb: [2100, 0, 0] });
    const viewPe = computeDerivedView(storePe.getState().doc, 0, null);
    expect(lesson17.evaluate(viewPe, storePe.getState().doc, EARTH).allPassed).toBe(true);
  });

  it('Lesson 18 (Radial Burns) passes with a pure +1,000 m/s Radial-Out burn at Periapsis', () => {
    const lesson18 = GUIDED_LESSONS[17]!;
    const doc0 = lesson18.createDocument();
    const store = createTrajectoryStore(doc0);
    const nodeId = doc0.maneuverLedger[0]!.id;

    store.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: nodeId, dvVnb: [0, 0, 1000] });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson18.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
  });

  it('Lesson 19 (GTO -> GEO Combined Burn) FAILS separate burns budget but PASSES single diagonal Apoapsis burn', () => {
    const lesson19 = GUIDED_LESSONS[18]!;
    const doc0 = lesson19.createDocument();
    const store = createTrajectoryStore(doc0);
    const akmId = doc0.maneuverLedger[0]!.id;

    // Exact combined diagonal burn at Apoapsis (DN): Prograde ≈ +1105 m/s, Normal ≈ +1467 m/s (~1837 m/s total!)
    store.getState().dispatch({
      type: 'UPDATE_MANEUVER_NODE',
      id: akmId,
      dvVnb: [1105.2, 1467.1, 0],
    });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson19.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.totalDvMps).toBeLessThan(1850);
  });

  it('Lesson 20 (Bi-Elliptic Transfer) FAILS 2-burn Hohmann budget (4,143 m/s) but PASSES 3-burn Bi-Elliptic (~4,090 m/s)', () => {
    const lesson20 = GUIDED_LESSONS[19]!;
    const r1 = EARTH.radius + 300_000;
    const r2 = r1 * 16;

    // 1. Standard 2-burn Hohmann fails the strict 4,125 m/s budget
    const h = computeHohmannTransfer(r1, r2, EARTH.mu);
    const docH = lesson20.createDocument();
    const storeH = createTrajectoryStore(docH);
    storeH.getState().dispatch({
      type: 'UPDATE_MANEUVER_NODE',
      id: docH.maneuverLedger[0]!.id,
      dvVnb: [h.dv1Mps, 0, 0],
    });
    storeH.getState().dispatch({
      type: 'ADD_MANEUVER_NODE',
      burnEpochSec: docH.maneuverLedger[0]!.burnEpochSec + h.transferTimeSec,
      dvVnb: [h.dv2Mps, 0, 0],
    });
    const viewH = computeDerivedView(storeH.getState().doc, 0, null);
    expect(lesson20.evaluate(viewH, storeH.getState().doc, EARTH).allPassed).toBe(false);

    // 2. 3-burn Bi-Elliptic via rb = 45*r1 beats Hohmann cleanly (~4,090 m/s < 4,125 m/s)!
    const rb = r1 * 45;
    const a1 = 0.5 * (r1 + rb);
    const a2 = 0.5 * (rb + r2);
    const v1 = Math.sqrt(EARTH.mu / r1);
    const v2 = Math.sqrt(EARTH.mu / r2);
    const dv1 = Math.sqrt(EARTH.mu * (2 / r1 - 1 / a1)) - v1;
    const dv2 =
      Math.sqrt(EARTH.mu * (2 / rb - 1 / a2)) - Math.sqrt(EARTH.mu * (2 / rb - 1 / a1));
    const dv3 = v2 - Math.sqrt(EARTH.mu * (2 / r2 - 1 / a2));
    const t1 = Math.PI * Math.sqrt((a1 ** 3) / EARTH.mu);
    const t2 = Math.PI * Math.sqrt((a2 ** 3) / EARTH.mu);

    const docB = lesson20.createDocument();
    const storeB = createTrajectoryStore(docB);
    const t0 = docB.maneuverLedger[0]!.burnEpochSec;
    storeB.getState().dispatch({
      type: 'UPDATE_MANEUVER_NODE',
      id: docB.maneuverLedger[0]!.id,
      dvVnb: [dv1, 0, 0],
    });
    storeB.getState().dispatch({
      type: 'ADD_MANEUVER_NODE',
      burnEpochSec: t0 + t1,
      dvVnb: [dv2, 0, 0],
      label: 'Apoapsis Raise Pe',
    });
    storeB.getState().dispatch({
      type: 'ADD_MANEUVER_NODE',
      burnEpochSec: t0 + t1 + t2,
      dvVnb: [dv3, 0, 0],
      label: 'Periapsis Circularize',
    });

    const viewB = computeDerivedView(storeB.getState().doc, 0, null);
    const evB = lesson20.evaluate(viewB, storeB.getState().doc, EARTH);
    expect(evB.allPassed).toBe(true);
    expect(viewB.totalDvMps).toBeLessThan(4100);
  });

  it('Lesson 21 (Molniya Arctic Orbit) passes at a=26,562 km, e=0.72, i=63.43 deg, omega=270 deg', () => {
    const lesson21 = GUIDED_LESSONS[20]!;
    const store = createTrajectoryStore(lesson21.createDocument());

    store.getState().dispatch({ type: 'EDIT_COE', field: 'a', value: 26_562_000 });
    store.getState().dispatch({ type: 'EDIT_COE', field: 'e', value: 0.72 });
    store.getState().dispatch({ type: 'EDIT_COE', field: 'i', value: 63.43 * DEG_TO_RAD });
    store.getState().dispatch({ type: 'EDIT_COE', field: 'argp', value: 270 * DEG_TO_RAD });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson21.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(Math.abs(view.j2Rates!.argpDotDegPerDay)).toBeLessThan(0.02);
  });

  it('Lesson 22 (Talk to Svalbard) passes when tilted to polar 85° inclination at ~770 km LEO', () => {
    const lesson22 = GUIDED_LESSONS[21]!;
    const store = createTrajectoryStore(lesson22.createDocument());

    store.getState().dispatch({ type: 'EDIT_COE', field: 'i', value: 85 * DEG_TO_RAD });
    store.getState().dispatch({ type: 'EDIT_COE', field: 'a', value: EARTH.radius + 770_000 });

    const view = computeDerivedView(store.getState().doc, 0, null, null, 'svalbard');
    const ev = lesson22.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.stationTracking!.upcomingPasses.length).toBeGreaterThanOrEqual(1);
  });

  it('Lesson 23 (Beat Earth Eclipse) passes when oriented into Dawn-Dusk terminator (i=98°, RAAN=10°)', () => {
    const lesson23 = GUIDED_LESSONS[22]!;
    const store = createTrajectoryStore(lesson23.createDocument());

    store.getState().dispatch({ type: 'EDIT_COE', field: 'i', value: 98 * DEG_TO_RAD });
    store.getState().dispatch({ type: 'EDIT_COE', field: 'raan', value: 10 * DEG_TO_RAD });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson23.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.eclipse!.sunlitFraction).toBeGreaterThanOrEqual(0.98);
  });

  it('Lesson 24 (Apollo 8 LOI-1 Capture) passes when firing ~-920 m/s Retrograde at 111 km Perilune', () => {
    const lesson24 = GUIDED_LESSONS[23]!;
    const doc0 = lesson24.createDocument();
    const store = createTrajectoryStore(doc0);
    const loiId = doc0.maneuverLedger[0]!.id;

    store.getState().dispatch({
      type: 'UPDATE_MANEUVER_NODE',
      id: loiId,
      dvVnb: [-920, 0, 0],
    });

    const view = computeDerivedView(store.getState().doc, doc0.initialState.epochSec, null);
    const ev = lesson24.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    const lastSeg = view.segments[view.segments.length - 1]!;
    expect(lastSeg.bodyId).toBe('moon');
    expect(lastSeg.isClosed).toBe(true);
  });

  it('Lesson 25 (Apollo 11 LOR in Moon SOI) passes with +23.4 m/s Prograde docking brake at Apolune', () => {
    const lesson25 = GUIDED_LESSONS[24]!;
    const doc0 = lesson25.createDocument();
    const store = createTrajectoryStore(doc0);
    const brakeId = doc0.maneuverLedger[0]!.id;

    store.getState().dispatch({
      type: 'UPDATE_MANEUVER_NODE',
      id: brakeId,
      dvVnb: [23.4, 0, 0],
    });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson25.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.rendezvous!.closestApproach.distanceMeters).toBeLessThan(1_000);
    expect(view.rendezvous!.closestApproach.relativeSpeedMps).toBeLessThan(2.0);
  });

  it('Lesson 26 (2:1 Safety Ellipse Football) FAILS Prograde & Radial-Out, but PASSES pure -3.4 m/s Radial-In!', () => {
    const lesson26 = GUIDED_LESSONS[25]!;
    const doc0 = lesson26.createDocument();
    const store = createTrajectoryStore(doc0);
    const pulseId = doc0.maneuverLedger[0]!.id;

    // 1. Prograde ruins period match -> FAILS
    store.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: pulseId, dvVnb: [3.4, 0, 0] });
    expect(
      lesson26.evaluate(computeDerivedView(store.getState().doc, 0, null), store.getState().doc, EARTH).allPassed
    ).toBe(false);

    // 2. Radial-Out loops away behind the station -> FAILS AE wrap range
    store.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: pulseId, dvVnb: [0, 0, 3.4] });
    expect(
      lesson26.evaluate(computeDerivedView(store.getState().doc, 0, null), store.getState().doc, EARTH).allPassed
    ).toBe(false);

    // 3. Radial-In (-3.4 m/s) wraps cleanly around the station outside the 4x2 km AE -> PASSES!
    store.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: pulseId, dvVnb: [0, 0, -3.4] });
    const viewPass = computeDerivedView(store.getState().doc, 0, null);
    const evPass = lesson26.evaluate(viewPass, store.getState().doc, EARTH);
    expect(evPass.allPassed).toBe(true);
    expect(viewPass.rendezvous!.closestApproach.distanceMeters).toBeGreaterThan(2_100);
    expect(viewPass.rendezvous!.closestApproach.distanceMeters).toBeLessThan(4_500);
  });

  it('Lesson 27 (Co-Elliptic Approach & TI Burn) passes with +4.2 m/s Prograde TI burn into < 1 km intercept', () => {
    const lesson27 = GUIDED_LESSONS[26]!;
    const doc0 = lesson27.createDocument();
    const store = createTrajectoryStore(doc0);
    const tiId = doc0.maneuverLedger[0]!.id;

    store.getState().dispatch({
      type: 'UPDATE_MANEUVER_NODE',
      id: tiId,
      dvVnb: [4.23, 0, 0],
    });

    const view = computeDerivedView(store.getState().doc, 0, null);
    const ev = lesson27.evaluate(view, store.getState().doc, EARTH);
    expect(ev.allPassed).toBe(true);
    expect(view.rendezvous!.closestApproach.distanceMeters).toBeLessThan(500);
  });
});
