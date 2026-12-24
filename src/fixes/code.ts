import { parse, type ParserPlugin } from '@babel/parser';

/** A piece of parsed source code. Only the parts used here are typed. */
export interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

export interface Edit {
  start: number;
  end: number;
  text: string;
}

export function parseCode(source: string, file: string): Node {
  const plugins: ParserPlugin[] = /\.tsx?$/.test(file) ? ['typescript'] : [];
  if (!/\.ts$/.test(file)) plugins.push('jsx');
  return parse(source, { sourceType: 'module', plugins }) as unknown as Node;
}

export function applyEdits(source: string, edits: Edit[], file: string): string {
  const out = [...edits].sort((a, b) => b.start - a.start).reduce((s, e) => s.slice(0, e.start) + e.text + s.slice(e.end), source);
  // Parsed again, so a fix that would break the file is never saved.
  parseCode(out, file);
  return out;
}

const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && typeof (v as Node).type === 'string';

export function* walk(root: Node): Generator<Node> {
  const stack: Node[] = [root];
  while (stack.length) {
    const node = stack.pop()!;
    yield node;
    const children = Object.entries(node).flatMap(([key, v]) => (/omments$|^tokens$|^loc$|^extra$/.test(key) ? [] : Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []));
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]!);
  }
}

/** The text of a plain string, or null when it is worked out by code. */
export function plainText(node: Node | null | undefined): string | null {
  if (node?.type === 'StringLiteral') return node.value as string;
  if (node?.type === 'JSXExpressionContainer') return plainText(node.expression as Node);
  if (node?.type === 'TemplateLiteral' && !(node.expressions as Node[]).length) {
    return ((node.quasis as Node[])[0]!.value as { cooked: string }).cooked;
  }
  return null;
}

export const body = (file: Node) => (file.program as Node).body as Node[];
export const isClientCode = (file: Node) => ((file.program as Node).directives as Node[]).some((d) => (d.value as Node).value === 'use client');

export function property(object: Node, name: string): Node | undefined {
  return (object.properties as Node[]).find((p) => p.type === 'ObjectProperty' && !p.computed && ((p.key as Node).name === name || (p.key as Node).value === name));
}

const unwrap = (node: Node | null): Node | null => (node && ['TSSatisfiesExpression', 'TSAsExpression'].includes(node.type) ? unwrap(node.expression as Node) : node);

/** Finds "export const metadata = { ... }" in a Next.js page or layout. */
export function findMetadata(file: Node): { object: Node | null; dynamic: boolean } {
  for (const statement of body(file)) {
    if (statement.type !== 'ExportNamedDeclaration') continue;
    const d = statement.declaration as Node | null;
    if (d?.type === 'FunctionDeclaration' && (d.id as Node).name === 'generateMetadata') return { object: null, dynamic: true };
    if (d?.type === 'VariableDeclaration') {
      for (const v of d.declarations as Node[]) {
        const name = (v.id as Node).name;
        if (name === 'generateMetadata') return { object: null, dynamic: true };
        if (name !== 'metadata') continue;
        const init = unwrap(v.init as Node | null);
        return init?.type === 'ObjectExpression' ? { object: init, dynamic: false } : { object: null, dynamic: true };
      }
    }
    const names = (statement.specifiers as Node[] | undefined) ?? [];
    if (names.some((s) => ['metadata', 'generateMetadata'].includes((s.exported as Node).name as string))) return { object: null, dynamic: true };
  }
  return { object: null, dynamic: false };
}

/** Adds or replaces one value in the page's metadata. Returns a reason when that is not safe. */
export function setMetadata(source: string, file: string, keys: [string] | [string, string], value: string): { source: string } | { reason: string } {
  const tree = parseCode(source, file);
  if (isClientCode(tree)) return { reason: 'The page runs in the browser ("use client"), and Next.js does not allow metadata there.' };
  const { object, dynamic } = findMetadata(tree);
  if (dynamic) return { reason: 'The page works out its metadata with code, so it needs a developer.' };
  const literal = JSON.stringify(value);
  const [key, inner] = keys;
  const fresh = inner ? `${key}: { ${inner}: ${literal} }` : `${key}: ${literal}`;
  let edit: Edit;
  if (!object) {
    const imports = body(tree).filter((n) => n.type === 'ImportDeclaration');
    const at = imports.at(-1)?.end ?? ((tree.program as Node).directives as Node[]).at(-1)?.end ?? 0;
    edit = { start: at, end: at, text: `${at ? '\n\n' : ''}export const metadata = {\n  ${fresh},\n};\n${at ? '' : '\n'}` };
  } else {
    const have = property(object, key);
    const target = have?.value as Node | undefined;
    if (!target) edit = { start: object.start + 1, end: object.start + 1, text: `\n  ${fresh},` };
    else if (!inner) {
      if (plainText(target) === null) return { reason: `The ${key} is worked out by code, so it needs a developer.` };
      edit = { start: target.start, end: target.end, text: literal };
    } else {
      if (target.type !== 'ObjectExpression') return { reason: `"${key}" is worked out by code, so it needs a developer.` };
      const old = property(target, inner)?.value as Node | undefined;
      if (old && plainText(old) === null) return { reason: `The ${inner} is worked out by code, so it needs a developer.` };
      edit = old ? { start: old.start, end: old.end, text: literal } : { start: target.start + 1, end: target.start + 1, text: ` ${inner}: ${literal},` };
    }
  }
  return { source: applyEdits(source, [edit], file) };
}

/** Removes a "robots" setting that hides the page. null when this file has none. */
export function removeNoindex(source: string, file: string): string | null {
  const { object } = findMetadata(parseCode(source, file));
  const robots = object && property(object, 'robots');
  if (!object || !robots) return null;
  const value = robots.value as Node;
  const index = value.type === 'ObjectExpression' ? (property(value, 'index')?.value as Node | undefined) : undefined;
  const hides = /noindex|none/i.test(plainText(value) ?? '') || (index?.type === 'BooleanLiteral' && index.value === false);
  if (!hides) return null;
  const after = /^[ \t]*,/.exec(source.slice(robots.end))?.[0].length ?? 0;
  const before = /(?:\r?\n)?[ \t]*$/.exec(source.slice(0, robots.start))![0].length;
  return applyEdits(source, [{ start: robots.start - before, end: robots.end + after, text: '' }], file);
}

export const tagName = (element: Node): string | null => {
  const name = (element.openingElement as Node).name as Node;
  return name.type === 'JSXIdentifier' ? (name.name as string) : null;
};

export function attribute(element: Node, name: string): Node | undefined {
  return ((element.openingElement as Node).attributes as Node[]).find((a) => a.type === 'JSXAttribute' && (a.name as Node).name === name);
}

export const hasSpread = (element: Node) => ((element.openingElement as Node).attributes as Node[]).some((a) => a.type === 'JSXSpreadAttribute');

export function* elements(tree: Node): Generator<Node> {
  for (const node of walk(tree)) if (node.type === 'JSXElement') yield node;
}

export const jsxValue = (text: string) => (/["{}<>&\\\r\n]/.test(text) ? `{${JSON.stringify(text)}}` : `"${text}"`);

/** Makes the first h2 to h6 of a page its h1. The words stay the same. */
export function promoteHeading(source: string, file: string): { source: string; text: string } | null {
  for (const element of elements(parseCode(source, file))) {
    const tag = tagName(element);
    if (tag === 'h1') return null;
    if (!tag || !/^h[2-6]$/.test(tag)) continue;
    const open = (element.openingElement as Node).name as Node;
    const close = (element.closingElement as Node | null)?.name as Node | undefined;
    if (!close) return null;
    const text = source.slice((element.openingElement as Node).end, (element.closingElement as Node).start).replace(/\s+/g, ' ').trim();
    return { text, source: applyEdits(source, [{ start: open.start, end: open.end, text: 'h1' }, { start: close.start, end: close.end, text: 'h1' }], file) };
  }
  return null;
}

/** Puts a tag first inside what the page's main component returns. */
export function insertIntoPage(source: string, file: string, jsx: string): string | null {
  const tree = parseCode(source, file);
  const main = body(tree).find((n) => n.type === 'ExportDefaultDeclaration')?.declaration as Node | undefined;
  if (!main) return null;
  let component: Node | undefined = main;
  if (main.type === 'Identifier') {
    component = body(tree).flatMap((n) => (n.type === 'VariableDeclaration' ? (n.declarations as Node[]) : [n])).find((n) => (n.id as Node | undefined)?.name === main.name);
    if (component?.type === 'VariableDeclarator') component = component.init as Node;
  }
  if (!component || !/Function/.test(component.type)) return null;
  const inner = component.body as Node;
  // The last plain "return" of the component itself, not one inside a condition or a helper.
  const returned = inner.type === 'BlockStatement' ? ((inner.body as Node[]).findLast((n) => n.type === 'ReturnStatement')?.argument as Node | undefined) : inner;
  if (returned?.type !== 'JSXElement' && returned?.type !== 'JSXFragment') return null;
  const open = (returned.openingElement ?? returned.openingFragment) as Node;
  if (open.selfClosing) return null;
  return applyEdits(source, [{ start: open.end, end: open.end, text: `\n      ${jsx}` }], file);
}
