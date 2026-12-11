import { api } from "@/shared/api";

export const getMyProfile = () => api.get("/me");
export const updateMyProfile = (payload) => api.patch("/me", payload);
export const getMyStats = () => api.get("/me/stats");
export const getMyAttempts = (page = 1, limit = 50) =>
  api.get(`/attempts?page=${page}&limit=${limit}`);
export const getMyPayments = () => api.get("/me/payments");
export const createMyPayment = (payload) => api.post("/me/payments", payload);
export const getCases = (page = 1, limit = 20) =>
  api.get(`/cases?page=${page}&limit=${limit}`);
export const logoutUser = () => api.post("/auth/logout");