import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { RootLayout } from "./layouts/RootLayout";
import { HomePage } from "@/pages/home";
import { LoginPage } from "@/pages/login";
import { RegisterPage } from "@/pages/register";
import { ProfilePage } from "@/pages/profile";
import { CasesPage } from "@/pages/cases";
import { AttemptPage } from "@/pages/attempt";
import { ExpertPage } from "@/pages/expert";
import { AdminPage } from "@/pages/admin";
import { DirectionsPage } from "@/pages/directions";
import { NotFoundPage } from "@/pages/not-found";
import { ROUTES } from "@/shared/config/routes";

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { path: ROUTES.home, element: <HomePage /> },
      { path: ROUTES.directions, element: <DirectionsPage /> },
      { path: "/professions/:slug", element: <DirectionsPage /> },
      { path: ROUTES.cases, element: <CasesPage /> },
      { path: ROUTES.attemptPattern, element: <AttemptPage /> },
      { path: ROUTES.expert, element: <ExpertPage /> },
      { path: ROUTES.admin, element: <AdminPage /> },
      { path: ROUTES.login, element: <LoginPage />, handle: { headerTheme: "light" } },
      { path: ROUTES.register, element: <RegisterPage />, handle: { headerTheme: "light" } },
      { path: ROUTES.profile, element: <ProfilePage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}