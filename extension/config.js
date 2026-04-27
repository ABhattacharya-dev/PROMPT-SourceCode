// config.js — Hardcoded Production Configuration
// If these are set, the extension will use them as defaults if nothing is manually saved in the Options page.

const PROMPT_CONFIG = {
  // Replace this with your actual AWS backend URL (e.g., "https://api.yourdomain.com/api/v1/refine" or EC2 IP)
  DEFAULT_BACKEND_URL: "http://15.206.153.254:8080/api/v1/refine",

  // This must match the PROMPT_BACKEND_TOKEN in your backend's .env file
  DEFAULT_BACKEND_TOKEN: "itsageminibasedpromptappbackendtoken",
};
