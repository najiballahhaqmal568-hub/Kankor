// Shared by Node ingestion and the browser. Parse the restricted XML grammar
// without interpreting markup, then render only the returned SVG element tree.
export const MAX_SVG_BYTES = 32 * 1024;
const tags = new Set([
  'svg', 'g', 'path', 'line', 'rect', 'circle', 'ellipse', 'polygon', 'polyline',
  'text', 'tspan', 'defs', 'marker', 'linearGradient', 'radialGradient', 'stop', 'title', 'desc',
]);
const numericAttrs = new Set([
  'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
  'stroke-width', 'font-size', 'offset', 'opacity', 'stop-opacity',
]);
const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const length = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?:%|px)?$/;
const idPattern = /^[A-Za-z_][\w.-]*$/;
const reference = /^url\(\s*#([A-Za-z_][\w.-]*)\s*\)$/;
const svgNamespace = 'http://www.w3.org/2000/svg';
const entities = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"]]);
const malformed = 'ساختار SVG معتبر نیست';
const xmlChar = /^[\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]*$/u;

function decode(value) {
  return value.replace(/&([^&;]*;)?/g, (_, entity) => {
    const key = entity?.slice(0, -1);
    if (entities.has(key)) return entities.get(key);
    if (key && /^#(?:\d+|x[\da-fA-F]+)$/.test(key)) {
      const codePoint = Number(key.replace(/^#x/, '0x').replace(/^#/, ''));
      if (codePoint <= 0x10ffff) {
        const character = String.fromCodePoint(codePoint);
        if (xmlChar.test(character)) return character;
      }
    }
    throw new Error(malformed);
  });
}

function finite(value) {
  return number.test(value) && Math.abs(Number(value)) <= 1_000_000;
}

function viewBox(value) {
  if (typeof value !== 'string') return null;
  const parts = value.trim().split(/[\s,]+/);
  return parts.length === 4 && parts.every(finite) && Number(parts[2]) > 0 && Number(parts[3]) > 0
    ? parts.join(' ') : null;
}

function paint(value) {
  return /^[a-zA-Z]+$|^#[\da-fA-F]{3,8}$|^(?:rgba?|hsla?)\([\d.,%+\-\s/]+\)$/.test(value);
}

function safeValue(name, value) {
  if (numericAttrs.has(name)) return length.test(value) && finite(value.replace(/(?:%|px)$/, ''));
  switch (name) {
    case 'viewBox': return !!viewBox(value);
    case 'd': return /^[MmZzLlHhVvCcSsQqTtAaEe\d.,+\-\s]+$/.test(value);
    case 'points': return /^[\d.,+\-eE\s]+$/.test(value);
    case 'fill':
    case 'stroke': return paint(value) || reference.test(value);
    case 'stop-color': return paint(value);
    case 'stroke-dasharray': return value === 'none' || /^[\d.,+\-eE%\s]+$/.test(value);
    case 'stroke-linecap': return /^(?:butt|round|square)$/.test(value);
    case 'stroke-linejoin': return /^(?:miter|round|bevel|arcs|miter-clip)$/.test(value);
    case 'transform': return /^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([\d.,+\-eE\s]+\)[,\s]*)+$/.test(value);
    case 'text-anchor': return /^(?:start|middle|end)$/.test(value);
    case 'dominant-baseline': return /^(?:auto|middle|central|hanging|alphabetic|ideographic|mathematical|text-before-edge|text-after-edge)$/.test(value);
    case 'font-family': return /^[\p{L}\p{N}\s,"'-]+$/u.test(value);
    case 'font-weight': return /^(?:normal|bold|bolder|lighter|[1-9]00)$/.test(value);
    case 'marker-start':
    case 'marker-end': return value === 'none' || reference.test(value);
    case 'id': return idPattern.test(value);
    case 'class': return value.split(/\s+/).every((part) => idPattern.test(part));
    case 'dir': return /^(?:ltr|rtl|auto)$/.test(value);
    default: return false;
  }
}

function isolateIds(root, nodes, prefix, issues) {
  const ids = new Map();
  for (const { tag, attrs } of nodes) {
    if (attrs.id) {
      if (ids.has(attrs.id)) {
        issues.add('شناسهٔ SVG تکراری است');
        delete attrs.id;
      } else {
        ids.set(attrs.id, tag);
        attrs.id = prefix + attrs.id;
      }
    }
    if (attrs.class) attrs.class = attrs.class.split(/\s+/).map((part) => prefix + part).join(' ');
  }
  for (const { attrs } of nodes) {
    for (const name of ['fill', 'stroke', 'marker-start', 'marker-end']) {
      const target = reference.exec(attrs[name] ?? '')?.[1];
      if (!target) continue;
      const tag = ids.get(target);
      const valid = name.startsWith('marker') ? tag === 'marker' : tag === 'linearGradient' || tag === 'radialGradient';
      if (valid) attrs[name] = `url(#${prefix}${target})`;
      else {
        issues.add('ارجاع SVG باید به یک تعریف در همان تصویر باشد');
        delete attrs[name];
      }
    }
  }
  // Root sizing belongs to the container. A viewBox provides the aspect ratio.
  delete root.attrs.width;
  delete root.attrs.height;
  root.attrs.xmlns = svgNamespace;
}

export function sanitizeSvg(input, idPrefix = 'diagram') {
  if (typeof input !== 'string' || input.length > MAX_SVG_BYTES ||
      new TextEncoder().encode(input).length > MAX_SVG_BYTES) {
    return { element: null, issues: ['diagram.svg باید متن با حداکثر ۳۲ کیلوبایت باشد'] };
  }
  if (!xmlChar.test(input)) return { element: null, issues: [malformed] };

  const opening = /<([A-Za-z_][\w.:-]*)/y;
  const closing = /<\/([A-Za-z_][\w.:-]*)\s*>/y;
  const attribute = /\s+([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
  const end = /\s*(\/?)>/y;
  const issues = new Set();
  const stack = [];
  const nodes = [];
  let root = null;
  let offset = 0;

  try {
    while (offset < input.length) {
      const parent = stack[stack.length - 1];
      if (input[offset] !== '<') {
        const next = input.indexOf('<', offset);
        const text = decode(input.slice(offset, next < 0 ? input.length : next));
        if (parent?.element) parent.element.children.push(text);
        else if (!parent && text.trim()) throw new Error(malformed);
        offset = next < 0 ? input.length : next;
        continue;
      }
      if (input.startsWith('<!--', offset)) {
        const next = input.indexOf('-->', offset + 4);
        if (next < 0) throw new Error(malformed);
        offset = next + 3;
        continue;
      }
      closing.lastIndex = offset;
      const close = closing.exec(input);
      if (close) {
        if (stack.pop()?.tag !== close[1]) throw new Error(malformed);
        offset = closing.lastIndex;
        continue;
      }
      opening.lastIndex = offset;
      const start = opening.exec(input);
      if (!start || stack.length >= 64) throw new Error(malformed);
      const tag = start[1];
      if (!parent && (tag !== 'svg' || root)) throw new Error(malformed);
      const allowed = tags.has(tag);
      if (!allowed) issues.add(`عنصر SVG مجاز نیست: ${tag}`);
      const element = allowed && (!parent || parent.element) ? { tag, attrs: {}, children: [] } : null;
      const seen = new Set();
      offset = opening.lastIndex;
      for (;;) {
        attribute.lastIndex = offset;
        const attr = attribute.exec(input);
        if (!attr) break;
        const [, name, double, single] = attr;
        if (seen.has(name)) throw new Error(malformed);
        seen.add(name);
        const value = decode(double ?? single).trim();
        if (name === 'xmlns' && !parent && value === svgNamespace) {
          // The renderer sets the namespace itself.
        } else if (!safeValue(name, value)) {
          issues.add(`ویژگی یا مقدار SVG مجاز نیست: ${name}`);
        } else if (element) {
          element.attrs[name] = value;
        }
        offset = attribute.lastIndex;
      }
      end.lastIndex = offset;
      const terminator = end.exec(input);
      if (!terminator) throw new Error(malformed);
      offset = end.lastIndex;
      if (element) {
        nodes.push(element);
        if (parent) parent.element.children.push(element);
        else root = element;
      }
      if (!terminator[1]) stack.push({ tag, element });
    }
    if (!root || stack.length) throw new Error(malformed);
    const { width, height } = root.attrs;
    const dimensions = [width, height].map((value) => value?.replace(/px$/, ''));
    const box = viewBox(root.attrs.viewBox) ?? viewBox(`0 0 ${dimensions.join(' ')}`);
    if (!box) throw new Error('SVG باید viewBox معتبر یا عرض و ارتفاع مثبت داشته باشد');
    root.attrs.viewBox = box;
    isolateIds(root, nodes, `kankor-${idPrefix.replace(/[^\w-]/g, '-')}-`, issues);
    return { element: root, issues: [...issues] };
  } catch (error) {
    return { element: null, issues: [...issues, error.message] };
  }
}

export function validateQuestionDiagram(diagram) {
  if (diagram === undefined) return [];
  if (!diagram || typeof diagram !== 'object' || Array.isArray(diagram) || diagram.kind !== 'svg') {
    return ['diagram.kind باید svg باشد'];
  }
  const issues = [];
  if (typeof diagram.alt !== 'string' || !diagram.alt.trim()) issues.push('diagram.alt باید متن غیرخالی باشد');
  if (diagram.caption !== undefined && typeof diagram.caption !== 'string') issues.push('diagram.caption باید متن باشد');
  if (diagram.placement !== undefined && !['above-stem', 'below-stem'].includes(diagram.placement)) {
    issues.push('diagram.placement باید above-stem یا below-stem باشد');
  }
  return [...issues, ...sanitizeSvg(diagram.svg).issues];
}
