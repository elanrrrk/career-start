import { api } from "@/shared/api";
import { USE_MOCK_API } from "@/shared/config/env";
import { mockResponse } from "@/shared/lib/mock";

export function registerUser({ firstName, lastName, email, password }) {
  if (USE_MOCK_API) {
    return mockResponse({
      user: {
        id: "mock-user-1",
        firstName,
        lastName,
        headline: "Начинающий специалист",
        email,
        role: "CLIENT",
      },
      accessToken: "mock-access-token",
    });
  }
  return api.post("/auth/register", { firstName, lastName, email, password });
}