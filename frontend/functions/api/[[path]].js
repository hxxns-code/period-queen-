// Keep the frontend and API same-origin so Secure + SameSite=Strict session
// cookies and the existing CSRF header flow continue to work.
export async function onRequest({ request, env }) {
  if (!env.API_ORIGIN) {
    return new Response("API_ORIGIN is not configured", { status: 503 });
  }

  let apiOrigin;
  try {
    apiOrigin = new URL(env.API_ORIGIN);
  } catch {
    return new Response("API_ORIGIN is invalid", { status: 503 });
  }

  if (
    apiOrigin.protocol !== "https:" ||
    !apiOrigin.hostname.endsWith(".onrender.com") ||
    apiOrigin.pathname !== "/" ||
    apiOrigin.username ||
    apiOrigin.password ||
    apiOrigin.search ||
    apiOrigin.hash
  ) {
    return new Response("API_ORIGIN must be an HTTPS Render service origin", { status: 503 });
  }

  const incoming = new URL(request.url);
  const upstream = new URL(incoming.pathname + incoming.search, apiOrigin.origin);
  return fetch(new Request(upstream, request));
}
