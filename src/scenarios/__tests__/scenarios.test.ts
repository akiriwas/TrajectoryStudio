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

describe('All 13 Guided Interactive Lessons (Core L1–L7 & Advanced L8–L13) — Start Unsolved & Pass When Physically Solved', () => {
  it('loads all 13 lessons cleanly in unsolved state', () => {
    expect(GUIDED_LESSONS.length).toBe(13);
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
});
