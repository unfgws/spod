/** Read the repository's text files and draw them on the sPod screen. */
const rootUrl = new URL('../', import.meta.url);

/** Add a file here to list it under Docs. Paths are relative to the repository root. */
export const SPOD_DOCS = [
  { id: 'doc-readme', label: 'Read me', file: 'README.md' },
  { id: 'doc-notice', label: 'Notice', file: 'NOTICE' },
  { id: 'doc-credits', label: 'Asset credits', file: 'ASSET-CREDITS.md' },
  { id: 'doc-contributing', label: 'Contributing', file: 'CONTRIBUTING.md' },
  { id: 'doc-license', label: 'Licence', file: 'LICENSE', reflow: true },
];

const textCache = new Map();

async function loadText(file) {
  if (!textCache.has(file)) {
    textCache.set(file, fetch(new URL(file, rootUrl)).then((response) => {
      if (!response.ok) throw new Error(`Could not load ${file}`);
      return response.text();
    }).catch((error) => {
      textCache.delete(file);
      throw error;
    }));
  }
  return textCache.get(file);
}

function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function safeUrl(value) {
  try {
    const url = new URL(value, rootUrl);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function link(label, target) {
  const href = safeUrl(target);
  if (!href) return document.createTextNode(label);
  const anchor = element('a', 'spod-doc__link');
  const doc = SPOD_DOCS.find((entry) => new URL(entry.file, rootUrl).href === href);
  if (doc) anchor.dataset.docLink = doc.id;
  else {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  anchor.href = href;
  appendInline(anchor, label);
  return anchor;
}

/** Images are scaled to the screen; tapping one opens it full size. */
function image(source, alt = '') {
  const href = safeUrl(source);
  if (!href) return document.createTextNode(alt);
  const anchor = element('a', 'spod-doc__image');
  anchor.href = href;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  const picture = element('img');
  picture.alt = alt;
  picture.loading = 'lazy';
  picture.addEventListener('error', () => anchor.replaceChildren(alt || 'Open image'), { once: true });
  picture.src = href;
  anchor.append(picture);
  return anchor;
}

function appendInline(parent, text) {
  const pattern = /!\[([^\]]*)\]\(([^)\s]+)[^)]*\)|\[([^\]]+)\]\(([^)\s]+)[^)]*\)|`([^`]+)`|\*\*([^*]+)\*\*|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?])/g;
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    parent.append(text.slice(end, match.index));
    const [whole, alt, imageUrl, label, linkUrl, code, bold, bareUrl] = match;
    if (imageUrl) parent.append(image(imageUrl, alt));
    else if (linkUrl) parent.append(link(label, linkUrl));
    else if (code) parent.append(element('code', '', code));
    else if (bold) parent.append(element('strong', '', bold));
    else if (parent.closest?.('a')) parent.append(whole);
    else parent.append(link(bareUrl, bareUrl));
    end = match.index + whole.length;
  }
  parent.append(text.slice(end));
}

function textBlock(className, text) {
  const node = element('span', `spod-doc__block ${className}`);
  appendInline(node, text);
  return node;
}

const tableCells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
const startsBlock = (line) => /^(\s*```|#{1,6}\s|\s*([-*+]|\d+\.)\s|\s*\||\s*<)/.test(line);

/** A small Markdown reader covering what this repository uses. Unknown syntax stays as text. */
function markdownBlocks(source) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    if (/^\s*```/.test(line)) {
      const code = [];
      for (i += 1; i < lines.length && !/^\s*```/.test(lines[i]); i += 1) code.push(lines[i]);
      i += 1;
      blocks.push(element('span', 'spod-doc__block spod-doc__code', code.join('\n')));
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push(textBlock(`spod-doc__heading spod-doc__heading--${Math.min(heading[1].length, 3)}`, heading[2]));
      i += 1;
      continue;
    }
    if (/^\s*</.test(line)) {
      // Raw HTML: keep only its images and text, never its markup.
      const html = [];
      while (i < lines.length && lines[i].trim()) html.push(lines[i++]);
      const parsed = new DOMParser().parseFromString(html.join('\n'), 'text/html');
      const group = element('span', 'spod-doc__block');
      for (const node of parsed.body.querySelectorAll('img')) group.append(image(node.getAttribute('src') ?? '', node.alt));
      const text = parsed.body.textContent.trim();
      if (text) group.append(text);
      blocks.push(group);
      continue;
    }
    if (line.trim().startsWith('|') && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) {
      // Tables are too wide for the screen, so each row becomes a stacked entry.
      for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i += 1) {
        const [first, ...rest] = tableCells(lines[i]);
        const row = textBlock('spod-doc__row', first);
        row.append(textBlock('', rest.join(' · ')));
        blocks.push(row);
      }
      continue;
    }
    const item = line.match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
    if (item) {
      const marker = /\d/.test(item[1]) ? item[1] : '•';
      blocks.push(textBlock('spod-doc__item', `${marker} ${item[2]}`));
      i += 1;
      continue;
    }
    const paragraph = [line.trim()];
    for (i += 1; i < lines.length && lines[i].trim() && !startsBlock(lines[i]); i += 1) paragraph.push(lines[i].trim());
    blocks.push(textBlock('', paragraph.join('\n')));
  }
  return blocks;
}

function plainBlocks(source, reflow) {
  return source.replace(/\r\n?/g, '\n').split(/\n\s*\n/).filter((part) => part.trim()).map((part) => {
    const lines = part.split('\n').map((line) => line.trim());
    return textBlock('', lines.join(reflow ? ' ' : '\n').trim());
  });
}

/** Fill a container with a document. The container is rebuilt only when the file changes. */
export function renderSpodDoc(container, file) {
  if (container.dataset.docFile === file) return;
  container.dataset.docFile = file;
  container.replaceChildren(element('span', 'spod-doc__block', 'Loading…'));
  container.scrollTop = 0;
  const entry = SPOD_DOCS.find((doc) => doc.file === file);
  loadText(file).then((source) => {
    if (container.dataset.docFile !== file) return;
    const blocks = file.endsWith('.md') ? markdownBlocks(source) : plainBlocks(source, entry?.reflow);
    for (const block of blocks) block.dataset.noticeParagraph = '';
    container.replaceChildren(...blocks);
  }).catch(() => {
    if (container.dataset.docFile !== file) return;
    delete container.dataset.docFile;
    container.replaceChildren(element('span', 'spod-doc__block', 'This file couldn’t load. Press Menu and open it again.'));
  });
}
