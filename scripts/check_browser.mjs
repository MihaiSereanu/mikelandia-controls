import { createServer } from "node:http";
import { readFile, writeFile, mkdir, mkdtemp, rm, access } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, resolve, relative, isAbsolute, join, extname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { checkIngredientTouches, checkTooltipTouches, checkDescriptionTouches, checkSwadeConditionTouches, checkPartyConditionTouches } from "./browser/tooltip-touches.mjs";
import { checkTrappingInputs } from "./browser/trapping-inputs.mjs";
import { serveNativeEditorAsset } from "./browser/native-editor-assets.mjs";
import { checkEditorTouches } from "./browser/editor-touches.mjs";
import { checkRollDialogScrolling } from "./browser/roll-dialog-scroll.mjs";
import { checkOfflineReload } from "./browser/offline-reload.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cases = [
  ["allies-shadowdark-details-phone", 390, 844, "in-person", "allies=true&layout=phone&preview=details"],
  ["allies-shadowdark-collapsed-phone", 390, 844, "in-person", "allies=true&layout=phone&preview=collapsed"],
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow-large-text", 320, 844], ["unprotected", 390, 844]].map(([layout, width, height]) =>
    [`allies-shadowdark-${layout}`, width, height, "in-person", `allies=true&layout=${layout === "tablet" ? "tablet" : "phone"}${layout === "narrow-large-text" ? "&large=true" : ""}${layout === "unprotected" ? "&unprotected=true" : ""}`]),
  ...[["phone", 390, 844], ["tablet", 1024, 768]].map(([layout, width, height]) =>
    [`warhammer-10.2-${layout}`, width, height, "warhammer", `layout=${layout}&edition102=true`]),
  ["offline-library-phone", 390, 844, "offline-library", ""],
  ["offline-library-narrow", 320, 568, "offline-library", ""],
  ["offline-library-tablet", 1024, 768, "offline-library", ""],
  ["offline-library-network-offline", 390, 844, "offline-library", ""],
  ["offline-library-large-text", 320, 568, "offline-library", "large=true"],
  ["offline-library-standalone-phone", 390, 844, "offline-library", "standalone=true"],
  ["offline-library-standalone-large-text", 320, 568, "offline-library", "standalone=true&large=true"],
  ["offline-library-standalone-unprotected", 320, 568, "offline-library", "standalone=true&large=true&unprotected=true"],
  ["offline-library-standalone-tablet", 1024, 768, "offline-library", "standalone=true"],
  ["offline-library-index", 390, 844, "offline-library", "index=true"],
  ...["shadowdark", "swade", "honor-and-intrigue", "dnd5e"].map(system => [`offline-library-${system}-phone`, 390, 844, "offline-library", `system=${system}`]),
  ...["shadowdark", "5e", "dnd5e", "swade", "hi", "hi-protection"].flatMap(system =>
    [["phone", 320, 568], ["tablet", 1024, 768], ["keyboard", 390, 844]].map(([layout, width, height]) =>
      [`roll-dialogs-scroll-${system}-${layout}`, width, height, "roll-dialogs", `system=${system}&theme=dark&layout=${layout === "tablet" ? "tablet" : "phone"}&scroll=true${layout === "keyboard" ? "&keyboard=true" : ""}`])),
  ["party-shadowdark-supplies-narrow-large-text", 320, 844, "in-person", "party=true&system=shadowdark&layout=phone&supplies=true&large=true"],
  ...[["phone", 390, 844], ["narrow", 320, 844], ["large-text", 390, 844], ["unprotected", 390, 844]].map(([layout, width, height]) =>
    [`party-shadowdark-supplies-${layout}`, width, height, "in-person", `party=true&system=shadowdark&layout=phone&supplies=true${layout === "large-text" ? "&large=true" : ""}${layout === "unprotected" ? "&unprotected=true" : ""}`]),
  ...["shadowdark", "wfrp5e"].flatMap(system => [["phone", 390, 844], ["tablet", 1024, 768], ["narrow", 320, 844], ["large-text", 390, 844], ["unprotected", 390, 844]].map(([layout, width, height]) =>
    [`party-${system}-${layout}`, width, height, "in-person", `party=true&system=${system === "shadowdark" ? system : "wfrp4e"}&edition=${"5e"}&layout=${layout === "tablet" ? "tablet" : "phone"}${layout === "large-text" ? "&large=true" : ""}${layout === "unprotected" ? "&unprotected=true" : ""}`])),
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow", 320, 844], ["large-text", 390, 844]].map(([layout, width, height]) =>
    [`swade-wealth-${layout}`, width, height, "native-systems", `system=swade&wealth=true&layout=${layout === "tablet" ? "tablet" : "phone"}${layout === "large-text" ? "&large=true" : ""}`]),
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow", 320, 844]].map(([layout, width, height]) =>
    [`swade-condition-touch-${layout}`, width, height, "native-systems", `system=swade&layout=${layout === "tablet" ? "tablet" : "phone"}&large=true&preview=effects`]),
  ...[["phone", 390, 844], ["tablet", 1024, 768]].map(([layout, width, height]) =>
    [`swade-powers-${layout}`, width, height, "native-systems", `system=swade&layout=${layout}&preview=powers`]),
  ...["swade", "honor-and-intrigue"].flatMap(system => ["main", "combat", "effects", "notes"].flatMap(preview => [["phone", 390, 844], ["tablet", 1024, 768]].map(([layout, width, height]) =>
    [`${system}-${preview}-${layout}`, width, height, "native-systems", `system=${system}&layout=${layout}&preview=${preview}`]))),
  ...["swade", "honor-and-intrigue"].map(system => [`${system}-unprotected`, 390, 844, "native-systems", `system=${system}&unprotected=true`]),
  ...["swade", "honor-and-intrigue"].flatMap(system => [["phone", 390, 844], ["tablet", 1024, 768], ["narrow", 320, 844], ["large-text", 390, 844]].map(([layout, width, height]) =>
    [`${system}-${layout}`, width, height, "native-systems", `system=${system}&layout=${layout === "tablet" ? "tablet" : "phone"}${layout === "large-text" ? "&large=true" : ""}`])),
  ...["shadowdark", "dnd5e", "wfrp4e"].flatMap(system => [["phone", 390, 844], ["tablet", 1024, 768]].map(([layout, width, height]) =>
    [`roll-chat-${system}-${layout}`, width, height, "in-person", `layout=${layout}&system=${system}&rollChat=true`])),
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow", 320, 844], ["large-text", 390, 844], ["unprotected", 390, 844]].map(([layout, width, height]) =>
    [`journal-export-${layout}`, width, height, "in-person", `layout=${layout === "tablet" ? "tablet" : "phone"}&export=true&preview=journal-export${layout === "large-text" ? "&large=true" : ""}${layout === "unprotected" ? "&unprotected=true" : ""}`]),
  ["journal-search-phone", 390, 844, "in-person", "layout=phone&search=true"],
  ["journal-search-tablet", 1024, 768, "in-person", "layout=tablet&search=true"],
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow", 320, 844]].map(([layout, width, height]) =>
    [`descriptions-${layout}`, width, height, "descriptions", ""]),
  ["shared-entry-desktop", 1280, 900, "shared-entry", "device=desktop"],
  ["shared-entry-desktop-tablet", 1280, 900, "shared-entry", "device=desktop&stored=tablet&cached=native&full=true"],
  ["shared-entry-desktop-phone", 1280, 900, "shared-entry", "device=desktop&stored=phone&cached=native&full=true"],
  ["shared-entry-desktop-native", 1280, 900, "shared-entry", "device=desktop&stored=native&cached=tablet&full=true"],
  ["shared-entry-phone", 390, 844, "shared-entry", "device=phone"],
  ["shared-entry-tablet", 1024, 768, "shared-entry", "device=tablet"],
  ["shared-entry-stale-native-phone", 390, 844, "shared-entry", "device=phone&cached=native&full=true"],
  ["shared-entry-stale-native-common-display", 390, 844, "shared-entry", "device=phone&cached=native&full=true&common-display=true"],
  ["shared-entry-ready-failure", 390, 844, "shared-entry", "device=phone&full=true&ready-failure=true"],
  ["shared-entry-upgrade-late-phone", 411, 807, "shared-entry", "device=phone&full=true&upgrade=late"],
  ["shared-entry-upgrade-late-tablet", 1024, 768, "shared-entry", "device=tablet&full=true&upgrade=late"],
  ["shared-entry-upgrade-invalid-phone", 411, 807, "shared-entry", "device=phone&full=true&upgrade=invalid"],
  ["shared-entry-upgrade-missing-phone", 411, 807, "shared-entry", "device=phone&full=true&upgrade=missing"],
  ["shared-entry-stale-phone-native", 390, 844, "shared-entry", "device=phone&cached=phone&stored=native&full=true"],
  ["bootstrap-common-display-phone", 390, 844, "bootstrap", "theme=dark&common-display=true"],
  ["bootstrap-common-display-standalone-phone", 390, 844, "bootstrap", "theme=dark&common-display=true&standalone=true"],
  ...[["shadowdark", ""], ["dnd5e", "&system=dnd5e"], ["wfrp5e", "&system=wfrp4e&edition=5e"]].flatMap(([system, query]) =>
    [["phone", 390, 844], ["tablet", 1024, 768]].map(([layout, width, height]) =>
      [`damage-${system}-${layout}`, width, height, "in-person", `layout=${layout}&damage=true${query}`])),
  ["wfrp-theme-policy-phone", 390, 844, "wfrp-theme-policy", "layout=phone"],
  ["wfrp-theme-policy-tablet", 1024, 768, "wfrp-theme-policy", "layout=tablet"],
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow", 320, 844]].map(([layout, width, height]) =>
    [`tooltip-touch-${layout}`, width, height, "warhammer", `layout=${layout === "tablet" ? "tablet" : "phone"}&edition=5e&preview=effects`]),
  ["control-contrast-native", 390, 844, "control-contrast", "native-forms=true"],
  ...["shadowdark", "5e", "dnd5e", "dnd5e-damage", "swade", "swade-damage", "hi", "hi-damage", "hi-protection"].flatMap(system => ["dark", "light"].flatMap(theme => [
    [`roll-dialogs-${system}-${theme}-phone`, 390, 844, "roll-dialogs", `system=${system}&theme=${theme}&layout=phone`],
    [`roll-dialogs-${system}-${theme}-tablet`, 1024, 768, "roll-dialogs", `system=${system}&theme=${theme}&layout=tablet`],
    [`roll-dialogs-${system}-${theme}-narrow`, 320, 844, "roll-dialogs", `system=${system}&theme=${theme}&layout=phone`],
    [`roll-dialogs-${system}-${theme}-large-text`, 390, 844, "roll-dialogs", `system=${system}&theme=${theme}&layout=phone&large=true`]
  ])),
  ...["shadowdark", "5e", "dnd5e", "dnd5e-damage", "swade", "swade-damage", "hi", "hi-damage", "hi-protection"].flatMap(system => [
    [`roll-dialogs-${system}-short`, 320, 568, "roll-dialogs", `system=${system}&theme=dark&layout=phone`],
    [`roll-dialogs-${system}-keyboard`, 390, 844, "roll-dialogs", `system=${system}&theme=dark&layout=phone&keyboard=true`]
  ]),
  ["targeting-phone", 390, 844, "targeting", "layout=phone"],
  ["targeting-tablet", 1024, 768, "targeting", "layout=tablet"],
  ["targeting-narrow", 320, 844, "targeting", "layout=phone"],
  ["targeting-large-text", 390, 844, "targeting", "layout=phone&large=true"],
  ["bootstrap-light-phone", 393, 851, "bootstrap", "theme=light"],
  ["bootstrap-dark-phone", 393, 851, "bootstrap", "theme=dark"],
  ["mobile-login-narrow", 320, 844, "mobile-login", ""],
  ["mobile-login-ios", 393, 851, "mobile-login", ""],
  ["mobile-login-ipados", 1024, 768, "mobile-login", ""],
  ["in-person-standalone-phone", 393, 851, "in-person", "layout=phone&standalone=true"],
  ["in-person-standalone-tablet", 1024, 768, "in-person", "layout=tablet&standalone=true"],
  ["mobile-login-android", 393, 851, "mobile-login", ""],
  ["mobile-login-keyboard", 393, 430, "mobile-login", ""],
  ["mobile-login-tablet", 1024, 768, "mobile-login", ""],
  ["mobile-login-large-text", 390, 844, "mobile-login", "large=true"],
  ["ui-isolation-phone", 390, 844, "ui-isolation", "layout=phone"],
  ["ui-isolation-tablet", 1024, 768, "ui-isolation", "layout=tablet"],
  ["ui-isolation-common-display-phone", 390, 844, "ui-isolation", "layout=phone&common-display=true"],
  ["ui-isolation-common-display-tablet", 1024, 768, "ui-isolation", "layout=tablet&common-display=true"],
  ...(process.env.MC_RECONNECT_TIMING ? [
    ["reconnect-timing-before", 390, 844, "in-person", "layout=phone&timing=true&baseline=true"],
    ["reconnect-timing-after", 390, 844, "in-person", "layout=phone&timing=true"]
  ] : []),
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow", 320, 844]].map(([layout, width, height]) =>
    [`reconnect-${layout}`, width, height, "in-person", `layout=${layout === "tablet" ? "tablet" : "phone"}&reconnect=true`]),
  ["in-person-phone", 390, 844, "in-person", "layout=phone"],
  ["in-person-tablet", 1024, 768, "in-person", "layout=tablet"],
  ["in-person-dnd-phone", 390, 844, "in-person", "layout=phone&system=dnd5e"],
  ["in-person-dnd-tablet", 1024, 768, "in-person", "layout=tablet&system=dnd5e"],
  ["in-person-wfrp-phone", 390, 844, "in-person", "layout=phone&system=wfrp4e"],
  ["in-person-wfrp-tablet", 1024, 768, "in-person", "layout=tablet&system=wfrp4e"],
  ["fallback-phone-v1", 390, 844, "fallback", "layout=phone&application=v1"],
  ["fallback-phone-v2", 390, 844, "fallback", "layout=phone&application=v2"],
  ["fallback-android-v1", 393, 851, "fallback", "layout=phone&application=v1&host=clipped"],
  ["fallback-android-v2", 393, 851, "fallback", "layout=phone&application=v2&host=clipped"],
  ["fallback-common-display-v1", 393, 851, "fallback", "layout=phone&application=v1&common-display=true"],
  ["fallback-common-display-v2", 393, 851, "fallback", "layout=phone&application=v2&common-display=true"],
  ["fallback-tablet-v1", 1024, 768, "fallback", "layout=tablet&application=v1"],
  ["fallback-tablet-v2", 1024, 768, "fallback", "layout=tablet&application=v2"],
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow-large-text", 320, 844]].flatMap(([layout, width, height]) =>
    ["skills", "characteristics"].map(preview => [`warhammer-${preview}-${layout}`, width, height, "warhammer", `layout=${layout === "tablet" ? "tablet" : "phone"}&edition=5e&preview=${preview}&layout-only=true${layout === "narrow-large-text" ? "&large=true" : ""}`])),
  ["warhammer-5e-phone", 390, 844, "warhammer", "layout=phone&edition=5e"],
  ["warhammer-armour-phone", 390, 844, "warhammer", "layout=phone&edition=5e&preview=armour"],
  ["warhammer-armour-tablet", 1024, 768, "warhammer", "layout=tablet&edition=5e&preview=armour"],
  ["warhammer-equipment-phone", 390, 844, "warhammer", "layout=phone&edition=5e&preview=equipment"],
  ["warhammer-equipment-tablet", 1024, 768, "warhammer", "layout=tablet&edition=5e&preview=equipment"],
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow-large-text", 320, 844]].map(([layout, width, height]) =>
    [`warhammer-removal-${layout}`, width, height, "warhammer", `layout=${layout === "tablet" ? "tablet" : "phone"}&edition=5e&removal=true${layout === "narrow-large-text" ? "&large=true" : ""}`]),
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow-large-text", 320, 844]].map(([layout, width, height]) =>
    [`warhammer-quantity-${layout}`, width, height, "warhammer", `layout=${layout === "tablet" ? "tablet" : "phone"}&edition=5e&removal=true&quantity-preview=true${layout === "narrow-large-text" ? "&large=true" : ""}`]),
  ["warhammer-trappings-phone", 390, 844, "warhammer", "layout=phone&edition=5e&preview=trappings"],
  ["warhammer-trappings-tablet", 1024, 768, "warhammer", "layout=tablet&edition=5e&preview=trappings"],
  ["warhammer-mounts-phone", 390, 844, "warhammer", "layout=phone&edition=5e&preview=mounts"],
  ["warhammer-mounts-tablet", 1024, 768, "warhammer", "layout=tablet&edition=5e&preview=mounts"],
  ["warhammer-magic-phone", 390, 844, "warhammer", "layout=phone&edition=5e&preview=magic"],
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow-large-text", 320, 844]].flatMap(([layout, width, height]) =>
    ["magic", "custom", "money"].map(preview => [`warhammer-profile-${preview}-${layout}`, width, height, "warhammer", `layout=${layout === "tablet" ? "tablet" : "phone"}&edition=5e&profile-improvements=${preview}${layout === "narrow-large-text" ? "&large=true" : ""}`])),
  ["warhammer-profile-magic-unprotected", 390, 844, "warhammer", "layout=phone&edition=5e&profile-improvements=magic&unprotected=true"],
  ["warhammer-5e-tablet", 1024, 768, "warhammer", "layout=tablet&edition=5e"],
  ["warhammer-5e-narrow", 320, 844, "warhammer", "layout=phone&edition=5e"],
  ["warhammer-5e-large-text", 390, 844, "warhammer", "layout=phone&edition=5e&large=true"],
  ["warhammer-5e-narrow-large-text", 320, 844, "warhammer", "layout=phone&edition=5e&large=true&layout-only=true"],
  ["warhammer-effects-phone", 390, 844, "warhammer", "layout=phone&edition=5e&preview=effects"],
  ["warhammer-condition-reference-phone", 390, 844, "warhammer", "layout=phone&edition=5e&preview=condition-reference"],
  ["warhammer-effects-narrow-large-text", 320, 844, "warhammer", "layout=phone&edition=5e&large=true&layout-only=true&preview=effects"],
  ...[["phone", 390, 844], ["tablet", 1024, 768], ["narrow", 320, 844]].map(([layout, width, height]) =>
    [`shadowdark-group-${layout}`, width, height, "shadowdark-group", `layout=${layout === "tablet" ? "tablet" : "phone"}`]),
  ["shadowdark-group-large-text", 390, 844, "shadowdark-group", "layout=phone&large=true"],
  ["shadowdark-narrow", 320, 844, "shadowdark", "layout=phone&pulp=false"],
  ["shadowdark-small-tablet", 768, 1024, "shadowdark", "layout=tablet&pulp=false"],
  ["shadowdark-large-text", 390, 844, "shadowdark", "layout=phone&pulp=false&large=true"],
  ["shadowdark-phone", 390, 844, "shadowdark", "layout=phone&pulp=false"],
  ["shadowdark-pulp-phone", 390, 844, "shadowdark", "layout=phone&pulp=true"],
  ["shadowdark-tablet", 1024, 768, "shadowdark", "layout=tablet&pulp=false"],
  ["shadowdark-pulp-tablet", 1024, 768, "shadowdark", "layout=tablet&pulp=true"],
  ...["main", "spells", "item-spells", "inventory", "abilities", "coin-editor", "quantity-editor", "resource-editor"].flatMap(preview =>
    [["phone", 390, 844], ["tablet", 1024, 768]].map(([layout, width, height]) =>
      [`shadowdark-${preview}-${layout}`, width, height, "shadowdark", `layout=${layout}&preview=${preview}`])),
  ["presentation-phone", 390, 844, "presentation", "layout=phone"],
  ["presentation-tablet", 1024, 768, "presentation", "layout=tablet"],
  ["journal-editor-phone", 390, 844, "in-person", "layout=phone&preview=journal-editor"],
  ["journal-editor-tablet", 1024, 768, "in-person", "layout=tablet&preview=journal-editor"],
  ["journal-editor-cache-phone", 390, 844, "in-person", "layout=phone&preview=journal-editor&cache=true"],
  ["journal-editor-cache-tablet", 1024, 768, "in-person", "layout=tablet&preview=journal-editor&cache=true"],
  ["actor-notes-phone", 390, 844, "actor-notes", ""],
  ["actor-notes-tablet", 1024, 768, "actor-notes", ""],
  ["actor-notes-narrow", 320, 844, "actor-notes", ""],
  ["shadowdark-bio-phone", 390, 844, "actor-notes", "preview=bio"],
  ["shadowdark-bio-tablet", 1024, 768, "actor-notes", "preview=bio"],
  ["profile-layout-narrow", 320, 844, "profile-layout", "layout=phone"],
  ["profile-layout-phone", 390, 844, "profile-layout", "layout=phone"],
  ["profile-layout-small-tablet", 768, 1024, "profile-layout", "layout=tablet"],
  ["profile-layout-tablet", 1024, 768, "profile-layout", "layout=tablet"],
  ["profile-layout-large-text", 390, 844, "profile-layout", "layout=phone&large=true"]
];

const args = process.argv.slice(2);
let filter;
let list = false;
let screenshots = false;
let nativeAssets = false;
for (let index = 0; index < args.length; index++) {
  const arg = args[index];
  if (arg === "--filter") {
    const pattern = args[++index];
    if (!pattern || pattern.startsWith("--")) throw new Error("--filter requires a case-name regular expression.");
    filter = new RegExp(pattern, "i");
  } else if (arg === "--list") list = true;
  else if (arg === "--screenshots") screenshots = true;
  else if (arg === "--native-assets") nativeAssets = true;
  else if (arg === "--help") {
    console.log("Usage: node scripts/check_browser.mjs [--filter <regex>] [--list] [--screenshots] [--native-assets]\nDefault: all cases; screenshots saved on failure. --native-assets reads the installed Foundry icon font (FOUNDRY_APP_PATH overrides its application path).");
    process.exit(0);
  } else throw new Error(`Unknown argument: ${arg}`);
}
const selectedCases = cases.filter(([name, , , fixture]) => (!filter || filter.test(name))
  && (list || nativeAssets || fixture !== "control-contrast"));
if (!selectedCases.length) throw new Error("No browser cases match --filter. Use --list to see available cases.");
if (list) {
  console.log(selectedCases.map(([name]) => name).join("\n"));
  process.exit(0);
}
const startedAt = performance.now();
let checksPassed = 0;
const candidates = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean);
let browser;
for (const path of candidates) { try { await access(path); browser = path; break; } catch {} }
if (!browser) throw new Error("Set CHROME_PATH to a Chromium browser executable to run these checks.");
const contentTypes = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".webp": "image/webp", ".png": "image/png" };
let simulateStandalone = false;
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const app = process.env.FOUNDRY_APP_PATH ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
    if (nativeAssets && /^\/fonts\/fontawesome\/(?:css\/all\.min\.css|webfonts\/[a-z0-9.-]+\.woff2)$/u.test(pathname)) {
      const font = await readFile(join(app, "public", pathname.slice(1)));
      response.writeHead(200, { "Content-Type": pathname.endsWith(".css") ? "text/css" : "font/woff2" }).end(font); return;
    }
    if (nativeAssets && await serveNativeEditorAsset(pathname, response, app)) return;
    const nativeFiles = {
      "/native-fixture/fa-solid-900.woff2": ["public/fonts/fontawesome/webfonts/fa-solid-900.woff2", "font/woff2"],
      "/native-fixture/fa-duotone-900.woff2": ["public/fonts/fontawesome/webfonts/fa-duotone-900.woff2", "font/woff2"],
      "/native-fixture/foundry2.css": ["public/css/foundry2.css", "text/css"],
      "/native-fixture/fontawesome.css": ["public/fonts/fontawesome/css/all.min.css", "text/css"],
      "/webfonts/fa-solid-900.woff2": ["public/fonts/fontawesome/webfonts/fa-solid-900.woff2", "font/woff2"],
      "/webfonts/fa-duotone-900.woff2": ["public/fonts/fontawesome/webfonts/fa-duotone-900.woff2", "font/woff2"],
      "/native-fixture/en.json": ["public/lang/en.json", "application/json"]
    };
    const nativeFile = nativeFiles[new URL(request.url, "http://localhost").pathname];
    if (nativeAssets && nativeFile) {
      const app = process.env.FOUNDRY_APP_PATH ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
      const content = await readFile(join(app, nativeFile[0]));
      response.writeHead(200, { "Content-Type": nativeFile[1] }).end(content);
      return;
    }
    const decodedPath = decodeURIComponent(pathname).replace(/^\/modules\/mikelandia-controls\//u, "/").replace(/^\/mobile\//u, "/mobile-login/");
    const path = resolve(root, `.${decodedPath.endsWith("/") ? decodedPath + "index.html" : decodedPath}`);
    const rel = relative(root, path);
    if (rel.startsWith("..") || isAbsolute(rel)) { response.writeHead(403).end(); return; }
    let content = await readFile(path);
    // CDP does not emulate display-mode. Exercise the production standalone
    // branches explicitly in these fixtures; this is not installed-device proof.
    if (simulateStandalone && extname(path) === ".css") {
      content = Buffer.from(content.toString().replaceAll("@media (display-mode: standalone)", "@media all"));
    }
    response.writeHead(200, { "Content-Type": contentTypes[extname(path)] ?? "application/octet-stream" });
    response.end(content);
  } catch (error) {
    if (request.url.startsWith("/native-editor")) console.error(`Native editor fixture: ${request.url}: ${error.message}`);
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
await mkdir(join(root, "dist"), { recursive: true });
const temporaryRoot = resolve(tmpdir());
const profile = await mkdtemp(join(temporaryRoot, "mc-mobile-browser-"));
const child = spawn(browser, ["--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  "--remote-debugging-pipe", `--user-data-dir=${profile}`], { windowsHide: true, stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
const requests = new Map();
let sequence = 0;
let buffer = Buffer.alloc(0);
let stderr = "";
child.stderr.on("data", data => { stderr = (stderr + data.toString()).slice(-4000); });
const failPending = error => {
  for (const request of requests.values()) { clearTimeout(request.timer); request.reject(error); }
  requests.clear();
};
child.on("error", failPending);
child.on("exit", () => failPending(new Error(`Browser exited: ${stderr}`)));
child.stdio[4].on("data", data => {
  buffer = Buffer.concat([buffer, data]);
  let end;
  while ((end = buffer.indexOf(0)) >= 0) {
    const message = JSON.parse(buffer.subarray(0, end).toString());
    buffer = buffer.subarray(end + 1);
    const request = requests.get(message.id);
    if (!request) continue;
    requests.delete(message.id); clearTimeout(request.timer);
    if (message.error) request.reject(new Error(JSON.stringify(message.error)));
    else request.resolve(message.result);
  }
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++sequence;
  const timer = setTimeout(() => { requests.delete(id); reject(new Error(`Browser timeout: ${method}`)); }, 45000);
  requests.set(id, { resolve, reject, timer });
  child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
});
try {
  const browserVersion = await send("Browser.getVersion");
  const chromiumVersion = browserVersion.product.split("/").at(-1);
  for (const [name, width, height, fixture, query] of selectedCases) {
    simulateStandalone = query.includes("standalone=true");
    const fixtureQuery = query + (nativeAssets ? "&native-assets=true" : "");
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 720 }, sessionId);
    if (name.startsWith("tooltip-touch-") || name.startsWith("descriptions-")) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sessionId);
    if (name.includes("ios") || name.includes("ipados")) {
      const ipad = name.includes("ipados");
      await send("Emulation.setUserAgentOverride", { userAgent: ipad ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15" : "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1", platform: ipad ? "MacIntel" : "iPhone" }, sessionId);
      await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sessionId);
    }
    if (name.includes("android")) {
      await send("Emulation.setUserAgentOverride", { userAgent: `Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromiumVersion} Mobile Safari/537.36`, platform: "Linux armv8l" }, sessionId);
      await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sessionId);
    }
    await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/tests/browser/${fixture}.html?${fixtureQuery}` }, sessionId);
    let report;
    // Missing registration consumes the production five-second cleanup timeout
    // before startup and fixture assertions can finish.
    // System fixtures also await equipment, description and dependent-actor refreshes.
    const reportTimeoutMs = (name === "shared-entry-upgrade-missing-phone" || name.startsWith("journal-") || name.startsWith("offline-library-")) ? 15000 : name.startsWith("damage-") || ["warhammer", "shadowdark"].includes(fixture) ? 9000 : 5000;
    const reportDeadline = performance.now() + reportTimeoutMs;
    while (performance.now() < reportDeadline) {
      const { result } = await send("Runtime.evaluate", { expression: 'document.querySelector("#results")?.textContent', returnByValue: true }, sessionId);
      try { report = JSON.parse(result.value); } catch {}
      if (report?.status) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (report?.status === "passed" && name.startsWith("roll-dialogs-scroll-")) {
      try { await checkRollDialogScrolling((method, params) => send(method, params, sessionId), report.checks); }
      catch (error) { report.status = "failed"; report.error = error.stack; }
    }
    if (report?.status === "passed" && /^warhammer-profile-magic-/u.test(name)) {
      try { await checkIngredientTouches((method, params) => send(method, params, sessionId), report.checks); }
      catch (error) { report.status = "failed"; report.error = error.stack; }
    }
    if (report?.status === "passed" && name.startsWith("warhammer-profile-custom-")) {
      try { await checkTrappingInputs((method, params) => send(method, params, sessionId), report.checks); }
      catch (error) { report.status = "failed"; report.error = error.stack; }
    }
    if (report?.status === "passed" && /^party-wfrp5e/.test(name)) {
      try { await checkPartyConditionTouches((method, params) => send(method, params, sessionId), report.checks); }
      catch (error) { report.status = "failed"; report.error = error.stack; }
    }
    if (report?.status === "passed" && name.startsWith("tooltip-touch-")) {
      try { await checkTooltipTouches((method, params) => send(method, params, sessionId), report.checks); }
      catch (error) { report.status = "failed"; report.error = error.stack; }
    }
    if (report?.status === "passed" && name.startsWith("swade-condition-touch-")) {
      try {
        await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sessionId);
        await checkSwadeConditionTouches((method, params) => send(method, params, sessionId), report.checks);
      } catch (error) { report.status = "failed"; report.error = error.stack; }
    }
    if (report?.status === "passed" && name.startsWith("descriptions-")) {
      try { await checkDescriptionTouches((method, params) => send(method, params, sessionId), report.checks); }
      catch (error) { report.status = "failed"; report.error = error.stack; }
    }
    if (report?.status === "passed" && nativeAssets && name.startsWith("actor-notes-")) {
      try {
        await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sessionId);
        await checkEditorTouches((method, params) => send(method, params, sessionId), report.checks);
      } catch (error) { report.status = "failed"; report.error = error.stack; }
    }
    if (report?.status === "passed" && /^reconnect-(phone|tablet|narrow)$/.test(name)) {
      try {
        await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sessionId);
        const expression = `(() => { const pane = document.querySelector('.mc-character-content-scroller') ?? document.querySelector('.mc-viewport'); pane.scrollTop = 0; const r = pane.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`;
        const { result } = await send("Runtime.evaluate", { expression, returnByValue: true }, sessionId);
        const touch = result.value;
        await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...touch, id: 1 }] }, sessionId);
        for (let step = 1; step <= 8; step++) {
          await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: touch.x, y: touch.y - step * 18, id: 1 }] }, sessionId);
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }, sessionId);
        await new Promise(resolve => setTimeout(resolve, 200));
        const { result: scrolling } = await send("Runtime.evaluate", { expression: `(document.querySelector('.mc-character-content-scroller') ?? document.querySelector('.mc-viewport')).scrollTop`, returnByValue: true }, sessionId);
        if (!(scrolling.value > 20)) throw new Error("Touch scrolling did not move the reading pane during sync: " + scrolling.value);
        const diagnostic = await send("Runtime.evaluate", { expression: `(() => { const e = document.querySelector('.mc-reconnect-status'); const t = e.querySelector('[role="status"]'); return { text: t.textContent, hidden: e.hidden, statusBounds: e.getBoundingClientRect().toJSON(), textBounds: t.getBoundingClientRect().toJSON(), visibility: getComputedStyle(t).visibility, color: getComputedStyle(t).color }; })()`, returnByValue: true }, sessionId);
        if (diagnostic.result.value.hidden || diagnostic.result.value.visibility !== "visible" || !diagnostic.result.value.textBounds.height) throw new Error("Reconnect status disappeared after touch scrolling");
        report.checks.push("compact synchronization status remains visible after touch scrolling");
        report.checks.push("trusted Chromium touch gesture scrolls the reading pane during synchronization");
      } catch (error) { report.status = "failed"; report.error = error.stack; }
    }
    if (report?.status === "passed" && name === "offline-library-network-offline") {
      try { await checkOfflineReload((method, params) => send(method, params, sessionId), `http://127.0.0.1:${server.address().port}`, report.checks); }
      catch (error) { report.status = "failed"; report.error = error.stack; }
    }
    if (report?.status === "passed" && report.timings) await writeFile(join(root, "dist", `${name}-timings.json`), JSON.stringify(report.timings, null, 2) + "\n");
    if (report?.status !== "passed" || report.width !== width || report.height !== height) {
      const screenshot = await send("Page.captureScreenshot", { format: "png" }, sessionId);
      await writeFile(join(root, "dist", `${name}-failed.png`), Buffer.from(screenshot.data, "base64"));
      throw new Error(`${name}: ${JSON.stringify(report ?? "browser did not produce a test report")}`);
    }
    if (screenshots) {
      await send("Runtime.evaluate", { expression: "document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))", awaitPromise: true }, sessionId);
      const screenshot = await send("Page.captureScreenshot", { format: "png" }, sessionId);
      await writeFile(join(root, "dist", `${name}.png`), Buffer.from(screenshot.data, "base64"));
    }
    checksPassed += report.checks.length;
    console.log(`${name}: ${report.checks.length} browser fixture checks passed at ${report.width}x${report.height}.`);
    await send("Target.closeTarget", { targetId });
  }
  console.log(`${selectedCases.length} scenario(s), ${checksPassed} checks passed in ${((performance.now() - startedAt) / 1000).toFixed(1)}s.`);
} finally {
  try { await send("Browser.close"); } catch { child.kill(); }
  if (child.exitCode === null) await new Promise(resolve => {
    const timer = setTimeout(() => { child.kill(); resolve(); }, 3000);
    child.once("exit", () => { clearTimeout(timer); resolve(); });
  });
  await new Promise(resolve => server.close(resolve));
  // Delete only the temporary browser profile created by this invocation.
  const rel = relative(temporaryRoot, resolve(profile));
  if (rel.startsWith("..") || isAbsolute(rel) || !basename(profile).startsWith("mc-mobile-browser-")) throw new Error("Unexpected temporary profile path");
  await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
