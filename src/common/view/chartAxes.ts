/**
 * chartAxes.ts
 *
 * The numbers on the sim's analysis charts: a few values up the left side, and
 * the two ends of the horizontal axis on the same line as its label.
 *
 * Two of the three charts rescale themselves to suit the source or the cavity.
 * Without the ends marked, nothing on the chart says that it has, and nothing can
 * be measured from it.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import type { ChartTransform } from "scenerystack/bamboo";
import { HBox, HStrut, Node, Text } from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import InterferometryLabColors from "../../InterferometryLabColors.js";
import { CHART_AXES_SETTINGS, LABEL_FONT_SIZE } from "../../InterferometryLabConstants.js";

/**
 * Width kept free to the left of a chart for its value labels, view pixels. The
 * plot itself is this much narrower than the space it is given.
 */
export const VALUE_LABEL_GUTTER: number = CHART_AXES_SETTINGS.VALUE_LABEL_GUTTER;

/** A number, or other small print, in the axis colour. */
export function createAxisText(text: string | TReadOnlyProperty<string>, maxWidth: number | null = null): Text {
  return new Text(text, {
    font: new PhetFont(LABEL_FONT_SIZE - 1),
    fill: InterferometryLabColors.plotAxisColorProperty,
    maxWidth,
  });
}

/**
 * Labels for whole-number values of the vertical axis, drawn in the gutter to the
 * left of the chart rectangle.
 */
export function createValueLabels(chartTransform: ChartTransform, values: readonly number[]): Node {
  return new Node({
    children: values.map((value) => {
      const label = createAxisText(value.toString());
      label.right = -CHART_AXES_SETTINGS.VALUE_LABEL_MARGIN;
      label.centerY = chartTransform.modelToViewY(value);
      return label;
    }),
  });
}

/**
 * The line under a chart: the value at its left end, what the axis measures, and
 * the value at its right end.
 *
 * @param width - full width of the chart, including the value-label gutter
 */
export function createHorizontalAxisRow(minText: Text, axisLabel: Text, maxText: Text, width: number): Node {
  const row = new HBox({
    justify: "spaceBetween",
    spacing: CHART_AXES_SETTINGS.ROW_SPACING,
    preferredWidth: width - VALUE_LABEL_GUTTER,
    children: [minText, axisLabel, maxText],
    x: VALUE_LABEL_GUTTER,
  });
  // Wrapped in a plain Node: the chart's layout box would shrink a resizable row
  // to its smallest width and pull the end values in from the ends.
  return new Node({ children: [new HStrut(width), row] });
}
