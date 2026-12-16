module.exports = async function handler(req, res) {
  res.status(200).json({
    ok: true,
    service: "bvb-away-ticket-monitor",
    message: "Monitor API is deployed. Configure secrets and an external 2-minute scheduler to activate checks."
  });
};
