const crypto = require("node:crypto");

const SOURCES = [
  {
    name: "BVB-Auswärtstickets",
    url: "https://www.bvb.de/de/de/tickets/ticket-informationen/auswaertstickets.html"
  },
  {
    name: "BVB-Ticketshop",
    url: "https://www.ticket-onlineshop.com/ols/bvb/de/maenner/channel/shop/index"
  }
];

const POSITIVE_SIGNALS = [
  "jetzt kaufen", "tickets kaufen", "in den warenkorb", "verfügbar",
  "jetzt verfügbar", "bestellbar", "vorverkauf gestartet", "tickets sichern"
];

function htmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&uuml;/gi, "ü")
    .replace(/&ouml;/gi, "ö")
    .replace(/&auml;/gi, "ä")
    .replace(/&Uuml;/gi, "Ü")
    .replace(/&Ouml;/gi, "Ö")
    .replace(/&Auml;/gi, "Ä")
    .replace(/\s+/g, " ")
    .trim();
}

async function redis(command) {
  const base = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!base || !token) throw new Error("Missing Redis credentials. Connect Upstash Redis to this Vercel project.");
  const response = await fetch(base, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error(`Redis request failed: HTTP ${response.status}`);
  const data = await response.json();
  if (data.error) throw new Error(data.error);
  return data.result;
}

async function telegram(message) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) throw new Error("Missing Telegram credentials. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Vercel.");
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: message,
      disable_web_page_preview: false
    }),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error(`Telegram request failed: HTTP ${response.status}`);
  const data = await response.json();
  if (!data.ok) throw new Error("Telegram rejected the message");
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const secret = process.env.CRON_SECRET;
  const auth = req.headers.authorization || "";
  const supplied = req.headers["x-cron-secret"] || auth.replace(/^Bearer\s+/i, "");
  if (!secret || supplied !== secret) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  try {
    const results = await Promise.all(SOURCES.map(async (source) => {
      try {
      const response = await fetch(source.url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; BVB-Away-Ticket-Monitor/1.0)",
          "Accept": "text/html,application/xhtml+xml"
        },
        signal: AbortSignal.timeout(7000)
      });
      if (!response.ok) throw new Error(`${source.name}: HTTP ${response.status}`);
      const html = await response.text();
      const text = htmlToText(html);
      const hash = crypto.createHash("sha256").update(text).digest("hex");
      const key = `bvb-monitor:v1:${source.name.replace(/[^a-z0-9]/gi, "_")}`;
      const previous = await redis(["GET", key]);
      const hasPositiveSignal = POSITIVE_SIGNALS.some(signal => text.toLowerCase().includes(signal));
      const changed = Boolean(previous && previous !== hash);

      // First successful check establishes a baseline. Later alerts require a content
      // change and an availability/presale phrase. The alert is deliberately labelled
      // as a possible availability signal; the live shop remains authoritative.
      if (changed && hasPositiveSignal) {
        await telegram([
          "🟡 Mögliche neue BVB-Auswärtsticket-Verfügbarkeit",
          source.name,
          "Bitte den Status im offiziellen Shop prüfen:",
          source.url,
          "Hinweis: Diese Meldung ist ein Hinweis, keine bestätigte Ticketzusage."
        ].join("\n"));
      }

      await redis(["SET", key, hash]);
      return { source: source.name, checked: true, changed, availabilitySignal: hasPositiveSignal };
      } catch (sourceError) {
        console.error(`BVB monitor source failed (${source.name}):`, sourceError.message);
        return { source: source.name, checked: false, error: sourceError.message };
      }
    }));

    const successful = results.some(result => result.checked);
    if (!successful) {
      return res.status(503).json({ ok: false, checkedAt: new Date().toISOString(), results });
    }
    return res.status(200).json({ ok: true, checkedAt: new Date().toISOString(), results });
  } catch (error) {
    console.error("BVB monitor check failed:", error.message);
    return res.status(500).json({ ok: false, error: error.message });
  }
};

module.exports.config = { maxDuration: 10 };
