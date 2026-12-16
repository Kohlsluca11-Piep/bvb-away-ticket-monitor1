module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const secret = process.env.CRON_SECRET;
  const auth = req.headers.authorization || "";
  const supplied = req.headers["x-cron-secret"] || auth.replace(/^Bearer\\s+/i, "");
  if (!secret || supplied !== secret) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    return res.status(500).json({ ok: false, error: "Telegram configuration missing" });
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: "✅ BVB-Auswärtsticket-Monitor: Telegram-Test erfolgreich. Der Benachrichtigungskanal funktioniert."
      }),
      signal: AbortSignal.timeout(7000)
    });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      console.error("Telegram test failed:", data.description || response.status);
      return res.status(502).json({ ok: false, error: "Telegram rejected the test message" });
    }
    return res.status(200).json({ ok: true, message: "Telegram test message sent" });
  } catch (error) {
    console.error("Telegram test failed:", error.message);
    return res.status(502).json({ ok: false, error: "Could not send Telegram test message" });
  }
};

module.exports.config = { maxDuration: 10 };
