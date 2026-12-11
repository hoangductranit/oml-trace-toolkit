/**
 * A tolerant XML scanner.
 *
 * OML fragments and OutDoc exports are machine-written XML whose exact schema is
 * internal and changes between platform versions, so the hub matches tags and
 * attributes it recognises and ignores the rest rather than demanding a schema.
 */
export interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  inner: string;
  /** 1-based line of the opening tag inside the fragment. */
  line: number;
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#13;": "\r",
  "&#10;": "\n",
};

export function decodeXmlText(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENTITIES[m] ?? m);
}

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([\w:.-]+)\s*=\s*"([^"]*)"|([\w:.-]+)\s*=\s*'([^']*)'/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const key = m[1] ?? m[3];
    const value = m[2] ?? m[4] ?? "";
    attrs[key] = decodeXmlText(value);
  }
  return attrs;
}

function lineAt(xml: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < xml.length; i++) {
    if (xml.charCodeAt(i) === 10) line++;
  }
  return line;
}

/** Finds every occurrence of `tag`, including self-closing ones. */
export function findElements(xml: string, tag: string): XmlNode[] {
  const out: XmlNode[] = [];
  const open = new RegExp(`<${tag}(\\s[^>]*?)?(/)?>`, "gi");
  let m: RegExpExecArray | null;

  while ((m = open.exec(xml))) {
    const attrs = parseAttrs(m[1] ?? "");
    const selfClosing = m[2] === "/";
    const startLine = lineAt(xml, m.index);

    if (selfClosing) {
      out.push({ tag, attrs, inner: "", line: startLine });
      continue;
    }

    // Walk nested same-name tags so the matching close tag is the right one.
    let depth = 1;
    const scan = new RegExp(`<(/)?${tag}(\\s[^>]*?)?(/)?>`, "gi");
    scan.lastIndex = open.lastIndex;
    let innerEnd = -1;
    let n: RegExpExecArray | null;
    while ((n = scan.exec(xml))) {
      if (n[3] === "/") continue;
      depth += n[1] ? -1 : 1;
      if (depth === 0) {
        innerEnd = n.index;
        break;
      }
    }
    if (innerEnd < 0) {
      out.push({ tag, attrs, inner: xml.slice(open.lastIndex), line: startLine });
      break;
    }
    out.push({ tag, attrs, inner: xml.slice(open.lastIndex, innerEnd), line: startLine });
    open.lastIndex = innerEnd;
  }
  return out;
}

/** Reads a direct child's text, e.g. `<Query>select ...</Query>`. */
export function childText(xml: string, tag: string): string | undefined {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i");
  const m = re.exec(xml);
  if (!m) return undefined;
  const raw = m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  return decodeXmlText(raw).trim();
}

export function looksLikeXml(text: string): boolean {
  const head = text.slice(0, 400).trimStart();
  return head.startsWith("<?xml") || /^<[A-Za-z_][\w:.-]*/.test(head);
}
