import { API_URL } from "@/shared/config/env";

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

let getAccessToken = () => null;
let onSessionRefreshed = () => {};
let onSessionCleared = () => {};
let refreshPromise = null;

export const setAccessTokenGetter = (getter) => {
  getAccessToken = getter;
};

export const setSessionHandlers = ({ onRefresh, onClear }) => {
  onSessionRefreshed = onRefresh ?? (() => {});
  onSessionCleared = onClear ?? (() => {});
};

export async function refreshSession() {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.accessToken) {
        onSessionCleared();
        return null;
      }

      onSessionRefreshed({
        user: data.user,
        accessToken: data.accessToken,
      });
      return data;
    } catch {
      onSessionCleared();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request(path, { method = "GET", body, headers, _retried = false, ...rest } = {}) {
  const token = getAccessToken();
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  let response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      credentials: "include",
      headers: {
        ...(!isFormData && body !== undefined && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
      ...rest,
    });
  } catch {
    throw new ApiError("Не удалось связаться с сервером. Проверьте подключение к интернету.", 0);
  }

  const isAuthEndpoint =
    path.startsWith("/auth/login") ||
    path.startsWith("/auth/register") ||
    path.startsWith("/auth/refresh") ||
    path.startsWith("/auth/logout");

  if (response.status === 401 && !isAuthEndpoint && !_retried) {
    const refreshed = await refreshSession();
    if (refreshed?.accessToken) {
      return request(path, { method, body, headers, _retried: true, ...rest });
    }
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const baseMessage = data?.message ?? "Что-то пошло не так. Попробуйте еще раз.";
    const detail = Array.isArray(data?.details) && data.details[0] && data.details[0] !== baseMessage
      ? ` (${data.details[0]})`
      : "";
    throw new ApiError(`${baseMessage}${detail}`, response.status, data);
  }

  return data;
}

export const api = {
  get: (path, options) => request(path, { ...options, method: "GET" }),
  post: (path, body, options) => request(path, { ...options, method: "POST", body }),
  put: (path, body, options) => request(path, { ...options, method: "PUT", body }),
  patch: (path, body, options) => request(path, { ...options, method: "PATCH", body }),
  delete: (path, options) => request(path, { ...options, method: "DELETE" }),
  upload: (path, formData, options) => request(path, { ...options, method: "POST", body: formData }),
};