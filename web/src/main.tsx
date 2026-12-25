import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@fontsource/bowlby-one/400.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./art/crime.css";
import { Home } from "./Home.tsx";
import { JuryPage } from "./JuryPage.tsx";
import { RoomPage } from "./RoomPage.tsx";
import "./style.css";

const [, code, stage] = /^\/r\/([A-Za-z]{5})(\/stage)?\/?$/.exec(location.pathname) ?? [];
const juryCode = /^\/j\/([A-Za-z]{6})\/?$/.exec(location.pathname)?.[1];

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {code ? <RoomPage code={code.toUpperCase()} kind={stage ? "stage" : "play"} /> : juryCode ? <JuryPage code={juryCode.toUpperCase()} /> : <Home />}
  </StrictMode>,
);
