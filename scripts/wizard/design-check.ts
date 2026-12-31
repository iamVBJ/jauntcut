// Reads a design before it is written. scenes.tsx and slides.tsx are code, which runs in the browser that draws
// them. So the assistant's are read here first by the TypeScript compiler, and only what a drawing needs is let
// through.
// It goes by what is allowed: a kind of code, a name or a module that is not on a list below is refused.
//
// It is the second lock. The first is where a design runs: only in the browser that draws, shut in by macOS, with no
// internet, none of the person's files or keys, and only its own post in the page (scripts/walls.ts, browser.sb;
// npm run wall-test). No command runs it in Node. The studio is outside that wall: there a design runs in the
// person's own browser. So this check matters most for the studio, and for what the wall can't stop.
//
// TypeScript's types can be wrong without a word that says so: a list passed on as a list of more kinds, a field
// that is said to be missing and is there, a value narrowed before it changes. So what matters most does not lean
// on types. A place in a list has to be a number, a component a function, and a name a word that is written out, by
// where they come from in the code (design-flow.ts). No name is ever made while it runs, and names that lead out
// can't be written, neither on a value nor in a type.
//
// What it can't catch. It lowers the risk of a harmful design and does not take it away.
// - A design that never ends, or needs all the memory there is. The job can be stopped by hand.
// - An address in the words of the post itself, or cut together from them, where a value goes by a type that is
//   wrong (a number that is a word). Straight ways into a background are refused, by the names values go by.
// - A way out through a fault in src/, React, Remotion or the browser, which a design may all use.
// - A wrong type that only spoils the drawing.
// - What a design draws: whether it is true, fair or any good. That is for the stills, and the person.
// - Anything but designs. story.ts, carousel.ts and post.ts are code too, and are not read here.
// It uses the compiler's `unstable` API, as TypeScript 7 has no other yet. If that changes, reading fails,
// and nothing is let through.
import { join, resolve } from "node:path";
import type { Node, SourceFile } from "typescript/unstable/ast";
import type { Checker, Project, Symbol as Named, Type } from "typescript/unstable/sync";
import { type Code, flow, OF_LISTS } from "./design-flow";

export type DesignFile = "scenes.tsx" | "slides.tsx";
export const HOME = resolve(__dirname, "../.."); // where the code is, whose types a design is held against
const LONGEST = 100_000; // letters, as in mcp-files.ts

const say = (names: string) => new Set(names.split(/\s+/));
// ---- what a design may use ----
const SRC = say("fonts devanagari lib language story/geo story/kit story/motion story/path story/picture story/safe story/StoryReel story/timing story/schema story/sound carousel/Photo carousel/schema");
// Parts that only some posts may use, by the style they are told in, and what a design may take of each.
export const EXTRA = { "story/steady": ["ShortWords", "SeriesFrame"], "story/paper": ["Strip", "Eyes", "Bubble", "Hand", "DateCard"], "story/borders": ["shapesOf"] } as const;
export type Extra = keyof typeof EXTRA;
const DATA = say("./map.json ./photos.json"), BORDERS = "./borders.json"; // the borders only with story/borders
const REACT = say("Fragment createElement memo useCallback useId useMemo");
// Photos are drawn with <Photo>, which finds their licence, so not Img or staticFile. No design uses a package of @remotion/.
const REMOTION = say("AbsoluteFill Easing Freeze Loop Sequence Series interpolate interpolateColors measureSpring random spring useCurrentFrame useVideoConfig");
const GLOBALS = say("Array Boolean Infinity Map Math NaN Number Set String isFinite isNaN parseFloat parseInt undefined");
const AS_VALUE = say("Boolean Infinity NaN Number String isFinite isNaN parseFloat parseInt undefined"); // the others only as Math.x or new Map
// What a design may ask of a list, a word, a number, a Map or a Set. All of them give back what they were given.
const OF_LIB = say("add at concat endsWith every filter find findIndex flat flatMap forEach get has includes indexOf join length map padStart push reduce repeat replace reverse set size slice some sort split startsWith toFixed toLocaleString toLowerCase toUpperCase trim");
const TYPE_NAMES = say("Array Map Omit Pick Readonly ReadonlyArray Record Set const");
const REACT_TYPES = say("CSSProperties ComponentProps FC ReactNode");
const TAGS = say("b br circle clipPath defs desc div ellipse em feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence filter foreignObject g i line linearGradient marker mask p path pattern polygon polyline radialGradient rect small span stop strong sub sup svg symbol text textPath title tspan use");
// Every kind of code there may be, by the compiler's names.
const KINDS = say(`SourceFile EndOfFile ImportDeclaration ImportClause NamedImports ImportSpecifier ExportKeyword TypeKeyword ConstKeyword
VariableStatement VariableDeclarationList VariableDeclaration FunctionDeclaration FunctionExpression ArrowFunction Parameter Block ReturnStatement IfStatement ForStatement ForOfStatement WhileStatement
SwitchStatement CaseBlock CaseClause DefaultClause BreakStatement ContinueStatement ExpressionStatement EmptyStatement NewExpression
Identifier StringLiteral NumericLiteral NoSubstitutionTemplateLiteral TemplateExpression TemplateHead TemplateSpan TemplateMiddle TemplateTail RegularExpressionLiteral TrueKeyword FalseKeyword NullKeyword
ObjectLiteralExpression PropertyAssignment ShorthandPropertyAssignment SpreadAssignment ArrayLiteralExpression SpreadElement OmittedExpression ObjectBindingPattern ArrayBindingPattern BindingElement
PropertyAccessExpression ElementAccessExpression CallExpression ParenthesizedExpression PrefixUnaryExpression PostfixUnaryExpression BinaryExpression ConditionalExpression NonNullExpression AsExpression SatisfiesExpression TypeOfExpression
JsxElement JsxOpeningElement JsxClosingElement JsxSelfClosingElement JsxFragment JsxOpeningFragment JsxClosingFragment JsxAttributes JsxAttribute JsxSpreadAttribute JsxExpression JsxText
TypeAliasDeclaration InterfaceDeclaration TypeReference TypeLiteral PropertySignature ArrayType TupleType NamedTupleMember UnionType IntersectionType LiteralType FunctionType ParenthesizedType TypeQuery TypeOperator IndexedAccessType QualifiedName StringKeyword NumberKeyword BooleanKeyword UndefinedKeyword KeyOfKeyword ReadonlyKeyword`);
const SIGNS = /^(\w+Token|FirstAssignment|FirstCompoundAssignment|LastCompoundAssignment|FirstBinaryOperator|LastBinaryOperator)$/;
// Two names stand for one kind, and the compiler gives the other one.
const SAME: Record<string, string> = { FirstStatement: "VariableStatement", FirstLiteralToken: "NumericLiteral", FirstNode: "QualifiedName", LastTemplateToken: "TemplateTail", FirstTemplateToken: "NoSubstitutionTemplateLiteral", FirstTypeNode: "TypePredicate", LastTypeNode: "ImportType" };
// ---- names that lead out of the drawing ----
const NAMES = say(`constructor prototype __proto__ __defineGetter__ __defineSetter__ __lookupGetter__ __lookupSetter__ getPrototypeOf setPrototypeOf defineProperty defineProperties hasOwnProperty isPrototypeOf propertyIsEnumerable toString valueOf
innerHTML outerHTML dangerouslySetInnerHTML __html insertAdjacentHTML insertAdjacentElement insertAdjacentText setHTML setHTMLUnsafe createContextualFragment setAttribute setAttributeNS setAttributeNode append appendChild prepend replaceWith replaceChildren replaceChild insertBefore insertNode attachShadow shadowRoot createElementNS write writeln execCommand
src srcDoc srcdoc srcSet srcset action formAction xmlBase ownerDocument defaultView contentWindow contentDocument parentNode parentElement firstChild lastChild childNodes currentTarget nativeEvent
current props refs stateNode containerInfo memoizedState memoizedProps pendingProps _owner _store $$typeof eval`);
const OF_CODE = say("apply bind call callee caller arguments"); // a word on a slide may be named like that, and nothing may be called by it
// Where a style or a drawing can name a picture to fetch. halo ends up in one inside the kit.
const FETCHES = /^((Webkit|Moz|ms)?(background(Image)?|borderImage(Source)?|listStyle(Image)?|content|cursor|filter|backdropFilter|clipPath|mask\w*|shapeOutside|offset(Path)?|fill|stroke|marker(Start|Mid|End)?)|halo)$/i;
// A bracket only with the name before it, so that no other name can be put there.
const BRACKETS = /(^|[^\w-])(translate(X|Y|3d)?|rotate|scale[XY]?|skew[XY]?|matrix|rgba?|hsla?|calc|min|max|clamp|blur|brightness|contrast|saturate|grayscale|sepia|opacity|invert|hue-rotate|drop-shadow|(repeating-)?(linear|radial|conic)-gradient|circle|ellipse|polygon|inset|path|cubic-bezier|steps|perspective|url(?=\(\s*["']?#))\(/g;
const REACHES = /https?:|wss?:|ftp:|(file|data|blob|javascript):\S|url\(\s*["']?(?!#)|(^|[\s("'])\/\/\S|@import|image-set\(|\\/i;
const PRAGMA = /@ts-|@jsx|sourceMappingURL|\/\/\/\s*</;
const RANDOM = "has to give the same picture each time: take random(\"a word\") from remotion";

export const checkDesign = async (text: string, file: DesignFile, slug = "zz-a-design", more: readonly Extra[] = []): Promise<string[]> => {
  if (text.length > LONGEST) return [`it is ${text.length} letters, ${LONGEST} at most`];
  if (PRAGMA.test(text)) return ["it holds an instruction to the compiler (@ts-, @jsx, /// < or sourceMappingURL): take it out"];
  const { API } = await import("typescript/unstable/sync");
  const dir = join(HOME, "topics", slug), at = join(dir, file), config = join(dir, "tsconfig.json");
  // Only these are made up, and nothing is written. Any map has the same type, and a real one can be 6 MB.
  const made: Record<string, string> = { [at]: text, [join(dir, "map.json")]: "[[[0,0]]]", [join(dir, "borders.json")]: '{"box":[0,0,1,1],"countries":{"A":[[[0,0]]]},"disputed":[{"name":"B","names":["B"],"note":"","rings":[[[0,0]]]}],"others":[]}', [config]: JSON.stringify({ extends: join(HOME, "tsconfig.json"), compilerOptions: { types: [] }, include: [], files: [at] }) };
  const api = new API({ cwd: HOME, fs: { readFile: (f) => made[f], fileExists: (f) => (f in made ? true : undefined), directoryExists: (d) => (d === dir ? true : undefined) } });
  try {
    const project = api.updateSnapshot({ openProjects: [config] }).getProject(config), source = project?.program.getSourceFile(at);
    if (!project || !source) throw new Error("the compiler could not read the design");
    const { program } = project, line = (pos: number) => text.slice(0, pos).split("\n").length;
    const tell = (all: readonly { pos: number; text: string; messageChain?: readonly { text: string }[] }[]) => all.map((d) => `line ${line(d.pos)}: ${[d.text, ...(d.messageChain ?? []).map((m) => m.text)].join(" ")}`);
    const broken = tell(program.getSyntacticDiagnostics(at));
    if (broken.length) return broken;
    const refused = await read(source, project, more);
    // The rules above lean on the types being right, so a design with a type that is wrong is not let through either.
    return refused.length ? refused : [...new Set([...tell([...program.getBindDiagnostics(at), ...program.getSemanticDiagnostics(at)]), ...program.getProgramDiagnostics().map((d) => d.text)])];
  } finally {
    api.close();
  }
};

const read = async (source: SourceFile, { checker }: Project, more: readonly Extra[]): Promise<string[]> => {
  const { SyntaxKind } = await import("typescript/unstable/ast"), { TypeFlags, SignatureKind } = await import("typescript/unstable/sync");
  const problems: string[] = [], mine = source.path, kindOf = (n: Node) => SAME[SyntaxKind[n.kind]] ?? SyntaxKind[n.kind];
  const textOf = (n: Node) => (n as unknown as { text: string }).text, codeOf = (n: Node) => n.getText(source);
  // Its parts by the compiler's own names for them.
  const part = (n: Node, name: string) => (n as unknown as Record<string, Node | undefined>)[name];
  const no = (n: Node, why: string) => {
    const start = n.getStart(source);
    problems.push(`line ${source.text.slice(0, start).split("\n").length}: ${why}`);
  };
  const nodes: Code["nodes"] = [], byPlace = new Map<string, Node>(), place = (n: { pos: number; end: number; kind: number }) => `${n.pos} ${n.end} ${n.kind}`;
  const TYPES = /(Type|TypeReference|TypeLiteral|TypeQuery|TypeAliasDeclaration|InterfaceDeclaration|TypeOperator|QualifiedName|PropertySignature|NamedTupleMember)$/;
  const walk = (n: Node, type: boolean) => {
    const kind = kindOf(n), inType = type || TYPES.test(kind);
    if (!KINDS.has(kind) && !SIGNS.test(kind)) return no(n, `${kind} is not something a design may use`);
    nodes.push({ n, kind, type: inType });
    byPlace.set(place(n), n);
    n.forEachChild((c) => void walk(c, inType));
  };
  walk(source, false);
  if (problems.length) return problems;

  // ---- what it brings in and gives out ----
  for (const { n, kind } of nodes) {
    if (kind !== "ImportDeclaration") continue;
    const from = textOf(part(n, "moduleSpecifier")!), clause = part(n, "importClause"), extra = more.find((m) => from === `../../src/${m}`), ours = !!extra || (from.startsWith("../../src/") && SRC.has(from.slice(10))), data = DATA.has(from) || (from === BORDERS && more.includes("story/borders"));
    if (part(n, "attributes")) no(n, "an import with attributes");
    if (!clause) no(n, `it brings in ${from} without using anything of it`);
    else if (!ours && !data && from !== "react" && from !== "remotion") no(n, `it may not bring in "${from}": only react, remotion, ./map.json, ./photos.json${more.includes("story/borders") ? `, ${BORDERS}` : ""} and ${[...SRC, ...more].map((s) => `../../src/${s}`).join(", ")}`);
    else if (part(clause, "name") && from !== "react" && !data) no(n, `${from} has nothing to bring in as a whole`);
    else if (from === "react" && part(clause, "name") && textOf(part(clause, "name")!) !== "React") no(n, "react comes in as React: import React from \"react\"");
    const allowed = from === "react" ? REACT : from === "remotion" ? REMOTION : undefined, wholeType = /^import\s+type\s+[^,\s]/.test(codeOf(n));
    part(clause ?? n, "namedBindings")?.forEachChild((s) => {
      const name = textOf(part(s, "propertyName") ?? part(s, "name")!), asType = wholeType || /^type\s+[^,]/.test(codeOf(s));
      if (extra && (asType || !(EXTRA[extra] as readonly string[]).includes(name))) no(s, `${name} of ${from} is not for a design: it may use ${EXTRA[extra].join(", ")}`);
      if (allowed && asType && !(from === "react" && REACT_TYPES.has(name))) no(s, `the type ${name} of ${from} is not for a design`);
      if (allowed && !asType && !allowed.has(name)) no(s, `${name} of ${from} is not for a design: it may use ${[...allowed].join(", ")}`);
    });
  }
  const gives = source.path.endsWith("slides.tsx") ? "Slide" : "Scene";
  const given = nodes.filter(({ n, kind }) => kind === "VariableStatement" && /^export\b/.test(codeOf(n))).flatMap(({ n }) => nodes.filter((d) => d.kind === "VariableDeclaration" && d.n.parent.parent === n).map((d) => codeOf(part(d.n, "name")!)));
  if (!given.includes(gives)) no(source, `it has to export const ${gives}`);

  // ---- every name in it ----
  const types = (all: Node[]) => (all.length ? checker.getTypeAtLocation(all) : []), symbols = (all: Node[]) => (all.length ? checker.getSymbolAtLocation(all) : []);
  const isName = (kind: string) => kind === "Identifier";
  const fieldOf = (n: Node): boolean => {
    const p = n.parent, kind = kindOf(p);
    if (/^(PropertyAccessExpression|PropertyAssignment|JsxAttribute|ShorthandPropertyAssignment)$/.test(kind)) return part(p, "name") === n;
    return kind === "BindingElement" && kindOf(p.parent) === "ObjectBindingPattern" && (part(p, "propertyName") ?? part(p, "name")) === n;
  };
  const names = nodes.filter(({ n, kind, type }) => isName(kind) && !type && !/^(ImportSpecifier|ImportClause)$/.test(kindOf(n.parent))).map(({ n }) => n), found = symbols(names);
  const libOf = (path?: string) => (path && /\/lib(\.[\w.]+)?\.d\.ts$/.test(path) ? path.split("/").at(-1)! : undefined);
  // What each name stands for. { a } is short for { a: a }, and { a } = b for b.a, so there it is both a name and a field.
  const stands = new Map<Node, Named | undefined>(), madeBy = new Map<Node, Named | undefined>();
  const patterns = nodes.filter(({ kind }) => kind === "ObjectBindingPattern").map(({ n }) => n), taken = new Map(types(patterns).map((t, i) => [patterns[i], t]));
  names.forEach((n, i) => {
    const on = kindOf(n.parent);
    if (on === "BindingElement" && fieldOf(n)) {
      const t = taken.get(n.parent.parent);
      madeBy.set(n, t && checker.getPropertyOfType(t, textOf(n)));
      if (part(n.parent, "name") === n) stands.set(n, found[i]);
    } else if (on === "ShorthandPropertyAssignment") {
      stands.set(n, checker.getShorthandAssignmentValueSymbol(n.parent));
      madeBy.set(n, found[i]);
    } else (fieldOf(n) ? madeBy : stands).set(n, found[i]);
  });
  const asked = new Map<Node, ReturnType<Code["from"]>>();
  const fromWhere = (field: Node) => asked.get(field) ?? (asked.set(field, lookedUp(field)), asked.get(field)!);
  const lookedUp = (field: Node): ReturnType<Code["from"]> => {
    const paths = madeBy.get(field)?.declarations.map((d) => d.path) ?? [];
    if (!paths.length) return "none";
    if (paths.every((p) => p === mine)) return "own";
    if (paths.some((p) => libOf(p))) return "lib";
    return paths.some((p) => /\/node_modules\//.test(p)) ? "other" : "src";
  };
  const own = (n: Node): Node | undefined => {
    const all = stands.get(n)?.declarations ?? [];
    if (!all.length || !all.every((d) => d.path === mine)) return undefined;
    const made = all.map((d) => d.resolve()).filter((d) => d && /^(VariableDeclaration|Parameter|BindingElement|FunctionDeclaration|ImportSpecifier|ImportClause)$/.test(kindOf(d)))[0];
    return made && byPlace.get(place(made));
  };
  const known = new Map<Node, Node | undefined>();
  const ownOf = (n: Node) => (known.has(n) ? known.get(n) : (known.set(n, own(n)), known.get(n)));
  const isLib = (n: Node) => GLOBALS.has(textOf(n)) && stands.has(n) && !ownOf(n) && (stands.get(n)?.declarations ?? []).every((d) => libOf(d.path));

  for (const n of names) {
    const name = textOf(n), field = fieldOf(n), p = n.parent, on = kindOf(p), said = field ? `.${name}` : name, from = field ? fromWhere(n) : undefined;
    if (codeOf(n) !== name) { no(n, "a name written with escapes"); continue; }
    if (field) {
      if (NAMES.has(name) || /^on[A-Z]/.test(name)) no(n, `${said} is not for a design`);
      else if (OF_CODE.has(name) && (from === "lib" || from === "other" || (kindOf(outer(p).parent) === "CallExpression" && part(outer(p).parent, "expression") === outer(p)))) no(n, `${said} is not for a design`);
      else if (OF_LISTS.has(name) && on !== "PropertyAccessExpression") no(n, `${name} is what a list can do, so give yours another name`);
      else if (from === "lib" && !(on === "PropertyAccessExpression" && isName(kindOf(part(p, "expression")!)) && ["Math", "Array"].includes(textOf(part(p, "expression")!)))) {
        if ((madeBy.get(n)?.declarations ?? []).some((d) => libOf(d.path)?.startsWith("lib.dom"))) no(n, `${said} reaches the page itself: a design only draws`);
        else if (!OF_LIB.has(name)) no(n, `${said} is not for a design: of lists, words and numbers it may use ${[...OF_LIB].join(", ")}`);
      } else if (from === "other" && /^(PropertyAccessExpression|BindingElement)$/.test(on)) {
        const whose = on === "PropertyAccessExpression" ? codeOf(part(p, "expression")!) : "", path = madeBy.get(n)!.declarations[0].path;
        if (!/\/csstype\//.test(path) && !(whose === "React" || (whose === "Series" && name === "Sequence") || (/^Easing\b/.test(whose) && /\/remotion\//.test(path)) || (/\/remotion\//.test(path) && /^(fps|width|height|durationInFrames)$/.test(name)))) no(n, `${said} looks inside something that is not the design's own`);
      }
      if (!stands.has(n)) continue;
    }
    if (/^Jsx(Opening|Closing|SelfClosing)Element$/.test(on) && /^[a-z]/.test(name)) {
      if (!TAGS.has(name)) no(n, `<${name}> is not for a design${/^(img|image)$/.test(name) ? ": draw a photo with <Photo>" : ""}`);
      continue;
    }
    const made = ownOf(n);
    if (made) {
      if (part(made, "name") === n && GLOBALS.has(name)) no(n, `${name} is a name every program has: pick another`);
      if (kindOf(made) === "ImportClause" && name === "React" && !(on === "PropertyAccessExpression" && REACT.has(textOf(part(p, "name")!)))) no(n, `of React, a design may use ${[...REACT].map((r) => `React.${r}`).join(", ")}`);
      continue;
    }
    if (!isLib(n)) { no(n, `${name} is not for a design: it may use its own names, what it brings in, and ${[...GLOBALS].join(", ")}`); continue; }
    if (AS_VALUE.has(name)) continue;
    if (on === "NewExpression" && (name === "Map" || name === "Set")) continue;
    if (on !== "PropertyAccessExpression" || part(p, "expression") !== n) { no(n, `${name} by itself is not for a design`); continue; }
    const what = textOf(part(p, "name")!);
    if (name === "Array" && what !== "from") no(n, `Array.${what} is not for a design: Array.from is`);
    if (name === "Math" && what === "random") no(n, `a design ${RANDOM}`);
    if (!["Array", "Math"].includes(name)) no(n, `${name}.${what} is not for a design`);
  }
  function outer(n: Node): Node {
    return /^(ParenthesizedExpression|NonNullExpression|AsExpression|SatisfiesExpression)$/.test(kindOf(n.parent)) ? outer(n.parent) : n;
  }

  // ---- types, as far as they can be trusted ----
  const every = nodes.filter(({ kind, type }) => !type && /(Expression|Identifier|TemplateLiteral|Literal)$/.test(kind) && kind !== "JsxExpression").map(({ n }) => n), typeOf = new Map(types(every).map((t, i) => [every[i], t]));
  const has = (t: Type | undefined, flags: number) => !!t && !!(t.flags & flags);
  const PLAIN = TypeFlags.StringLike | TypeFlags.NumberLike | TypeFlags.BooleanLike | TypeFlags.Undefined | TypeFlags.Null, NONE = TypeFlags.Undefined | TypeFlags.Null;
  const parts = (t: Type): readonly Type[] => (t.isUnionType() ? t.getTypes() : [t]);
  const plain = (t: Type | undefined): boolean => !!t && parts(t).every((x) => has(x, PLAIN));
  const within = new Map<number, readonly Type[] | undefined>(); // each question goes to the compiler and back
  const inside = (t: Type) => (within.has(t.id) ? within.get(t.id) : (within.set(t.id, held(t)), within.get(t.id)));
  const held = (t: Type): readonly Type[] | undefined => (!t.isObjectType() ? undefined : checker.isArrayType(t) || t.isTupleType() || checker.isTupleType(t) || /^(Map|Set|ReadonlyMap|ReadonlySet)$/.test(t.getSymbol()?.name ?? "") ? checker.getTypeArguments(t as never) : undefined);
  const wordy = (t: Type | undefined, deep = 0): boolean => !t || deep > 6 || parts(t).some((x) => (has(x, TypeFlags.StringLike) ? !x.isStringLiteralType() : has(x, TypeFlags.Any) || (inside(x)?.some((y) => wordy(y, deep + 1)) ?? (x.isObjectType() && checker.getIndexInfosOfType(x).length > 0))));
  // A list or a function that says any inside, or nothing where something else may be, says too little.
  const vague = (t: Type, deep = 0): boolean => deep < 6 && ((has(t, TypeFlags.Any) && !t.isErrorType()) || (t.isUnionType() && t.getTypes().some((x) => has(x, TypeFlags.Void))) || ((t.isUnionType() || t.isIntersectionType()) && t.getTypes().some((x) => vague(x, deep + 1))) || !!inside(t)?.some((x) => has(x, TypeFlags.Void) || vague(x, deep + 1)));
  // Only numbers, words and lists, maps or shapes of them, and at each place one sort: a value that is seen to be
  // a word may be a number by the time it is used, if something changes it in between.
  const simple = (t: Type | undefined, deep = 0): boolean => {
    if (!t || deep > 6 || has(t, TypeFlags.Any)) return false;
    const all = parts(t).filter((x) => !has(x, NONE)), sorts = new Set(all.map((x) => (has(x, TypeFlags.StringLike) ? "word" : has(x, TypeFlags.NumberLike) ? "number" : has(x, TypeFlags.BooleanLike) ? "yes or no" : "more")));
    if (sorts.size > 1) return false;
    if (!sorts.has("more")) return true;
    if (all.length > 1) return false;
    const list = inside(all[0]);
    if (list) return list.every((x) => simple(x, deep + 1));
    if (!all[0].isObjectType() || checker.getSignaturesOfType(all[0], SignatureKind.Call).length || checker.getSignaturesOfType(all[0], SignatureKind.Construct).length) return false;
    const fields = checker.getPropertiesOfType(all[0]);
    return fields.length > 0 && fields.every((f) => simple(checker.getTypeOfSymbol(f), deep + 1));
  };
  const code: Code = { nodes, kindOf, part, textOf, codeOf, own: ownOf, lib: isLib, from: fromWhere, wordy: (n) => wordy(typeOf.get(n)), word: (n) => parts(typeOf.get(n)!).some((t) => has(t, TypeFlags.StringLike)), plain: (n) => plain(typeOf.get(n)) };
  every.forEach((n) => {
    const t = typeOf.get(n);
    if (t && vague(t) && !fieldOf(n)) no(n, "a value whose type is not known in full (any), or that may be nothing at all (void): write its type out");
  });
  for (const { n, kind } of nodes) if (kind === "FunctionDeclaration" && !part(n, "body")) no(n, "a function without a body");
  if (problems.length) return [...new Set(problems)]; // what follows takes the names to be in order
  const { number, written, component, fresh, tainted, usesOf, isConst, bare, args, method } = flow(code);
  const isTag = (n: Node) => /^[a-z]/.test(codeOf(part(n, "tagName")!));

  for (const { n, kind, type } of nodes) {
    // ---- types a design writes ----
    if (kind === "PropertySignature") {
      const name = textOf(part(n, "name")!);
      if (NAMES.has(name) || /^on[A-Z]/.test(name) || OF_LISTS.has(name)) no(n, `a field ${name} is not for a design: give yours another name`);
    }
    if (type && kind === "TypeReference") {
      const name = codeOf(part(n, "typeName")!), ours = nodes.some((d) => /^(TypeAliasDeclaration|InterfaceDeclaration|ImportSpecifier)$/.test(d.kind) && textOf(part(d.n, "name")!) === name), forWords = /^(HTML|SVG)\w*Element$/.test(name) && kindOf(n.parent) === "CallExpression";
      if (!ours && !TYPE_NAMES.has(name) && !(name.startsWith("React.") && REACT_TYPES.has(name.slice(6))) && !forWords) no(n, `the type ${name} is not for a design: it may use its own, what it brings in, ${[...TYPE_NAMES].filter((x) => x !== "const").join(", ")} and ${[...REACT_TYPES].map((x) => `React.${x}`).join(", ")}`);
    }
    if (type) continue;
    // ---- looking something up ----
    if (kind === "ElementAccessExpression") {
      const key = part(n, "argumentExpression")!;
      if (!number(key)) {
        const words = written(key), on = checker.getTypeAtLocation(part(n, "expression")!), open = !on || parts(on).some((t) => !!inside(t) || !t.isObjectType() || checker.getIndexInfosOfType(t).length > 0);
        if (!words && plain(typeOf.get(key)) && !code.word(key)) no(n, `[${codeOf(key)}]: it can't be followed to a number. Use the number map or Array.from gives, or work it out on the spot, as in list[Math.round(i)]`);
        else if (!words) { if (!becomesNumber(n)) no(n, `[${codeOf(key)}]: a field looked up by a word that is not written out in the design. Write .name, or make it a Map and use get`); }
        else if (open || words.some((w) => NAMES.has(w) || w in {} || !checker.getPropertyOfType(on!, w))) no(n, `[${codeOf(key)}]: a word may only look up one of the fields a shape names. Write .name, or make it a Map and use get`);
      }
    }
    // ---- types that are said to be something else ----
    if (kind === "AsExpression" && codeOf(part(n, "type")!) !== "const" && !(data(checker, checker.getTypeFromTypeNode(part(n, "type") as never), plain) && data(checker, typeOf.get(part(n, "expression")!), (t) => plain(t), 0, true))) no(n, `"as ${codeOf(part(n, "type")!)}": only numbers, words and lists or shapes of them may be called something else`);
    if (kind === "BindingElement" && part(n, "propertyName") && !isName(kindOf(part(n, "propertyName")!))) no(n, "a field is taken out by its plain name");
    if (kind === "ForOfStatement" && kindOf(part(n, "initializer")!) !== "VariableDeclarationList") no(n, "a loop has to make its own variable: for (const x of ...)");
    // ---- changing things ----
    if (kind === "VariableDeclarationList" && !/^const\b/.test(codeOf(n))) for (const d of (n as unknown as { declarations: Node[] }).declarations) if (!simple(checker.getTypeAtLocation(part(d, "name")!))) no(d, "let is for numbers, words, and lists of one sort of them: use const, and make a new value");
    const sign = kind === "BinaryExpression" ? codeOf(part(n, "operatorToken")!) : kind.endsWith("UnaryExpression") ? /^(\+\+|--)|(\+\+|--)$/.exec(codeOf(n))?.[0] : undefined;
    if (sign && (/^(\+\+|--)$/.test(sign) || (sign.endsWith("=") && !/^([=!]==?|<=|>=)$/.test(sign)))) {
      const to = bare(part(n, "left") ?? part(n, "operand")!), made = isName(kindOf(to)) ? ownOf(to) : undefined;
      if (!made || kindOf(made) !== "VariableDeclaration") no(n, "only a variable made with let can be given another value: make a new list or a new shape instead of changing one");
    }
    if (kind === "CallExpression") {
      const f = bare(part(n, "expression")!), m = method(n), a = args(n), react = /^(React\.)?createElement$/.test(codeOf(f)), t = typeOf.get(n);
      if (react && (a.length > 2 || !a[0] || !component(a[0]))) no(n, "createElement is only for a component of your own, with its props and nothing after them");
      if (react && a[1] && kindOf(bare(a[1])) !== "ObjectLiteralExpression" && kindOf(bare(a[1])) !== "Identifier") no(n, "createElement takes props that are written out");
      if (has(t, TypeFlags.Void) && !/^(ExpressionStatement|ArrowFunction)$/.test(kindOf(outer(n).parent))) no(n, "it uses what a function gives back that gives nothing back");
      if (m && fromWhere(part(f, "name")!) === "lib") {
        const on = bare(m.on), made = isName(kindOf(on)) ? ownOf(on) : undefined, list = typeOf.get(m.on);
        if (m.name === "replace" && a[1] && !code.word(a[1])) no(n, "replace takes a word, not a function");
        if (/^(push|set|add)$/.test(m.name)) {
          const start = made && isConst(made) && isName(kindOf(part(made, "name")!)) ? part(made, "initializer") : undefined;
          if (!start || !fresh(start)) no(n, `${m.name} is only for a list, Map or Set that the design made in the same const: make a new one with [...list, more]`);
          else if (!simple(list)) no(n, `${m.name} is only for numbers, words, and lists or shapes of one sort of them: use map to make a list of anything else`);
        }
        if (/^(sort|reverse)$/.test(m.name) && !fresh(on) && !(list?.isObjectType() && checker.isArrayType(list) && inside(list)!.every((x) => plain(x) && simple(x)))) no(n, `${m.name} changes the list itself: write [...list].${m.name}()`);
      }
      if (isName(kindOf(f)) && importedAs(ownOf(f)) === "useSafeWords") {
        const holder = outer(n).parent;
        if (kindOf(holder) !== "VariableDeclaration" || !isConst(holder) || !isName(kindOf(part(holder, "name")!))) no(n, "write const ref = useSafeWords(), and then ref={ref}");
      }
    }
    // useSafeWords measures an element of the page. What it gives goes to a ref and nowhere else.
    if (kind === "Identifier") {
      const made = stands.has(n) ? ownOf(n) : undefined;
      if (made && part(made, "name") !== n) {
        if (importedAs(made) === "useSafeWords" && !(kindOf(n.parent) === "CallExpression" && part(n.parent, "expression") === n)) no(n, "useSafeWords is only called");
        if (safeWords(made) && !(kindOf(n.parent) === "JsxExpression" && kindOf(n.parent.parent) === "JsxAttribute" && textOf(part(n.parent.parent, "name")!) === "ref")) no(n, "what useSafeWords gives goes to a ref, and nowhere else");
      }
    }
    // ---- tags ----
    if (/^Jsx(Opening|SelfClosing)Element$/.test(kind) && !isTag(n) && !component(part(n, "tagName")!)) no(n, `<${codeOf(part(n, "tagName")!)}>: it can't be followed to a component of your own or one you brought in`);
    if (kind === "JsxSpreadAttribute" || kind === "SpreadAssignment") {
      const from = part(n, "expression")!, t = typeOf.get(from), tag = kind === "JsxSpreadAttribute" ? n.parent.parent : undefined;
      const fixed = !!t && parts(t).every((x) => has(x, NONE | TypeFlags.BooleanLike) || (x.isStringLiteralType() && x.value === "") || (!has(x, PLAIN) && !inside(x) && checker.getIndexInfosOfType(x).length === 0 && !checker.getPropertiesOfType(x).some((f) => f.declarations.some((d) => /@types\/react\//.test(d.path)) && /^(type|props|_\w+)$/.test(f.name))));
      if (!fixed) no(n, `...${codeOf(from)}: only a shape with fields that are written out can be put into another`);
      else if (tag && (isTag(tag) || remotions(part(tag, "tagName")!)) && kindOf(bare(from)) !== "ObjectLiteralExpression") no(n, `...${codeOf(from)} on <${codeOf(part(tag, "tagName")!)}>: write what it is given out, one by one`);
      if (kind === "SpreadAssignment") for (const p of (n.parent as unknown as { properties: Node[] }).properties) if (part(p, "name") && textOf(part(p, "name")!) === "type") no(p, "type next to a ... is not for a design: give it another name");
    }
    // ---- places a file or an address could be named ----
    if (/^(JsxAttribute|PropertyAssignment|ShorthandPropertyAssignment)$/.test(kind)) {
      const label = part(n, "name")!, name = textOf(label) ?? codeOf(label), value = kind === "ShorthandPropertyAssignment" ? label : part(n, "initializer"), inner = value && kindOf(value) === "JsxExpression" ? part(value, "expression") : value;
      if (NAMES.has(name) || /^(on[A-Z]|--|xml|xlink)/.test(name) || (!isName(kindOf(label)) && OF_LISTS.has(name))) no(n, `${name} is not for a design`);
      if (/^(href|xlinkHref)$/.test(name) && !(inner && /^["'`]#/.test(codeOf(inner)))) no(n, `${name} may only name a part of the same drawing, as in "#coast"`);
      if (name === "ref" && !(kind === "JsxAttribute" && isTag(n.parent.parent) && inner && isName(kindOf(inner)) && safeWords(ownOf(inner)))) no(n, "a ref may only be the one useSafeWords gives, on a tag");
      if (FETCHES.test(name) && inner && tainted(inner)) no(n, `${name} takes words that the design did not write out itself, and those could name an address: use a colour or a shape of your own`);
    }
    if (/^(StringLiteral|NoSubstitutionTemplateLiteral|TemplateHead|TemplateMiddle|TemplateTail|JsxText)$/.test(kind) && kindOf(n.parent) !== "ImportDeclaration") {
      if (REACHES.test(textOf(n))) no(n, `an address, a file or a backslash in "${textOf(n).trim().slice(0, 60)}": a design holds only its own drawing. The words come from the slide or the line`);
      else if (kind !== "JsxText" && textOf(n).replace(BRACKETS, "").includes("(")) no(n, `a bracket in "${textOf(n).trim().slice(0, 60)}": write it together with what it belongs to, as in translate( or rgba(. The words come from the slide or the line`);
    }
  }
  return [...new Set(problems)];

  // WIDE[letter] * size, on a const of written numbers. The word may be "constructor" or "__proto__" and find what
  // every object has, but * / - % and ** make a number of that at once (NaN), and none of it runs code of the design:
  // it can't give a thing a valueOf or toString, nor reach a Symbol. With + it could become a word, so not with +.
  // The record is used for nothing but looking things up, so nobody else can hold it, or change it.
  function becomesNumber(n: Node): boolean {
    const figure = (x: Node) => kindOf(x) === "NumericLiteral" || (kindOf(x) === "PrefixUnaryExpression" && /^-\s*[\d.]/.test(codeOf(x)) && kindOf(part(x, "operand")!) === "NumericLiteral");
    const record = part(n, "expression")!, made = isName(kindOf(record)) ? ownOf(record) : undefined, start = made && isConst(made) && isName(kindOf(part(made, "name")!)) ? part(made, "initializer") : undefined;
    if (!made || !start || part(n, "questionDotToken") || kindOf(start) !== "ObjectLiteralExpression" || /^export\b/.test(codeOf(made.parent.parent))) return false;
    if (!(start as unknown as { properties: Node[] }).properties.every((p) => kindOf(p) === "PropertyAssignment" && !NAMES.has(textOf(part(p, "name")!)) && figure(part(p, "initializer")!))) return false;
    if (!usesOf(made).every((u) => /^(ElementAccessExpression|PropertyAccessExpression)$/.test(kindOf(u.parent)) && part(u.parent, "expression") === u)) return false;
    let at = n;
    for (;;) {
      const p = at.parent, kind = kindOf(p), sign = kind === "BinaryExpression" ? codeOf(part(p, "operatorToken")!) : "";
      if (kind !== "ParenthesizedExpression" && !(sign === "??" && part(p, "left") === at && figure(part(p, "right")!))) return /^(\*|\/|-|%|\*\*)$/.test(sign);
      at = p;
    }
  }
  function importedAs(made: Node | undefined) {
    return made && kindOf(made) === "ImportSpecifier" ? textOf(part(made, "propertyName") ?? part(made, "name")!) : undefined;
  }
  function safeWords(made: Node | undefined) {
    const start = made && kindOf(made) === "VariableDeclaration" ? part(made, "initializer") : undefined, call = start && bare(start);
    return !!call && kindOf(call) === "CallExpression" && importedAs(ownOf(bare(part(call, "expression")!))) === "useSafeWords";
  }
  // A part of remotion hands all it is given on to a tag.
  function remotions(tag: Node) {
    const made = isName(kindOf(tag)) ? ownOf(tag) : undefined;
    return !made || (kindOf(made) === "ImportSpecifier" && textOf(part(made.parent.parent.parent, "moduleSpecifier")!) === "remotion");
  }
};
// Numbers and words, and lists and shapes of them. Not a certain word: that could be used to reach a field.
const data = (checker: Checker, t: Type | undefined, plain: (t: Type | undefined) => boolean, deep = 0, certain = false): boolean => {
  if (!t || deep > 6) return false;
  if (t.isStringLiteralType()) return certain;
  if (t.isUnionType()) return t.getTypes().every((x) => data(checker, x, plain, deep + 1, certain));
  if (plain(t)) return true;
  if (checker.isArrayType(t) || t.isTupleType() || checker.isTupleType(t)) return checker.getTypeArguments(t as never).every((x) => data(checker, x, plain, deep + 1, certain));
  if (!t.isObjectType() || checker.getSignaturesOfType(t, 0 as never).length || checker.getSignaturesOfType(t, 1 as never).length) return false;
  const fields = checker.getPropertiesOfType(t);
  return fields.length > 0 && fields.every((s) => data(checker, checker.getTypeOfSymbol(s), plain, deep + 1, certain));
};
