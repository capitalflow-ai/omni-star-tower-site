import assert from "node:assert/strict";
import test from "node:test";
import worker from "./worker.js";

async function withMockedFetch(mockFetch, callback) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function staticAssets(body, status = 200) {
  return {
    async fetch() {
      return new Response(body, { status });
    },
  };
}

test("uses Netlify first and does not forward account credentials", async () => {
  await withMockedFetch(async (input) => {
    const request = new Request(input);
    const url = new URL(request.url);
    assert.equal(url.origin, "https://capitalflow-site.netlify.app");
    assert.equal(url.pathname, "/index.html");
    assert.equal(url.search, "?source=homepage");
    assert.equal(request.headers.get("cookie"), null);
    assert.equal(request.headers.get("authorization"), null);
    assert.equal(request.headers.get("accept"), "text/html");
    return new Response("<h1>Netlify primary</h1>", { status: 200 });
  }, async () => {
    const response = await worker.fetch(
      new Request("https://capitalflowai.com/index.html?source=homepage", {
        headers: {
          accept: "text/html",
          cookie: "session=private",
          authorization: "Bearer private",
        },
      }),
      {
        NETLIFY_ORIGIN: "https://capitalflow-site.netlify.app",
        STATIC_ASSETS: staticAssets("Cloudflare backup"),
      },
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-site-origin"), "netlify");
    assert.equal(await response.text(), "<h1>Netlify primary</h1>");
  });
});

test("uses Cloudflare static assets when Netlify returns a server error", async () => {
  let staticFallbackUsed = false;
  await withMockedFetch(async () => new Response("Unavailable", { status: 503 }), async () => {
    const response = await worker.fetch(
      new Request("https://capitalflowai.com/"),
      {
        NETLIFY_ORIGIN: "https://capitalflow-site.netlify.app",
        STATIC_ASSETS: {
          async fetch() {
            staticFallbackUsed = true;
            return new Response("Cloudflare backup", { status: 200 });
          },
        },
      },
    );
    assert.equal(staticFallbackUsed, true);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-site-origin"), "cloudflare-static");
    assert.equal(await response.text(), "Cloudflare backup");
  });
});

test("uses Cloudflare static assets when Netlify cannot be reached", async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    await withMockedFetch(async () => {
      throw new Error("connect failed");
    }, async () => {
      const response = await worker.fetch(
        new Request("https://capitalflowai.com/"),
        {
          NETLIFY_ORIGIN: "https://capitalflow-site.netlify.app",
          STATIC_ASSETS: staticAssets("Cloudflare backup"),
        },
      );
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-site-origin"), "cloudflare-static");
      assert.equal(await response.text(), "Cloudflare backup");
    });
  } finally {
    console.error = originalError;
  }
});

test("does not proxy to an untrusted origin", async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    await withMockedFetch(async () => {
      assert.fail("Invalid origins must not be fetched");
    }, async () => {
      const response = await worker.fetch(
        new Request("https://capitalflowai.com/"),
        {
          NETLIFY_ORIGIN: "https://attacker.example",
          STATIC_ASSETS: staticAssets("Cloudflare backup"),
        },
      );
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-site-origin"), "cloudflare-static");
    });
  } finally {
    console.error = originalError;
  }
});

test("passes Netlify client errors through instead of masking them with the backup", async () => {
  let staticFallbackUsed = false;
  await withMockedFetch(async () => new Response("Not found", { status: 404 }), async () => {
    const response = await worker.fetch(
      new Request("https://capitalflowai.com/missing"),
      {
        NETLIFY_ORIGIN: "https://capitalflow-site.netlify.app",
        STATIC_ASSETS: {
          async fetch() {
            staticFallbackUsed = true;
            return new Response("Cloudflare backup", { status: 200 });
          },
        },
      },
    );
    assert.equal(staticFallbackUsed, false);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("x-site-origin"), "netlify");
  });
});
