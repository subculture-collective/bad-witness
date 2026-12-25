import { memo, type ReactNode } from "react";
import { LOCATION_FILES, type LocationFile, type Scene, type StreetScene } from "@bad-witness/game";
import { Drawn } from "./Drawn.tsx";
import { Street } from "./Street.tsx";

export { CRIME_MS, FRAME_MS } from "./cutouts.tsx";

/** You are watching from your own window. */
const Blinds = memo(function Blinds() {
  return (
    <g className="flat" fill="#0f0d18">
      <path d="M0 0H1600V20L0 26Z M0 36L1600 29V47L0 55Z M0 66L1600 58V72L0 81Z" />
      <path d="M118 0h5V84h-5ZM1476 0h5V74h-5ZM1536 0h4V318h-4Z" />
      <path d="M1530 314h16l5 34h-26Z" />
      <path d="M0 884H1600V900H0Z" />
    </g>
  );
});

/** The whole crime at one moment. It depends only on the scene and the time, so versions replay in step. */
export function Crime({ scene, t, className, editing, children }: {
  scene: Scene;
  t: number;
  className?: string;
  /** The editor's unsaved copy of the location. */
  editing?: LocationFile | undefined;
  children?: ReactNode;
}) {
  const file = editing ?? LOCATION_FILES[scene.location ?? ""];
  return (
    <svg className={`crime ${className ?? ""}`} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid meet" role="img" aria-label={file?.description ?? "A robbery on a rainy street"}>
      <defs>
        <linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0.55" stopColor="#0d0b1a" stopOpacity="0" /><stop offset="1" stopColor="#0d0b1a" stopOpacity="0.4" /></linearGradient>
      </defs>
      {file ? <Drawn file={file} scene={scene} t={t} marked={editing !== undefined} /> : <Street scene={scene as StreetScene} t={t} />}
      <rect className="flat" width={1600} height={900} fill="url(#night)" />
      <Blinds />
      {children}
    </svg>
  );
}
