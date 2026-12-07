export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return new Response("Notion → GitHub Pages webhook is online.", { status: 200 });
    }
    if (request.method !== "POST" || url.pathname !== "/notion") {
      return new Response("Not found", { status: 404 });
    }

    const rawBody = await request.text();
    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    // One-time handshake: copy this value from Worker Logs into Notion's
    // "Verify subscription" field, then save it as a Worker secret.
    if (typeof payload.verification_token === "string") {
      console.log("NOTION_VERIFICATION_TOKEN:", payload.verification_token);
      return Response.json({ received: true });
    }

    const signature = request.headers.get("X-Notion-Signature") || "";
    if (!env.NOTION_WEBHOOK_VERIFICATION_TOKEN ||
        !(await verifySignature(rawBody, signature, env.NOTION_WEBHOOK_VERIFICATION_TOKEN))) {
      return new Response("Invalid signature", { status: 401 });
    }

    const response = await fetch(
      \`https://api.github.com/repos/\${env.GITHUB_REPO}/actions/workflows/deploy.yml/dispatches\`,
      {
        method: "POST",
        headers: {
          Authorization: \`Bearer \${env.GITHUB_TOKEN}\`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
          "User-Agent": "notion-pages-sync",
        },
        body: JSON.stringify({ ref: "main" }),
      }
    );

    if (!response.ok) {
      console.error("GitHub workflow dispatch failed:", response.status, await response.text());
      return new Response("Could not start GitHub sync", { status: 502 });
    }
    return new Response("Sync queued", { status: 202 });
  },
};

async function verifySignature(body, signature, secret) {
  if (!signature.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const hex = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const expected = "sha256=" + hex;
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}
