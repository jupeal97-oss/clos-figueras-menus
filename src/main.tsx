import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import PublicApp from "./public/PublicApp";
import "./styles.css";

const StaffApp = lazy(() => import("./staff/StaffApp"));
const isStaff = /^\/staff\/?$/.test(location.pathname);

createRoot(document.getElementById("root")!).render(
  <StrictMode>{isStaff ? <Suspense><StaffApp /></Suspense> : <PublicApp />}</StrictMode>,
);
