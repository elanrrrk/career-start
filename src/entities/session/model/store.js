import { create } from "zustand";

export const useSessionStore = create((set) => ({
  user: null,
  accessToken: null,
  isInitialized: false,
  setSession: ({ user, accessToken }) => set({ user, accessToken, isInitialized: true }),
  updateUser: (patch) =>
    set((state) => ({
      user: state.user ? { ...state.user, ...patch } : patch,
    })),
  clearSession: () => set({ user: null, accessToken: null, isInitialized: true }),
  setInitialized: (isInitialized) => set({ isInitialized }),
}));

export const selectIsAuthorized = (state) => Boolean(state.user && state.accessToken);