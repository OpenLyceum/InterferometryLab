/**
 * refractiveIndex.ts
 *
 * Refractive index of the media a beam can pass through, and the optical path
 * length (OPL) each one adds.
 *
 * The whole simulation reduces to one quantity — the optical path difference
 * between two routes — so every element here answers the same question: how many
 * nanometres of vacuum is this piece of glass or gas worth?
 */

import { roundSymmetric } from "scenerystack/dot";
import { AIR_INDEX_STP, STANDARD_PRESSURE_KPA, STANDARD_TEMPERATURE_K } from "../../InterferometryLabConstants.js";
import InterferometryLabNamespace from "../../InterferometryLabNamespace.js";
import type { DispersiveOffsets } from "./FringeSpec.js";

/**
 * Sellmeier coefficients for Schott N-BK7, the standard borosilicate crown used
 * for beam splitters and sample slides. λ is in micrometres in this formula.
 */
const BK7_TERMS = [
  { b: 1.03961212, c: 0.00600069867 },
  { b: 0.231792344, c: 0.0200179144 },
  { b: 1.01046945, c: 103.560653 },
] as const;

/**
 * Refractive index of N-BK7 glass at the given wavelength, from the three-term
 * Sellmeier equation
 *
 *      n² − 1 = Σᵢ Bᵢ λ² / (λ² − Cᵢ)
 *
 * Dispersion is the point of using the real formula rather than a constant: it
 * is what destroys white-light fringes in an uncompensated Michelson.
 *
 * @param wavelengthNm - vacuum wavelength, nm
 * @internal Exported for unit tests; not part of the application API.
 */
export function bk7Index(wavelengthNm: number): number {
  const um2 = (wavelengthNm / 1000) ** 2;
  let nSquared = 1;
  for (const term of BK7_TERMS) {
    nSquared += (term.b * um2) / (um2 - term.c);
  }
  return Math.sqrt(nSquared);
}

/**
 * Group index of N-BK7 at the given wavelength, n_g = n − λ dn/dλ, differentiated
 * from the Sellmeier equation. A short wave train — and so the envelope of a
 * broadband source's fringes — crosses the glass at c/n_g rather than c/n.
 *
 * @param wavelengthNm - vacuum wavelength, nm
 * @internal Exported for unit tests; not part of the application API.
 */
export function bk7GroupIndex(wavelengthNm: number): number {
  const um2 = (wavelengthNm / 1000) ** 2;
  let slope = 0;
  for (const term of BK7_TERMS) {
    slope += (term.b * term.c * um2) / (um2 - term.c) ** 2;
  }
  const index = bk7Index(wavelengthNm);
  return index + slope / index;
}

/**
 * Refractive index of a gas at the given pressure and temperature, from the
 * Gladstone-Dale relation: the refractivity (n − 1) of a dilute gas is
 * proportional to its number density, so
 *
 *      n − 1 = (n_STP − 1) · (P / P_STP) · (T_STP / T)
 *
 * This is the law a student verifies by counting fringes while evacuating a
 * cell: N fringes over a cell of length L means n − 1 = N λ / 2L.
 *
 * @param pressureKPa - absolute gas pressure, kPa
 * @param temperatureK - gas temperature, K
 * @param indexAtSTP - index of the gas at 0 °C and 1 atm (defaults to dry air)
 */
export function gasIndex(pressureKPa: number, temperatureK: number, indexAtSTP: number = AIR_INDEX_STP): number {
  const refractivity =
    (indexAtSTP - 1) * (pressureKPa / STANDARD_PRESSURE_KPA) * (STANDARD_TEMPERATURE_K / temperatureK);
  return 1 + refractivity;
}

/**
 * Extra optical path length introduced by inserting a plane-parallel plate into
 * a beam, relative to the empty path it replaces:
 *
 *      ΔOPL(θ) = t · ( √(n² − sin²θ) − cos θ )
 *
 * At normal incidence this is the familiar t(n − 1). Tilting the plate makes the
 * beam take a longer route through it, which is how a sample slide is used to
 * sweep fringes continuously rather than in jumps.
 *
 * @param thicknessNm - plate thickness along its normal, nm
 * @param index - refractive index of the plate
 * @param incidenceRad - angle between the beam and the plate normal, radians
 */
export function plateOpticalPathDelta(thicknessNm: number, index: number, incidenceRad: number): number {
  const sinTheta = Math.sin(incidenceRad);
  const inside = index * index - sinTheta * sinTheta;
  // Total external reflection is impossible for n ≥ 1, but guard the sqrt anyway.
  const transmitted = inside > 0 ? Math.sqrt(inside) : 0;
  return thicknessNm * (transmitted - Math.cos(incidenceRad));
}

/**
 * Optical path length added by a column of gas of the given length, relative to
 * the same length of vacuum.
 *
 * @param lengthNm - geometric length of the gas column, nm
 * @param index - refractive index of the gas
 */
export function mediumOpticalPathDelta(lengthNm: number, index: number): number {
  return lengthNm * (index - 1);
}

/**
 * Path offsets left over when a Michelson's beam splitter substrate is *not*
 * compensated.
 *
 * One arm crosses the splitter substrate twice more than the other. Most of that
 * extra glass is absorbed into where the movable mirror's zero sits: an operator
 * moves the mirror until the fringes are strongest, which cancels the glass's
 * *group* delay at the source's central wavelength, and then calls the bright
 * fringe there zero. What cannot be dialled out is the dispersion. The group
 * delay varies across the source's band, so different colours have their fringes
 * at different mirror positions, and a broad enough band shows none at all.
 * Inserting the compensator plate puts identical glass in the other arm and
 * cancels it.
 *
 * At the reference wavelength the phase offset is a whole number of wavelengths,
 * so a single-line source shows the same pattern with or without the plate.
 *
 * @param wavelengthNm - wavelength of the group being evaluated, nm
 * @param referenceNm - the source's central wavelength, nm
 * @param substrateThicknessNm - beam splitter substrate thickness, nm
 */
export function uncompensatedDispersionOffsets(
  wavelengthNm: number,
  referenceNm: number,
  substrateThicknessNm: number,
): DispersiveOffsets {
  const glassNm = 2 * substrateThicknessNm;
  const referenceGroupIndex = bk7GroupIndex(referenceNm);

  // Distance from the strongest-fringe position to the nearest bright fringe.
  const referencePhaseOpdNm = glassNm * (bk7Index(referenceNm) - referenceGroupIndex);
  const zeroShiftNm = referencePhaseOpdNm - referenceNm * roundSymmetric(referencePhaseOpdNm / referenceNm);

  return {
    opdOffsetNm: glassNm * (bk7Index(wavelengthNm) - referenceGroupIndex) - zeroShiftNm,
    envelopeOffsetNm: glassNm * (bk7GroupIndex(wavelengthNm) - referenceGroupIndex) - zeroShiftNm,
  };
}

InterferometryLabNamespace.register("refractiveIndex", {
  bk7Index,
  bk7GroupIndex,
  gasIndex,
  plateOpticalPathDelta,
  mediumOpticalPathDelta,
  uncompensatedDispersionOffsets,
});
