import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
const root = createRoot(document.getElementById("root"));
// At once, so that the app is there when the browser shows the page.
flushSync(() => root.render(<App />));
