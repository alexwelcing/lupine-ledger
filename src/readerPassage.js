// Reader passage navigation must stay inside the rendered article, not the preloaded corpus.
export function readerPassage(hash) {
  const [route, query = ''] = String(hash || '').split('?');
  return new URLSearchParams(query).get('passage') || route.split('#')[2] || '';
}

// In published JSON the contents list used Markdown and the heading IDs
// used rendered HTML. Entities, inline code and links can give different IDs.
// Accept an alias only for a unique entry and matching visible heading.
function contentsHeading(nodes, passage, toc) {
  const entries = toc.filter(entry => entry.id === passage);
  if (entries.length !== 1 || ![2, 3].includes(entries[0].depth)) return null;
  const { depth, text } = entries[0];
  const label = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  const matches = nodes.filter(node => node.tagName === 'H' + depth &&
    node.textContent.replace(/[`*_]/g, '').trim() === label);
  return matches.length === 1 ? matches[0] : null;
}

export function scrollReaderPassage(body, passage, toc = []) {
  if (!passage || !body.isConnected) return false;
  const nodes = Array.from(body.querySelectorAll('[id]'));
  const target = nodes.find(node => node.id === passage) || contentsHeading(nodes, passage, toc);
  if (!target) return false;
  target.scrollIntoView({ block: 'start', behavior: 'instant' });
  return true;
}

export function reviewedPassageRoute(link) {
  if (link?.provenance?.confidence !== 'extracted-reviewed' || !link.source?.startsWith('article:') || !link.passageAnchor) return null;
  const expected = `#/read/${encodeURIComponent(link.source.slice(8))}?passage=${encodeURIComponent(link.passageAnchor)}`;
  return link.articleRoute === expected ? expected : null;
}
