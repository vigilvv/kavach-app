// Self-hosted fonts; Indic files load only when their glyphs appear (unicode-range).
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-devanagari";
import "@fontsource-variable/noto-sans-bengali";
import "@fontsource-variable/noto-sans-tamil";
import "@fontsource-variable/noto-sans-telugu";
import "@fontsource-variable/noto-sans-gujarati";
import "@fontsource-variable/noto-sans-kannada";
import "@fontsource-variable/noto-sans-malayalam";
import "@fontsource-variable/noto-sans-gurmukhi";
import "@fontsource-variable/noto-sans-oriya";
import "@fontsource-variable/noto-sans-arabic";
import "./index.css";
import { MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { Layout } from "./components/Layout";
import { AuthProvider } from "./lib/auth";
import { initPwa } from "./lib/pwa";
import { AuthPage } from "./pages/Auth";
import { History } from "./pages/History";
import { detectInitialLanguage, I18nProvider, loadMessages } from "./i18n";
import { Home } from "./pages/Home";
import { Insights } from "./pages/Insights";
import { News } from "./pages/News";
import { NotFound } from "./pages/NotFound";
import { Scams } from "./pages/Scams";

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <Home /> },
      { path: "/scams", element: <Scams /> },
      { path: "/login", element: <AuthPage mode="login" key="login" /> },
      { path: "/register", element: <AuthPage mode="register" key="register" /> },
      { path: "/history", element: <History /> },
      { path: "/insights", element: <Insights /> },
      { path: "/news", element: <News /> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

initPwa();

// Load the visitor's language before first paint so the page doesn't flash English.
const initialLang = detectInitialLanguage();
const initialMessages = await loadMessages(initialLang);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider initialLang={initialLang} initialMessages={initialMessages}>
      <AuthProvider>
        <MotionConfig reducedMotion="user">
          <RouterProvider router={router} />
        </MotionConfig>
      </AuthProvider>
    </I18nProvider>
  </StrictMode>,
);
