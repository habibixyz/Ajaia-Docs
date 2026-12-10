import sanitizeHtml from 'sanitize-html';

const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'h1',
  'h2',
  'h3',
  'ul',
  'ol',
  'li',
  'blockquote',
  'code',
  'pre',
  'hr',
];

export function sanitizeDocumentHtml(rawHtml: string): string {
  const cleaned = sanitizeHtml(rawHtml, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {},
    disallowedTagsMode: 'discard',
  }).trim();

  return cleaned || '<p></p>';
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function extractPlainTextExcerpt(html: string, maxLength = 140): string {
  const plain = html
    .replace(/<\/(p|h1|h2|h3|li|blockquote|pre)>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

  if (!plain) return 'Empty document';
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength - 1).trimEnd()}…`;
}

export function htmlToMarkdown(title: string, html: string): string {
  const decode = (str: string) =>
    str
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");

  let body = html
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `# ${t}\n\n`)
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `## ${t}\n\n`)
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `### ${t}\n\n`)
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, t) => `> ${t.replace(/<\/?p>/gi, '').trim()}\n\n`)
    .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, (_, __, t) => `**${t}**`)
    .replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, (_, __, t) => `*${t}*`)
    .replace(/<u>([\s\S]*?)<\/u>/gi, (_, t) => `<u>${t}</u>`)
    .replace(/<s>([\s\S]*?)<\/s>/gi, (_, t) => `~~${t}~~`)
    .replace(/<code>([\s\S]*?)<\/code>/gi, (_, t) => `\`${t}\``)
    .replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, items) => {
      let idx = 1;
      return items.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m: string, li: string) => `${idx++}. ${li.replace(/<\/?p>/gi, '').trim()}\n`) + '\n';
    })
    .replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_, items) =>
      items.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m: string, li: string) => `- ${li.replace(/<\/?p>/gi, '').trim()}\n`) + '\n'
    )
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_, t) => `${t}\n\n`)
    .replace(/<hr\s*\/?>/gi, '---\n\n')
    .replace(/<[^>]+>/g, '');

  body = decode(body).replace(/\n{3,}/g, '\n\n').trim();
  return `# ${title}\n\n${body}\n`;
}
