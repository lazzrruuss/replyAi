/**
 * ReplyAI — Cloudflare Worker
 * Secure proxy between your frontend and the Claude API.
 * Your API key lives here, never in the browser.
 *
 * DEPLOY STEPS (free, ~5 min):
 *  1. Go to https://workers.cloudflare.com and sign up (free)
 *  2. Click "Create Worker"
 *  3. Paste this entire file into the editor
 *  4. Click "Settings" → "Variables" → add a secret:
 *       Name:  ANTHROPIC_API_KEY
 *       Value: your actual sk-ant-... key from console.anthropic.com
 *  5. Click "Save & Deploy"
 *  6. Copy your worker URL e.g. https://replyai.YOUR-NAME.workers.dev
 *  7. Paste that URL into replyai-complete.html where it says YOUR_WORKER_URL
 */

export default {
  async fetch(request, env) {

    // ── CORS preflight ──
    if (request.method === 'OPTIONS') {
      return corsResponse(null, 204);
    }

    // ── Only allow POST to /generate ──
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/generate') {
      return corsResponse(JSON.stringify({ error: 'Not found' }), 404);
    }

    // ── Parse request body ──
    let body;
    try {
      body = await request.json();
    } catch {
      return corsResponse(JSON.stringify({ error: 'Invalid JSON' }), 400);
    }

    const { message, tone, language } = body;

    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      return corsResponse(JSON.stringify({ error: 'Message is required' }), 400);
    }

    // ── Basic input sanitation ──
    const safeMessage = message.slice(0, 2000); // cap length
    const safeTone = ['friendly', 'formal', 'empathetic', 'concise'].includes(tone) ? tone : 'friendly';
    const safeLanguage = [
      'English','Spanish','French','German',
      'Portuguese','Arabic','Chinese','Japanese'
    ].includes(language) ? language : 'English';

    const toneDescriptions = {
      friendly:   'Warm & approachable',
      formal:     'Professional & polished',
      empathetic: 'Understanding & caring',
      concise:    'Short & to the point',
    };

    // ── Call Claude API ──
    let claudeRes;
    try {
      claudeRes = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type':         'application/json',
          'x-api-key':            env.ANTHROPIC_API_KEY,
          'anthropic-version':    '2023-06-01',
        },
        body: JSON.stringify({
          model:      'claude-sonnet-4-20250514',
          max_tokens: 1000,
          messages: [{
            role: 'user',
            content:
              `You are a customer support specialist. Write a reply to the following customer message.\n\n` +
              `Tone: ${safeTone} — ${toneDescriptions[safeTone]}\n` +
              `Language: ${safeLanguage}\n` +
              `Customer message: "${safeMessage}"\n\n` +
              `Write ONLY the reply text. No subject line. No explanations. No preamble. Just the reply itself, ready to send.`,
          }],
        }),
      });
    } catch (err) {
      return corsResponse(JSON.stringify({ error: 'Failed to reach Claude API' }), 502);
    }

    if (!claudeRes.ok) {
      const errText = await claudeRes.text();
      return corsResponse(JSON.stringify({ error: 'Claude API error', detail: errText }), 502);
    }

    const data = await claudeRes.json();
    const reply = data.content?.map(b => b.text || '').join('') || '';

    return corsResponse(JSON.stringify({ reply }), 200);
  }
};

// ── Helper: add CORS headers to every response ──
function corsResponse(body, status) {
  const headers = {
    'Content-Type':                 'application/json',
    'Access-Control-Allow-Origin':  '*',   // lock this to your domain in production
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  return new Response(body, { status, headers });
}
