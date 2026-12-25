import { TRANSMISSION_SPECTRUM_NODE_SETTINGS } from "../../InterferometryLabConstants.js";
/**
 * TransmissionSpectrumNode.ts
 *
 * Transmission of the cavity against wavelength, with the source's lines drawn
 * on top of it.
 *
 * The ring pattern shows what the etalon does at one wavelength across many
 * angles; this plot shows what it does at one angle across many wavelengths, and
 * that is the view in which "resolving power" means anything. Two lines are
 * resolved when the cavity's peaks are narrow enough to sit on one and not the
 * other — something you can see happen here as the reflectance rises, and cannot
 * see at all in the rings.
 */

import { DerivedProperty, Multilink, type TReadOnlyProperty, type UnknownMultilink } from "scenerystack/axon";
import { ChartRectangle, ChartTransform, LinePlot } from "scenerystack/bamboo";
import { Bounds2, Range, Vector2 } from "scenerystack/dot";
import { StringUtils } from "scenerystack/phetcommon";
import { Line, Node, Text, VBox } from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import {
  createAxisText,
  createHorizontalAxisRow,
  createValueLabels,
  VALUE_LABEL_GUTTER,
} from "../../common/view/chartAxes.js";
import {
  formatLength,
  lengthProperty,
  lengthStringProperties,
  percentProperty,
  unitProperty,
} from "../../common/view/formatters.js";
import InterferometryLabColors from "../../InterferometryLabColors.js";
import { LABEL_FONT_SIZE, PANEL_CORNER_RADIUS, PM_PER_NM } from "../../InterferometryLabConstants.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { FabryPerotModel } from "../model/FabryPerotModel.js";

/** Points in the even grid under the transmission curve; each peak gets more. */
const SAMPLE_COUNT: number = TRANSMISSION_SPECTRUM_NODE_SETTINGS.SAMPLE_COUNT;

/** How many free spectral ranges the plot spans with a single source line. */
const SPAN_IN_FSR: number = TRANSMISSION_SPECTRUM_NODE_SETTINGS.SPAN_IN_FSR;

/**
 * With two lines the plot zooms in to this multiple of their separation, so the
 * question the screen is asking — are these two peaks distinguishable? — is
 * actually visible. Across a whole free spectral range a picometre-scale pair is
 * a single hairline.
 */
const TWIN_LINE_SPAN_FACTOR: number = TRANSMISSION_SPECTRUM_NODE_SETTINGS.TWIN_LINE_SPAN_FACTOR;

export type TransmissionSpectrumNodeOptions = {
  readonly width: number;
  readonly height: number;
};

export class TransmissionSpectrumNode extends VBox {
  private readonly multilink: UnknownMultilink;
  private readonly resolutionProperty: TReadOnlyProperty<string>;

  /** Half-width of the plotted band, nm. */
  private readonly halfSpanProperty: TReadOnlyProperty<number>;

  /** The screen-reader description, and the Properties feeding it that link the model. */
  private readonly description: ReturnType<typeof describeSpectrum>;

  public constructor(model: FabryPerotModel, options: TransmissionSpectrumNodeOptions) {
    const strings = StringManager.getInstance();
    const fabryPerot = strings.getFabryPerotStrings();

    const plotWidth = options.width - VALUE_LABEL_GUTTER;

    const chartTransform = new ChartTransform({
      viewWidth: plotWidth,
      viewHeight: options.height,
      modelXRange: new Range(-1, 1),
      modelYRange: new Range(0, TRANSMISSION_SPECTRUM_NODE_SETTINGS.CHART_TRANSFORM_RANGE_MAX),
    });

    const chartRectangle = new ChartRectangle(chartTransform, {
      fill: InterferometryLabColors.tableColorProperty,
      stroke: InterferometryLabColors.tableBorderColorProperty,
      cornerXRadius: PANEL_CORNER_RADIUS,
      cornerYRadius: PANEL_CORNER_RADIUS,
    });

    const curve = new LinePlot(chartTransform, [], {
      stroke: InterferometryLabColors.plotTraceColorProperty,
      lineWidth: TRANSMISSION_SPECTRUM_NODE_SETTINGS.CURVE_LINE_WIDTH,
    });

    // Vertical markers for the source's lines, drawn full height so it is
    // obvious which peaks they do and do not land on.
    const lineMarkers = new Node();

    const clipped = new Node({
      children: [curve, lineMarkers],
      clipArea: chartRectangle.getShape(),
    });

    const halfSpanProperty = createHalfSpanProperty(model);
    const minText = createAxisText("");
    const maxText = createAxisText("");

    /**
     * Redraws the curve and the markers.
     *
     * The horizontal axis is wavelength, but how much of it is shown follows the
     * free spectral range. The interesting comparison is always "how wide is a
     * peak next to the gap between peaks", and that is a ratio; at a fixed scale
     * the peaks would crowd together or run off the plot whenever the spacing
     * changed. The wavelengths at the two ends are printed under the chart.
     */
    const update = (): void => {
      const centerNm = model.wavelengthProperty.value;
      const halfSpanNm = halfSpanProperty.value;

      minText.string = formatLength(centerNm - halfSpanNm, TRANSMISSION_SPECTRUM_NODE_SETTINGS.AXIS_DECIMALS);
      maxText.string = formatLength(centerNm + halfSpanNm, TRANSMISSION_SPECTRUM_NODE_SETTINGS.AXIS_DECIMALS);

      curve.setDataSet(
        model
          .transmissionCurve(centerNm, halfSpanNm, SAMPLE_COUNT)
          .map((sample) => new Vector2((sample.wavelengthNm - centerNm) / halfSpanNm, sample.transmission)),
      );

      lineMarkers.children = model.linesProperty.value.map((group) => {
        const x = (group.wavelengthNm - centerNm) / halfSpanNm;
        const viewX = chartTransform.modelToViewX(x);
        return new Line(viewX, 0, viewX, options.height, {
          stroke: InterferometryLabColors.valueColorProperty,
          lineWidth: TRANSMISSION_SPECTRUM_NODE_SETTINGS.CHILDREN_LINE_WIDTH,
          lineDash: [
            TRANSMISSION_SPECTRUM_NODE_SETTINGS.UPDATE_LINE_DASH_DASH,
            TRANSMISSION_SPECTRUM_NODE_SETTINGS.CONSTRUCTOR_UPDATE_LINE_DASH_DASH,
          ],
        });
      });
    };

    const multilink = Multilink.multilinkAny(
      [model.fringeSpecProperty, halfSpanProperty, ...lengthStringProperties()],
      update,
    );

    const chart = new Node({
      children: [chartRectangle, clipped, createValueLabels(chartTransform, [0, 1])],
      localBounds: new Bounds2(-VALUE_LABEL_GUTTER, 0, plotWidth, options.height),
    });

    const title = new Text(fabryPerot.spectrumStringProperty, {
      font: new PhetFont({ size: LABEL_FONT_SIZE, weight: "bold" }),
      fill: InterferometryLabColors.textColorProperty,
    });

    const axisRow = createHorizontalAxisRow(
      minText,
      createAxisText(strings.getCommonStrings().wavelengthStringProperty),
      maxText,
      options.width,
    );

    const resolutionProperty = resolutionTextProperty(model);
    const resolutionLabel = new Text(resolutionProperty, {
      font: new PhetFont(LABEL_FONT_SIZE),
      fill: InterferometryLabColors.textColorProperty,
      maxWidth: options.width,
      visibleProperty: model.twinLineProperty,
    });

    const description = describeSpectrum(model, halfSpanProperty);

    super({
      spacing: TRANSMISSION_SPECTRUM_NODE_SETTINGS.CONSTRUCTOR_SPACING,
      align: "center",
      children: [title, chart, axisRow, resolutionLabel],
      accessibleParagraph: description.paragraphProperty,
    });
    this.multilink = multilink;
    this.resolutionProperty = resolutionProperty;
    this.halfSpanProperty = halfSpanProperty;
    this.description = description;
  }

  public override dispose(): void {
    this.multilink.dispose();
    this.resolutionProperty.dispose();
    super.dispose();
    this.description.paragraphProperty.dispose();
    for (const part of this.description.parts) {
      part.dispose();
    }
    this.halfSpanProperty.dispose();
  }
}

/** Half-width of the plotted band of wavelengths, nm. */
function createHalfSpanProperty(model: FabryPerotModel): TReadOnlyProperty<number> {
  return new DerivedProperty(
    [
      model.freeSpectralRangeProperty,
      model.resolutionLimitProperty,
      model.twinLineProperty,
      model.lineSeparationProperty,
    ],
    (fsrNm, limitPm, twinLine, separationPm) => {
      const fullSpanNm = (SPAN_IN_FSR * fsrNm) / 2;
      // Zoomed in on the pair when there is one, but never wider than the free
      // spectral range — beyond that the neighbouring order wraps into view and
      // the picture stops meaning anything.
      return twinLine
        ? Math.min(fullSpanNm, (TWIN_LINE_SPAN_FACTOR * Math.max(separationPm, limitPm)) / PM_PER_NM / 2)
        : fullSpanNm;
    },
  );
}

/**
 * The curve in words: how high, how wide and how far apart its peaks are, and
 * where the source sits on them. Returns every Property that links the model, so
 * that disposing of the node can let go of all of them.
 */
function describeSpectrum(
  model: FabryPerotModel,
  halfSpanProperty: TReadOnlyProperty<number>,
): {
  readonly paragraphProperty: TReadOnlyProperty<string>;
  readonly parts: readonly TReadOnlyProperty<unknown>[];
} {
  const decimals = TRANSMISSION_SPECTRUM_NODE_SETTINGS.AXIS_DECIMALS;
  const a11y = StringManager.getInstance().getFabryPerotA11yStrings();
  const units = StringManager.getInstance().getUnitStrings();

  const minProperty = new DerivedProperty(
    [model.wavelengthProperty, halfSpanProperty],
    (centerNm, halfSpanNm) => centerNm - halfSpanNm,
  );
  const maxProperty = new DerivedProperty(
    [model.wavelengthProperty, halfSpanProperty],
    (centerNm, halfSpanNm) => centerNm + halfSpanNm,
  );
  // Derived from the spec as well, because the transmission depends on everything in it.
  const transmissionProperty = new DerivedProperty(
    [model.wavelengthProperty, model.fringeSpecProperty],
    (wavelengthNm) => model.transmissionAt(wavelengthNm),
  );
  const texts = [
    lengthProperty(minProperty, decimals),
    lengthProperty(maxProperty, decimals),
    percentProperty(model.peakTransmissionProperty, 0),
    unitProperty(model.resolutionLimitProperty, units.picometersStringProperty, 1),
    lengthProperty(model.freeSpectralRangeProperty, decimals),
    percentProperty(transmissionProperty, 0),
  ] as const;

  const paragraphProperty = new DerivedProperty(
    [a11y.spectrumStringProperty, ...texts],
    (pattern, min, max, peak, width, spacing, transmission) =>
      StringUtils.fillIn(pattern, { min, max, peak, width, spacing, transmission }),
  );

  return { paragraphProperty, parts: [...texts, minProperty, maxProperty, transmissionProperty] };
}

/** "The two lines are (not) resolved", following the model's own criterion. */
function resolutionTextProperty(model: FabryPerotModel): TReadOnlyProperty<string> {
  const fabryPerot = StringManager.getInstance().getFabryPerotStrings();
  return new DerivedProperty(
    [model.resolvedProperty, fabryPerot.resolvedStringProperty, fabryPerot.unresolvedStringProperty],
    (resolved, resolvedText, unresolvedText) => (resolved ? resolvedText : unresolvedText),
  );
}
