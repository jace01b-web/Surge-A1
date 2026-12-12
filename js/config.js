// Surge config
//
// apiKey:     built-in Groq key. Surge uses it automatically and never shows it in Settings.
//             Anyone who opens this file (or presses F12) can read it, so for a public site
//             use proxyUrl (Surge Cloud, see SETUP.txt) and leave apiKey empty.
// proxyUrl:   your Surge Cloud server. When set, it is used first and also shows the
//             shared daily usage of everyone. Check SETUP.txt (about 5 minutes, free).
// proxyUrls:  optional extra servers. If the first is blocked, Surge tries the next one.
// fallbacks:  optional backup AI providers (any OpenAI-compatible API). Used only if
//             Groq is blocked, down, or out of quota. Example:
//               {name: 'Cerebras', base: 'https://api.cerebras.ai/v1', key: 'csk-...', model: 'llama-3.3-70b'}
//             Keys put here are readable with F12, same as apiKey.
// dailyTokens: optional. Your total daily token budget, for the "daily capacity" bar when
//             there is no Surge Cloud server. Leave 0 if you don't know it.
window.SURGE_CONFIG = {
  apiKey: '',
  proxyUrl: 'https://surge-a1.pages.dev',                // main server (works where *.workers.dev is blocked)
  proxyUrls: ['https://surge.jace01b.workers.dev'],     // backup server
  fallbacks: [],
  dailyTokens: 0
};
