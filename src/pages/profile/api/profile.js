import { api } from "@/shared/api";

export const getMyProfile = () => api.get("/me");
export const updateMyProfile = (payload) => api.patch("/me", payload);
export const getMyAttempts = (page = 1, limit = 100) =>
  api.get(`/attempts?page=${page}&limit=${limit}`);
export const getCases = (page = 1, limit = 100) =>
  api.get(`/cases?page=${page}&limit=${limit}`);
