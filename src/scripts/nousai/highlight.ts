import type { HighlighterCore, LanguageRegistration } from 'shiki/core';

type LangLoader = () => Promise<{ default: LanguageRegistration[] }>;

// Languages are loaded on demand, so only the grammars an answer uses are downloaded.
const loaders: Record<string, LangLoader> = {
  csharp: () => import('shiki/langs/csharp.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  shellscript: () => import('shiki/langs/shellscript.mjs'),
  powershell: () => import('shiki/langs/powershell.mjs'),
  xml: () => import('shiki/langs/xml.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
  sql: () => import('shiki/langs/sql.mjs')
};

const aliases: Record<string, string> = {
  'c#': 'csharp',
  cs: 'csharp',
  bash: 'shellscript',
  sh: 'shellscript',
  shell: 'shellscript',
  zsh: 'shellscript',
  ps: 'powershell',
  ps1: 'powershell',
  pwsh: 'powershell',
  js: 'javascript',
  ts: 'typescript',
  yml: 'yaml'
};

/** The languages fenced code blocks are recognised in, including aliases. */
export const knownLanguages = new Set([...Object.keys(loaders), ...Object.keys(aliases)]);

export const resolveLanguage = (lang: string | undefined) => {
  const name = lang?.trim().toLowerCase() ?? '';
  const resolved = aliases[name] ?? name;
  return resolved in loaders ? resolved : undefined;
};

let highlighter: Promise<HighlighterCore> | undefined;

// Starlight's Expressive Code uses Night Owl, dark first (`--0`) and light second (`--1`).
const getHighlighter = () =>
  (highlighter ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import('shiki/core'),
      import('shiki/engine/javascript')
    ]);
    return createHighlighterCore({
      themes: [import('shiki/themes/night-owl.mjs'), import('shiki/themes/night-owl-light.mjs')],
      langs: [],
      engine: createJavaScriptRegexEngine()
    });
  })());

export interface HighlightedToken {
  content: string;
  dark?: string;
  light?: string;
}

/** Tokenizes code per line with dark and light colors; unknown languages come back as plain lines. */
export const highlight = async (code: string, lang: string | undefined): Promise<HighlightedToken[][]> => {
  const resolved = resolveLanguage(lang);
  if (!resolved) return code.split('\n').map((line) => (line ? [{ content: line }] : []));

  // The grammar downloads alongside the highlighter; repeated imports are served from the module cache.
  const [shiki, grammar] = await Promise.all([getHighlighter(), loaders[resolved]()]);
  if (!shiki.getLoadedLanguages().includes(resolved)) await shiki.loadLanguage(grammar);

  return shiki
    .codeToTokensWithThemes(code, { lang: resolved, themes: { dark: 'night-owl', light: 'night-owl-light' } })
    .map((line) =>
      line.map(({ content, variants }) => ({ content, dark: variants.dark?.color, light: variants.light?.color }))
    );
};
