/**
 * fringePattern.ts
 *
 * Names the kind of pattern a {@link FringeSpec} puts on the detector.
 *
 * A sighted user sees at a glance whether the detector shows rings, bars, one
 * flat fringe or no interference at all. The descriptions have to say the same
 * thing in words, so the decision is made here, from the same description of the
 * light that the renderer draws, rather than guessed from the control settings.
 */

import { FRINGE_PATTERN_SETTINGS } from "../../InterferometryLabConstants.js";
import InterferometryLabNamespace from "../../InterferometryLabNamespace.js";
import type { FringeGeometry, FringeSpec } from "./FringeSpec.js";
import { axialCosine, opdSpread, opticalPathDifference } from "./fringeIntensity.js";
import { meanWavelength, spectrumVisibility } from "./spectrum.js";

/**
 *  - `none`: the beams do not interfere visibly anywhere on the detector;
 *  - `uniform`: they do, but one fringe covers the whole field;
 *  - `rings`: circular fringes, centred somewhere on the detector;
 *  - `straight`: bars, or arcs whose centre is off the detector.
 */
export type FringePatternKind = "none" | "uniform" | "rings" | "straight";

/**
 * Whether fringes could be read off the screen anywhere on the detector. With a
 * tilted mirror and a short coherence length they may be gone from the centre
 * and still be plain to see off to one side.
 */
function hasVisibleFringes(spec: FringeSpec): boolean {
  if (spec.contrast < FRINGE_PATTERN_SETTINGS.WASHED_OUT_VISIBILITY) {
    return false;
  }

  let minNm = Number.POSITIVE_INFINITY;
  let maxNm = Number.NEGATIVE_INFINITY;
  const gridCount = FRINGE_PATTERN_SETTINGS.RANGE_GRID_COUNT;
  for (let iy = 0; iy < gridCount; iy++) {
    for (let ix = 0; ix < gridCount; ix++) {
      const u = (2 * ix) / (gridCount - 1) - 1;
      const v = (2 * iy) / (gridCount - 1) - 1;
      const opdNm = opticalPathDifference(spec.geometry, u, v);
      minNm = Math.min(minNm, opdNm);
      maxNm = Math.max(maxNm, opdNm);
    }
  }

  // Visibility depends on position only through the path difference, so walking
  // the range of path differences covers the whole detector.
  const sampleCount = FRINGE_PATTERN_SETTINGS.VISIBILITY_SAMPLE_COUNT;
  for (let i = 0; i < sampleCount; i++) {
    const opdNm = minNm + ((maxNm - minNm) * i) / (sampleCount - 1);
    if (spec.contrast * spectrumVisibility(spec.groups, opdNm) >= FRINGE_PATTERN_SETTINGS.WASHED_OUT_VISIBILITY) {
      return true;
    }
  }
  return false;
}

/**
 * Whether the wedge outweighs the ray-angle term enough to push the centre of the
 * rings off the detector. The ring term falls off as the square of the distance
 * from the axis, so adding a linear wedge moves the centre by
 * wedge / (2 × ring term at the edge).
 */
function isStraightened(geometry: FringeGeometry): boolean {
  const ringAtEdgeNm = Math.abs(geometry.ringOpdNm) * (1 - axialCosine(geometry, 1, 0));
  return Math.hypot(geometry.tiltXNm, geometry.tiltYNm) > 2 * ringAtEdgeNm;
}

/** The kind of pattern on the detector. */
export function classifyFringePattern(spec: FringeSpec): FringePatternKind {
  if (!hasVisibleFringes(spec)) {
    return "none";
  }
  if (opdSpread(spec.geometry) < meanWavelength(spec.groups)) {
    return "uniform";
  }
  return isStraightened(spec.geometry) ? "straight" : "rings";
}

InterferometryLabNamespace.register("fringePattern", { classifyFringePattern });
