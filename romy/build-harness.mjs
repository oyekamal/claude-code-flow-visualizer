/* ------------------------------------------------------------------ *
 * Romy ecosystem -> synthetic .claude harness (Path A, data-driven)
 * ------------------------------------------------------------------
 * The flow-visualizer parses a .claude harness. Romy's AI ecosystem is
 * NOT one - it is documented in agent-map.html, which now embeds a
 * machine-readable JSON block (#agentData). This script parses that block
 * and projects the FULL inventory (74 surfaces across 34 buckets / 4
 * groups) onto the tool's primitives:
 *
 *   entry (CLAUDE.md)  = platform overview + wiring mentions
 *   agents/*.md        = the 50 LLM surfaces (model + steer wiring)
 *   SKILL.md           = the 24 deterministic surfaces (no prompt)
 *   .mcp.json          = the 13 shared-infra nodes (steer channels) + supabase
 *   .github/workflows  = distinct crons from scheduled triggers -> schedulers
 *   .claude/settings.json hooks = the locked safety rails
 *
 * Edges are inferred by the tool from TEXT MENTIONS; every wiring reference
 * is backticked so it registers as a deliberate (strong) reference. Steer
 * edges come from each skill's REAL flags (houseRules / corpus / north-star /
 * knowledge-bank / gateway / fused-tone).
 *
 * Input:  romy/agent-map.source.html  (pinned copy of agent-map.html)
 * Output: ../romy-files.js
 * Refresh: replace the pinned html with the latest, then re-run:
 *   node romy/build-harness.mjs
 *
 * Provenance of pinned input: origin/main via PR #986 (refresh through #982).
 * Still LOSSY: the tool has no node type for steerability / data-writes /
 * safety-flags / journeys, so that axis is flattened.
 * ------------------------------------------------------------------ */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, "agent-map.source.html");

/* --- extract the embedded JSON --- */
const html = readFileSync(SRC, "utf8");
const m = html.match(/<script type="application\/json" id="agentData">([\s\S]*?)<\/script>/);
if (!m) throw new Error("no #agentData block in " + SRC);
const DATA = JSON.parse(m[1].trim());

/* --- helpers --- */
const bt = (s) => "`" + s + "`";
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const snake = (s) => String(s).replace(/\([^)]*\)/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
/* a usable key is a dotted handlerKey; non-roster surfaces carry placeholder
   keys like "(standalone)" / "(none — not a roster skill)" — reject those */
const validKey = (k) => !!k && /^[a-z0-9_]+\.[a-z0-9_.]+$/i.test(k) && !/[()\s]/.test(k);
/* stable, readable name for a surface whose key is a placeholder */
const derivedName = (bucket, skillName) =>
  snake(bucket).split("_").slice(0, 2).join("_") + "." + snake(skillName);
const clip = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

/* short model badge from a verbose model string */
function modelBadge(s) {
  const t = s.model || "";
  const hit = t.match(/claude[\w.\-]*|gpt-[\w.\-]+|gemini[\w.\-]*|sonnet[\w.\-]*|haiku|opus|o3[\w-]*/i);
  return hit ? hit[0] : (s.tier || "llm");
}

/* infra node -> connector slug (from Shared infrastructure group) */
const INFRA_SLUG = {
  "Model router": "model-router",
  "Strategy corpus (Romy method layer)": "strategy-corpus",
  "House rules (workspaces.ai_rules)": "house-rules",
  "Knowledge Bank context (NEW — PR eng-195)": "knowledge-bank",
  "Platform MCP server (NEW — /api/mcp)": "mcp-write-server",
  "AI trace spine": "ai-trace",
  "Fused tone context (NEW — user voice + house rules)": "fused-tone",
  "prompts/ module convention (NEW pattern)": "prompts-module",
  "Steering layer (DB config + versions)": "steering-layer",
  "Preview / test-run sandbox": "preview-sandbox",
  "Seed → DB sync (drift behaviour)": "seed-db-sync",
  "Cron schedules (pg_cron and Vercel cron)": "cron-schedules",
  "Surfaces (screens & actions)": "surfaces",
};

/* --- flatten groups --- */
const surfaces = []; // {name, det, bucket, group, model, tier, sensitivity, uses[], blob, s}
const infra = [];    // {slug, name, note}
const crons = new Map(); // cronExpr -> {name, cron, desc}

for (let gi = 0; gi < DATA.groups.length; gi++) {
  const g = DATA.groups[gi];
  for (const b of (g.items || [])) {
    if (b.kind === "infra") {
      infra.push({ slug: INFRA_SLUG[b.name] || slug(b.name), name: b.name, note: b.purpose || b.note || "" });
      continue;
    }
    for (const s of (b.skills || [])) {
      const name = validKey(s.key && s.key.trim()) ? s.key.trim() : derivedName(b.name, s.name);
      const blob = JSON.stringify(s).toLowerCase();
      const uses = new Set();
      if (!s.det) uses.add("model-router");
      if (s.prompt && s.prompt.houseRules) uses.add("house-rules");
      if (blob.includes("corpus")) uses.add("strategy-corpus");
      if (blob.includes("north-star") || blob.includes("artifactid")) uses.add("north-star-steer");
      if (blob.includes("knowledge bank") || blob.includes("knowledge-bank")) uses.add("knowledge-bank");
      if (blob.includes("gateway")) uses.add("ai-gateway");
      if (blob.includes("fused tone") || blob.includes("getfusedtone") || blob.includes("fusedtone")) uses.add("fused-tone");
      if (blob.includes("ai trace") || blob.includes("aiaudit") || blob.includes("prompttemplateid")) uses.add("ai-trace");
      uses.add("supabase");
      // schedulers from scheduled triggers
      for (const t of (s.triggers || [])) {
        if (t.t !== "scheduled") continue;
        const cm = (t.desc || "").match(/[’'"]([\d*\/, ]+\*[\d*\/, ]*)[’'"]/);
        if (!cm) continue;
        const cron = cm[1].trim();
        const route = (t.desc.match(/\/api\/[^\s,)'"]+/) || [])[0] || slug(name);
        if (!crons.has(cron)) crons.set(cron, { name: slug(route.replace(/^\/api\//, "")) || slug(name), cron, desc: clip(t.desc, 120), skill: name });
      }
      surfaces.push({ name, det: !!s.det, bucket: b.name, group: g.title, model: modelBadge(s),
        tier: s.tier || "", sensitivity: s.sensitivity || "", uses: [...uses], flags: s.flags || [],
        note: (s.prompt && s.prompt.note) || "", triggers: s.triggers || [] });
    }
  }
}

/* connectors = infra nodes + the steer-channel slugs referenced by surfaces + supabase */
const CONN = new Map();
const addConn = (s, note) => { if (!CONN.has(s)) CONN.set(s, note || ""); };
for (const i of infra) addConn(i.slug, i.note);
for (const su of surfaces) for (const u of su.uses) addConn(u, "");
addConn("supabase", "Postgres + RLS. Every surface reads/writes tenant rows; jobs audit rows stamped per run.");
addConn("north-star-steer", "artifactId -> a linked Knowledge page injected as steeringGuidance.");
addConn("ai-gateway", "Vercel AI Gateway: strategy-research LLM calls route here (planning/collection gemini, synthesis sonnet-5 + gpt-5.5 fallback).");

/* ------------------------------------------------------------------ */
/* emit files                                                          */
/* ------------------------------------------------------------------ */
const files = [];
const push = (path, content) => files.push({ path, content });

const llm = surfaces.filter((s) => !s.det);
const det = surfaces.filter((s) => s.det);

/* CLAUDE.md — backtick every surface + connector so entry wires to them */
const buckets = [...new Set(surfaces.map((s) => s.bucket))];
const entry = [
  "# Romy — platform AI ecosystem (generated from agent-map.html #agentData)",
  "",
  "Romy is the commercial/GTM operating layer for founder-led businesses. This graph is the FULL mapped inventory projected onto a .claude harness: " +
    `${surfaces.length} surfaces (${llm.length} LLM, ${det.length} deterministic) across ${buckets.length} buckets, plus ${infra.length} shared-infra nodes.`,
  "",
  "## The one fact that frames everything",
  "There is no prompt registry. `promptVersion` strings are audit labels only; every LLM skill builds its prompt inline in a domain module. The DB shapes prompts at runtime via `house-rules`, `north-star-steer`, `knowledge-bank`, and the `strategy-corpus`. Strategy-research LLM calls route through the `ai-gateway`.",
  "",
  "## LLM surfaces",
  llm.map((s) => bt(s.name)).join(", ") + ".",
  "",
  "## Deterministic surfaces (no model call)",
  det.map((s) => bt(s.name)).join(", ") + ".",
  "",
  "## Shared infra",
  [...CONN.keys()].map(bt).join(", ") + ".",
  "",
  "## Locked safety rails",
  "`autonomousExternalActions` is locked false on every bucket. `public.diagnose` is origin + rate-limit guarded. MCP write tools require `MCP_WRITE_ENABLED` + an HMAC confirm gate. Autonomous email egress (reveal + failure-alert) has dedupe keys but no per-workspace send cap.",
];
push("CLAUDE.md", entry.join("\n") + "\n");

/* agents (LLM) */
// A skill's trigger is the "when to use it" the description should carry.
const cadence = (s) => {
  const t = (s.triggers || [])[0];
  if (!t) return s.flags[0] || `${s.tier} tier`;
  return t.t === "scheduled" ? "autonomous (cron)" : "on-demand";
};
for (const s of llm) {
  const body = [
    `You are the ${bt(s.name)} surface — part of the ${s.bucket} bucket. ${s.tier} tier, ${s.sensitivity}.`,
    clip(s.note, 240),
    "",
    "Uses " + s.uses.map(bt).join(", ") + ".",
    s.flags.length ? "Flags: " + s.flags.map((f) => clip(f, 80)).join("; ") + "." : "",
  ].filter(Boolean).join("\n");
  const fm = [
    "---",
    `name: ${s.name}`,
    `description: ${clip(`${s.bucket} · ${s.tier} tier, ${s.sensitivity} · ${cadence(s)}`, 150)}`,
    `model: ${s.model}`,
    `tools: ${s.uses.map((u) => "mcp__" + u).join(", ")}`,
    "---",
    "",
    body,
    "",
  ].join("\n");
  push(`.claude/agents/${s.name}.md`, fm);
}

/* skills (deterministic) */
for (const s of det) {
  const fm = [
    "---",
    `name: ${s.name}`,
    `description: ${clip(`${s.bucket} · deterministic · ${s.tier} tier`, 150)}`,
    "---",
    "",
    `Deterministic ${s.bucket} surface (no model call). ${clip(s.note, 220)}`,
    "",
    "Reads/writes " + bt("supabase") + ".",
    "",
  ].join("\n");
  push(`.claude/skills/${s.name}/SKILL.md`, fm);
}

/* .mcp.json — shared infra connectors */
const mcpServers = {};
for (const [name, note] of CONN) {
  mcpServers[name] = name === "supabase"
    ? { type: "stdio", command: "supabase-mcp", note: clip(note, 160) }
    : { type: "http", url: `https://app.romy.is/internal/${name}`, note: clip(note, 160) };
}
push(".mcp.json", JSON.stringify({ mcpServers }, null, 2) + "\n");

/* .claude/settings.json — locked safety-rail hooks */
push(".claude/settings.json", JSON.stringify({
  hooks: {
    PreToolUse: [
      { matcher: "ExternalAction", hooks: [{ type: "command", command: "deny: autonomousExternalActions locked=false (all buckets)" }] },
      { matcher: "mcp__mcp-write-server", hooks: [{ type: "command", command: "gate: require MCP_WRITE_ENABLED + HMAC confirm" }] },
      { matcher: "PublicDiagnose", hooks: [{ type: "command", command: "guard: origin allow-list + IP rate limit (fails closed)" }] },
    ],
    PostToolUse: [
      { matcher: "*", hooks: [{ type: "command", command: "audit: stamp jobs row (promptVersion, ai_rules_hash) via ai-trace" }] },
    ],
  },
}, null, 2) + "\n");

/* schedulers from distinct crons */
for (const { name, cron, desc } of crons.values()) {
  push(`.github/workflows/${name}.yml`, [
    `name: ${name}`,
    "on:",
    "  schedule:",
    `    - cron: "${cron}"`,
    "jobs:",
    "  run:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    `      - run: claude-cron ${name}  # ${desc}`,
    "",
  ].join("\n"));
}

/* ------------------------------------------------------------------ */
const out = "/* AUTO-GENERATED by romy/build-harness.mjs from agent-map.source.html — do not hand-edit. */\n" +
  "export const ROMY_FILES = " + JSON.stringify(files, null, 2) + ";\n";
writeFileSync(join(here, "..", "romy-files.js"), out);
console.log(`wrote romy-files.js: ${files.length} files`);
console.log(`  1 CLAUDE.md, ${llm.length} agents, ${det.length} skills, ${CONN.size} connectors, ${crons.size} schedulers, 1 settings.json`);
console.log(`  source buckets: ${buckets.length}, infra nodes: ${infra.length}`);
