import React from "react";
import { createRoot } from "react-dom/client";
import DocumentWorkspace from "./pages/DocumentWorkspace.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <DocumentWorkspace />
  </React.StrictMode>,
);
