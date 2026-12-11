import { useEffect } from "react";
import { refreshSession, setAccessTokenGetter, setSessionHandlers } from "@/shared/api";
import { USE_MOCK_API } from "@/shared/config/env";
import { useSessionStore } from "@/entities/session";
import { AppRouter } from "./router";

setAccessTokenGetter(() => useSessionStore.getState().accessToken);
setSessionHandlers({
  onRefresh: ({ user, accessToken }) => useSessionStore.getState().setSession({ user, accessToken }),
  onClear: () => useSessionStore.getState().clearSession(),
});

export function App() {
  useEffect(() => {
    if (USE_MOCK_API) {
      useSessionStore.getState().setInitialized(true);
      return;
    }
    refreshSession().finally(() => {
      useSessionStore.getState().setInitialized(true);
    });
  }, []);

  return <AppRouter />;
}