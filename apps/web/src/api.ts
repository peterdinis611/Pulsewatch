const CSRF_KEY = "pw_csrf";

function readCookie(name: string): string | null {
  const prefix = `${name}=`;
  const match = document.cookie.split("; ").find((part) => part.startsWith(prefix));
  if (!match) {
    return null;
  }
  return decodeURIComponent(match.slice(prefix.length));
}

export function getCsrfToken(): string | null {
  return readCookie("pw_csrf") ?? localStorage.getItem(CSRF_KEY);
}

export function setCsrfToken(token: string | null): void {
  if (!token) {
    localStorage.removeItem(CSRF_KEY);
    return;
  }
  localStorage.setItem(CSRF_KEY, token);
}

export class ApiError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

export async function gql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const csrf = getCsrfToken();
  if (csrf) {
    headers["x-csrf-token"] = csrf;
  }
  const response = await fetch("/graphql", {
    method: "POST",
    credentials: "include",
    headers,
    body: JSON.stringify({ query, variables }),
  });
  let payload: {
    data?: T;
    errors?: Array<{ message: string; extensions?: { code?: string } }>;
  };
  const contentType = response.headers.get("content-type") ?? "";
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new ApiError(
      contentType.includes("json")
        ? response.status >= 500
          ? "Server momentálne neodpovedá."
          : "Neplatná odpoveď servera."
        : "Pulsewatch API neodpovedá. Skontroluj, či beží backend.",
      response.status >= 500 ? "INTERNAL" : "UNKNOWN",
    );
  }
  if (payload.errors?.[0]) {
    throw new ApiError(payload.errors[0].message, payload.errors[0].extensions?.code ?? "UNKNOWN");
  }
  if (!response.ok) {
    throw new ApiError(
      response.status >= 500 ? "Server momentálne neodpovedá." : "Požiadavka zlyhala.",
      response.status >= 500 ? "INTERNAL" : "UNKNOWN",
    );
  }
  if (!payload.data) {
    throw new ApiError("Empty GraphQL response", "UNKNOWN");
  }
  return payload.data;
}
