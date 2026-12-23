import DOMPurify from 'dompurify';
import { Marked, type Tokens } from 'marked';
import type { NousaiDocument } from './api';
import { highlight, knownLanguages, type HighlightedToken } from './highlight';

export interface Source {
  title: string;
  href: string;
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

/** Maps a NousAI source path (the GitHub URL of a docs page) to the page on this site. */
const toHref = (path: string) => {
  const match = /\/src\/content\/docs\/(.+?)\.mdx?$/.exec(path);
  if (!match) return path;
  const slug = match[1].replace(/(^|\/)index$/, '');
  return slug ? `/${slug}/` : '/';
};

/** Turns NousAI documents into unique links, in the order NousAI cited them. */
export const toSources = (documents: NousaiDocument[]): Source[] => {
  const sources = new Map<string, Source>();
  for (const { source } of documents) {
    const href = toHref(source.path);
    if (!sources.has(href)) sources.set(href, { title: source.title || href, href });
  }
  return [...sources.values()];
};

/**
 * The search endpoint returns Markdown with its code fences stripped (a `csharp` line followed by the code, ended by
 * two blank lines) and bold text as `****text****`. Restores both so the summary renders correctly.
 */
export const repairSearchSummary = (markdown: string) => {
  let repaired = markdown.replace(/\*{4}(.+?)\*{4}/g, '**$1**');
  if (!repaired.includes('```')) {
    repaired = repaired.replace(/(^|\n\n)([\w#+-]+)\n([\s\S]*?)(?=\n\n\n|\n*$)/g, (block, start, lang, code) =>
      knownLanguages.has(lang.toLowerCase()) ? `${start}\`\`\`${lang}\n${code}\n\`\`\`` : block
    );
  }
  return repaired;
};

/** Removes the indentation shared by all lines; the Search Agent indents code inside its fences. */
const dedent = (code: string) => {
  const lines = code.replace(/\s+$/, '').split('\n');
  const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => /^\s*/.exec(line)![0].length));
  return Number.isFinite(indent) && indent > 0 ? lines.map((line) => line.slice(indent)).join('\n') : lines.join('\n');
};

type CodeToken = Tokens.Code & { code?: string; lines?: HighlightedToken[][] };

const renderToken = ({ content, dark, light }: HighlightedToken) =>
  dark || light ? `<span style="--0:${dark};--1:${light}">${escapeHtml(content)}</span>` : escapeHtml(content);

/** Renders a code block with the markup of Starlight's Expressive Code, so its styles and copy button apply. */
const renderCode = (token: CodeToken) => {
  const code = token.code ?? token.text;
  const lines = token.lines ?? code.split('\n').map((line) => [{ content: line }]);
  const lang = token.lang?.split(/\s/)[0];
  const body = lines
    .map((line) => `<div class="ec-line"><div class="code">${line.map(renderToken).join('') || '\n'}</div></div>`)
    .join('');
  // Expressive Code's copy script turns U+007F back into line breaks.
  const copy = escapeHtml(code.replace(/\n/g, '\u007f'));
  return (
    `<div class="expressive-code"><figure class="frame not-content"><figcaption class="header"></figcaption>` +
    `<pre data-language="${escapeHtml(lang || 'plaintext')}"><code>${body}</code></pre>` +
    `<div class="copy"><div aria-live="polite"></div>` +
    `<button title="Copy to clipboard" data-copied="Copied!" data-code="${copy}"><div></div></button></div>` +
    `</figure></div>`
  );
};

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node instanceof HTMLAnchorElement && node.host && node.host !== window.location.host) {
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
  }
});

/**
 * Renders untrusted Markdown from NousAI to a sanitized fragment. Code blocks are highlighted like the rest of the
 * docs, and `[n]` citations link to the cited document.
 */
export const renderMarkdown = async (markdown: string, documents: NousaiDocument[] = []) => {
  const sources = toSources(documents);
  // The docs describe 1-based citations, but their example cites [0]; support both.
  const zeroBased = /\[0\](?![(:])/.test(markdown);

  const marked = new Marked({
    gfm: true,
    renderer: {
      code: renderCode,
      // Show raw HTML as text: answers mention generic types such as ISceneWatcher<T> outside code spans.
      html: ({ text }) => escapeHtml(text)
    },
    extensions: [
      {
        name: 'citation',
        level: 'inline',
        start: (src) => /\[\d+\]/.exec(src)?.index,
        tokenizer(src) {
          const match = /^\[(\d+)\](?![(:[])/.exec(src);
          if (!match) return undefined;
          const document = documents[Number(match[1]) - (zeroBased ? 0 : 1)];
          if (!document) return undefined;
          const href = toHref(document.source.path);
          const index = sources.findIndex((source) => source.href === href);
          return { type: 'citation', raw: match[0], href, title: sources[index].title, label: index + 1 };
        },
        renderer: ({ href, title, label }) =>
          `<sup><a href="${escapeHtml(href)}" title="${escapeHtml(title)}">${label}</a></sup>`
      }
    ]
  });

  const tokens = marked.lexer(markdown);
  const codeTokens: CodeToken[] = [];
  marked.walkTokens(tokens, (token) => {
    if (token.type === 'code') codeTokens.push(token as CodeToken);
  });
  await Promise.all(
    codeTokens.map(async (token) => {
      token.code = dedent(token.text);
      try {
        token.lines = await highlight(token.code, token.lang);
      } catch (error) {
        console.error(error); // Fall back to plain code.
      }
    })
  );

  // A fragment is inserted as nodes; serializing and re-parsing the sanitized HTML could reintroduce mutation XSS.
  return DOMPurify.sanitize(marked.parser(tokens), { RETURN_DOM_FRAGMENT: true }) ?? new DocumentFragment();
};
