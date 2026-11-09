// Thay chữ trong document.xml của file Word, kể cả khi Word cắt 1 cụm chữ ra nhiều <w:r>.
// Chữ thay vào mang định dạng của run chứa ký tự đầu tiên. Không cần thư viện mẫu Word riêng.
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const T = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:t(?:\s[^>]*)?\/>/g;

// map: { 'chữ cần tìm': 'chữ thay' } — áp dụng cho mọi đoạn (paragraph)
export function replaceText(xml, map) {
  const keys = Object.keys(map).filter(Boolean);
  return xml.replace(/<w:p[\s>][\s\S]*?<\/w:p>/g, (p) => {
    const parts = [...p.matchAll(T)].map((m) => unesc(m[1] || ''));
    let text = parts.join('');
    if (!keys.some((k) => text.includes(k))) return p;
    for (const k of keys) {
      let from = 0;
      for (;;) {
        const s = text.indexOf(k, from);
        if (s < 0) break;
        const e = s + k.length;
        const v = String(map[k] ?? '');
        // node đầu (chứa ký tự s) nhận chữ thay; các node sau chỉ bị cắt phần thuộc [s,e)
        let pos = 0, started = false;
        for (let i = 0; i < parts.length && pos < e; i++) {
          const a = pos, b = pos + parts[i].length;
          pos = b;
          if (!started && s < b) {
            parts[i] = parts[i].slice(0, s - a) + v + parts[i].slice(Math.min(e, b) - a);
            started = true;
          } else if (started) parts[i] = parts[i].slice(Math.min(e, b) - a);
        }
        text = parts.join('');
        from = s + v.length;
      }
    }
    let i = 0;
    return p.replace(T, () => `<w:t xml:space="preserve">${esc(parts[i++])}</w:t>`);
  });
}
