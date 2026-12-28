const LANG_EXT_MAP = {
  cpp: "cpp",
  "c++": "cpp",
  "c++11": "cpp",
  "c++14": "cpp",
  "c++17": "cpp",
  "c++20": "cpp",
  "c++23": "cpp",
  "gnu g++": "cpp",
  "gnu c++": "cpp",
  "ms c++": "cpp",
  "clang++": "cpp",
  c: "c",
  c11: "c",
  c99: "c",
  "gnu c": "c",
  python: "py",
  python2: "py",
  python3: "py",
  pyth: "py",
  pyth3: "py",
  pypy: "py",
  pypy3: "py",
  java: "java",
  java8: "java",
  java11: "java",
  java17: "java",
  java21: "java",
  javascript: "js",
  node: "js",
  "node.js": "js",
  nodejs: "js",
  typescript: "ts",
  csharp: "cs",
  "c#": "cs",
  go: "go",
  golang: "go",
  rust: "rs",
  kotlin: "kt",
  ktln: "kt",
  swift: "swift",
  scala: "scala",
  ruby: "rb",
  php: "php",
  dart: "dart",
  r: "r",
  sql: "sql",
  mysql: "sql",
  mssql: "sql",
  oraclesql: "sql",
  postgresql: "sql",
  bash: "sh",
  shell: "sh",
  haskell: "hs",
  pascal: "pas",
  perl: "pl",
  lua: "lua",
  ocaml: "ml"
};

const EXT_DISPLAY_MAP = {
  cpp: "C++",
  c: "C",
  py: "Python",
  java: "Java",
  js: "JavaScript",
  ts: "TypeScript",
  cs: "C#",
  go: "Go",
  rs: "Rust",
  kt: "Kotlin",
  swift: "Swift",
  scala: "Scala",
  rb: "Ruby",
  php: "PHP",
  dart: "Dart",
  r: "R",
  sql: "SQL",
  sh: "Bash",
  hs: "Haskell",
  pas: "Pascal",
  pl: "Perl",
  lua: "Lua",
  ml: "OCaml"
};

export function extFromLanguage(lang) {
  if (!lang) return "txt";
  const norm = String(lang).trim().toLowerCase();
  if (LANG_EXT_MAP[norm]) return LANG_EXT_MAP[norm];
  const compact = norm.replace(/\s+/g, "");
  if (LANG_EXT_MAP[compact]) return LANG_EXT_MAP[compact];

  if (norm.includes("c++") || norm.includes("g++") || norm.includes("cpp")) return "cpp";
  if (norm.includes("python") || norm.includes("pypy")) return "py";
  if (norm.includes("javascript") || norm.includes("node")) return "js";
  if (norm.includes("typescript")) return "ts";
  if (norm.includes("java")) return "java";
  if (norm.includes("c#") || norm.includes("csharp")) return "cs";
  if (norm.includes("kotlin")) return "kt";
  if (norm.includes("rust")) return "rs";
  if (norm.includes("golang") || /\bgo\b/.test(norm)) return "go";
  if (norm.includes("swift")) return "swift";
  if (norm.includes("ruby")) return "rb";
  if (norm.includes("scala")) return "scala";
  if (norm.includes("php")) return "php";
  if (norm.includes("sql")) return "sql";
  if (/\bc\d{0,2}\b/.test(norm)) return "c";
  return "txt";
}

export function displayLanguage(lang, ext) {
  const resolvedExt = ext || extFromLanguage(lang);
  return EXT_DISPLAY_MAP[resolvedExt] || lang || "Text";
}

export function sanitizeSegment(name, fallback = "problem") {
  const cleaned = String(name || "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 90);
  return cleaned || fallback;
}

export function decodeEntities(str) {
  return String(str || "")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&le;/g, "<=")
    .replace(/&ge;/g, ">=")
    .replace(/&ne;/g, "!=")
    .replace(/&times;/g, "×")
    .replace(/&rarr;/g, "->")
    .replace(/&larr;/g, "<-")
    .replace(/&hellip;/g, "...")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&amp;/g, "&");
}

export function htmlToCleanMarkdown(rawHtml) {
  if (!rawHtml) return "";
  let s = String(rawHtml);

  // Strip scripts, styles, and rendered MathJax/KaTeX visual duplicates while preserving TeX annotations
  s = s.replace(/<script[^>]*type=["']math\/tex;\s*mode=display["'][^>]*>([\s\S]*?)<\/script>/gi, "\n$$$$\n$1\n$$$$\n");
  s = s.replace(/<script[^>]*type=["']math\/tex["'][^>]*>([\s\S]*?)<\/script>/gi, "$$$1$$");
  s = s.replace(/<annotation[^>]*encoding=["']application\/x-tex["'][^>]*>([\s\S]*?)<\/annotation>/gi, "$$$1$$");
  s = s.replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, "");

  // Code blocks (<pre>) first so inner tags don't get mangled
  s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => {
    const cleanCode = decodeEntities(
      inner.replace(/<br\s*\/?>/gi, "\n").replace(/<\/div>/gi, "\n").replace(/<[^>]+>/g, "")
    ).trim();
    return `\n\n\`\`\`\n${cleanCode}\n\`\`\`\n\n`;
  });

  // Headings
  s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => {
    const clean = inner.replace(/<[^>]+>/g, "").trim();
    return `\n\n${"#".repeat(Math.min(6, Number(lvl) + 1))} ${clean}\n\n`;
  });

  // Inline code, bold, italic, superscript, subscript
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => `\`${inner.replace(/<[^>]+>/g, "")}\``);
  s = s.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**");
  s = s.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*");
  s = s.replace(/<sup[^>]*>([\s\S]*?)<\/sup>/gi, "^($1)");
  s = s.replace(/<sub[^>]*>([\s\S]*?)<\/sub>/gi, "_($1)");

  // Lists & line breaks & paragraphs
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "\n- $1");
  s = s.replace(/<\/?(ul|ol)[^>]*>/gi, "\n");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|tr)>/gi, "\n\n");
  s = s.replace(/<\/(td|th)>/gi, " | ");

  // Strip remaining HTML tags and decode entities
  s = decodeEntities(s.replace(/<[^>]+>/g, ""));

  // Clean Codeforces triple-dollar MathJax delimiters $$$x$$$ -> $x$
  s = s.replace(/\$\$\$([\s\S]*?)\$\$\$/g, "$$$1$$");

  // Normalize whitespace
  s = s
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return s;
}

// Name used by the history importers; both now share the richer converter above.
export const htmlToMarkdown = htmlToCleanMarkdown;

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function base64ToUtf8(b64) {
  const bin = atob(String(b64 || "").replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  let bin = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function createPacer({ min = 300, max = 10000 } = {}) {
  let gap = min;
  let last = 0;
  let chain = Promise.resolve();

  return {
    noteOutcome(ok) {
      gap = ok ? min : Math.min(max, Math.max(min, gap * 2));
    },
    paced(task) {
      const run = chain.then(async () => {
        const wait = last ? last + gap - Date.now() : 0;
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        try {
          return await task();
        } finally {
          last = Date.now();
        }
      });
      chain = run.catch(() => {});
      return run;
    }
  };
}
