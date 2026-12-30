// Sorts a project into at most two kinds from its own words: name, topics, description, and the packages it uses.
// The order is the order of the filter on the site.
export type Words = { name: string; topics: string[]; description: string; packages: string[] };

type Rule = { id: string; label: string; words: RegExp; packages?: RegExp };

export const KINDS: Rule[] = [
  { id: "ai", label: "AI and agents", words: /\b(ai|llms?|agents?|agentic|mcp|gpt|claude|codex|openai|anthropic|ollama|inference|gguf|llama|qwen|deepseek|whisper|embeddings?|rag|neural|machine[- ]learning|deep[- ]learning|transformers?|tokenizers?|diffusion|chatbots?|copilot|opencode|skills?|speech[- ]to[- ]text|text[- ]to[- ]speech|tts|stt|prompts?|vector (search|database|db)|reinforcement learning)\b/i },
  { id: "web", label: "Web and APIs", words: /\b(web ?(framework|server|app|site|sockets?)|websites?|https? (server|client|framework|router)|rest( api)?|api (server|client|framework|gateway)|graphql|grpc|html|css|htmx|router|middleware|backend|frontend|full[- ]?stack|ssr|static site|blog|cms|wasm|webassembly|reverse proxy|load balancer|sdk|webhooks?|url shortener|rss|scraper|crawler|browser|discord|telegram|slack)\b/i, packages: /^(web|router|html|css)(\.|$)/ },
  { id: "data", label: "Databases and storage", words: /\b(databases?|dbms|sql|sqlite|postgres(ql)?|mysql|mongodb?|redis|valkey|key[- ]value|kv|orm|query (builder|engine)|olap|storage( engine)?|object store|s3|cache|lsm|b-?tree|parquet|arrow|duckdb|search engine|full[- ]text|time[- ]?series|message (queue|broker)|kafka|queue|event sourcing)\b/i, packages: /^(bsqlite|sqlite|postgres|redis|sql)(\.|$)/ },
  { id: "desktop", label: "Desktop apps", words: /\b(desktop|macos app|native app|gui|menu ?bar|launcher|window manager|compositor|wayland|system tray|screen recorder|screenshots?|note[- ]?taking|notes app|markdown (editor|viewer)|file manager|text editor|office|calendar|clipboard|spreadsheet|pdf (viewer|reader|editor)|ide|bloodui|winui|appkit|gtk|todo app|(e-?)?mail client)\b/i, packages: /^ui(\.|$)/ },
  { id: "terminal", label: "Terminal and CLI", words: /\b(cli|tui|terminal|command[- ]line|shell|coreutils|prompt line|multiplexer|tmux|dotfiles|statusline|grep|unix tools?|console)\b/i, packages: /^(tui|cli|term|vt)(\.|$)/ },
  { id: "games", label: "Games and graphics", words: /\b(games?|game engine|gamedev|chess|tetris|minecraft|voxel|doom|snake|roguelike|emulators?|game ?boy|nes|chip-?8|raylib|sdl[23]?|vulkan|opengl|webgpu|render(er|ing)|ray ?tracer|ray ?tracing|3d|2d|shaders?|gpu|physics|sprites?|roblox|godot|graphics|platformer|arcade|sudoku|flappy|pong)\b/i, packages: /^(game|gpu|sdl|gfx)(\.|$)/ },
  { id: "media", label: "Audio, video and images", words: /\b(audio|music|synth(esizer)?|midi|mp3|video|ffmpeg|codec|h\.?26[45]|av1|streaming player|media player|images?|png|jpe?g|webp|svg|photo|camera|podcast|sound|subtitles?|films?|movies?|animations?|fonts?|vst|daw|screen recording)\b/i, packages: /^(audio|video|image|svg|png)(\.|$)/ },
  { id: "tools", label: "Developer tools", words: /\b(developer[- ]tools?|devtools?|dev tools?|compilers?|transpil\w+|interpreters?|programming language|lsp|language server|linters?|formatters?|debuggers?|profilers?|tree-?sitter|grammar|syntax highlight\w*|vs ?code|vscode|neovim|nvim|vim|emacs|zed|jetbrains|sublime|helix|git( client| hosting| forge)?|github action|ci|package manager|build (system|tool)|bundler|test(ing)? (framework|runner|library)|benchmarks?|benchmarking|code (review|search|analysis)|static analysis|documentation generator|parser generator|bindings?|ffi|regex|vm|virtual machine|javascript engine|js runtime|nix|homebrew|playground|scaffold\w*|templates?|boilerplate|starter)\b/i },
  { id: "systems", label: "Systems and infrastructure", words: /\b(kernel|operating system|os|osdev|bootloader|hypervisor|vmm|firecracker|containers?|docker|oci|kubernetes|k8s|orchestrat\w+|sandbox(es|ing)?|embedded|firmware|microcontrollers?|esp32|stm32|rp2040|raspberry pi|arduino|risc-?v|bare[- ]metal|drivers?|file ?system|allocator|observability|monitoring|metrics|telemetry|otlp|traces|disk (explorer|usage)|opentelemetry|logging|system monitor|deploy(ment)?|self[- ]host(ed|ing)?|homelab|infrastructure|distributed|consensus|raft|scheduler|durable|workflow engine|robotics?|ros|iot|zmk|keyboards?|usb|bluetooth)\b/i },
  { id: "security", label: "Networking and security", words: /\b(security|crypto(graphy|graphic)?|encrypt(ion|ed)?|passwords?|secrets?|auth(entication)?|oauth|jwt|tls|ssl|ssh|vpn|wireguard|tunnel|firewall|proxy|dns|dds|tcp|udp|quic|network(ing)?|packets?|p2p|peer[- ]to[- ]peer|torrent|bittorrent|scanner|vulnerabilit(y|ies)|malware|reverse engineering|pentest\w*|blockchain|bitcoin|ethereum|solana|wallet|zero[- ]knowledge|zk|post[- ]quantum)\b/i, packages: /^(tls|crypto|ssh|quic|dns)(\.|$)/ },
  { id: "science", label: "Science, maths and finance", words: /\b(science|scientific|math(s|ematics|ematical)?|numerical|linear algebra|matri(x|ces)|tensors?|statistics|simulat(ion|or|ions)|bioinformatics|genom(e|ics)|chemistry|physics|astronomy|geospatial|gis|weather|quant(itative)?|trading|finance|financial|fintech|ledger|accounting|backtest\w*|data ?frames?|dataframe|solver|optimi[sz]ation|theorem|proofs?|formal verification|plot(ting)?|charts?|quantum)\b/i },
  { id: "learning", label: "Learning and lists", words: /\b(awesome|curated|learn(ing)?|tutorials?|exercises?|course|book|examples?|cookbook|cheat ?sheet|advent[- ]of[- ]code|aoc|leetcode|katas?|exploring|experiments?|experimenting|playing (around )?with|hello[- ]world|practice|workshop|notes on|guide|bloodlings|challenges?|getting started|test repo|first (project|program))\b/i },
];

const count = (text: string, re: RegExp) => new Set([...text.matchAll(new RegExp(re.source, "gi"))].map((m) => m[0].toLowerCase())).size;

export function kindsOf(w: Words): string[] {
  const name = w.name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_./]+/g, " ");
  const topics = w.topics.map((t) => t.replace(/-/g, " ")).join(" , ");
  // What a project is comes first in its description; what it happens to support comes later.
  const first = w.description.slice(0, 90), rest = w.description.slice(90);
  const scores = KINDS.map((k) => ({
    id: k.id,
    score: 3 * Math.min(count(name, k.words), 1) + 2 * Math.min(count(topics, k.words), 3) + 3 * Math.min(count(first, k.words), 2)
      + Math.min(count(rest, k.words), 2) + (k.packages && w.packages.some((p) => k.packages!.test(p)) ? 1.5 : 0),
  })).filter((s) => s.score >= 1.5).sort((a, b) => b.score - a.score);
  if (!scores.length) return [];
  return scores.filter((s) => s.score >= Math.max(2, scores[0]!.score * 0.6) || s === scores[0]).slice(0, 2).map((s) => s.id);
}
