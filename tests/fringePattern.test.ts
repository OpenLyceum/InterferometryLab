/**
 * fringePattern.test.ts
 *
 * That the words used for the pattern match what is on the detector, including
 * where the control settings alone would suggest something else.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import { Property } from "scenerystack/axon";
import { Color } from "scenerystack/scenery";
import { describe, expect, it } from "vitest";
import type { FringeSpec } from "../src/common/model/FringeSpec.js";
import { classifyFringePattern } from "../src/common/model/fringePattern.js";
import { SourceType } from "../src/common/model/SourceType.js";
import { IntensityProfileNode } from "../src/common/view/IntensityProfileNode.js";
import { StringManager } from "../src/i18n/StringManager.js";
import { MachZehnderModel } from "../src/mach-zehnder/model/MachZehnderModel.js";
import { MichelsonModel } from "../src/michelson/model/MichelsonModel.js";

const kindOf = (model: MichelsonModel) => classifyFringePattern(model.fringeSpecProperty.value);

describe("classifyFringePattern", () => {
  it("names the Michelson's rings, its flat field and its bars", () => {
    const model = new MichelsonModel();
    expect(kindOf(model)).toBe("rings");
    model.zeroTheArms();
    expect(kindOf(model)).toBe("uniform");
    model.tiltVerticalProperty.value = 60;
    expect(kindOf(model)).toBe("straight");
  });

  it("still calls them rings when a small tilt only moves their centre", () => {
    const model = new MichelsonModel();
    model.coarseOffsetProperty.value = model.coarseOffsetProperty.range.max;
    model.tiltHorizontalProperty.value = 25;
    expect(kindOf(model)).toBe("rings");
  });

  it("finds white-light fringes that a tilt has moved off the centre", () => {
    const model = new MichelsonModel();
    model.lightSource.sourceTypeProperty.value = SourceType.WHITE_LIGHT;
    model.coarseOffsetProperty.value = 1500;
    model.tiltHorizontalProperty.value = 250;
    expect(model.visibilityProperty.value).toBeLessThan(0.08);
    expect(kindOf(model)).toBe("straight");
  });

  it("reports no fringes once the coherence is gone everywhere", () => {
    const model = new MichelsonModel();
    model.lightSource.sourceTypeProperty.value = SourceType.WHITE_LIGHT;
    expect(kindOf(model)).toBe("none");
  });
});

describe("the intensity trace's description", () => {
  const a11y = StringManager.getInstance().getCommonA11yStrings();

  const describeTrace = (specProperty: TReadOnlyProperty<FringeSpec>): string => {
    const node = new IntensityProfileNode([{ specProperty, colorProperty: new Property(new Color("#4fc3f7")) }], {
      width: 64,
      height: 32,
    });
    const paragraph = node.accessibleParagraph as TReadOnlyProperty<string> | string | null;
    const text = typeof paragraph === "string" ? paragraph : (paragraph?.value ?? "");
    node.dispose();
    return text;
  };

  it("tells apart the three reasons for a flat trace", () => {
    const michelson = new MichelsonModel();
    michelson.zeroTheArms();
    expect(describeTrace(michelson.fringeSpecProperty)).toBe(a11y.intensityProfileFlatStringProperty.value);

    michelson.tiltVerticalProperty.value = 60;
    expect(describeTrace(michelson.fringeSpecProperty)).toBe(a11y.intensityProfileParallelStringProperty.value);

    const machZehnder = new MachZehnderModel();
    machZehnder.tiltHorizontalProperty.value = 50;
    machZehnder.whichPathProperty.value = true;
    expect(describeTrace(machZehnder.portASpecProperty)).toBe(a11y.intensityProfileNoFringesStringProperty.value);
  });
});
