export default {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return withSource(await env.STATIC_ASSETS.fetch(request), "cloudflare-static");
    }

    const netlifyOrigin = parseNetlifyOrigin(env.NETLIFY_ORIGIN);
    if (!netlifyOrigin) {
      console.error(JSON.stringify({
        event: "netlify_origin_missing_or_invalid",
        path: new URL(request.url).pathname,
      }));
      return withSource(await env.STATIC_ASSETS.fetch(request), "cloudflare-static");
    }

    const incomingUrl = new URL(request.url);
    const upstreamUrl = new URL(netlifyOrigin);
    upstreamUrl.pathname = incomingUrl.pathname;
    upstreamUrl.search = incomingUrl.search;

    const headers = new Headers();
    const accept = request.headers.get("accept");
    const acceptLanguage = request.headers.get("accept-language");
    if (accept) headers.set("accept", accept);
    if (acceptLanguage) headers.set("accept-language", acceptLanguage);

    try {
      const response = await fetch(new Request(upstreamUrl, {
        method: request.method,
        headers,
        redirect: "manual",
      }));
      if (response.status < 500) {
        return withSource(response, "netlify");
      }

      console.error(JSON.stringify({
        event: "netlify_origin_unhealthy",
        path: incomingUrl.pathname,
        status: response.status,
      }));
    } catch (error) {
      console.error(JSON.stringify({
        event: "netlify_origin_unavailable",
        path: incomingUrl.pathname,
        error: String(error),
      }));
    }

    return withSource(await env.STATIC_ASSETS.fetch(request), "cloudflare-static");
  },
};

function parseNetlifyOrigin(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const origin = new URL(value);
    if (
      origin.protocol !== "https:" ||
      !origin.hostname.endsWith(".netlify.app") ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash ||
      origin.username ||
      origin.password
    ) return null;
    return origin;
  } catch {
    return null;
  }
}

function withSource(response, source) {
  const headers = new Headers(response.headers);
  headers.set("x-site-origin", source);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
