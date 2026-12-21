import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import cpp from 'highlight.js/lib/languages/cpp';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import { Marked, Renderer } from 'marked';

for (const [name, grammar] of Object.entries({ bash, cpp, java, javascript, json, python, sql, typescript })) {
  hljs.registerLanguage(name, grammar);
}

const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const markdown = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    // Only Markdown-generated markup is permitted. Images would make third-party requests.
    html: () => '',
    image: token => escape(token.text),
    heading(token) {
      const level = Math.min(6, token.depth + 2);
      return '<h'+level+'>'+this.parser.parseInline(token.tokens)+'</h'+level+'>';
    },
    link(token) {
      const label = this.parser.parseInline(token.tokens);
      try {
        const url = new URL(token.href);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return label;
        return '<a href="'+escape(url.href)+'" target="_blank" rel="noopener noreferrer">'+label+'</a>';
      } catch {
        return label;
      }
    },
    code(token) {
      const language = token.lang?.trim().split(/\s+/)[0]?.toLowerCase();
      const supported = language && hljs.getLanguage(language);
      const content = supported
        ? hljs.highlight(token.text, { language, ignoreIllegals: true }).value
        : escape(token.text);
      return '<pre tabindex="0"><code class="hljs">'+content+'</code></pre>';
    },
    table(token) {
      return '<div class="coach-table" tabindex="0" role="region" aria-label="Markdown table">'+Renderer.prototype.table.call(this, token)+'</div>';
    },
  },
});

const allowedTags = ['p','br','hr','h3','h4','h5','h6','strong','em','del','ul','ol','li','pre','code',
  'blockquote','a','table','thead','tbody','tr','th','td','span','div'];
const allowedAttributes = ['class','href','target','rel','start','align','tabindex','role','aria-label'];

export function renderCoachMarkdown(value) {
  return DOMPurify.sanitize(markdown.parse(String(value ?? '')), {
    ALLOWED_TAGS: allowedTags,
    ALLOWED_ATTR: allowedAttributes,
    ADD_URI_SAFE_ATTR: ['tabindex','start','align'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: true,
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
  });
}
