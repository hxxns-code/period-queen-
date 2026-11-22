const HOP_BY_HOP = new Set([
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "te", "trailer", "transfer-encoding", "upgrade", "host",
]);

export async function onRequest(context) {
  const { request, env } = context;
  const origin = env.API_ORIGIN;
  const secret = env.API_PROXY_SECRET;
  if (!origin || !secret) {
    return new Response("Service unavailable", { status: 503 });
  }

  let target;
  try {
    const base = new URL(origin);
    if (base.protocol !== "https:" || !base.hostname.endsWith(".onrender.com")) {
      return new Response("Service unavailable", { status: 503 });
    }
    const incoming = new URL(request.url);
    target = new URL(incoming.pathname + incoming.search, base);
  } catch {
    return new Response("Service unavailable", { status: 503 });
  }

  const headers = new Headers(request.headers);
  for (const name of HOP_BY_HOP) headers.delete(name);
  headers.delete("x-forwarded-for");
  headers.set("x-pq-proxy-secret", secret);
  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp) headers.set("x-forwarded-for", clientIp);

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
      redirect: "manual",
    });
    const responseHeaders = new Headers(upstream.headers);
    for (const name of HOP_BY_HOP) responseHeaders.delete(name);
    responseHeaders.set("Cache-Control", "no-store");
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch {
    return new Response("Service unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
