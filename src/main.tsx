import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { LanguageProvider } from "./i18n";

if (new URLSearchParams(window.location.search).get("window") === "quick-search") {
  document.documentElement.dataset.window = "quick-search";
  document.title = "CodeShelf Quick Search";
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </React.StrictMode>,
);
