/**
 * fringeIntensity.ts
 *
 * Evaluates a {@link FringeSpec} at a point on the detector.
 *
 * These are the sim's inner-loop functions — the renderer calls them a few tens
 * of thousands of times per frame — but they are also the whole of its physics,
 * so they are kept pure and free of any rendering or Scenery dependency. The
 * unit tests exercise exactly the code the screen runs.
 */

import { BEAM_HALF_WIDTH_NM, FRINGE_INTENSITY_SETTINGS, RAD_PER_URAD } from "../../InterferometryLabConstants.js";
import InterferometryLabNamespace from "../../InterferometryLabNamespace.js";
import type { FringeGeometry, FringeSpec, InterferenceTerms, MultiBeamTerms, TwoBeamTerms } from "./FringeSpec.js";
import { lineVisibility } from "./spectrum.js";

const TWO_PI = 2 * Math.PI;

/**
 * Half-range of phase (radians) below which the Airy function is flat enough to
 * sample rather than average: a small fraction of the sharpest peak, and still
 * wide enough for the integral over it to keep its precision.
 */
const MIN_AVERAGED_HALF_RANGE_RAD: number = FRINGE_INTENSITY_SETTINGS.MIN_AVERAGED_HALF_RANGE_RAD;

/**
 * cos θ for the ray reaching detector point (u, v), where θ is measured from the
 * optical axis. With tan θ = apertureTanTheta · ρ, this is 1/√(1 + tan²θ).
 *
 * The `cos θ` is the entire reason a Michelson shows rings: an off-axis ray
 * crosses the arm difference at a slant, so it sees slightly less of it.
 */
export function axialCosine(geometry: FringeGeometry, u: number, v: number): number {
  const tanTheta = geometry.apertureTanTheta * Math.sqrt(u * u + v * v);
  return 1 / Math.sqrt(1 + tanTheta * tanTheta);
}

/**
 * Optical path difference (nm) at detector point (u, v).
 */
export function opticalPathDifference(geometry: FringeGeometry, u: number, v: number): number {
  return (
    geometry.ringOpdNm * axialCosine(geometry, u, v) +
    geometry.tiltXNm * u +
    geometry.tiltYNm * v +
    geometry.constantOpdNm
  );
}

/**
 * How far (nm) the path difference strays either side of its central value within
 * one square cell of a sample grid: the gradient of
 * {@link opticalPathDifference} times half the cell's width.
 *
 * @param cellSize - width of the cell in detector coordinates
 */
export function opdHalfRangeOverCell(geometry: FringeGeometry, u: number, v: number, cellSize: number): number {
  const cosine = axialCosine(geometry, u, v);
  const ringSlope =
    -geometry.ringOpdNm * geometry.apertureTanTheta * geometry.apertureTanTheta * cosine * cosine * cosine;
  const slopeU = ringSlope * u + geometry.tiltXNm;
  const slopeV = ringSlope * v + geometry.tiltYNm;
  // Not Math.hypot, which is several times slower and runs once per pixel here.
  return (Math.sqrt(slopeU * slopeU + slopeV * slopeV) * cellSize) / 2;
}

/**
 * OPD-per-unit-detector-coordinate (nm) introduced by a mirror tilted by the
 * given angle in microradians. A mirror tilted by α deflects the reflected
 * wavefront by 2α, so the path difference across the beam changes by 2α times
 * the beam radius — the wedge that turns circular fringes into straight ones.
 *
 * Used by the two-beam interferometers (Michelson, Mach-Zehnder), which tilt a
 * mirror by the same physics to produce the same wedge term in their
 * FringeGeometry. The Fabry-Pérot does not tilt and passes zero.
 *
 * @param tiltUradians - mirror tilt, µrad
 */
export function tiltWedgeNm(tiltUradians: number): number {
  return 2 * tiltUradians * RAD_PER_URAD * BEAM_HALF_WIDTH_NM;
}

/**
 * Total spread of optical path difference across the detector, nm.
 *
 * This is what decides whether there is a *pattern* at all. Fringes need the
 * path difference to vary by at least a wavelength somewhere on the screen;
 * below that the whole field sits on one fringe and shows a single flat tone,
 * however high the contrast would be. That is the normal state of a
 * well-aligned interferometer at zero path difference, and it surprises people.
 */
export function opdSpread(geometry: FringeGeometry): number {
  // The corner of a square detector is the extreme angle, at ρ = √2.
  const cornerTan = Math.SQRT2 * geometry.apertureTanTheta;
  const cornerCosine = 1 / Math.sqrt(1 + cornerTan * cornerTan);
  return (
    Math.abs(geometry.ringOpdNm) * (1 - cornerCosine) + 2 * Math.abs(geometry.tiltXNm) + 2 * Math.abs(geometry.tiltYNm)
  );
}

/**
 * Intensity of two recombining beams:
 *
 *      I = I_A + I_B + 2 √(I_A I_B) · V · cos δ
 *
 * `visibility` folds together the source's coherence envelope and any blanket
 * contrast loss. When it reaches 0 the cosine vanishes and the two beams simply
 * add their powers — light, but no fringes.
 *
 * @param opdNm - optical path difference at this point, nm
 * @param wavelengthNm - wavelength of the spectral group, nm
 * @param terms - the two routes' intensities and any fixed phase offset
 * @param visibility - fringe contrast at this OPD, 0–1
 * @internal Exported for unit tests; not part of the application API.
 */
export function twoBeamIntensity(opdNm: number, wavelengthNm: number, terms: TwoBeamTerms, visibility: number): number {
  const phase = (TWO_PI * opdNm) / wavelengthNm + terms.extraPhaseRad;
  const interference = 2 * Math.sqrt(terms.intensityA * terms.intensityB) * visibility * Math.cos(phase);
  return terms.intensityA + terms.intensityB + interference;
}

/**
 * Peak transmission of a lossy Fabry-Perot cavity, (T / (1 − R))².
 *
 * With absorbing mirrors T = 1 − R − A, so the peaks fall away sharply as R
 * approaches 1 at fixed A: a high-finesse etalon made from lossy coatings is
 * sharp but dim, which is the practical trade-off in real instruments.
 */
export function airyPeakTransmission(reflectance: number, absorptance: number): number {
  const transmittance = Math.max(0, 1 - reflectance - absorptance);
  const denominator = 1 - reflectance;
  if (denominator <= 0) {
    return 0;
  }
  const ratio = transmittance / denominator;
  return ratio * ratio;
}

/**
 * Coefficient of finesse F = 4R/(1 − R)², the sharpness parameter of the Airy
 * distribution. It grows without bound as R → 1.
 * @internal Exported for unit tests; not part of the application API.
 */
export function coefficientOfFinesse(reflectance: number): number {
  const denominator = 1 - reflectance;
  return denominator <= 0 ? Number.POSITIVE_INFINITY : (4 * reflectance) / (denominator * denominator);
}

/**
 * Reflective finesse F = π√R/(1 − R): the ratio of peak spacing to peak width,
 * i.e. how many distinguishable positions there are within one free spectral
 * range. This is the number quoted on an etalon's data sheet.
 */
export function reflectiveFinesse(reflectance: number): number {
  const denominator = 1 - reflectance;
  return denominator <= 0 ? Number.POSITIVE_INFINITY : (Math.PI * Math.sqrt(reflectance)) / denominator;
}

/**
 * Transmitted intensity of a Fabry-Perot cavity — the Airy distribution:
 *
 *      I = I_peak / ( 1 + F sin²(δ/2) )
 *
 * Low R gives a broad cos²-like ripple; high R leaves narrow spikes separated by
 * near-darkness, because only wavelengths that survive hundreds of round trips
 * in phase get through.
 *
 * `contrast` interpolates toward the incoherent average, standing in for the
 * finite coherence of the source.
 *
 * @param opdNm - round-trip optical path difference at this point, nm
 * @param wavelengthNm - wavelength of the spectral group, nm
 * @param terms - mirror reflectance, absorptance and any fixed phase offset
 * @param contrast - fringe contrast, 0–1
 * @internal Exported for unit tests; not part of the application API.
 */
export function airyIntensity(opdNm: number, wavelengthNm: number, terms: MultiBeamTerms, contrast: number): number {
  const delta = (TWO_PI * opdNm) / wavelengthNm + terms.extraPhaseRad;
  const coefficient = coefficientOfFinesse(terms.reflectance);
  const sine = Math.sin(delta / 2);
  const peak = airyPeakTransmission(terms.reflectance, terms.absorptance);
  const airy = peak / (1 + coefficient * sine * sine);

  if (contrast >= 1) {
    return airy;
  }
  // The incoherent limit: the mean of the Airy function over δ, which is
  // peak / √(1 + F).
  const mean = peak / Math.sqrt(1 + coefficient);
  return mean + contrast * (airy - mean);
}

/**
 * Intensity for either kind of interference. Multi-beam rings are averaged over
 * `opdHalfRangeNm` either side of the path difference; two-beam fringes are
 * always wide enough to sample.
 */
export function interferenceIntensity(
  opdNm: number,
  opdHalfRangeNm: number,
  wavelengthNm: number,
  terms: InterferenceTerms,
  visibility: number,
): number {
  return terms.kind === "two-beam"
    ? twoBeamIntensity(opdNm, wavelengthNm, terms, visibility)
    : airyMeanIntensity(opdNm, opdHalfRangeNm, wavelengthNm, terms, visibility);
}

/**
 * ∫ dx / (1 + F sin²x) from `center − halfRange` to `center + halfRange`, with
 * `root` = √(1 + F).
 *
 * The antiderivative is the angle of the vector (cos x, root·sin x), over `root`.
 * Taking the angle between the vectors at the two ends directly, from their cross
 * and dot products, needs one arctangent instead of two tangents and two
 * arctangents, which matters in the renderer's inner loop.
 */
function airyIntegral(center: number, halfRange: number, root: number): number {
  // Every π of range adds exactly π to the angle; what is left is a principal value.
  const wholePeriods = Math.floor((2 * halfRange) / Math.PI);
  const width = 2 * halfRange - wholePeriods * Math.PI;
  const cosWidth = Math.cos(width);
  const cosTwiceCenter = Math.cos(2 * center - wholePeriods * Math.PI);
  const cross = root * Math.sin(width);
  const dot = (cosWidth + cosTwiceCenter + root * root * (cosWidth - cosTwiceCenter)) / 2;
  return (wholePeriods * Math.PI + Math.atan2(cross, dot)) / root;
}

/**
 * Mean of {@link airyIntensity} over a range of path difference.
 *
 * At high finesse a ring can be far narrower than one cell of the renderer's
 * grid, so a single sample at the cell's centre usually misses it and the ring
 * breaks into dots. The Airy function has a closed-form integral, so the cell's
 * true average costs no extra samples: a ring too narrow to resolve comes out
 * dimmer but unbroken.
 *
 * @param opdNm - round-trip optical path difference at the centre of the range, nm
 * @param opdHalfRangeNm - how far the range extends either side of it, nm
 * @param wavelengthNm - wavelength of the spectral group, nm
 * @param terms - mirror reflectance, absorptance and any fixed phase offset
 * @param contrast - fringe contrast, 0–1
 * @internal Exported for unit tests; not part of the application API.
 */
export function airyMeanIntensity(
  opdNm: number,
  opdHalfRangeNm: number,
  wavelengthNm: number,
  terms: MultiBeamTerms,
  contrast: number,
): number {
  const halfRange = (Math.PI * opdHalfRangeNm) / wavelengthNm;
  if (halfRange < MIN_AVERAGED_HALF_RANGE_RAD) {
    return airyIntensity(opdNm, wavelengthNm, terms, contrast);
  }
  const center = (Math.PI * opdNm) / wavelengthNm + terms.extraPhaseRad / 2;
  const root = Math.sqrt(1 + coefficientOfFinesse(terms.reflectance));
  const peak = airyPeakTransmission(terms.reflectance, terms.absorptance);
  const airy = (peak * airyIntegral(center, halfRange, root)) / (2 * halfRange);
  const mean = peak / root;
  return mean + contrast * (airy - mean);
}

/**
 * Total intensity at detector point (u, v), summed over the source's spectral
 * groups. Returns the per-group intensities through `out` so the caller can
 * weight them by colour; the return value is the total.
 *
 * @param spec - the pattern description
 * @param u - horizontal detector coordinate, −1 to +1
 * @param v - vertical detector coordinate, −1 to +1
 * @param out - array of at least `spec.groups.length` entries, filled with each
 *              group's weighted intensity
 */
export function intensityAt(spec: FringeSpec, u: number, v: number, out: Float64Array): number {
  return intensityAtOpd(spec, opticalPathDifference(spec.geometry, u, v), out);
}

/**
 * Total intensity wherever the path difference is `opdNm`. Position on the
 * detector matters only through the path difference, so an average over the
 * detector can be taken over this one variable instead of two.
 *
 * @param out - filled as by {@link intensityAt}
 */
export function intensityAtOpd(spec: FringeSpec, opdNm: number, out: Float64Array): number {
  const terms = spec.terms;
  let total = 0;
  let index = 0;

  for (const group of spec.groups) {
    const groupOpdNm = opdNm + group.opdOffsetNm;
    const envelopeOpdNm = opdNm + (group.envelopeOffsetNm ?? group.opdOffsetNm);
    const visibility = spec.contrast * lineVisibility(envelopeOpdNm, group.wavelengthNm, group.bandwidthNm);
    const intensity = interferenceIntensity(groupOpdNm, 0, group.wavelengthNm, terms, visibility);

    const weighted = intensity * group.weight * spec.exposure;
    out[index++] = weighted;
    total += weighted;
  }

  return total;
}

/**
 * Intensity on the optical axis — the value a point detector at the centre of
 * the pattern would read. Screens use this for their numeric readouts and, in
 * the Mach-Zehnder, to decide where single photons land.
 */
function axialIntensity(spec: FringeSpec): number {
  const scratch = new Float64Array(spec.groups.length);
  return intensityAt(spec, 0, 0, scratch);
}

/**
 * Intensity along a horizontal cut through the centre of the detector: `v = 0`,
 * `u` running −1 to +1, sampled at pixel centres the same way the renderer
 * samples its grid.
 *
 * This is the trace a slit detector scanned across the pattern would record, and
 * it is what turns the image into a measurement — the depth of the modulation
 * *is* the visibility, and the number of ripples *is* the fringe count. It lives
 * here rather than in the plotting node so that it stays a pure function of a
 * {@link FringeSpec}, testable without a canvas, like the rest of the physics.
 *
 * @param spec - the pattern description
 * @param sampleCount - number of points across the detector
 * @param out - optional buffer of at least `sampleCount` entries to fill
 * @returns the filled buffer
 */
export function intensityProfile(spec: FringeSpec, sampleCount: number, out?: Float64Array): Float64Array {
  const result = out && out.length >= sampleCount ? out : new Float64Array(sampleCount);
  const scratch = new Float64Array(spec.groups.length);

  for (let i = 0; i < sampleCount; i++) {
    const u = (2 * (i + 0.5)) / sampleCount - 1;
    result[i] = intensityAt(spec, u, 0, scratch);
  }

  return result;
}

InterferometryLabNamespace.register("fringeIntensity", {
  axialCosine,
  opticalPathDifference,
  opdHalfRangeOverCell,
  tiltWedgeNm,
  opdSpread,
  twoBeamIntensity,
  airyPeakTransmission,
  coefficientOfFinesse,
  reflectiveFinesse,
  airyIntensity,
  airyMeanIntensity,
  interferenceIntensity,
  intensityAt,
  intensityAtOpd,
  axialIntensity,
  intensityProfile,
});
