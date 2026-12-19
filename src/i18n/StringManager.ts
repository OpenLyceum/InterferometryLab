/**
 * StringManager.ts
 *
 * Centralizes all localized string access for the simulation.
 *
 * Strings are loaded from JSON files per locale and wrapped in reactive
 * Property objects by SceneryStack. When the user switches language in the
 * Preferences dialog, all StringProperties update automatically.
 *
 * ── How to add a locale ───────────────────────────────────────────────────────
 * 1. Create src/i18n/strings_XX.json with the same keys as strings_en.json
 * 2. Import it below and add `XX: stringsXX` to the locale map
 * 3. Add "XX" to `availableLocales` in src/init.ts
 *
 * ── How to add a string ───────────────────────────────────────────────────────
 * 1. Add the key + English value to strings_en.json
 * 2. Add the same key + translated value to ALL other locale files
 *    (TypeScript will show an error here if any locale is missing a key)
 * 3. Expose the new StringProperty via a new getter method below
 *
 * ── JSON and getter layout (fleet standard, see Baton CONVENTIONS.md §4) ──────
 * Top-level keys, in order: "title", "screens", domain groups, "a11y", "preferences".
 * Accessibility text is nested per screen: "a11y.<screenKey>" matches "screens.<screenKey>";
 * text shared by several screens goes in "a11y.common".
 * Getters: getTitleStringProperty, getScreenNames, getA11yStrings (whole a11y tree),
 * get<Screen>A11yStrings (one screen), getPreferences, and get<Group>Strings for every
 * other top-level group. Fill {{placeholders}} with PatternStringProperty or
 * StringUtils.fillIn, never String.replace.
 */

import type { ReadOnlyProperty } from "scenerystack/axon";
import { LocalizedString } from "scenerystack/chipper";
import stringsEn from "./strings_en.json";
import stringsEs from "./strings_es.json";
import stringsFr from "./strings_fr.json";

// ── Compile-time key-parity check ─────────────────────────────────────────────
// English is the canonical shape; every other locale must match it exactly.
// TypeScript errors here if any locale file is missing (or adds) a key relative to
// English. Add one `satisfies` line per new locale so the check stays exhaustive.
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsFr satisfies typeof stringsEn);
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsEn satisfies typeof stringsFr);
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsEs satisfies typeof stringsEn);
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsEn satisfies typeof stringsEs);

// ── Build the reactive string property tree ───────────────────────────────────
const stringProperties = LocalizedString.getNestedStringProperties({
  en: stringsEn,
  fr: stringsFr,
  es: stringsEs,
});

/**
 * StringManager is a singleton that provides typed access to all localized
 * strings. Use `StringManager.getInstance()` everywhere — never construct it
 * directly.
 */
export class StringManager {
  private static instance: StringManager | null = null;

  private constructor() {
    // Private — obtain via getInstance()
  }

  public static getInstance(): StringManager {
    if (StringManager.instance === null) {
      StringManager.instance = new StringManager();
    }
    return StringManager.instance;
  }

  /**
   * The simulation title shown in the navigation bar and browser tab.
   * Updates automatically when the locale changes.
   */
  public getTitleStringProperty(): ReadOnlyProperty<string> {
    return stringProperties.titleStringProperty;
  }

  /**
   * Screen name StringProperties used when constructing Screen instances.
   * Each property updates automatically when the locale changes.
   */
  public getScreenNames(): {
    readonly michelsonStringProperty: ReadOnlyProperty<string>;
    readonly machZehnderStringProperty: ReadOnlyProperty<string>;
    readonly fabryPerotStringProperty: ReadOnlyProperty<string>;
  } {
    return {
      michelsonStringProperty: stringProperties.screens.michelsonStringProperty,
      machZehnderStringProperty: stringProperties.screens.machZehnderStringProperty,
      fabryPerotStringProperty: stringProperties.screens.fabryPerotStringProperty,
    };
  }

  /** Labels shared by more than one screen: source names, optic names, readout labels. */
  public getCommonStrings() {
    return stringProperties.common;
  }

  /** Unit-formatting patterns; each takes a `{{value}}` placeholder. */
  public getUnitStrings() {
    return stringProperties.units;
  }

  /** Control labels specific to the Michelson screen. */
  public getMichelsonStrings() {
    return stringProperties.michelson;
  }

  /** Control labels specific to the Mach-Zehnder screen. */
  public getMachZehnderStrings() {
    return stringProperties.machZehnder;
  }

  /** Control labels specific to the Fabry-Pérot screen. */
  public getFabryPerotStrings() {
    return stringProperties.fabryPerot;
  }

  /** Accessibility strings for view components shared by more than one screen. */
  public getCommonA11yStrings() {
    return stringProperties.a11y.common;
  }

  /** Accessibility strings for the Michelson screen. */
  public getMichelsonA11yStrings() {
    return stringProperties.a11y.michelson;
  }

  /** Accessibility strings for the Mach-Zehnder screen. */
  public getMachZehnderA11yStrings() {
    return stringProperties.a11y.machZehnder;
  }

  /** Accessibility strings for the Fabry-Perot screen. */
  public getFabryPerotA11yStrings() {
    return stringProperties.a11y.fabryPerot;
  }

  /** Accessibility strings for every screen, one group per screen key. */
  public getA11yStrings() {
    return stringProperties.a11y;
  }

  /**
   * Simulation-specific preference labels shown in Preferences → Simulation.
   */
  public getPreferences() {
    return stringProperties.preferences;
  }
}
