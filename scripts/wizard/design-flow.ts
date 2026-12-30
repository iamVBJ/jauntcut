// Where a value in a design comes from, followed through the code itself and not through its types: a list can be
// given a wrong type without one word that says so (docs of TypeScript: "a note on soundness"), and then the
// types say number where a word is. Two questions are answered here, for design-check.ts.
//   origins()  every place a value can come from. What can't be followed is "unknown", and never taken as fine.
//   tainted()  whether a word can hold letters the design did not write out itself: words of the post, or a piece
//              cut out of another word. It goes by name, so it says yes too often rather than too seldom.
import type { Node } from "typescript/unstable/ast";

export type Code = {
  nodes: { n: Node; kind: string; type: boolean }[];
  kindOf(n: Node): string;
  part(n: Node, name: string): Node | undefined;
  textOf(n: Node): string;
  codeOf(n: Node): string;
  own(name: Node): Node | undefined; // what a name in the design stands for, if the design made it or brought it in
  lib(name: Node): boolean; // a name every program has
  from(field: Node): "own" | "src" | "lib" | "other" | "none"; // who made a field: x.field or { field } of x
  wordy(n: Node): boolean; // its type holds words that are not known beforehand
  word(n: Node): boolean; // its type is a word
  plain(n: Node): boolean; // its type is words, numbers, yes and no, or nothing
};
export type Origin = Node | "unknown" | "app" | "app number"; // app: what the app hands to Scene or Slide

const WRAPS = /^(ParenthesizedExpression|NonNullExpression|AsExpression|SatisfiesExpression)$/, FUNCTION = /^(ArrowFunction|FunctionExpression|FunctionDeclaration)$/;
// What a list hands to the function given to it: the thing itself, and its number.
const EACH: Record<string, { item: number; at: number }> = { map: { item: 0, at: 1 }, flatMap: { item: 0, at: 1 }, forEach: { item: 0, at: 1 }, find: { item: 0, at: 1 }, findIndex: { item: 0, at: 1 }, some: { item: 0, at: 1 }, every: { item: 0, at: 1 }, reduce: { item: 1, at: 2 } };
// A design may give none of its own things these names, so x.map(...) is a list's own or nothing at all.
export const OF_LISTS = new Set([...Object.keys(EACH), "sort", "reverse", "slice", "concat", "push"]);

export const flow = (code: Code) => {
  const { nodes, kindOf, part, textOf, codeOf, own, lib } = code;
  const list = (n: Node, name: string) => ((n as unknown as Record<string, readonly Node[] | undefined>)[name] ?? []) as readonly Node[];
  const args = (n: Node) => list(n, "arguments");
  const bare = (n: Node): Node => (WRAPS.test(kindOf(n)) ? bare(part(n, "expression")!) : n);
  const outer = (n: Node): Node => (WRAPS.test(kindOf(n.parent)) ? outer(n.parent) : n);
  const method = (call: Node) => {
    const f = bare(part(call, "expression")!);
    return kindOf(f) === "PropertyAccessExpression" ? { on: part(f, "expression")!, name: textOf(part(f, "name")!) } : undefined;
  };
  const globally = (call: Node, name: string, what?: string) => {
    const f = part(call, "expression")!, m = method(call);
    return what === undefined ? kindOf(f) === "Identifier" && textOf(f) === name && lib(f) : !!m && kindOf(m.on) === "Identifier" && textOf(m.on) === name && lib(m.on) && (what === "*" || m.name === what);
  };
  // Everywhere a name is used, by where it was made.
  const uses = new Map<Node, Node[]>();
  for (const { n, kind, type } of nodes) {
    if (kind !== "Identifier" || type) continue;
    const made = own(n);
    if (made && part(made, "name") !== n) uses.set(made, [...(uses.get(made) ?? []), n]);
  }
  const usesOf = (made: Node) => uses.get(made) ?? [];
  const isConst = (made: Node) => kindOf(made) === "VariableDeclaration" && /^const\b/.test(codeOf(made.parent));
  const sign = (n: Node) => (kindOf(n) === "BinaryExpression" ? codeOf(part(n, "operatorToken")!) : undefined);
  const changes = (made: Node) => usesOf(made).map((u) => outer(u)).filter((u) => (/=$/.test(sign(u.parent) ?? "") && !/^([=!]==?|<=|>=)$/.test(sign(u.parent)!) && part(u.parent, "left") === u) || (/UnaryExpression$/.test(kindOf(u.parent)) && /^(\+\+|--)|(\+\+|--)$/.test(codeOf(u.parent)))).map((u) => u.parent);
  const returnsOf = (f: Node): Node[] => {
    const body = part(f, "body")!;
    if (kindOf(body) !== "Block") return [body];
    const all: Node[] = [], walk = (n: Node) => {
      if (FUNCTION.test(kindOf(n))) return;
      if (kindOf(n) === "ReturnStatement" && part(n, "expression")) all.push(part(n, "expression")!);
      n.forEachChild((c) => void walk(c));
    };
    walk(body);
    return all;
  };
  const gives = (made: Node): boolean => ["Scene", "Slide"].includes(codeOf(part(made, "name")!)) && kindOf(made) === "VariableDeclaration" && /^export\b/.test(codeOf(made.parent.parent));

  // A value that leads back to itself adds nothing new, so it is left out the second time. That is only so while the
  // question is about the value itself. Of o.next.k, o may come from o.next again, and that is another shape: there,
  // coming round again is "unknown".
  type Seen = { all: Set<unknown>; busy: Set<unknown>; within: boolean };
  const anew = (): Seen => ({ all: new Set(), busy: new Set(), within: false });
  const under = (s: Seen): Seen => ({ all: new Set(), busy: new Set(s.busy), within: true });
  const once = (s: Seen, what: unknown, look: () => Origin[]): Origin[] => {
    if (s.within ? s.busy.has(what) : s.all.has(what)) return s.within ? ["unknown"] : [];
    const again = s.busy.has(what);
    s.all.add(what);
    s.busy.add(what);
    const found = look();
    if (!again) s.busy.delete(what);
    return found;
  };
  const each = (all: readonly Node[], seen: Seen) => all.flatMap((n) => origins(n, seen));
  const origins = (given: Node, seen: Seen = anew()): Origin[] => once(seen, bare(given), () => originsOf(bare(given), seen));
  const originsOf = (n: Node, seen: Seen): Origin[] => {
    const kind = kindOf(n);
    if (kind === "Identifier") {
      const made = own(n);
      return !made || kindOf(made) === "ImportSpecifier" || kindOf(made) === "ImportClause" ? [n] : madeOf(made, seen);
    }
    if (kind === "ConditionalExpression") return each([part(n, "whenTrue")!, part(n, "whenFalse")!], seen);
    if (kind === "BinaryExpression" && /^(&&|\|\||\?\?)$/.test(sign(n)!)) return each([part(n, "left")!, part(n, "right")!], seen);
    if (kind === "BinaryExpression" && sign(n) === "=") return origins(part(n, "right")!, seen);
    if (kind === "ElementAccessExpression") return items(part(n, "expression")!, seen);
    if (kind === "PropertyAccessExpression" && !/^(lib|other)$/.test(code.from(part(n, "name")!))) return fields(origins(part(n, "expression")!, under(seen)), textOf(part(n, "name")!), seen);
    if (kind === "CallExpression") {
      const f = bare(part(n, "expression")!), made = kindOf(f) === "Identifier" ? own(f) : undefined, body = made && functionOf(made), m = method(n);
      if (body) return each(returnsOf(body), seen);
      if (m?.name === "reduce" && args(n).length === 2 && FUNCTION.test(kindOf(args(n)[0]))) return [...origins(args(n)[1], seen), ...each(returnsOf(args(n)[0]), seen)];
    }
    return [n];
  };
  const functionOf = (made: Node): Node | undefined => {
    if (kindOf(made) === "FunctionDeclaration") return made;
    const start = isConst(made) && part(made, "initializer");
    return start && FUNCTION.test(kindOf(bare(start))) ? bare(start) : undefined;
  };
  // What a variable, a parameter or a part of one can hold.
  const madeOf = (made: Node, seen: Seen): Origin[] => once(seen, made, () => madeFrom(made, seen));
  const madeFrom = (made: Node, seen: Seen): Origin[] => {
    const kind = kindOf(made), later = changes(made).flatMap((c): Origin[] => (sign(c) === "=" ? origins(part(c, "right")!, seen) : [c]));
    if (kind === "FunctionDeclaration") return [made];
    if (kind === "BindingElement") {
      const pattern = made.parent, whole = pattern.parent, start = part(made, "initializer"), rest = !!part(made, "dotDotDotToken");
      if (rest) return ["unknown"];
      const held = madeOf(whole, under(seen)), first = start ? origins(start, seen) : [];
      if (kindOf(pattern) === "ObjectBindingPattern") return [...later, ...first, ...fields(held, codeOf(part(made, "propertyName") ?? part(made, "name")!), seen)];
      const at = list(pattern, "elements").indexOf(made);
      return [...later, ...first, ...held.flatMap((h): Origin[] => {
        if (typeof h === "string" || kindOf(h) !== "ArrayLiteralExpression" || list(h, "elements").some((e) => kindOf(e) === "SpreadElement")) return typeof h === "string" ? ["unknown"] : items(h, seen);
        const e = list(h, "elements")[at];
        return e ? origins(e, seen) : [];
      })];
    }
    const start = part(made, "initializer"), first = start ? origins(start, seen) : [];
    if (kind === "VariableDeclaration") {
      const loop = made.parent.parent;
      return [...later, ...(kindOf(loop) === "ForOfStatement" ? items(part(loop, "expression")!, seen) : first)];
    }
    if (kind !== "Parameter" || part(made, "dotDotDotToken")) return ["unknown"];
    const f = made.parent, at = list(f, "parameters").indexOf(made), holder = outer(f).parent;
    const all: Origin[] = [...later, ...first];
    const named = kindOf(f) === "FunctionDeclaration" ? f : kindOf(holder) === "VariableDeclaration" && isConst(holder) ? holder : undefined;
    if (!named) return [...all, ...handed(outer(f), at, seen)];
    if (gives(named)) all.push(at === 0 ? "app" : "unknown");
    for (const u of usesOf(named)) {
      const o = outer(u), p = o.parent, on = kindOf(p);
      if (on === "JsxClosingElement") continue;
      if (/^Jsx(Opening|SelfClosing)Element$/.test(on)) all.push(...(at === 0 ? [p] : []));
      else if (on === "CallExpression" && part(p, "expression") === o) {
        const a = args(p);
        if (a.some((x) => kindOf(x) === "SpreadElement")) all.push("unknown");
        else if (a[at]) all.push(...origins(a[at], seen));
      } else all.push(...handed(o, at, seen));
    }
    return all;
  };
  // What a function gets that is handed straight to a list, or to Array.from.
  const handed = (f: Node, at: number, seen: Seen): Origin[] => {
    const call = f.parent;
    if (kindOf(call) !== "CallExpression" || !args(call).includes(f)) return ["unknown"];
    if (globally(call, "Array", "from") && args(call)[1] === f) return at === 1 ? ["app number"] : at === 0 ? items(args(call)[0], seen) : ["unknown"];
    const m = method(call), way = m && EACH[m.name];
    if (!m || !way || args(call)[0] !== f) return ["unknown"];
    if (at === way.at) return ["app number"];
    if (at === way.item) return items(m.on, seen);
    return m.name === "reduce" && at === 0 && args(call).length === 2 ? origins(call, seen) : ["unknown"];
  };
  const fields = (held: Origin[], name: string, seen: Seen): Origin[] =>
    held.flatMap((h): Origin[] => {
      if (h === "app") return name === "scene" || name === "n" ? ["app number"] : ["unknown"];
      if (typeof h === "string") return ["unknown"];
      const kind = kindOf(h), jsx = /^Jsx(Opening|SelfClosing)Element$/.test(kind), all = kind === "ObjectLiteralExpression" ? list(h, "properties") : jsx ? list(part(h, "attributes")!, "properties") : undefined;
      if (!all || name === "children" || all.some((p) => /Spread/.test(kindOf(p)))) return ["unknown"];
      const p = all.find((x) => textOf(part(x, "name")!) === name);
      if (!p) return [];
      if (kindOf(p) === "ShorthandPropertyAssignment") return origins(part(p, "name")!, seen);
      const value = part(p, "initializer"), inner = value && kindOf(value) === "JsxExpression" ? part(value, "expression") : value;
      return inner ? origins(inner, seen) : ["unknown"];
    });
  // What a list can hold.
  const items = (given: Node, seen: Seen): Origin[] => once(seen, `items ${bare(given).pos} ${bare(given).end}`, () => itemsOf(bare(given), seen));
  const itemsOf = (n: Node, seen: Seen): Origin[] => {
    const kind = kindOf(n);
    if (kind === "ArrayLiteralExpression") return list(n, "elements").flatMap((e) => (kindOf(e) === "SpreadElement" ? items(part(e, "expression")!, seen) : kindOf(e) === "OmittedExpression" ? [] : origins(e, seen)));
    if (kind === "ConditionalExpression") return [...items(part(n, "whenTrue")!, seen), ...items(part(n, "whenFalse")!, seen)];
    if (kind === "Identifier") {
      const made = own(n);
      if (!made || !isConst(made) || kindOf(part(made, "name")!) !== "Identifier" || !part(made, "initializer")) return ["unknown"];
      const pushed = usesOf(made).flatMap((u) => {
        const call = u.parent.parent;
        return kindOf(u.parent) === "PropertyAccessExpression" && kindOf(call) === "CallExpression" && method(call)?.name === "push" ? args(call).flatMap((a) => (kindOf(a) === "SpreadElement" ? items(part(a, "expression")!, seen) : origins(a, seen))) : [];
      });
      return [...items(part(made, "initializer")!, seen), ...pushed];
    }
    if (kind === "CallExpression") {
      const m = method(n), a = args(n);
      if (globally(n, "Array", "from") && a[1] && FUNCTION.test(kindOf(a[1]))) return each(returnsOf(a[1]), seen);
      if (m?.name === "map" && a[0] && FUNCTION.test(kindOf(a[0]))) return each(returnsOf(a[0]), seen);
      if (m && /^(slice|sort|reverse)$/.test(m.name)) return items(m.on, seen);
      const f = bare(part(n, "expression")!), made = kindOf(f) === "Identifier" ? own(f) : undefined, body = made && functionOf(made);
      if (body) return returnsOf(body).flatMap((r) => items(r, seen));
    }
    return ["unknown"];
  };

  // Sure to be a number when it runs, whatever its type says.
  const number = (given: Node) => origins(given).length > 0 && numeric(given); // of a value nobody gives, nothing is sure
  const numeric = (given: Node, seen: Seen = anew()): boolean => origins(given, seen).every((o) => o === "app number" || (typeof o !== "string" && counts(o, seen)));
  const counts = (n: Node, seen: Seen): boolean => {
    const kind = kindOf(n), s = sign(n);
    if (kind === "NumericLiteral") return true;
    if (kind === "PrefixUnaryExpression") return !/^!/.test(codeOf(n));
    if (kind === "PostfixUnaryExpression") return true;
    if (s) return /^(\*\*|<<|>>>?|[-*/%&|^])=?$/.test(s) || (s === "+" && numeric(part(n, "left")!, seen) && numeric(part(n, "right")!, seen)) || (s === "+=" && numeric(part(n, "right")!, seen));
    return kind === "CallExpression" && (globally(n, "Number") || globally(n, "parseInt") || globally(n, "parseFloat") || globally(n, "Math", "*"));
  };
  // The words a value is one of, all of them written out in the design.
  const written = (given: Node): string[] | undefined => {
    const all = origins(given).map((o) => (typeof o === "string" ? undefined : /^(StringLiteral|NoSubstitutionTemplateLiteral)$/.test(kindOf(o)) ? textOf(o) : undefined));
    return all.length && all.every((w) => w !== undefined) ? (all as string[]) : undefined;
  };
  const component = (given: Node): boolean => {
    const all = origins(given);
    return all.length > 0 && all.every((o) => {
      if (typeof o === "string") return false;
      const kind = kindOf(o);
      if (kind === "Identifier") return /^[A-Z]/.test(textOf(o)) && !!own(o) && kindOf(own(o)!) === "ImportSpecifier";
      if (kind === "CallExpression") return /^(React\.)?memo$/.test(codeOf(part(o, "expression")!)) && args(o).length === 1 && component(args(o)[0]);
      return FUNCTION.test(kind) || (/^(React\.Fragment|Series\.Sequence)$/.test(codeOf(o)) && code.from(part(o, "name")!) === "other");
    });
  };
  // Made on the spot, so that nothing else can know it under another type.
  const fresh = (given: Node): boolean => {
    const n = bare(given), kind = kindOf(n);
    if (kind === "ConditionalExpression") return fresh(part(n, "whenTrue")!) && fresh(part(n, "whenFalse")!);
    if (kind === "CallExpression") return globally(n, "Array", "from") || /^(map|filter|slice|concat|flatMap|flat|split)$/.test(method(n)?.name ?? "");
    return kind === "ArrayLiteralExpression" || kind === "NewExpression";
  };

  // ---- words that are not the design's own ----
  const bad = new Set(["children"]); // by name: x, a field x, and "x()" for what a function x gives back
  const namesIn = (n: Node): Node[] => (kindOf(n) === "Identifier" ? [n] : list(n, "elements").filter((e) => kindOf(e) === "BindingElement").flatMap((e) => namesIn(part(e, "name")!)));
  const tainted = (given: Node): boolean => {
    const n = bare(given), kind = kindOf(n), is = (name: string) => tainted(part(n, name)!);
    if (/Literal$/.test(kind) || !code.wordy(n)) return false;
    if (kind === "Identifier") return bad.has(textOf(n));
    if (kind === "ConditionalExpression") return is("whenTrue") || is("whenFalse");
    if (kind === "PropertyAccessExpression") {
      const from = code.from(part(n, "name")!);
      return bad.has(textOf(part(n, "name")!)) || from === "src" || (from === "none" && is("expression"));
    }
    if (kind === "ElementAccessExpression") return is("expression") || code.word(part(n, "expression")!);
    if (kind === "TemplateExpression") return list(n, "templateSpans").some((s) => !code.plain(part(s, "expression")!) || tainted(part(s, "expression")!));
    if (kind === "BinaryExpression") return is("left") || is("right") || (/^\+/.test(sign(n)!) && !(code.plain(part(n, "left")!) && code.plain(part(n, "right")!)));
    if (kind === "ArrayLiteralExpression") return list(n, "elements").some((e) => (kindOf(e) === "SpreadElement" ? tainted(part(e, "expression")!) || code.word(part(e, "expression")!) : tainted(e)));
    if (kind === "NewExpression") return args(n).some(tainted);
    if (kind !== "CallExpression") return false;
    const a = args(n), m = method(n), f = bare(part(n, "expression")!), made = kindOf(f) === "Identifier" ? own(f) : undefined, back = (x: Node | undefined) => !!x && (FUNCTION.test(kindOf(x)) ? returnsOf(x).some(tainted) : tainted(x) || bad.has("*()"));
    if (globally(n, "String")) return !a[0] || !code.plain(a[0]) || tainted(a[0]);
    if (globally(n, "Array", "from")) return a[1] ? back(a[1]) : tainted(a[0]) || code.word(a[0]);
    if (m && code.from(part(f, "name")!) === "lib") {
      if (m.name === "toFixed") return false;
      if (m.name === "toLocaleString" || code.word(m.on)) return true;
      return /^(map|flatMap)$/.test(m.name) ? back(a[0]) : tainted(m.on) || a.some((x) => (FUNCTION.test(kindOf(x)) ? m.name === "reduce" && back(x) : tainted(x)));
    }
    if (made && functionOf(made)) return bad.has(`${codeOf(part(made, "name")!)}()`);
    if (made && kindOf(made) === "ImportSpecifier") return a.some((x) => tainted(x) || (FUNCTION.test(kindOf(x)) && returnsOf(x).some(tainted)));
    return bad.has("*()") || a.some(tainted);
  };
  for (let size = -1; size !== bad.size; ) {
    size = bad.size;
    const mark = (names: Node[], yes: boolean) => yes && names.forEach((x) => bad.add(codeOf(x)));
    const open = nodes.some(({ n, kind, type }) => !type && kind === "CallExpression" && !resolved(n) && args(n).some(tainted));
    for (const { n, kind, type } of nodes) {
      if (type) continue;
      const name = part(n, "name"), start = part(n, "initializer"), inner = start && kindOf(start) === "JsxExpression" ? part(start, "expression") : start;
      if (kind === "VariableDeclaration") {
        const loop = kindOf(n.parent.parent) === "ForOfStatement" ? part(n.parent.parent, "expression")! : undefined, value = loop ?? start;
        if (value) mark(namesIn(name!), tainted(value) || ((!!loop || kindOf(name!) === "ArrayBindingPattern") && code.word(value)));
      }
      if (kind === "BindingElement" && kindOf(n.parent) === "ObjectBindingPattern") {
        const field = part(n, "propertyName") ?? name!;
        mark(namesIn(name!), bad.has(codeOf(field)) || code.from(field) === "src");
      }
      if ((kind === "BindingElement" || kind === "Parameter") && start) mark(namesIn(name!), tainted(start));
      if (/^(PropertyAssignment|JsxAttribute)$/.test(kind) && inner && tainted(inner)) bad.add(textOf(name!));
      if (kind === "BinaryExpression" && /^(=|\+=)$/.test(sign(n)!)) mark(namesIn(part(n, "left")!), tainted(part(n, "right")!));
      if (kind === "Parameter" && open) mark(namesIn(name!), true);
      if (FUNCTION.test(kind) && returnsOf(n).some(tainted)) {
        bad.add("*()");
        const holder = kind === "FunctionDeclaration" ? n : outer(n).parent;
        if (part(holder, "name")) bad.add(`${codeOf(part(holder, "name")!)}()`);
      }
      if (kind !== "CallExpression") continue;
      const f = bare(part(n, "expression")!), made = kindOf(f) === "Identifier" ? own(f) : undefined, called = made && functionOf(made), m = method(n);
      if (called) args(n).forEach((a, i) => list(called, "parameters")[i] && mark(namesIn(part(list(called, "parameters")[i], "name")!), tainted(a)));
      const given = m && globally(n, "Array", "from") ? args(n)[1] : args(n)[0], cb = given && (FUNCTION.test(kindOf(bare(given))) ? bare(given) : kindOf(bare(given)) === "Identifier" && own(bare(given)) ? functionOf(own(bare(given))!) : undefined);
      if (m && cb) {
        const at = globally(n, "Array", "from") ? 0 : EACH[m.name]?.item ?? 0, on = globally(n, "Array", "from") ? args(n)[0] : m.on, p = list(cb, "parameters");
        if (p[at]) mark(namesIn(part(p[at], "name")!), tainted(on) || code.word(on));
        if (m.name === "reduce" && p[0]) mark(namesIn(part(p[0], "name")!), tainted(n));
      }
      if (/^(push|set|add)$/.test(m?.name ?? "") && m && kindOf(m.on) === "Identifier") mark([m.on], args(n).some(tainted));
    }
  }
  function resolved(call: Node): boolean {
    const f = bare(part(call, "expression")!), made = kindOf(f) === "Identifier" ? own(f) : undefined;
    return (!!made && (!!functionOf(made) || kindOf(made) === "ImportSpecifier")) || (kindOf(f) === "Identifier" && lib(f)) || (kindOf(f) === "PropertyAccessExpression" && code.from(part(f, "name")!) !== "own");
  }
  return { number, written, component, fresh, tainted, usesOf, isConst, bare, outer, args, method };
};
