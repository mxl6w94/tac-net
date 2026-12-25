import { createRoot } from "react-dom/client";
import { ObrProvider } from "./obr/ObrProvider";
import "./ui/app.css";
import { Panel } from "./ui/Panel";

createRoot(document.getElementById("root")!).render(
  <ObrProvider>
    <Panel />
  </ObrProvider>,
);
