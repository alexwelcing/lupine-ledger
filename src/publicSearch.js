import { validateActivity } from './researchActivity.js';
const words = value => String(value || '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const text = value => typeof value === 'string' ? value : Object.values(value || {}).join(' ');
export function createPublicSearch() {
  const records = new Map();
  function put(record) { records.set(record.key, { ...record, tokens: new Set(words(record.body)), titleTokens: new Set(words(text(record.title))) }); }
  return {
    evidence(item) {
      if (item.id !== 'FCC-ALLOY-01' || item.route !== '/evidence/#fcc-alloy-01') return;
      put({ key: 'evidence:' + item.id, id: item.id, kind: 'evidence',
        title: item.id + ' · ' + item.title, subtitle: item.subtitle, route: item.route,
        body: [item.id, item.title, item.subtitle, ...item.tags].join(' ') });
    },
    article(article, body = '') {
      put({ key: `article:${article.id}`, id: article.id, kind: 'article', title: article.title,
        status: article.status, editorialCorrection: article.editorialCorrection,
        subtitle: article.subtitle, route: `#/read/${encodeURIComponent(article.id)}`,
        body: [article.id, article.status, article.editorialCorrection ? 'editorial correction corrected' : '', text(article.title), text(article.subtitle), ...(article.tags || []), body].join(' ') });
    },
    activity(record) {
      validateActivity(record);
      put({ key: `activity:${record.id}`, id: record.id, kind: 'activity', title: record.title,
        supersedes: record.supersedes, correctionReason: record.correctionReason,
        subtitle: record.summary, observedAt: record.observedAt, route: `#/activity/${encodeURIComponent(record.id)}`,
        body: [record.title, record.summary, record.correctionReason || '', ...record.findings, ...record.limitations, record.nextStep].join(' ') });
    },
    remove(key) { records.delete(key); },
    search(query) {
      const terms = words(query);
      const queryId = terms.join('-');
      // An exact public identifier is unambiguous even when its tokens also occur in prose.
      const exact = records.get('article:' + queryId) || records.get('evidence:' + queryId.toUpperCase());
      if (exact) return [exact];
      const rank = r => {
        if (!queryId) return 0;
        if (r.id.toLowerCase() === queryId) return 3;
        if (r.status === queryId || (r.editorialCorrection && queryId === 'editorial-correction')) return 2;
        if (terms.every(t => r.titleTokens.has(t))) return 1;
        return 0;
      };
      const successors = new Map([...records.values()].filter(r => r.kind === 'activity' && r.supersedes)
        .map(r => [r.supersedes, r.id]));
      return [...records.values()].map(r => ({ ...r, supersededBy: r.kind === 'activity' ? successors.get(r.id) || null : null })).filter(r => terms.every(t => r.tokens.has(t)))
        .sort((a,b) => rank(b) - rank(a) || (b.observedAt || '').localeCompare(a.observedAt || '') || text(a.title).localeCompare(text(b.title)));
    },
  };
}
