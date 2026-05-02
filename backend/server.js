require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const helmet  = require('helmet');
const rateLimit = require('express-rate-limit');
const path    = require('path');
const Anthropic = require('@anthropic-ai/sdk');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app  = express();
const PORT = process.env.PORT || 3001;

// ── Security ───────────────────────────────────────────────────────────────────
// relax helmet's CSP so the web app can load CDN scripts (marked, highlight.js)
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc:  ["'self'"],
      scriptSrc:   ["'self'", "'unsafe-inline'", 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'unpkg.com'],
      styleSrc:    ["'self'", "'unsafe-inline'", 'fonts.googleapis.com', 'cdnjs.cloudflare.com'],
      fontSrc:     ["'self'", 'fonts.gstatic.com'],
      connectSrc:  ["'self'"],
      imgSrc:      ["'self'", 'data:'],
    }
  }
}));
app.use(cors());
app.use(express.json({ limit: '100kb' }));

// ── Serve the web app ──────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'landing.html'));
});
app.use(express.static(path.join(__dirname, 'public')));

// ── Rate limiters ──────────────────────────────────────────────────────────────
const analyzeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,   // 1 hour
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit reached: 20 analyses per hour. Please wait before trying again.' }
});

const chatLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit reached: 60 chat messages per hour. Please wait before trying again.' }
});

// ── Validate env ───────────────────────────────────────────────────────────────
const PROVIDER = (process.env.AI_PROVIDER || 'claude').toLowerCase();
const API_KEY  = process.env.AI_API_KEY;

if (!API_KEY) {
  console.error('ERROR: AI_API_KEY is not set in your .env file.');
  process.exit(1);
}

// ── AI clients ─────────────────────────────────────────────────────────────────
let claudeClient, geminiAI;
if (PROVIDER === 'claude') {
  claudeClient = new Anthropic({ apiKey: API_KEY });
} else if (PROVIDER === 'gemini') {
  geminiAI = new GoogleGenerativeAI(API_KEY);
} else {
  console.error(`Unknown AI_PROVIDER "${PROVIDER}". Use "claude" or "gemini".`);
  process.exit(1);
}

async function callAI(messages) {
  if (PROVIDER === 'claude') {
    const MODEL = process.env.AI_MODEL || 'claude-sonnet-4-6';
    const res = await claudeClient.messages.create({ model: MODEL, max_tokens: 4096, messages });
    return res.content[0].text;
  }

  // Gemini
  const MODEL = process.env.AI_MODEL || 'gemini-2.0-flash';
  const model = geminiAI.getGenerativeModel({ model: MODEL });
  if (messages.length === 1) {
    const result = await model.generateContent(messages[0].content);
    return result.response.text();
  }
  const history = messages.slice(0, -1).map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }]
  }));
  const chat = model.startChat({ history });
  const result = await chat.sendMessage(messages[messages.length - 1].content);
  return result.response.text();
}

// ── Prompt builders (server-side — API key never leaves the server) ────────────
const MAX_CODE = 50_000;

function buildFullReviewPrompt(code, lang) {
  return `You are an expert code reviewer. Analyze the following ${lang} code.

Respond with EXACTLY these three sections:

## Explanation
Clear explanation of what the code does — its purpose, inputs, outputs, and key logic.

## Bugs & Issues
List each bug, error, edge case, or bad practice with:
- What the problem is
- Where it occurs (line/snippet)
- A concrete fix with example code
If none found: "No significant issues detected."

## Refactoring Suggestions
List improvements for readability, performance, or maintainability with before/after snippets.
If already clean: "Code is well-structured."

\`\`\`${lang}
${code}
\`\`\``;
}

function buildBugPrompt(code, lang) {
  return `You are a bug-finding expert. Analyze this ${lang} code.

For each issue:
1. Issue type (bug / logic error / edge case / security / bad practice)
2. Location (line number or snippet)
3. Why it's a problem
4. Concrete fix with code example

If no issues, explain why the code looks correct.

\`\`\`${lang}
${code}
\`\`\``;
}

function buildRefactorPrompt(code, lang) {
  return `You are a code quality expert. Suggest refactoring improvements for this ${lang} code.

For each suggestion:
1. What to change and why (readability / performance / maintainability)
2. Before/after code snippet

Focus on meaningful improvements, not style nitpicks.

\`\`\`${lang}
${code}
\`\`\``;
}

function buildExplainPrompt(code, lang) {
  return `You are an expert software engineer. Explain this ${lang} code clearly.

Cover:
- What the code does overall
- How it works step by step
- Key algorithms, data structures, or patterns used
- What inputs it expects and what it produces

Use plain language a junior developer can follow.

\`\`\`${lang}
${code}
\`\`\``;
}

// ── Language detection from file extension ─────────────────────────────────────
const EXT_TO_LANG = {
  py: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript', jsx: 'javascript',
  java: 'java', c: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', h: 'cpp', hpp: 'cpp',
  cs: 'csharp', go: 'go', rs: 'rust', rb: 'ruby', php: 'php',
  swift: 'swift', kt: 'kotlin', kts: 'kotlin', sql: 'sql',
  sh: 'bash', bash: 'bash', zsh: 'bash', html: 'html', htm: 'html', css: 'css',
};

// ── Routes ─────────────────────────────────────────────────────────────────────

app.get('/health', (req, res) => {
  res.json({ status: 'ok', provider: PROVIDER });
});

app.get('/fetch-github', async (req, res) => {
  const { url } = req.query;

  if (typeof url !== 'string' || !url) {
    return res.status(400).json({ error: 'Missing required query param: url' });
  }

  let parsed;
  try { parsed = new URL(url); } catch {
    return res.status(400).json({ error: 'Invalid URL.' });
  }

  if (parsed.hostname !== 'github.com') {
    return res.status(400).json({ error: 'Only github.com URLs are supported.' });
  }

  // Expect: /owner/repo/blob/branch/...path
  const parts = parsed.pathname.replace(/^\//, '').split('/');
  if (parts.length < 5 || parts[2] !== 'blob') {
    return res.status(400).json({ error: 'URL must point to a file (e.g. github.com/user/repo/blob/main/file.py).' });
  }

  const [owner, repo, , branch, ...fileParts] = parts;
  const filePath = fileParts.join('/');
  const filename = fileParts[fileParts.length - 1] || 'file';
  const ext      = filename.includes('.') ? filename.split('.').pop().toLowerCase() : '';
  const lang     = EXT_TO_LANG[ext] || 'plaintext';
  const rawUrl   = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;

  let text;
  try {
    const r = await fetch(rawUrl);
    if (!r.ok) {
      return res.status(404).json({ error: `Could not fetch file (HTTP ${r.status}). Make sure the repository is public.` });
    }
    text = await r.text();
  } catch {
    return res.status(502).json({ error: 'Failed to reach GitHub. Check the URL and try again.' });
  }

  let truncated = false;
  if (text.length > MAX_CODE) {
    text = text.slice(0, MAX_CODE);
    truncated = true;
  }

  res.json({ code: text, lang, filename, truncated });
});

app.post('/analyze', analyzeLimiter, async (req, res) => {
  const { code, lang = 'plaintext', mode = 'full' } = req.body;

  if (typeof code !== 'string' || !code.trim()) {
    return res.status(400).json({ error: 'Missing required field: code' });
  }
  if (code.length > MAX_CODE) {
    return res.status(400).json({ error: `Code exceeds the ${MAX_CODE.toLocaleString()} character limit.` });
  }

  const prompts = {
    full:     buildFullReviewPrompt,
    bugs:     buildBugPrompt,
    refactor: buildRefactorPrompt,
    explain:  buildExplainPrompt,
  };
  const builder = prompts[mode] || buildFullReviewPrompt;

  try {
    const result = await callAI([{ role: 'user', content: builder(code, lang) }]);
    res.json({ result });
  } catch (err) {
    console.error('AI error:', err.message);
    res.status(502).json({ error: 'AI request failed. Please try again shortly.' });
  }
});

app.post('/chat', chatLimiter, async (req, res) => {
  const { code, lang = 'plaintext', history = [], question } = req.body;

  if (typeof question !== 'string' || !question.trim()) {
    return res.status(400).json({ error: 'Missing required field: question' });
  }
  if (typeof code !== 'string' || code.length > MAX_CODE) {
    return res.status(400).json({ error: 'Invalid or oversized code field' });
  }
  if (!Array.isArray(history) || history.length > 40) {
    return res.status(400).json({ error: 'History must be an array of at most 40 messages' });
  }

  const systemCtx = `You are an expert code reviewer helping a developer understand and improve their ${lang} code.
The code being discussed:
\`\`\`${lang}
${code}
\`\`\`
Answer clearly and concisely. Reference specific lines or patterns when relevant.`;

  const messages = [
    { role: 'user',      content: systemCtx + '\n\nI have a question about this code.' },
    { role: 'assistant', content: "Of course! I've reviewed the code. What would you like to know?" },
    ...history.map(m => ({ role: m.role, content: String(m.content).slice(0, 4000) })),
    { role: 'user', content: question }
  ];

  try {
    const result = await callAI(messages);
    res.json({ result });
  } catch (err) {
    console.error('Chat error:', err.message);
    res.status(502).json({ error: 'AI request failed. Please try again shortly.' });
  }
});

// ── Start ──────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`AI Code Reviewer running at http://localhost:${PORT}`);
  console.log(`Provider: ${PROVIDER} | Health check: http://localhost:${PORT}/health`);
});
