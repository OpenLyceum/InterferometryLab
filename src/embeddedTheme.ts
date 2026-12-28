/**
 * Let a trusted embedding page operate the same color profile as the Visual
 * preferences switch. The listener lives for the lifetime of this document.
 */
import { colorProfileProperty } from "scenerystack/scenery";

export function installEmbeddedTheme(): void {
  if (window.parent === window) {
    return;
  }

  window.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (event.source !== window.parent || !isBookOrigin(event.origin)) {
      return;
    }
    const message = event.data;
    if (
      message &&
      typeof message === "object" &&
      "type" in message &&
      message.type === "openlyceum:setColorProfile" &&
      "profile" in message &&
      (message.profile === "default" || message.profile === "projector")
    ) {
      colorProfileProperty.value = message.profile;
    }
  });
}

function isBookOrigin(origin: string): boolean {
  return (
    origin === "https://quadriviumpress.com" ||
    origin === "https://quadriviumpress.github.io" ||
    origin === "https://openlyceum.github.io" ||
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)
  );
}
