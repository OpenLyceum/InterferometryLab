# Interferometry Lab — Implementation Notes

Architecture and the decisions behind it, for maintainers. The physics is in [model.md](model.md).

## Architecture

Three screens (`src/michelson/`, `src/mach-zehnder/`, `src/fabry-perot/`), each a model plus a
view, share one light-source model, one physics layer and one renderer under `src/common/`. Every
screen model is a set of Properties whose derived output is a `FringeSpec`; the view draws the
optical table, the detector (`FringePatternNode`) and the analysis chart from it. Everything in
the model is in nanometres; controls that read µm or mm convert with `UnitConversionProperty`.

### Source layout

```
src/
  InterferometryLabColors.ts       ProfileColorProperty entries
  InterferometryLabConstants.ts    every named magnitude, in SI or nm
  InterferometryLabNamespace.ts    namespace registration
  preferences/                     ?showOpticalPath query parameter + Preferences dialog
  common/
    TimeModel.ts                   template-owned play/pause clock
    model/
      FringeSpec.ts                the model → renderer contract
      fringeIntensity.ts           pure per-point interference maths
      fringePattern.ts             names the kind of pattern, for descriptions
      spectrum.ts                  coherence, line splitting, visibility
      refractiveIndex.ts           gases, N-BK7 Sellmeier, tilted plates
      LightSourceModel.ts          source selection → spectrum
      SourceType.ts
    view/
      FringePatternNode.ts         the renderer
      IntensityProfileNode.ts      intensity across a cut through the detector
      chartAxes.ts                 axis numbers shared by the charts
      DetectorScreenNode.ts        bezelled detector + overlay layer
      OpticalTableNode.ts          breadboard background
      BeamPathNode.ts              a beam: bright core in a soft halo
      opticNodes.ts                mirror / splitter / cell / lens factories
      spectralColor.ts             CIE XYZ colour pipeline
      sourceColor.ts               spectrum → beam colour
      LightSourcePanel.ts          shared source controls
      InterferometryLabKeyboardHelpContent.ts
      InterferometryLabNumberControl.ts, ReadoutBlock.ts, TitledPanel.ts,
      controlFactory.ts, formatters.ts
  michelson/ | mach-zehnder/ | fabry-perot/
      model/  view/                one folder per screen
```

### The central abstraction: FringeSpec

Three quite different instruments share one renderer. They do it through
[`src/common/model/FringeSpec.ts`](../src/common/model/FringeSpec.ts), which is the contract
between a screen's model and the detector:

```ts
type FringeSpec = {
  geometry: FringeGeometry;              // how path difference varies over the detector
  groups:   readonly FringeGroup[];      // the source spectrum, ready to render
  terms:    TwoBeamTerms | MultiBeamTerms;   // how the light recombines
  contrast: number;                      // blanket visibility multiplier
  exposure: number;                      // display gain
};
```

Each screen's model reduces its whole optical layout — arm lengths, mirror tilts, inserted
samples, cavity spacing — to one of these. The renderer knows nothing about mirrors or beam
splitters; it evaluates this description per pixel.

Two things fall out of that boundary and both were the reason for drawing it:

1. **The physics is a pure function of plain data.** `fringeIntensity.ts` takes a spec and a
   position and returns an intensity, with no Scenery dependency anywhere. The unit tests
   exercise exactly the code the screens run.
2. **Adding an instrument does not touch the renderer.** A fourth interferometer would be a new
   model that emits a `FringeSpec`.

`FringeGroup` carries a per-colour path offset (`opdOffsetNm`) as well as the spectral group.
That exists because dispersion is real: uncompensated glass in one arm is worth a different
number of wavelengths to red light than to blue, so a single global path difference cannot
describe the instrument. An optional second offset (`envelopeOffsetNm`) centres the coherence envelope,
which follows the group index rather than the phase index; without dispersion the two are equal and it
is left out.

## Key design decisions

### Rendering on the CPU, not in a shader

A per-pixel intensity formula is a natural fit for a fragment shader, and this one would suit
one well. It is not used. Measured on a 2020-era laptop, at a 240 × 240 sample grid:

| Case | Time per frame |
|---|---|
| Monochromatic (1 spectral group) | ≈ 3–4 ms |
| Broadband (12 groups) | ≈ 24 ms |

A monochromatic frame is comfortably inside the 16 ms budget, and that is the case that has to
stay smooth — it is what is on screen while a slider is being dragged. More than six groups are handled
by dropping to a 120 × 120 grid (a quarter of the pixels, ≈ 6 ms); fringes that broad are
low-contrast and blurred, so the lost resolution is not visible. A filtered lamp of up to 18 nm uses
six groups and keeps the fine grid.

Against that, staying on the CPU keeps the physics in one testable TypeScript module instead of
duplicated into GLSL, and there is no WebGL context to lose or fall back from. If a future screen
needs more, `FringePatternNode` is the only file that would change.

**Loop shape.** The render loop runs pixel-outer, group-inner, over a plan built once per
repaint. Path difference depends only on position, so it is computed once per pixel and shared by
every colour in the spectrum; the per-group constants (display colour, share of power, exposure,
white balance) are folded into the plan up front. The per-pixel work is then just calls into the
shared physics module.

**Cell averages for the Fabry-Pérot.** At high finesse a ring is far narrower than a grid cell, and
sampling the cell's centre misses most of it: the rings break into dots. `airyMeanIntensity()` averages
the Airy function over the cell's range of path difference instead, using its closed-form integral, so a
ring too narrow to resolve comes out dim but unbroken. The model's `exposure` then brightens the pattern
when that happens. Two-beam fringes are always wide enough to sample.

**Canvas placement.** The sample pixels are uploaded to a reusable offscreen canvas with
`putImageData`, then drawn into Scenery's canvas with `drawImage`. The latter respects the
node's translation, scale, clipping and opacity; writing pixels directly to Scenery's canvas
would ignore those effects and place the image at the display origin. Both `FringePatternNode`
and Mach-Zehnder's `PhotonMarksNode` keep `canvasBounds` under component control
(`StrictOmit<CanvasNodeOptions, "canvasBounds">`), always setting `new Bounds2(0, 0, size, size)`
so callers cannot override the detector bounds.

**Repaint policy.** The pattern is repainted when its `FringeSpec` changes, not on a clock. A
static scene costs nothing.

### The charts share the renderer's physics, not a copy of it

Three screens now carry a quantitative second view alongside the detector image:
`IntensityProfileNode` (Michelson and Mach-Zehnder), `CoherenceEnvelopeNode` (Michelson) and the
older `TransmissionSpectrumNode` (Fabry-Pérot). All three are bamboo charts built the same way —
`ChartTransform` + `ChartRectangle` + `LinePlot`, redrawn from a `Multilink` on the model
Properties they read.

None of them re-implements any physics. The intensity trace calls `intensityProfile()` in
`common/model/fringeIntensity.ts`, which is a thin loop over the same `intensityAt()` the renderer
uses per pixel; the visibility curve calls `spectrumVisibility()` from `spectrum.ts`, the same
function behind the Michelson's visibility readout. Sampling the physics from the model layer
rather than the view is what lets `tests/fringeIntensity.test.ts` assert that the two Mach-Zehnder
ports' profiles sum to a constant — the claim the Mach-Zehnder section of `doc/model.md` makes and the dashed total on that
chart draws.

The Michelson's visibility readout and coherence curve use the `FringeSpec` groups, including
their dispersive path offsets, so removing the compensator changes both measurements as well
as the detector image. The Mach-Zehnder's port percentages average intensity over the detector.
With no ring term the path difference is linear in position, so its values have a trapezoidal
distribution and the average is a single integral over path difference, sampled finely enough for the
shortest wavelength; a fixed coarse grid can alias rapid fringes into a falsely bright or dark port.
Port B is one minus port A.

`TransmissionSpectrumNode` plots `FabryPerotModel.transmissionCurve()`, which adds samples at and around
every resonance to an even grid. The even grid alone steps over sharp peaks and draws them too short.

**The axes carry numbers.** `chartAxes.ts` labels 0 and 1 on each value axis and the two ends of each
horizontal axis. The coherence curve and the transmission spectrum rescale themselves, so without the
end values nothing could be measured from them.

**Both charts pad their value axis past the reachable range** (−0.06 to 1.08 rather than 0 to 1).
The traces that matter most are the flat ones: a dark port pinned at zero, a constant total pinned
at one, a laser's visibility flat at full contrast. Drawn hard against the frame those read as an
empty box rather than as a result, so the padding and the half-scale gridlines are what make "flat"
legible as an answer.

**The coherence curve rescales itself**, because a laser's coherence length is 200 mm and white
light's is a micrometre and both have to be readable. The span comes from the source's own feature
scale — the smaller of its coherence length and, for a doublet, its beat period `λ₀²/δλ` — clamped
to the mirror stage's reach. This is the same trick `TransmissionSpectrumNode` already used to zoom
around a line separation.

**Dispose is not optional here.** Each chart links Properties it does not own, and so do the
formatter Properties feeding its `accessibleParagraph`. Disposing only the multilink leaves those
intermediates listening, which keeps the node reachable from a model that has outlived it;
`tests/memory-leak.test.ts` covers all three charts for exactly that. `IntensityProfileNode`
disposes its chart `Multilink` *before* `super.dispose()` so redraw listeners detach prior to node
teardown, then disposes its description Property afterward once `super.dispose()` unlinks it as
the accessible paragraph. The transmission plot also disposes the Property behind its resolution
label, and its regression checks that model changes after disposal cannot redraw the old chart.

### Colour is computed in linear light through CIE XYZ

`src/common/view/spectralColor.ts` converts wavelengths to colour and adds them the way light
adds. This is not the obvious approach — looking up an sRGB value per wavelength is — and it is
worth saying why the obvious approach fails, because the first implementation used it and the
result was visibly wrong.

A white-light interferogram is the sum of fifteen overlapping single-wavelength patterns. Summing
sRGB triples breaks that in two ways:

1. **sRGB is gamma-encoded.** Adding encoded values is not adding light. Fringe contrast comes
   out wrong.
2. **Summing per-wavelength sRGB approximations across the visible band does not produce white.**
   It produces a yellow-green, because those approximations are clipped renderings of saturated
   colours rather than tristimulus responses that are additive by construction.

So the module works in CIE XYZ, where additivity is the defining property. Colour matching
functions come from the multi-lobe Gaussian fits in Wyman, Sloan & Shirley (JCGT 2013); each
wavelength contributes its `x̄ȳz̄`, the sum converts once to linear sRGB, and the gamma encoding
happens last, at the pixel, through a lookup table so the inner loop never calls `Math.pow`.

One further correction: sRGB's white point is D65, not the flat spectrum a broadband lamp is
modelled as, so each channel is divided by the linear sRGB of an equal-energy spectrum. That is
an ordinary white balance, and it is why the broadband source renders white rather than straw.

This is why `spectralColor.ts` replaces scenery-phet's `VisibleColor` for anything that gets
summed. `VisibleColor` is still fine for single-wavelength UI chrome; it is simply not additive.

### Time controls

Template-owned `src/common/TimeModel.ts` (options API) is composed into the two models that evolve
on their own: `MachZehnderModel` (`new TimeModel({ initiallyPlaying: true })`, so photons flow
immediately) and `FabryPerotModel` (starting paused). Each also exposes `stepOnce()`, which
advances a little regardless of the clock — one frame's worth of photons, or a step of the cavity
sweep short enough not to jump over a transmission peak. `createTimeControl()` in `controlFactory.ts` binds both to a `TimeControlNode`.

The Fabry-Pérot's "Scan the spacing" checkbox was replaced by that control rather than joined to
it: `scanningProperty` and `timer.isPlayingProperty` would have been two ways to stop the same
sweep.

### Single-photon sampling

`MachZehnderModel.step` draws photons from the joint distribution of the two ports. It never
assigns a photon to a path — a photon with a definite route could not produce fringes.

Because the two ports' intensities sum to the full beam at every point, the sampling is exact
rather than rejection-based: the position is uniform over the aperture, and the local phase sets
the probability of port A. Every emitted photon is detected, which is asserted in the tests.

Marks are drawn to a canvas as 2 px squares rather than as scenery nodes or arcs: there can be
up to 6000 of them (`MAX_PHOTON_MARKS`), they are never interactive, and at that size the path overhead of
`arc()` dominates the cost.

## Accessibility

Each screen has a live `ScreenSummaryContent` whose current-details paragraph names the *kind* of
pattern on the detector; that is what a sighted user reads at a glance. For the Michelson,
`classifyFringePattern()` in `common/model/fringePattern.ts` decides between rings, bars, one flat
fringe and none from the `FringeSpec` itself: it compares the ring and wedge terms rather than testing
the tilt alone, and looks for visible fringes over the whole detector rather than at its centre. The
intensity trace uses the same function to say why a flat trace is flat. For the Fabry-Pérot,
`ringPatternProperty` reports whether the centre is bright and how many rings surround it. Controls
whose effect is not obvious from their name carry an `accessibleHelpText`.

### Keyboard steps are a per-control decision

`InterferometryLabNumberControl` requires an accessible name and makes the keyboard steps
explicit rather than defaulted. The reason is the range problem: the same coarse slider that
travels ±200 µm also needs nudging by tens of nanometres, because that is the scale on which the
output changes. Every control sets its own arrow, shift-arrow and page steps, and several of them
are only usable from the keyboard at their finest step. That is also why all three screens'
keyboard help (`InterferometryLabKeyboardHelpContent`) leads with `SliderControlsKeyboardHelpSection`.
Mach-Zehnder and Fabry-Pérot pass `{ includeTimeControls: true }` (Mach-Zehnder also
`includeComboBox` for its light-source combo box) so the dialog also includes
`TimeControlsKeyboardHelpSection` for the `TimeControlNode`'s global `Alt+K` play/pause toggle;
Michelson has no clock.

The Michelson's coarse stage and the Fabry-Pérot's spacing both drive a `UnitConversionProperty`
so the control reads micrometres while the model keeps nanometres.

## Testing

`npm test` (Vitest, happy-dom):

| File | Covers |
|---|---|
| `tests/spectrum.test.ts` | coherence length, visibility envelopes, doublet beats, line splitting |
| `tests/fringeIntensity.test.ts` | detector geometry, two-beam and Airy intensity, finesse, `intensityProfile` (including the two ports summing to a constant) |
| `tests/refractiveIndex.test.ts` | Sellmeier against published indices, Gladstone-Dale, tilted plates |
| `tests/interferometerModels.test.ts` | all three screen models: derived values, controls, reset |
| `tests/fringePattern.test.ts` | the words used for the pattern and for a flat intensity trace |
| `tests/opticDrawing.test.ts` | law of reflection for the drawn optics, hue of deep red |
| `tests/TimeModel.test.ts` | template-owned play/pause clock |
| `tests/memory-leak.test.ts` | WeakRef/GC disposal via `tests/helpers/memoryLeak.ts` (`TimeModel`, `BeamPathNode`, `FringePatternNode`, `PhotonMarksNode`, `IntensityProfileNode`, `CoherenceEnvelopeNode`, `TransmissionSpectrumNode`) |

Several assertions are anchored to published numbers rather than to the implementation — N-BK7's
index at the helium-neon and sodium lines, its Abbe number, air's refractivity — so a wrong
constant fails rather than being locked in.

Additional suites:

- **Browser:** `tests/browser/fringe-rendering.spec.ts` (`npm run test:browser`) checks that
  detector pixels respect the node's translation, scale, clipping and opacity, which happy-dom
  cannot render. `tests/browser/layout.spec.ts` checks that every screen fits the window in every
  language, with each source and beam mode.
- **Fuzz & soak:** `tests/fuzz/fuzz.spec.ts` (`npm run test:fuzz`) and headless/browser memory
  soaks in `tests/soak/headless.soak.ts` and `tests/soak/browser.spec.ts` (`npm run test:soak`).

