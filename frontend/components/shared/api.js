import { notify } from "./toast.jsx";

// In-memory copy of GET responses for this tab. Shown straight away on return visits,
// then refreshed in the background. Any successful write clears it.
const responseCache = new Map();
// Identical GETs that are already running share one request instead of sending copies.
const inFlight = new Map();

const REQUEST_TIMEOUT_MS = 20000;
const RETRY_DELAYS_MS = [500, 1500];
const RETRYABLE_STATUS = new Set([502, 503, 504]);
const OFFLINE_MESSAGE = "You are offline. Check your internet connection.";
const TIMEOUT_MESSAGE = "The server is taking too long to respond. Please try again.";
const NETWORK_MESSAGE = "Unable to reach the server. Please try again.";

export function readCachedResponse(url) {
  return responseCache.get(url);
}

export function writeCachedResponse(url, body) {
  responseCache.set(url, body);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeError(message, status, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

// One attempt: sends the request with a timeout and reads the JSON body.
async function attempt(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response;
  try {
    response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
  } catch (error) {
    if (error?.name === "AbortError") throw makeError(TIMEOUT_MESSAGE, 0, "timeout");
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw makeError(OFFLINE_MESSAGE, 0, "offline");
    }
    throw makeError(NETWORK_MESSAGE, 0, "network");
  } finally {
    clearTimeout(timer);
  }

  const rawText = await response.text();
  let body = {};
  if (rawText) {
    try {
      body = JSON.parse(rawText);
    } catch {
      body = {};
    }
  }
  if (!response.ok) {
    const retryAfter = Number(response.headers.get("Retry-After")) || undefined;
    const fallback =
      response.status === 429
        ? "Too many requests. Please wait a few minutes and try again."
        : response.status >= 500
          ? "Unable to reach the backend server. Please try again."
          : "The request could not be completed.";
    const error = makeError(body.error || fallback, response.status, "http");
    error.retryAfter = retryAfter;
    throw error;
  }
  return body;
}

async function performRequest(url, options) {
  const method = (options.method || "GET").toUpperCase();
  const retryable = method === "GET";
  for (let tryIndex = 0; ; tryIndex += 1) {
    try {
      return await attempt(url, options);
    } catch (error) {
      const canRetry =
        retryable &&
        tryIndex < RETRY_DELAYS_MS.length &&
        (error.code === "network" || error.code === "timeout" || RETRYABLE_STATUS.has(error.status));
      if (!canRetry) throw error;
      await wait(RETRY_DELAYS_MS[tryIndex]);
    }
  }
}

export async function requestJson(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const authHeader = options.headers?.Authorization || "";
  const key = `${method} ${url} ${authHeader}`;

  let promise;
  if (method === "GET" && inFlight.has(key)) {
    promise = inFlight.get(key);
  } else {
    promise = performRequest(url, options);
    if (method === "GET") {
      inFlight.set(key, promise);
      promise.finally(() => inFlight.delete(key));
    }
  }

  try {
    const body = await promise;
    if (method !== "GET") responseCache.clear();
    return body;
  } catch (error) {
    // Tell the user once, at the moment it happens, instead of only inside a form.
    if (error.status === 429) {
      notify({ type: "error", text: error.message, duration: 8000 });
    } else if (error.code === "offline" || error.code === "timeout" || error.code === "network") {
      notify({ type: "error", text: error.message, duration: 6000 });
    }
    throw error;
  }
}

// Let the user know when the connection drops and when it returns.
if (typeof window !== "undefined") {
  window.addEventListener("offline", () => notify({ type: "error", text: OFFLINE_MESSAGE, duration: 0, id: "offline" }));
  window.addEventListener("online", () => notify({ type: "success", text: "Connection restored.", duration: 3000, id: "offline" }));
}
