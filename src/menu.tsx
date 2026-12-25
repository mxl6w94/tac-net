import { createRoot } from "react-dom/client";
import { ObrProvider } from "./obr/ObrProvider";
import "./ui/app.css";
import { UnitMenu } from "./ui/UnitMenu";

createRoot(document.getElementById("root")!).render(
  <ObrProvider>
    <UnitMenu />
  </ObrProvider>,
);
