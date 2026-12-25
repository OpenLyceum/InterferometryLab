import { expect, test } from "@playwright/test";

/**
 * Text is only measured properly in a browser, so panels that grow with a longer
 * translation have to be checked in one.
 */
for (const locale of ["en", "fr", "es"]) {
  for (const screen of [1, 2, 3]) {
    test(`screen ${screen} fits the window in ${locale}`, async ({ page }) => {
      await page.goto(`/?screens=${screen}&locale=${locale}&ea`);
      await page.waitForSelector("#sim");
      // The view does not exist until loading finishes, and asking for it early throws.
      await expect
        .poll(() =>
          page.evaluate(`(() => {
            try {
              return window.phet.joist.sim.selectedScreenProperty.value.view.children.length;
            } catch {
              return 0;
            }
          })()`),
        )
        .toBeGreaterThan(0);

      const overflow = await page.evaluate(() => {
        type Box = { minX: number; minY: number; maxX: number; maxY: number; isEmpty: () => boolean };
        type SimScreen = {
          model: {
            lightSource?: { sourceTypeProperty: { value: unknown }; availableTypes: unknown[] };
            beamModeProperty?: { value: unknown; validValues: unknown[] };
          };
          view: { layoutBounds: Box; children: { bounds: Box }[] };
        };
        const { sim } = (
          window as unknown as { phet: { joist: { sim: { selectedScreenProperty: { value: SimScreen } } } } }
        ).phet.joist;
        const { model, view } = sim.selectedScreenProperty.value;

        const spills: string[] = [];
        const check = (state: string): void => {
          for (const { bounds } of view.children) {
            if (
              !bounds.isEmpty() &&
              (bounds.minX < view.layoutBounds.minX ||
                bounds.minY < view.layoutBounds.minY ||
                bounds.maxX > view.layoutBounds.maxX ||
                bounds.maxY > view.layoutBounds.maxY)
            ) {
              spills.push(`${state}: ${bounds}`);
            }
          }
        };

        // Every source and beam mode, because some of them reveal more controls.
        check("initial");
        for (const mode of model.beamModeProperty?.validValues ?? [null]) {
          if (model.beamModeProperty) {
            model.beamModeProperty.value = mode;
          }
          for (const type of model.lightSource?.availableTypes ?? []) {
            if (model.lightSource) {
              model.lightSource.sourceTypeProperty.value = type;
            }
            check(`${mode} ${type}`);
          }
        }
        return spills;
      });
      expect(overflow).toEqual([]);
    });
  }
}
