/** Turns an SVG file from a drawing program into a part: standing on the origin, `height` units tall. */
export function importSvg(text: string, height: number, name: string): string {
  const root = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
  if (root.nodeName !== "svg") throw new Error("That is not an SVG file.");
  const size = (attribute: string) => Number.parseFloat(root.getAttribute(attribute) ?? "");
  const [x = 0, y = 0, w = size("width"), h = size("height")] = (root.getAttribute("viewBox") ?? "").split(/[\s,]+/).filter(Boolean).map(Number);
  if (!(w > 0 && h > 0)) throw new Error("The SVG file has no size. Give it a viewBox, or a width and height.");

  for (const el of [...root.querySelectorAll("*")]) {
    // What drawing programs add for themselves, and what a picture has no use for.
    if (el.prefix || ["script", "metadata", "title", "desc", "foreignObject"].includes(el.localName)) {
      el.remove();
      continue;
    }
    for (const { name: attribute } of [...el.attributes]) {
      if (attribute.startsWith("on") || (attribute.includes(":") && attribute !== "xlink:href")) el.removeAttribute(attribute);
    }
  }
  // Two drawings from the same program often use the same IDs for their gradients.
  const prefix = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const inside = [...root.children].map((child) => new XMLSerializer().serializeToString(child)).join("")
    .replaceAll(/ xmlns(:\w+)?="[^"]*"/g, "")
    .replaceAll(/\bid="([^"]+)"/g, `id="${prefix}-$1"`)
    .replaceAll(/url\((["']?)#([^)"']+)\1\)/g, `url(#${prefix}-$2)`)
    .replaceAll(/href="#([^"]+)"/g, `href="#${prefix}-$1"`);
  const scale = height / h;
  const round = (n: number) => Number(n.toFixed(3));
  return `<g transform="translate(${round(-(x + w / 2) * scale)} ${round(-(y + h) * scale)}) scale(${round(scale)})">${inside.trim()}</g>`;
}
