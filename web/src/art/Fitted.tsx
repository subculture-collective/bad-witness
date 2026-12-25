/** A drawing from a location file, whatever its size, filling a square. */
export function Fitted({ svg }: { svg: string }) {
  const fit = (el: SVGSVGElement | null) => {
    if (!el) return;
    const box = (el.firstElementChild as SVGGElement).getBBox();
    if (box.width) el.setAttribute("viewBox", `${box.x - 12} ${box.y - 12} ${box.width + 24} ${box.height + 24}`);
  };
  return <svg className="crime" ref={fit} style={{ aspectRatio: 1 }}><g dangerouslySetInnerHTML={{ __html: svg }} /></svg>;
}
