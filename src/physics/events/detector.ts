import type { CelestialBody, OrbitalElements, StateVector, TrajectoryEvent } from '../types';
import { stateAtTrueAnomaly, hyperbolicAsymptoteAngle } from '../kepler/coe';
import { timeToNextTrueAnomaly } from '../kepler/universal';
import { wrapAngle2Pi, wrapAnglePi } from '../math/vec3';

/**
 * Analytically detects canonical Keplerian orbital events for a trajectory segment:
 * - Periapsis (nu = 0)
 * - Apoapsis (nu = pi, closed orbits only)
 * - Ascending Node (nu = -argp, non-equatorial orbits)
 * - Descending Node (nu = pi - argp, non-equatorial orbits)
 * - Surface Impact (r(nu) = body.radius, if r_p <= body.radius)
 */
export function detectKeplerEvents(
  initial: StateVector,
  elements: OrbitalElements,
  body: CelestialBody
): TrajectoryEvent[] {
  const events: TrajectoryEvent[] = [];
  const e = elements.eccentricity;
  const p = elements.semiLatusRectum;
  const mu = body.mu;
  const isOpen = e >= 1 - 1e-6;
  const nuLimit = isOpen ? hyperbolicAsymptoteAngle(e) - 1e-5 : Math.PI;

  const pushEventAtNu = (
    kind: TrajectoryEvent['kind'],
    targetNuRaw: number,
    metadata?: Record<string, number | string>
  ) => {
    const targetNu = isOpen ? wrapAnglePi(targetNuRaw) : wrapAngle2Pi(targetNuRaw);
    if (isOpen && Math.abs(targetNu) >= nuLimit) return;

    const dt = timeToNextTrueAnomaly(e, p, elements.trueAnomaly, targetNu, mu);
    if (dt === null) return;

    const st = stateAtTrueAnomaly(elements, targetNu, mu, initial.epochSec + dt, initial.bodyId);
    events.push({
      kind,
      epochSec: st.epochSec,
      bodyId: initial.bodyId,
      r: st.r,
      v: st.v,
      metadata,
    });
  };

  // Periapsis & Apoapsis (only geometrically distinct when non-circular)
  if (!elements.degenerate.isCircular) {
    pushEventAtNu('periapsis', 0, {
      altitudeMeters: elements.periapsisRadius - body.radius,
    });
    if (!isOpen && elements.apoapsisRadius !== null) {
      pushEventAtNu('apoapsis', Math.PI, {
        altitudeMeters: elements.apoapsisRadius - body.radius,
      });
    }
  }

  // Equatorial Node Crossings (non-equatorial orbits)
  if (!elements.degenerate.isEquatorial) {
    const nuAn = wrapAngle2Pi(-elements.argPeriapsis);
    const nuDn = wrapAngle2Pi(Math.PI - elements.argPeriapsis);
    pushEventAtNu('asc_node', nuAn);
    pushEventAtNu('desc_node', nuDn);
  }

  // Sub-orbital Surface Impact: r(nu) = R_body => cos(nu) = (p / R_body - 1) / e
  if (elements.periapsisRadius <= body.radius) {
    if (elements.currentRadius <= body.radius) {
      events.push({
        kind: 'impact',
        epochSec: initial.epochSec,
        bodyId: initial.bodyId,
        r: initial.r,
        v: initial.v,
        metadata: { reason: 'started_below_surface' },
      });
    } else if (e > 1e-9) {
      const cosNuImp = (p / body.radius - 1) / e;
      if (cosNuImp >= -1 && cosNuImp <= 1) {
        const nuImpMag = Math.acos(cosNuImp);
        // Two crossings: -nuImpMag (inbound, descending toward periapsis) and +nuImpMag (outbound)
        const candidates = [-nuImpMag, nuImpMag];
        let earliestDt = Number.POSITIVE_INFINITY;
        let earliestNu: number | null = null;
        for (const cand of candidates) {
          const dt = timeToNextTrueAnomaly(e, p, elements.trueAnomaly, cand, mu);
          if (dt !== null && dt > 0 && dt < earliestDt) {
            earliestDt = dt;
            earliestNu = cand;
          }
        }
        if (earliestNu !== null) {
          const st = stateAtTrueAnomaly(
            elements,
            earliestNu,
            mu,
            initial.epochSec + earliestDt,
            initial.bodyId
          );
          events.push({
            kind: 'impact',
            epochSec: st.epochSec,
            bodyId: initial.bodyId,
            r: st.r,
            v: st.v,
            metadata: { trueAnomalyRad: earliestNu },
          });
        }
      }
    }
  }

  events.sort((a, b) => a.epochSec - b.epochSec);
  return events;
}
