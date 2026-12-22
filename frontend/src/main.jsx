import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { LanguageProvider } from "../components/shared/i18n.jsx";
import { ToastHost } from "../components/shared/toast.jsx";
import { ConfirmHost } from "../components/shared/confirm.jsx";
import { startResponsiveTables } from "../components/shared/responsive-tables.js";
import "../components/shared/i18n.css";
import "../components/shared/feedback.css";
import "./styles.css";
import "../styles/modern.css";
import "../components/shared/theme-3d.css";

startResponsiveTables();

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <LanguageProvider>
      <App />
      <ToastHost />
      <ConfirmHost />
    </LanguageProvider>
  </React.StrictMode>,
);
