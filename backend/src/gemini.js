/**
 * Gemini proxy.
 *
 * SECURITY: the API key comes from the environment only. There is no
 * fallback literal — a missing key disables the feature instead of
 * silently using someone's credential.
 */
import config from './config/index.js';
import logger from './utils/logger.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export function isConfigured() {
  return Boolean(config.gemini.key);
}

export async function geminiChat(prompt, history = []) {
  if (!isConfigured()) {
    throw Object.assign(new Error('AI belum dikonfigurasi.'), {
      code: 'AI_NOT_CONFIGURED',
      status: 503,
      isOperational: true,
    });
  }

  const contents = [
    ...history.map((h) => ({ role: h.role, parts: [{ text: h.text }] })),
    { role: 'user', parts: [{ text: prompt }] },
  ];

  const url = `${BASE}/${config.gemini.model}:generateContent`;

  const r = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      // key in a header, not the URL — keeps it out of logs and proxies
      'x-goog-api-key': config.gemini.key,
    },
    body: JSON.stringify({ contents }),
  });

  if (!r.ok) {
    logger.error('Gemini request failed', { status: r.status });
    throw Object.assign(new Error('Layanan AI sedang tidak tersedia.'), {
      code: 'AI_UPSTREAM_ERROR',
      status: 502,
      isOperational: true,
    });
  }

  const d = await r.json();
  return d?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
}

export default { geminiChat, isConfigured };
