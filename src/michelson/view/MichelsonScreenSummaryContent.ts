/**
 * MichelsonScreenSummaryContent.ts
 *
 * The accessible screen summary read by screen readers.
 *
 * The "current details" paragraph is live: it reports the source, the path
 * difference, the fringe contrast, and — crucially — what *kind* of pattern is
 * on the detector. A sighted user can see at a glance whether the fringes are
 * rings, bars, or gone entirely; naming it is how a non-visual user gets the
 * same information, and it is the one thing the numbers alone do not convey.
 */

import { DerivedProperty, DynamicProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { classifyFringePattern } from "../../common/model/fringePattern.js";
import { lengthProperty, percentProperty } from "../../common/view/formatters.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { MichelsonModel } from "../model/MichelsonModel.js";

export class MichelsonScreenSummaryContent extends ScreenSummaryContent {
  public constructor(model: MichelsonModel) {
    const strings = StringManager.getInstance();
    const a11y = strings.getMichelsonA11yStrings();
    const common = strings.getCommonStrings();

    // The source's localized name, picked from the common string group by the
    // current SourceType. Swapping which Property is being read when the source
    // changes — and tracking the new Property through locale switches — is what
    // DynamicProperty is for, instead of a DerivedProperty over all six labels.
    const sourceNameProperty = new DynamicProperty(model.lightSource.sourceTypeProperty, {
      derive: (type) => type.labelStringProperty(common),
    });

    const patternProperty = new DerivedProperty(
      [
        model.fringeSpecProperty,
        a11y.patternRingsStringProperty,
        a11y.patternStraightStringProperty,
        a11y.patternUniformStringProperty,
        a11y.patternWashedOutStringProperty,
      ],
      (spec, rings, straight, uniform, none) => ({ rings, straight, uniform, none })[classifyFringePattern(spec)],
    );

    const currentDetailsProperty = new DerivedProperty(
      [
        a11y.currentDetailsStringProperty,
        sourceNameProperty,
        lengthProperty(model.lightSource.meanWavelengthProperty, 1),
        lengthProperty(model.pathDifferenceProperty, 1),
        percentProperty(model.visibilityProperty, 0),
        patternProperty,
      ],
      (pattern, source, wavelength, pathDifference, visibility, patternName) =>
        StringUtils.fillIn(pattern, {
          source,
          wavelength,
          pathDifference,
          visibility,
          pattern: patternName,
        }),
    );

    super({
      playAreaContent: a11y.screenSummary.playAreaStringProperty,
      controlAreaContent: a11y.screenSummary.controlAreaStringProperty,
      currentDetailsContent: currentDetailsProperty,
      interactionHintContent: a11y.screenSummary.interactionHintStringProperty,
    });
  }
}
