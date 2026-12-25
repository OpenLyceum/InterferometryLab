/**
 * opticDrawing.test.ts
 *
 * The parts of the drawing that carry physics: optics tilted so that the light
 * drawn around them obeys the law of reflection, and wavelengths drawn in a hue
 * an eye would recognise.
 */

import { Vector2 } from "scenerystack/dot";
import { describe, expect, it } from "vitest";
import { rotationForReflection } from "../src/common/view/opticNodes.js";
import { wavelengthToLinearRgb } from "../src/common/view/spectralColor.js";

const RIGHT = new Vector2(1, 0);
const UP = new Vector2(0, -1);

describe("rotationForReflection", () => {
  it("turns each beam on the tables the way it is drawn", () => {
    for (const [incoming, outgoing] of [
      [RIGHT, UP],
      [UP, RIGHT],
    ] as const) {
      // The reflecting face points towards −y before the rotation.
      const normal = new Vector2(0, -1).rotated(rotationForReflection(incoming, outgoing));
      const reflected = incoming.minus(normal.timesScalar(2 * incoming.dot(normal)));
      expect(reflected.x).toBeCloseTo(outgoing.x, 12);
      expect(reflected.y).toBeCloseTo(outgoing.y, 12);
      // The light arrives on the reflecting face, not on the mount behind it.
      expect(incoming.dot(normal)).toBeLessThan(0);
    }
  });

  it("draws a splitter that sends rightward light up as a rising diagonal", () => {
    expect(rotationForReflection(RIGHT, UP)).toBeCloseTo(-Math.PI / 4, 12);
  });
});

describe("wavelengthToLinearRgb", () => {
  it("keeps deep red red out to the end of the wavelength range", () => {
    for (let wavelengthNm = 660; wavelengthNm <= 710; wavelengthNm += 5) {
      const [red, green, blue] = wavelengthToLinearRgb(wavelengthNm);
      expect(red).toBeGreaterThan(0);
      expect(green / red).toBeLessThan(0.01);
      expect(blue / red).toBeLessThan(0.01);
    }
  });

  it("fades with no jump where the hue is held", () => {
    const [before] = wavelengthToLinearRgb(680);
    const [after] = wavelengthToLinearRgb(680.01);
    expect(after).toBeCloseTo(before, 3);
    expect(wavelengthToLinearRgb(700)[0]).toBeLessThan(before);
  });
});
