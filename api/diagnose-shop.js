const SHOP_URL = "https://www.ticket-onlineshop.com/ols/bvb/de/maenner/channel/shop/index";

function safeText(value) {
  return String(value || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/(authorization|cookie|set-cookie|token|session|csrf|password)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[long-value-redacted]")
    .trim()
    .slice(0, 400);
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const secret = process.env.CRON_SECRET;
  const auth = req.headers.authorization || "";
  const supplied = req.headers["x-cron-secret"] || auth.replace(/^Bearer\s+/i, "");
  if (!secret || supplied !== secret) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  try {
    const response = await fetch(SHOP_URL, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; BVB-Away-Ticket-Monitor/1.0)",
        "Accept": "text/html,application/xhtml+xml"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(7000)
    });

    const headers = {};
    for (const name of [
      "server", "via", "content-type", "cache-control", "date",
      "retry-after", "x-cache", "x-akamai-transformed",
      "akamai-grn", "cf-ray", "x-sucuri-id"
    ]) {
      const value = response.headers.get(name);
      if (value) headers[name] = value.slice(0, 180);
    }

    const body = await response.text();
    const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? safeText(titleMatch[1]) : null;
    const preview = safeText(body);

    console.log("BVB shop 403 diagnostic", JSON.stringify({
      status: response.status,
      finalHost: new URL(response.url).host,
      headers,
      title,
      bodyPreview: preview
    }));

    return res.status(200).json({
      ok: true,
      checkedAt: new Date().toISOString(),
      shopHttpStatus: response.status,
      finalHost: new URL(response.url).host,
      redirected: response.redirected,
      headers,
      title,
      bodyPreview: preview,
      note: "Nur gekürzte und bereinigte Diagnoseinformationen; keine Cookies oder Zugangsdaten."
    });
  } catch (error) {
    console.error("BVB shop diagnostic failed:", error.name, error.message);
    return res.status(502).json({
      ok: false,
      error: error.name === "TimeoutError" ? "Shop request timed out" : "Shop request failed",
      detail: safeText(error.message)
    });
  }
};

module.exports.config = { maxDuration: 10 };
