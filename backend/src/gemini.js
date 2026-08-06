
const KEY = process.env.GEMINI_KEY || 'AQ.Ab8RN6LfDSl09M0tTRhsOhKAwD454cQpDvgJ2IHNHJDw_kSaaA';
const MODEL = 'gemini-3-flash-preview';
const URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${KEY}`;

export async function geminiChat(prompt, history=[]) {
  const contents = [
    ...history.map(h => ({ role: h.role, parts: [{ text: h.text }] })),
    { role: 'user', parts: [{ text: prompt }] }
  ];
  const r = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: contents })
  });
  const d = await r.json();
  try { return d.candidates[0].content.parts[0].text; }
  catch (e) { return 'ERR: ' + JSON.stringify(d).slice(0,200); }
}
