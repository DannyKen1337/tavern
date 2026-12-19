const URL_RE = /\bhttps?:\/\/[^\s<>"]+/gi;
const TAG_LINE = /^(?:\s*#[\p{L}\p{N}_]+[\s.,;!]*)+$/u;

const trimUrl = (raw) => {
  let url = raw, tail = '';
  while (/[.,;:!?)\]}'"»]$/.test(url) && !(url.endsWith(')') && url.includes('('))) { tail = url.slice(-1) + tail; url = url.slice(0, -1); }
  return { url, tail };
};

export function shortUrl(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    const rest = `${u.pathname}${u.search}`.replace(/\/$/, '');
    return rest ? `${host}/…` : host;
  } catch {
    return url.length > 32 ? `${url.slice(0, 30)}…` : url;
  }
}

export function splitLinks(line) {
  const out = [];
  let last = 0;
  for (const m of line.matchAll(URL_RE)) {
    const { url, tail } = trimUrl(m[0]);
    if (m.index > last) out.push({ text: line.slice(last, m.index) });
    out.push({ href: url, label: shortUrl(url) });
    if (tail) out.push({ text: tail });
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last) });
  return out;
}

export function tidyPost(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/[ \t\u00a0]+$/g, ''));
  let end = lines.length;
  while (end > 0 && !lines[end - 1].trim()) end -= 1;
  let tagStart = end;
  while (tagStart > 0 && (TAG_LINE.test(lines[tagStart - 1]) || (!lines[tagStart - 1].trim() && tagStart < end))) tagStart -= 1;
  while (tagStart < end && !lines[tagStart].trim()) tagStart += 1;
  const tags = lines.slice(tagStart, end).join(' ').match(/#[\p{L}\p{N}_]+/gu) || [];
  const body = lines.slice(0, tags.length ? tagStart : end);
  const paras = [];
  let cur = [];
  for (const l of body) {
    if (l.trim()) cur.push(l.trim());
    else if (cur.length) { paras.push(cur); cur = []; }
  }
  if (cur.length) paras.push(cur);
  const paragraphs = paras.map(p => p.map(splitLinks));
  const plain = paras.map(p => p.join(' ')).join(' ');
  return { paragraphs, tags, long: plain.length > 180 || paras.length > 2 || tags.length > 0 };
}

export function linkParagraphs(text) {
  const paras = [];
  let cur = [];
  for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const l = raw.trim();
    if (l) cur.push(splitLinks(l));
    else if (cur.length) { paras.push(cur); cur = []; }
  }
  if (cur.length) paras.push(cur);
  return paras;
}
