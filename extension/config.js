/**
 * config.js — Extension Configuration
 *
 * ⚠️  SECURITY NOTE:
 * Chrome extension files are accessible to anyone who inspects the .crx package.
 * The token here is intentionally a "shared secret" model — it gates access to
 * YOUR backend. Keep your backend token strong (32+ random chars) and rotate it
 * if compromised. Do not reuse this token anywhere else.
 *
 * If you need stronger security:
 *   - Move backend to HTTPS (TLS encrypts the token in transit)
 *   - Add per-user API key support on the backend
 *   - Use an OAuth flow with a short-lived access token
 */

const PROMPT_CONFIG = {
  // Your backend endpoint — update this if your server address changes
  DEFAULT_BACKEND_URL: "http://15.206.153.254:8080/api/v1/refine",

  // Must match PROMPT_BACKEND_TOKEN in your backend .env
  // Rotate this token periodically and update both sides together
  DEFAULT_BACKEND_TOKEN: "itsageminibasedpromptappbackendtoken",
};
