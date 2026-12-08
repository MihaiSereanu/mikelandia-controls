# Architecture and native boundaries

## Source map

The shared entry point installs system fixes and upgrade cleanup. Only active phone/tablet clients import the mobile runtime and its styles. Keep orchestration in `kernel`, Foundry APIs in `foundry`, route behavior in `features`, shared controls in `ui`, and game rules in `systems`.

| Area | Folders and entry points |
|---|---|
| Shared startup / mobile runtime | `src/entry.mjs`, `src/mobile-entry.mjs`, `src/kernel/app-kernel.mjs` |
| Kernel responsibilities | `src/kernel/state/`, `lifecycle/`, `connection/`, `presentation/` |
| Character UI | `src/features/characters/presenter.mjs`; `profile/`, `sheets/`, `appearance/` |
| Other routes and help | `src/features/{party,chat,combat,journals,settings,help}/` |
| Foundry data and actions | `src/foundry/{actors,chat,combat,commands,journals,session}/` |
| Foundry client behavior | `src/foundry/{presentation,settings,compatibility,media,diagnostics}/` |
| Shared UI | `src/ui/{bootstrap,frame,help,media,navigation,primitives,timing}/` |
| System profiles | `src/systems/registry.mjs`, `{dnd5e,wfrp4e,shadowdark,swade,honor-and-intrigue,fallback}/`, `profile-view.mjs`, `native-profile.mjs` |

Character themes, header artwork, and header scrolling live in `features/characters/appearance/`. The banner catalogue resolves artwork relative to its own module; the elapsed clock loads its worker from `ui/timing/`. Preserve these URLs when moving their modules.

### Task map

Paths are relative to `src/`; Node names are relative to `tests/` and end in `.test.mjs`. Brace groups abbreviate paths/test names; expand before use. Browser expressions match case names: `node scripts/check_browser.mjs --list --filter "<expression>"`, then omit `--list` to run. Inspect imports and assertions for the specific change.

| Task / contract | Source owners | Node tests | Browser expression |
|---|---|---|---|
| [Startup / mode / upgrades](#source-map) | `entry.mjs`, `mobile-entry.mjs`, `foundry/session/activation-policy.mjs`, `foundry/compatibility/client-upgrade-cleanup.mjs` | `shared-entry`, `activation-policy`, `client-upgrade-cleanup` | `^shared-entry-` |
| [Loading / isolation](#isolation-and-audio) | `ui/bootstrap/bootstrap-loader.mjs`, `foundry/presentation/mobile-ui-isolation.mjs`, `mobile-presentation.mjs` in the same folder | `mobile-ui-isolation`, `presentation-isolation` | `^(bootstrap|ui-isolation)-` |
| [Reconnect recovery](#mobile-reconnect-recovery) | `foundry/session/{connection-grace,authoritative-session-gateway}.mjs`, `kernel/{app-kernel,connection/authoritative-resync}.mjs`, `ui/frame/{app-frame,reconnect-interactions}.mjs` | `reconnect`, `session-integration`, `command-integration` | `^reconnect-` |
| Player shutdown redirect | `entry.mjs`, `foundry/session/player-shutdown-redirect.mjs` | `player-shutdown-redirect`, `shared-entry` | `^shared-entry-` |
| [Audio / board drawing](#isolation-and-audio) | `foundry/media/mobile-audio.mjs`, `foundry/presentation/hidden-canvas-rendering.mjs` | `mobile-audio`, `hidden-canvas-rendering` | `^(in-person|targeting)-` |
| [Targeting / health / distance](#combat-targeting) | `features/combat/`, `foundry/combat/`, `foundry/session/session-gateway.mjs`, `systems/combat-health.mjs` | `targeting`, `target-distance`, `combat-health`, `session-integration` | `^(targeting|in-person)-` |
| [Damage feedback](#mobile-frame-and-upgrades) | `foundry/actors/damage-gateway.mjs`, `systems/damage-health.mjs`, `ui/media/damage-feedback.mjs` | `damage-feedback` | `^damage-` |
| [Native sheets / roll dialogs](#native-applications-and-rolls) | `features/characters/sheets/`, `foundry/presentation/native-roll-presentation.mjs`, `systems/{shadowdark,wfrp4e}/commands.mjs` | `native-sheet-gateway`, `native-close-animation`, `warhammer-actions`, `shadowdark` | `^(fallback|roll-dialogs|roll-chat)-` |
| [Removable system fixes](#system-fix-switches) | `foundry/compatibility/module-system-fixes.mjs`, `wfrp-{dialog,hit-location,opposed-momentum}.mjs` | `wfrp-dialog`, `wfrp-hit-location`, `wfrp-opposed-momentum`, `shared-entry` | `^(roll-dialogs|shared-entry)-` |
| [Warhammer panels / actions](#warhammer-resources) | `systems/wfrp4e/`, `features/characters/profile/` | `warhammer-{context,profile,resources,inventory,removal,equipment,effects,magic,weapons,rest,ambitions,actions}` | `^warhammer-` |
| [Theme / Momentum / hit locations](#warhammer-resources) | `foundry/compatibility/{wfrp-theme-policy,wfrp-opposed-momentum,wfrp-hit-location}.mjs` | `wfrp-theme-policy`, `wfrp-opposed-momentum`, `wfrp-hit-location` | `^(wfrp-theme-policy|shared-entry)-` |
| [Shadowdark gear / counters / spells / Bio](#shadowdark-resources-and-gear) | `systems/shadowdark/` (Bio: `bio.mjs`) | `shadowdark`, `shadowdark-inventory`, `shadowdark-equipment` | `^(shadowdark|actor-notes)-` |
| [SWADE / Honor + Intrigue PCs](#swade-and-honor--intrigue) | `systems/{swade,honor-and-intrigue}/`, `systems/native-profile.mjs`, shared profile controls | `swade`, `honor-and-intrigue`, `system-registry`, `profile-view`, `combat-health` | `^(swade|honor-and-intrigue)-` |
| [Party roster / supplies](#party-roster-and-supplies) | `features/party/presenter.mjs`, `systems/party.mjs`, `systems/{shadowdark,wfrp4e}/party.mjs`, session gateway, app frame | `party`, `combat-health`, `session-integration` | `^party-` |
| [Owned NPC allies](#allies) | `systems/allies.mjs`, `systems/shadowdark/allies.mjs`, shared profile renderer, session gateway, app kernel | `allies`, `shadowdark`, `session-integration`, `offline-library` | `^allies-` |
| [Journal Markdown export](#journal-access) | `foundry/journals/journal-export.mjs`, shared entry, session gateway, app kernel, Journal presenter | `journal-export`, `shared-entry` | `^journal-export-` (requires `--native-assets`) |
| Journal content search | `features/journals/{search,search-controller,presenter}.mjs`, `foundry/journals/journal-search-text.mjs`, session gateway | `journal-search`, `journal-search-gateway` | `^journal-search-` |
| [Notes](#scope-and-action-validation) / [journals](#journal-access) | `systems/actor-notes.mjs`, `foundry/actors/biography-gateway.mjs`, `foundry/session/session-gateway.mjs`, `foundry/journals/`, `features/journals/presenter.mjs`, `ui/primitives/{text-editor,text-line-breaks}.mjs`, `foundry/presentation/rich-text-editor.mjs` | `actor-notes`, `notes-markdown`, `warhammer-ambitions`, `journal-visibility`, `journal-editing` | `^(actor-notes|in-person|journal-editor)-` |
| [Controls guide](#controls-guide) / descriptions | `features/help/`, `ui/help/`, `ui/primitives/{description,enriched-description,localized-text}.mjs`, `foundry/actors/description-gateway.mjs` | `in-person`, `profile-view`, `description-gateway` | `^(descriptions|in-person|tooltip-touch|warhammer)-` |
| [Offline companion](#offline-companion) | `offline/{controller,storage,content,assets,cached-app,reader}.mjs`, session gateway, existing frame/presenters | `offline-library`, `session-integration` | `^offline-library-` (requires `--native-assets`) |
| [Login / PWA](mobile-login.md) | `../mobile-login/`, `foundry/presentation/mobile-back-gateway.mjs` | `mobile-login`, `mobile-logout` | `^mobile-login-` |

Bio/Notes fixtures: `tests/browser/actor-notes.mjs`. Editors use native API doubles by default. `--native-assets` loads installed Foundry ProseMirror source/dependencies, core CSS and icons through a local read-only bridge; Actor Notes then tests native menus with trusted Chromium touch. Native source stays out of releases. This remains fixture evidence. Also use `--native-assets` for [roll-dialog icons](#native-applications-and-rolls) and [`^control-contrast-native$`](#resources-recovery-and-notes).

### Startup contract

The client interface selector is visible on every device: Auto/Phone/Tablet/Use native Foundry. Auto keeps physical desktops in native Foundry; explicit Phone/Tablet choices activate the complete companion interface and its settings on any device. Startup reads the registered client preference before loading companion code/styles; mode changes reload Foundry. Native clients expose only the mode selector and load no companion UI, help, module API or mobile styles. Shared WFRP arm translations and opposed Momentum remain active. Legacy `desktop`/`off` normalize to `native`. Desktop-identified iPads remain tablets.

Foundry does not await package top-level async work before init. Mobile clients temporarily wrap `Game.create`, await its instance and install a one-use own `initialize` boundary. Never replace `Game.prototype.initialize`: calling a captured libWrapper proxy after replacing its target recurses. The instance boundary reads registered authoritative mode, conditionally imports runtime/styles and hooks, removes itself, then delegates once. Restore static creation after its first call; leave desktops untouched. Cached preferences cannot decide activation.

Upgrade cleanup follows settings registration. Clients with historical receipts get a temporary pre-Canvas boundary restoring owned graphics/noCanvas and native theme. Carolingian's async registration gets a five-second wait without blocking canvas. Verify restoration before retiring receipts; failures retain recovery data and warn without blocking mobile startup. Successful restoration requiring reload waits for that reload.

## Party roster and supplies

Optional integration `party` mappings own PC eligibility and system details. The shared roster reads world Actors with Observer-or-higher permission, sorted by name, independently of the owned Character directory and selected Actor. Exclude Shadowdark's Group tracker, NPCs and synthetic token Actors. Every integration with Party support uses the common immediate Actor folder name as the screen heading when all visible members share that folder; use localized Party for empty rosters, missing/unnamed folders or multiple folder IDs. Keep the navigation label Party. Actor-folder rename/deletion and Actor moves refresh the heading without resetting supply drafts. Party roster portraits open the shared full-screen image viewer with zoom, Close, Escape and Back; preserve its zoom during roster refreshes. Show portrait/name, exact native remaining/max HP or Wounds and the shared Healthy (>50%), Bloodied (<=50%), Critical (<=10%, including zero) qualifier; health is read-only. Refresh on Actor, Item, Effect and user-permission hooks, including changes to unselected Observer PCs.

WFRP5 lists active Conditions/counts (including native Dead/Engaged markers), Injuries and Critical Wounds read-only. Condition-name tooltips reuse the profile popover and existing curated explanations. Retap, outside touch and Escape dismiss; opening a tooltip never mutates a Condition. Missing descriptions leave plain labels. Shadowdark Supplies shows native `getSlotUsage().total` / `system.slots` and each identified, visible, carried Basic item stack named Ration or Rations (case-insensitive). Shadowdark uses one roster card per PC: portrait/name and Gear Slots share a non-wrapping header, followed by health and per-stack Rations controls. Align the Rations plus button and read-only quantity with the health status at the card's right content edge; retain 44px controls and full-width stacked editors. Ellipsize long names and retain their full text/title; do not render a second Supplies roster. Omit stashed items; when no carried Rations exist, show a zero row with quantity controls for Owners/GMs and a read-only zero for Observers. Minus is disabled at zero; plus creates a Basic Rations Item at quantity 1, three per slot (one slot per three, no free carry). Positive direct entry creates that quantity; zero creates nothing. Waterskins remain ordinary inventory items and have no Party supply controls.

Only Owner PCs, including native GM access, expose existing quantity controls. `EDIT_PARTY_SUPPLY` validates the current PC and carried supply before delegating to native inventory editing, including stale-value/revision checks. The missing-stack capability validates current ownership, session, revision, expected zero and continued absence before creating an Item; duplicate in-flight requests are rejected by the command gateway. Party Rations edits retain the existing Item at quantity zero without a removal prompt, so the stack remains editable for restocking. Character Inventory retains its zero-quantity removal confirmation. Recheck supply identity, ownership, connection and Party navigation lifetime before Party writes. Party edits never change Character selection. Health-only updates retain open supply drafts, focus and reading position. Other systems keep the five base routes until their integration supplies a Party mapping.

## Allies

Optional `integration.allies` supplies `isPC`, `isNPC` and a prepared NPC `project` mapping. The session projects Allies only for supported owned PCs, reading world-directory NPCs after effective current-user OWNER checks on both Actors. Exclude synthetic NPCs and Shadowdark's Group tracker. All owned PCs share the user's same alphabetical NPC roster; keep the Character selector and selected PC unchanged.

The shared Character profile renderer adds Allies only for a nonempty roster. Each NPC starts collapsed with name and current/max HP in its header. Multiple cards may remain open; retain disclosures through refreshes and tab navigation within the selected-PC session. Embedded profiles reuse resource controls, descriptions and roll buttons. Refresh the selected projection on NPC Actor/Item/Effect changes, creation, deletion and ownership changes, including newly eligible NPCs.

`executeAllyCommand` accepts only profile actions and resource edits. Its lifetime binds the selected PC, Allies tab, navigation revision, connection and runtime; recheck fresh PC/NPC ownership and world NPC membership before dispatch and at native post-prompt hooks. The ordinary Character command path still rejects any Actor other than its selected source. Native completed rolls honor Move to Chat; cancellation leaves Allies open.

Shadowdark reads NPC current/max HP, AC, localized movement plus movement note, six ability modifiers, NPC Attacks, NPC Special Attacks, Spells and NPC Features. Only current HP is editable, using existing padlock/counter/numeric controls and approved 0..max limits. Stats use native `rollStatCheck(key)`; NPC attacks use `rollAttack(item.id)`; spells use `castSpell(item.uuid)`. Revalidate exact Items/configuration at `SD-Stat-Check`, `SD-NPC-Attack` or `SD-NPC-Spell-Cast`. Zero-bonus special attacks remain descriptive; lost spells remain readable without casting. No feature/stat/maximum edits. Native methods own dialogs, damage and chat.

Offline Actor capture includes these prepared records in its existing access fingerprint, so an NPC permission/content change invalidates the saved PC record on reconciliation. Existing sanitation and inert offline command providers apply to nested Allies too.

## Scope and action validation

The client setting **Move to Chat after rolling** (`moveToChatAfterRoll`, default Off) appears under Settings > Action Results in Phone/Tablet modes. Only completed rolls launched through Mikelandia actor commands move to Chat; cancellation, errors, non-roll edits and intervening navigation keep the current route. Shadowdark completion uses a matching locally authored rolled chat message; WFRP marks completed native `test.roll()` calls; D&D uses returned rolls or matching action messages. Native desktop behavior stays unchanged.

Five base routes: Character, Chat, Journals, Initiative, Settings (internal route key: `combat`). Shadowdark and WFRP add Party immediately after Character. Character selection never controls tokens. Synthetic Actor UUIDs support character data and chat provenance. Initiative retains End Turn and GM encounter progression with native permissions, stale-state checks, and end confirmation. Map/token/light controls, placement, scene overlays and graphics profiles are outside scope.

Resolve fresh Actor/Item state by UUID. Validate ownership, session/config revisions, and duplicate submissions; clean up pending actions on cancellation. Never accept arbitrary client paths or native method names. Refresh after native updates; system models own derived values. Share implementation while retaining each game's terminology/grouping. Unsupported systems get identity and native sheets; isolate D&D handlers.

Notes fields are WFRP `system.details.biography.value` and Shadowdark `system.notes`. Notes and D&D Biography/About/Details use Foundry's local ProseMirror editor and native formatting toolbar. Preserve meaningful line breaks; an unchanged Save retains exact source markup. Opening and Cancel never write. Exclude GM notes; compare exact original source before saving. Notes and HTML journals share `ui/primitives/text-editor.mjs` and `foundry/presentation/rich-text-editor.mjs`; Markdown journals retain source editing and native format, and ambitions stay plain text.

Text dialogs fill the viewport up to 1100px wide, keep toolbar/Save/Cancel visible above the keyboard, and open with caret/scroll at the end. Native typing follows the caret without forcing readers back down. Reuse the native Chat editor's touch submenu handling; admit its formatting dropdown without requiring an open native sheet. Escape dismisses formatting before the editor. Native editors are noncollaborative and never write directly to documents; caller Save/conflict checks remain authoritative.

Item descriptions, profile properties and Effects Notes share `ui/primitives/enriched-description.mjs`. Exact Item/Effect UUIDs supply native `TextEditor.enrichHTML` context and roll data, including unidentified D&D descriptions and source-Item property fragments. Strip secrets before enrichment; recheck identity, access and source afterward. Preserve safe formatting, images, plain-text breaks and internally scrolling wide content; exclude executable markup, native controls, source classes/styles and unsafe URLs. Retain only native enriched roll/link metadata and icons; D&D effects keep full descriptions.

Inline rolls use native Roll/chat, source Item data, Actor speaker and privacy modes; Actor rolls require OWNER. UUID references use viewport-bounded native popovers. Nested references replace content; Back resolves previous references afresh. Recheck compendium/journal/page access and exclude GM/secrets on every lookup. Show unavailable targets; dismiss on outside tap, retap or Escape, discarding pending loads on dismissal/disposal.

Notes-only changes invalidate selected-Actor snapshots. Same-Actor refreshes retain editor/draft/focus/selection; Actor/tab changes or disposal remove it. Keep duplicate-save guards until native writes settle; failures retain drafts for retry.

## Controls guide

Mobile-only Controls & Gestures describes navigation and controls for the integration, character type, available tabs, Notes and WFRP edition. D&D groups/vehicles have distinct guidance; unsupported systems use full-sheet guidance.

Tab names render as subheadings, and controls as a list. Localized copy supports only paired `**bold**` markers, rendered as text and `strong` elements without interpreting HTML. Hold instructions are limited to D&D lists.

## Combat targeting

Initiative contains the tracker and Targets. Targets also appears above WFRP Combat/Magic, Shadowdark Main/Spells, SWADE Combat/Powers, H+I Combat and D&D Overview/Spells, sharing target state, disclosure and token-source choice. Scores/turn markers remain in Initiative. Refresh on entering a target surface and native movement while visible; distance-only updates preserve rows/focus.

`targeting-gateway.mjs` uses native user targets without controlling/moving tokens. Show the selector for prepared or started encounters linked to the loaded scene, or global encounters with participants there. Starting combat retains native target selections; removing the encounter clears feature-owned selections. Filter each combatant by scene before resolving tokens. Eligible combatants/tokens must be in that combat and nonhidden, regardless of ownership or line of sight. Friendly disposition forms Friendly; others form Enemies. Require the character's scene token: exact token for synthetic Actors, explicit choice for ambiguous world Actors.

Refresh both Targets and the session combat snapshot on `renderCombatTracker`: Foundry can select the viewed encounter after `canvasReady` without updating a Combat document. Coalesce renders in the existing microtask queue, suppress unchanged snapshots and dispose listeners with the runtime.

Reconcile throughout the mobile runtime; retain selection across turns, rolls and routes. Cleanup removes only feature-acquired targets; external changes relinquish feature ownership on release. Individual toggles allow deselection; post-roll behavior stays system-native, with no bulk clear.

`readCombatHealth(actor)` reads native remaining/max health from each token's Actor, including synthetic Actors. Friendlies show exact health regardless of sheet permissions; Enemies show Healthy (>50%), Bloodied (<=50%) or Critical (<=10%, including zero). Defeated is independent; omit invalid health.

Targets and Initiative share health formatting beside names, wrapping on narrow screens while retaining separate visibility rules. Tokenless Initiative entries omit health without disposition. `combatHealthPaths` invalidate on precise Actor updates and parent-object replacements; health-only changes patch both lists without replacing focused rows.

Expanded, visible Targets refreshes distances at most once per animation frame on relevant native `refreshToken` position/size events. Suppress equal snapshots, patch distance text, rerender structural changes and cancel queued frames on disposal. Square/hex grids use minimum native occupied-space distance without elevation: v14 needs `{level:null,elevation:0,depth:1}` to bypass wall/surface filtering; v13 uses its unconstrained API. Gridless uses nearest footprint edges. Preserve scene scale/units/rules; failed measurement is unavailable. Add no range enforcement or roll metadata. WFRP consumes native targets; Shadowdark retains its targeting setting and first-target semantics.

## Mobile frame and upgrades

Session publication retains the selected-Actor record identity when its serialized projection is unchanged, including Combat/User refreshes and changes to other party members. Incoming rolls must not rebuild an unchanged Character pane or discard its drafts. Journal search/reader presentation changes invalidate only the Journals route. Real selected-Actor changes still publish normally; roll completion and navigation remain scoped to the initiating local command.

Damage feedback follows the exact selected owned PC across routes: D&D 5e characters (including temporary HP), Shadowdark Players, WFRP/SWADE characters and H+I Heroes. Read raw native updates before snapshots coalesce. Remaining HP/Wounds and H+I Lifeblood decrease on damage; SWADE Wounds increase. H+I retains its native negative Lifeblood minimum. Ignore healing, initial load, maximum-only changes, NPCs, unsupported systems and observer Actors.

Each hit replaces feedback with a 0.4-second shake, soft red edge mist and damage/wounds amount. Ordinary feedback clears within two seconds or on Close/Escape. Crossing positive HP/Wounds to zero or below adds “You're down!”; notification/shake expire, leaving same-strength mist. Close/Escape preserves this mist until remaining HP/Wounds changes; maximum-only, temporary-HP-only and unrelated updates cannot clear it. Further damage starts new feedback. Selection, reconnect and disposal clear/rebaseline silently. Preserve focus, route persistence and pointer passthrough outside the notification; reduced motion disables shake.

Mobile WFRP permanently disables all five browser `wfrp4e.theme` sections, preserving fonts, removing open-app themes and correcting previews/re-enabling. Native mode stops enforcement without restoration. Only the WFRP 10.1.2 client schema is supported; report others without writes. General light/dark uses runtime `configureUI()` without saving `core.uiConfig` or restoration snapshots. Carolingian suppression overrides its local `disable-ui` read before init without saving or reloading.

The in-game companion frame reserves the top safe-area inset plus 8px in standalone mode. Both base and protected-style CSS use border-box sizing to keep navigation within the viewport and preserve the phone character header's additional 4px inset. Login/PWA behavior and operations are in the [runbook](mobile-login.md).

Mobile Logout navigates to Foundry's prefix-aware `mobile` route with a trailing slash. The mobile login establishes the native `/join` session to end the world login.

ID: `mikelandia-controls`; branding: Mikelandia Controls; CSS/data: `mc-`; localization: `MIKELANDIA_CONTROLS`. `branding-migration.mjs` transfers browser state before first reads and missing Actor/raw-token flag leaves under one GM, preserving destinations/originals. [Migration](migration.md) covers activation/rollback. Upgrade restoration touches only owned client settings and retains failed recovery data.

## Mobile reconnect recovery

Disconnect preserves visible, scrollable content and replaces disabled navigation with compact Reconnecting/Syncing status: a polite live region outside the busy pane that neither covers content nor takes focus. Mode changes retain their full-screen blocker.

Recovery capture-phase input guards block activation, editing, submission and navigation, allowing touch/wheel scrolling, reading and copy; restore control accessibility attributes afterward. Kernel guards independently reject navigation/writes; Back consumes without navigating. Preserve connection generations and native editor cleanup.

Concurrently fetch permission-filtered User, Folder, Actor, Combat, JournalEntry and ChatMessage collections. Reconcile changes/additions/deletions before unlocking, retaining unchanged document identities. Rerender native chat only for changed authoritative collections. Preserve accessible character/tab/disclosures and latest reading position. Await journal refresh, preserving page/heading and post-heading scroll; remove revoked/deleted content.

Render store subscribers synchronously, independent of hidden-tab animation frames. Fetch/reconciliation timers and `reconnect.presentation` separate data work from UI restoration. Retain five-minute connection grace and reload on recovery failure. No service worker/persistent world cache; OS-discarded pages reload.

`node scripts/measure_reconnect.mjs` compares HEAD/checkout with identical synthetic inputs, writing `dist/reconnect-timing-comparison.json`. Hosted latency and installed Android/iPhone behavior require separate checks.

## Native applications and rolls

Admitted Shadowdark `#sd-roll-dialog`, WFRP5 `.warhammer.roll-dialog-v2`, D&D5e `.roll-configuration`, SWADE `.swade.roll-dialog` and H+I `.honor-intrigue.roll-dialog` forms use compact Phone/Tablet layouts. Keep primary controls and native Roll buttons visible without scrolling at ordinary text sizes, including 320 x 568. Preserve readable inputs, 44px touch targets, icon fonts, native controls/handlers and hidden effects. Expanded options, oversized protection lists and keyboard-reduced viewports may scroll. The compact native content pane explicitly owns shrinkable flex sizing and vertical overflow, overriding native clipping while retaining the fixed outer frame. Allow vertical touch panning and pinch zoom.

`native-roll-presentation.mjs` sets each admitted dialog's native visibility controls/state to public without changing the saved core default. Hide visibility rows/buttons, retain their form values, and enforce public state before native interaction/submission. WFRP uses `fields`/`userEntry`, Shadowdark `config`, D&D `message`, SWADE the native `messageMode` select, and H+I its nested options context. Explicit secret inline links and scripted rolls outside these dialogs remain native; native desktop windows are untouched.

More options contains WFRP hit-location overrides and effect/script modifiers; Shadowdark situational bonuses and formula explanations; D&D alternative Ability and dice illustrations; SWADE modifier toggles, custom modifiers and presets. Keep all H+I primary fields visible. Its damage/protection variants need no disclosure. Show an active-modifier count, preserving native selections while collapsed. The WFRP heading reads Relevant Modifiers and restores its native text on release/partial replacement. Independent More-options sections have 12px separation; Shadowdark situational cards have 8px gaps; SWADE custom-modifier/preset sections have 12px gaps. H+I primary rows retain compact 4px separation. WFRP modifier wrappers/lists use natural block height: remove the native remaining-height flex/100% sizing and inner overflow after relocation. Empty or hidden-only lists display a localized empty state instead of a blank bordered strip. Compact mobile dialogs hide the ineffective native resize grip; their viewport constraints and outer content pane own sizing/scrolling. Move original nodes within their existing native form, retain expansion across renders, restore current native replacements on release, and never resurrect removed parts.

WFRP5 `SL` has one-point buttons crossing zero. Retain native inputs and `change` events for recalculation; decorate idempotently across partial renders and unwrap on release. Run `node scripts/check_browser.mjs --filter "^roll-dialogs-" --native-assets --screenshots` for installed icon-font fixtures (`FOUNDRY_APP_PATH` overrides location); never ship the font. Native layout snapshots cover installed SWADE/H+I and the isolated D&D5e 6.0.6 copy; fixture checks do not prove native-world chat visibility. `scripts/browser/roll-dialog-scroll.mjs` checks trusted wheel/touch scrolling over the fields, final-option visibility/hit testing and usable Roll buttons; include retained native clipping, long multi-part formulas and protection lists. WFRP gestures begin on an actual modifier row, and SWADE presets use native dropdown/selection markup with a swipe to the final entry.

Inspect ancestry: Shadowdark 4.0.6 `PlayerSheetSD` is V1; `RollDialogSD` is V2; Warhammer sheets use V2. CSS suppresses maximum-height transitions, so admitted V2 windows close with `{animate: false}`; keep V1 lifecycle native. Also enforce this after native `_preClose`: Warhammer Library 3.5.1 discards close options in its override. Preserve that override's cancellation and key-listener cleanup, and restore both instance guards on release.

Warhammer uses native setup, then the returned test's `.roll()`. Pass `{resolveClose: true}` as setup's third argument to release locks on cancellation. Never mutate frozen top-level application options.

Shadowdark `rollStatCheck`, `rollAttack`, and `castSpell` roll internally: do not roll twice. Preserve native chat and scoped hooks distinguishing cancellation from failure.

## Journal content search

Phone/Tablet Journals keeps the folder tree for an empty search and groups matching pages by Journal otherwise. Every query word must occur in the combined Journal title, page title and readable authored text, ignoring case/accents. Search covers accessible world Journals, excluding attachment contents, compendiums and dynamically embedded documents. Explicit authored link/roll labels remain searchable. Page hits open normally; titles/excerpts alone highlight matches. Query state persists through tab/reader navigation until cleared or reloaded.

`features/journals/search-controller.mjs` owns lazy, session-local indexing, 200 ms debounce, caching and stale-generation rejection. `readJournalSearchIndex` applies native entry/page access and secret visibility, authoritative HTML/Markdown conversion and final source/identity/session rechecks. `watch` invokes `onJournalSearchChange` for every journals invalidation even when snapshot signatures are unchanged. Invalidation withdraws results immediately; reconnect/mode transitions suspend indexing and rebuild on recovery. The library updates in place to retain typing focus/selection and results scroll.

Search heading/result buttons override native fixed heights with content-sized heights in base and protected styles. Keep highlights in normal inline flow and prevent result titles/excerpts from shrinking; multi-line content must fit inside each card without overlapping adjacent results.

## Journal access

List/read policy requires effective native OBSERVER permission and sheet page visibility. Exclude active Sequencer `sequencerDatabase` and Calendaria `isCalendarNote`/`isCalendarJournal` entries or descendants of `isCalendarNotesFolder`/`isCalendarFolder`, honoring native GM `devMode`. Recheck after async enrichment; refresh on document/folder/user/developer-setting changes. Never alter storage or ownership; ordinary names/default access remain valid.

Export Markdown downloads one opened world Journal as a single `.md` file from the companion reader header or native Journal sheet header menu. Reuse entry/page visibility and secret rules above at click time; the companion also validates its session/connection. Synchronous export reads authored source, uses Foundry's converter for HTML/Markdown, preserves page sort order with page headings, and does not enrich references or roll dice. Foundry references/rolls become readable text. Images and media use absolute server URLs; images require reachable assets and may require authentication. Headerless tables are normalized before conversion. No ZIP, asset downloads, compendium traversal or journal writes. Browser fixtures load the installed Showdown converter through the existing native-source bridge; no dependency is shipped.

Edit existing text pages only with effective OWNER on entry and visible page, including inherited permissions. Read fresh source; save only HTML `text.content` or Markdown `text.markdown`, preserving `text.format` and siblings. Use Foundry's configured converter for Markdown reading. Validate session, exact documents, ownership, source/format and duplicate saves. Same-page refreshes/errors retain draft/focus/selection; native-cancelled updates report failure and retain the draft for retry. Save/Cancel refresh the reader and preserve line breaks. Offline readers omit Edit regardless of cached ownership flags. Nontext pages use native editors; no page creation or permission changes.

## SWADE and Honor + Intrigue

Exact IDs `swade` and `honor-and-intrigue` select PC-only profiles for `character` and `hero`. Other actor types retain native-sheet access; existing integrations are unchanged. Target SWADE 6.0.4 and H+I 0.2.0 on Foundry 14. H+I still declares v13 verification; isolated v14 evidence belongs in current status.

`native-profile.mjs` shares projection, native Notes, condition controls and validated commands. Capabilities contain opaque per-Actor revision tokens, not repeated serialized documents. Revalidate ownership/session/source state before dispatch and native chat/document commits; serialize interactive actions and release hooks on cancellation/failure. Observe native status readback because H+I's toggle override does not return its update promise. Background HTML uses the safe description renderer.

SWADE delegates checks to `rollAttribute`/`rollSkill`, item actions and power use to `game.swade.itemChatCardHelper.handleAction`, Bennies to `spendBenny`/`getBenny`, equipment to `setEquipState`, and conditions to `toggleActiveEffect`. Bennies change one at a time. Wounds/Fatigue may exceed their displayed maxima, matching native sheet controls. Optional Conviction, wealth and power-point pools follow settings. Equipment states are Stored, Carried, Off-hand, Equipped, Main-hand and Two hands; native per-item rejection filters the selector. Quantity zero retains the item. Conviction uses one counter card, matching the other counters, with a native Spend/End button beside its padlock. Combat Actions use full-width rows. Wealth occupies a full-width row. SWADE condition names open brief rules summaries from `systems/swade/condition-descriptions.mjs`; independent checkboxes apply/remove native statuses. Unknown custom statuses retain their checkboxes without an invented summary. The shared tooltip preserves native touch dismissal and scrolling. Basic Actions contains only native `action` items; Special Abilities (excluding archetypes) and Ancestry have separate sections when present.

H+I quality rolls own combat-ability/career modifiers; do not call `rollCharacteristic` with a combat ability as the quality. Use `system.rollManeuver` and native weapon damage, preserve weapon UUID/loading context, reset loading only after completion, and dispatch style activation through the native sheet handler. Lifeblood uses its native minimum/maximum; Arcane Power requires an arcane career. Advancement Points are derived and read-only: the native displayed-value write did not persist on v14. Equipment uses Dropped/Held/Stowed; conditions use native `toggleStatusEffect`. Condition names open explanations from `systems/honor-and-intrigue/condition-descriptions.mjs`; separate checkboxes toggle statuses. Dueling Styles use the same checkbox presentation and retain native sheet activation and description access. Bio starts with populated Motivation, then native Background fields with localized labels and English fallbacks, followed by editable Notes. Advancement Points fills the final resource row. Long item lists and weapon maneuver actions use full-width rows; compact values retain grids. Loaded/Unloaded text is omitted for every weapon, while applicable reload progress and native loading mechanics remain.

Initiative preserves native `combat.turns` and actions. SWADE's optional `initiativeLabel` shows native card text, Hold and lost-turn state instead of its numeric sorting value. Friendly health shows native counts, including SWADE zero-max Wounds and H+I negative Lifeblood; enemies receive status only. Neither integration converts Wounds into HP percentages.

## Warhammer resources


WFRP5 retains the native `wfrp4e` system ID and API namespace. Only explicit 5e tests enable its companion profile/actions: `editionSettings.tests === "5e"` on WFRP 10.2+, falling back to `editionSettings.use5e === true` when `tests` is absent on older versions; other or unreadable editions retain the native-sheet fallback. At `i18nInit`, every client overrides Primary/Secondary Arm with fixed English Right/Left Arm labels. This localization override does not change native handedness or hit-location calculations.

Skills retain native Basic/Advanced grouping and roll actions. Each responsive skill column has muted Base/Adv/Total headers; rows read the linked prepared characteristic, `system.advances.value` and `system.total.value` independently, since native modifiers can affect the total. Characteristics use the same columns on Main, reading native `initial`, `advances` and prepared `value` independently while preserving native order and roll actions. Show zero Advances; missing values use a dash, and entirely unavailable rows remain omitted. Wider lists fit multiple rows across; narrow lists retain one line per row and ellipsize names with full titles/accessibility text. The shared opt-in `columns` projection/renderer supplies read-only numeric cells for item and value sections, with a scope-owned ResizeObserver matching repeated headers to occupied grid tracks. Experience Current/Spent/Total remain read-only with no XP edit capabilities. Browser filter: `^warhammer-(skills|characteristics)-`.

### System fix switches

`foundry/compatibility/module-system-fixes.mjs` exports the code-level `moduleSystemFixes` object: `wfrpDialog`, `wfrpHitLocation` and `wfrpOpposedMomentum`. Set an entry to false or remove its property, then reload, to retire that workaround. Each fix lives in a separate file; no system files are edited. The shared entry gates hit-location setting registration and installation and Momentum installation independently. Their existing desktop/mobile scopes remain unchanged.

Only the Phone/Tablet entry installs `wfrp-dialog.mjs`. It hooks newly created native WFRP5 dialogs and wraps their instance methods, leaving native desktop and 4e dialogs untouched. Capture SL before native scripts and field calculations, then subtract only their repeated contribution when an edited displayed total enters `userEntry.SL`; initial field values remain native. Preserve the displayed input, modifier recomputation, public roll state and native submission. Defer pointer-induced field-change renders until the pointer action finishes, retaining the first click after typing. Roll/Enter recomputes pending edits before calling the native form submission handler once; cancellation during recomputation cannot submit afterward. Close/disposal cancels pending renders and restores only owned methods. Regression fixture methods come from WFRP 10.2.0 / Warhammer-lib 3.5.1.

### Hit-location compatibility

`wfrp-hit-location.mjs` registers **Fix WFRP5 hit locations**, a GM-controlled world Boolean enabled by default. The shared entry installs it on every client, including native desktops. It wraps only `rolls5e.TestWFRP5e.computeHitLocation`, supplying `_reverseDice(result.roll)` to the native lookup for automatic locations; final Advantage/Disadvantage results, configured tables, native labels, target-anatomy remapping and subsequent system scripts retain their native paths. A serialized `testData.hitLocation.mikelandiaAutomaticRoll` marker identifies module-calculated locations for recalculation after rerolls and reversal changes. Changed numeric overrides and unmarked existing chat locations remain native; called shots are untouched. Disabling the setting immediately delegates without changing inputs, allowing the GM to retire the workaround after a system update. No system files are modified. Regression fixture methods come from installed WFRP 10.1.2; live-world validation remains separate.

### Opposed Momentum compatibility

Native 5e opposed evaluation may write an unowned melee participant's Momentum from the responding client. `wfrp-opposed-momentum.mjs` runs in every mode so desktop GMs can service writes. During serialized evaluation, intercept only single-field boolean `system.status.momentum` writes to unowned participants; flush after result persistence. The authenticated Foundry user query verifies requester ownership, handler/result identity, roll authors/participant links, native winner, melee item and combat requirement before the GM writes that field. Cover winner gain and loser clearing. Missing GM/rejection reports Momentum failure without losing the native roll; disposal restores wrappers/query.

### Equipment and mounts

WFRP5 equips Weapons, Armour, clothing/accessories (`trappingType.value === "clothingAccessories"`) and wearable Containers (`wearable.value === true`). Equipment rows use item name, tappable quantity, optional equip toggle and rightmost trash. The 44px toggle shows a hand when equipped and a backpack when unequipped, with `aria-pressed`, an item-specific action label and a status tooltip. There is no Equipped heading or reserved checkbox column; ineligible items omit the toggle. Native successful updates show a standard five-second toast, "Equipped <item>" or "Unequipped <item>"; rejected or cancelled updates never show success feedback.

Money, Weapons, Armour, Ammunition, Trappings and Containers use initially closed native disclosures. The whole heading toggles once; retain each list through same-character refresh/tab changes and reset on character change. Encumbrance/Social Status remain outside.

Owned equipment rows in Trappings expose a rightmost 44px trash button; Money retains its quantity controls. A native modal asks "Do you want to delete <item name>?" with Yes/No, defaulting to No. Yes deletes the entire embedded Item through `Actor.deleteEmbeddedDocuments`, preserving native hooks. Recheck session, character selection, ownership, exact Item identity, edition, name, quantity and modification time inside the confirmation callback. No or closing the dialog never writes. Narrow containers with enlarged text put equipment controls below the item name.

Money and equipment quantities open the shared numeric editor and save owned physical Item `system.quantity.value` through `Item.update`, checking the edition, expected value and item revision. Equipment rows show a single tappable quantity; the centered input and equal Save/Cancel buttons expand below the item name, temporarily hiding equip and trash. Whole-number quantities start at zero; zero keeps the Item. Money retains its adjustment buttons and never converts denominations automatically.

Trappings has an independent, full-width Add text button even when its item lists are empty. Its shared chooser offers Search Catalogue or Add Trapping. `systems/wfrp4e/inventory.mjs` defines `WARHAMMER_CATALOGUE`, default `world.wfrp5-consumers-guide`; search lists physical equipment from that accessible Item pack. Selection copies the native document without its source ID. Recheck ownership, session and pack/document access after asynchronous loads. Custom creation defaults to native `trapping`/`misc`, quantity 1 and zero encumbrance/GC/SS/BP; name, quantity, encumbrance, price and plain-text description are editable before saving. Numeric fields select their entire value on focus/click, retaining numeric/decimal keyboards and nonnegative integer/decimal validation. Description input preserves line breaks as escaped HTML. Cancellation never writes.

Expanded spells display text badges above their descriptions: native prepared Range, Target, Duration and applicable Magic Missile/Damage, following the native spell expansion. Badges wrap within the viewport and add no template actions or casting calculations.

Lore spells also expose a compact ingredient icon and selected stack quantity beside CN and Roll on the spell row (a dash means None). Tapping opens a viewport-bounded native popover with full ingredient names and None; retap, outside tap and Escape dismiss it. Long spell names ellipsize while retaining their full title. Reuse the shared choice editor inside the picker; save the native spell's `system.currentIng.value`, with None as the empty string. List only visible, owned ingredient Trappings linked by `system.spellIngredient.value`, including exhausted stacks with their quantities. Revalidate the spell, edition, selection and available choices before saving. Petty spells omit the control.

Companion-started WFRP5 casts spend one selected ingredient after a completed original cast, successful or failed; cancellation, errors, rerolls, edits, None and exhausted stacks spend nothing. Capture the stack immediately before rolling and revalidate authority, edition, document identity/link, selection and quantity afterward. An existing quantity reduction suppresses the extra decrement to avoid duplicate native/script consumption; this conservatively also skips unrelated concurrent reductions. Stale state or failed spending reports that the cast already completed and asks the user to check quantity; it never repeats the cast. Native desktop/chat casting gains no companion consumption hook.

Write owned embedded Item `system.equipped.value` through native `Item.update`, preserving effects, offhand rules and weapon limits. Check eligibility, expected state and edition; rejection restores the checkbox. Combat reads prepared native equipment.

Combat shows Mounted beside Movement when native `actor.mount` resolves. Match rider-sheet permissions: mount ownership/visibility is unnecessary for display or toggling the owned rider's `system.status.mount.mounted`. Native preparation owns movement. In 5e, Mounted text opens a scrollable rules popover without toggling: Automated/Not Automated h3 headings and system 10.1.2 mounted-Dodge discrepancy are owned by `mount-rules.mjs`.

Below Armour, Mounts shows assigned Name and read-only current/max Wounds in either mounted state. Name takes remaining width on one line with horizontal overflow; Wounds uses content width and wraps below as needed.

Resolve native actor/token assignment via `mount.mjs`, never creature names. Hide unavailable/off-scene token mounts without calling the native off-scene getter. Include mount identity in revisions; `profileDependencySources` refreshes riders on mount changes without granting mount navigation/editing.

### Encumbrance

Combat/Trappings share read-only native `system.status.encumbrance.{current,max}`; accept finite numeric strings, omit malformed values, and never recompute weight.

Combat alone adds a collapsed Penalties disclosure when native prepared `system.status.encumbrance.state` exceeds 1. The native thresholds (>1, >2, >3) select localized Encumbered/VeryEnc/MaxEnc labels and penalty text. Its open state survives refreshes and tab changes in the retained character shell and resets on character changes.

### Effects and conditions

Effects has a condition picker above session rows. Its native auto popover scrolls within half the viewport and closes on selection, Close, outside tap or Escape. Choosing adds a zero/off row without Actor writes; active conditions appear automatically. Retain rows for the exact Actor across refresh/tab changes; dismiss inactive rows locally. Native edition configuration owns conditions/`system.condition.numbered`. Align left names and shared action columns; numbered rows use minus/count/plus, others toggle. Revalidate edition/revision before native `addCondition`/`removeCondition`. Active `manualScripts` run with `{actor}`, preserving native rolls/damage/chat.

Populated secondary sections are read-only: combat Aspects, Injuries, Criticals, Psychology, Corruption & Mutation, Disease and disabled effects. Omit Temporary and Passive lists. Native `allApplicableEffects(true)`, `show` and name consolidation govern disabled effects; native rules govern concealed disease sources/timing.

Rows show native values/player Notes (`system.description.value`) with equal typography and consistent minimum height. Names/values stay single-line; only Notes ellipsizes, with 44px tap width. Scroll oversized rows within cards. Plain-text Notes opens a viewport-bounded formatted popover through the shared safe renderer. No effect creation/editing controls.

5e condition names toggle heading-free, scrollable popovers. Exclude Engaged from picker/rows/actions. Edition-gated `systems/wfrp4e/condition-descriptions.mjs` supplies code-owned text/bold spans without HTML injection or replacing native rules.

Notes/condition triggers declare `popovertarget`, prevent default toggle and position immediately. Outside taps dismiss while activating the tapped control; inside taps/scroll retain content. Retap closes, another trigger switches, Escape dismisses. Use trusted CDP `tooltip-touch-*` cases; synthetic clicks cannot verify light dismissal.

### Resources, recovery and Notes

Trappings displays nonblank prepared `system.details.status.value` as read-only Social Status; native preparation owns rank and modifiers.

Wounds, Fortune, Fate and Corruption use separate shared counter cards with per-Actor/resource session padlocks, immediate one-point changes and numeric entry. Native validation and writes remain authoritative: Wounds uses `setWounds` and its native maximum; Corruption's displayed maximum is a threshold and does not cap increments.

The Wounds bed starts native recovery regardless of padlock: find localized Endurance via `itemTags.skill`, fall back to Toughness, pass `{rest:true, tb:actor.characteristics.t.bonus, skipTargets:true}`. Native setup/roll and Chat Apply Healing own healing; cancellation releases without rolling.

Combat displays prepared `system.details.move.{value,walk,run}` as read-only Move/Walk/Run. Preserve manual text and mounted results; append native localized yards only to auto-calculated Walk/Run. Main displays read-only `system.details.experience.{current,spent,total}` in Current/Spent/Total order; the native system owns Current and no XP is recalculated or edited here.

Notes edits the selected Actor's plain-text Personal/Party Ambitions, `system.details.{personal-ambitions,party-ambitions}`: `long-term`. Empty fields stay editable. Allowlist named fields, checking original value/edition; preserve siblings and Party documents. Ambition/edition changes invalidate Notes snapshots without losing drafts.

Momentum uses `editControl: "checkbox"` and validated saves. Disable during saves and restore on failure/cancellation; other booleans retain their editors.

Base and protected styles preserve native checkbox glyphs and handlers, 44px touch targets, control contrast of at least 3:1, and button-text contrast of at least 4.5:1. Check installed Foundry CSS/fonts with `node scripts/check_browser.mjs --native-assets --filter '^control-contrast-native$'`; this is fixture evidence.

### Native ammunition issue

WFRP 10.1.2 / Library 3.5.1 missing-ammo cancellation can pass undefined setup data into `awaitSubmit`, causing `data.scripts.concat` failure. Native **Consumes Ammo** controls this path; loading is separate. Do not bypass ammo or patch the library.

## Shadowdark resources and gear

PC Bio retains internal `notes` and editable Notes, followed by read-only, nonblank, visible linked Languages (alphabetical), Deity and Background. `systems/shadowdark/bio.mjs` resolves `system.languages`, `system.deity` and `system.background` UUIDs, including uncached compendiums; lifecycle notifications refresh profiles after loading. Include Bio in snapshot revisions. Group keeps Notes without PC sections.

Inventory names/arrows toggle initially closed player descriptions in Equipped/Carried/Stashed Gear, including Group. Empty or sanitized-away descriptions have no toggle; safe image-only content does. Quantity/equipment controls remain independent.

Spells Known sorts all spells, including lost ones, by Tier then name ascending. Tier headings match resource-value typography; rows omit Tier labels and reserve only cast-button space. Tiers start expanded, retaining choices across same-character refresh/tab changes until character change/reload. Lost names strike through with visible disabled casting. Names/arrows disclose descriptions; dice alone casts. Expanded descriptions show native localized Range and Duration badges above the description for Known and item spells, omitting missing fields. Variable durations include their number; Focus, Instant and Permanent omit it. Expanded descriptions expose Lost, writing owned Spell `system.lost` without rolling and preserving disclosure state.

Spells from Items lists identified carried Scrolls/unbroken Wands with resolvable native Spell links; omit empty subsections. Wands/Scrolls start expanded and retain state like Tiers; alphabetical rows show source and separate description/cast controls. Wand Lost uses native `toggleSpellLost` on the source reference after ownership/link/revision/unbroken checks, never the compendium Spell. Scrolls omit Lost.

Item casting requires `canUseMagicItems` and native `actor.system.castSpell(spell.uuid, {itemUuid: sourceItem.uuid})`; preserve dialogs/consumption/loss/breakage. Scoped `SD-Player-Spell` rejects changed source/link/spell identities/state before rolling. `item-spells.mjs` deduplicates async compendium loads; lifecycle watchers reproject the selected Actor and ignore disposed completions. Unsupported Actors/Group never load item spells.

Main retains internal `abilities` for tab state/Targets. Special Abilities shows owned native Class Ability Items with descriptions and native group/uses summaries. Call `actor.system.useAbility(item.uuid, config)` once; scoped `SD-Player-classAbility` checks identity, uses, loss and roll fields before native consumption/chat. Lost/exhausted abilities remain readable without actions.

Inventory shows total Slots used/maximum in a standalone row above Equipped Gear, followed by Carried/Stashed Gear; keep Gear/Slots/Add Gear visible when empty. Group uses the same standalone Slots row above Gear. Equipped quantities are read-only in UI/capabilities until unequipped. Owned, identified, carried Items with native `canBeEquipped` delegate to sheet `_onToggleEquipped`, retaining shield/two-handed handling. Validate expected equipment/handedness dependencies; invent no flags. HP/read-only AC cards share height. Keep each coin label/value/controls together, wrapping between denominations. Tablet resources use HP/AC/DEF then XP/Grit/Luck; Stats/Coins also use three columns.

Phone/Tablet `Player` Actors named `Group` (trimmed, case-insensitive) open Item Tracking: Inventory by default plus native Notes. Gear combines identified carried physical Items, including equipped ones; omit Equipped Gear/equip controls. Quantities remain editable without changing equipment flags. Retain Coins, Slots, Stashed Gear, descriptions and custom/catalog Add Gear. Renaming across Group invalidates quantity requests and refreshes profiles; desktop stays native.

HP/AC/DEF and XP/Grit/Luck use native values except nonnegative integer `flags.mikelandia-controls.shadowdarkResources.{def,grit}` (default zero). XP is `system.level.xp`. Preserve native/Pulp Luck, 44px edit targets, and independent `system.coins.{gp,sp,cp}` controls with no negative decrement.

HP/DEF/XP/Grit/Luck padlocks start locked after reload and persist per Actor/resource in-session. Unlocked buttons save one-point changes; values open numeric entry. HP is 0..max, standard Luck maps Boolean 0/1, others use nonnegative safe integers. AC stays calculated. Disable while saving; restore authoritative values on failure/cancel.

Shadowdark/Group numeric resource, coin and quantity editors use `numericEditorLayout: "stacked"`: centered label/input (at most 9rem/card width), equal Save/Cancel buttons and cards tall enough for the form. Hide duplicate coin/resource labels; keep gear name plus Quantity. Preserve focus/selection, numeric keyboard and validation; other profiles keep their layouts.

Custom/catalog choice supports Cancel, Escape, and Back; render only the selected editor. Catalog auto-loads, searches all words across name/source ignoring case/accents, and keeps all results scrollable. Success/Cancel removes the editor; native cancellation retains it. Dispose chooser and ignore late responses.

Custom Basic Items start at quantity 1; `system.slots.{slots_used,per_slot}` default to 1, with `free_carry=0`. Validate nonnegative/positive safe integers respectively; native weight is `ceil(quantity / per_slot) * slots_used`. Custom fields cannot override catalog acquisition.

Quantities are nonnegative safe integers without per-slot caps; revisions include weight/equipment. Saving zero in Carried/Stashed Gear opens native Remove/Cancel, default Cancel. Dismissal preserves quantity; Remove rechecks session, ownership, identity, quantity and revision. Leave untouched zero stacks. Exclude Actor-owned catalog sources. Await inherited acquisition despite 4.0.6 `_onDropItemSD` omitting its return. Preserve native prompts/effects/chat; never toggle token lights. World PCs need no user assignment.

## Isolation and audio

Phone/Tablet isolation is reversible and independent of Protect/Common Display. Approved descendants expose ancestor hosts without exposing siblings; reconcile late windows, rerenders, and forced display changes. Restore latest underlying preferences on exit.

During `mc-mobile-booting`, an important visibility layer admits only direct `.mc-mobile-bootstrap` and recovery controls, before `mc-mobile-running`, preserving Hide UI. Keep opacity completion; remounts update policy without resetting Continue/recovery/completion. Guard the entire ready callback, including shared/upgrade waits and theme setup, to show recovery on failure.

Admit exact owned editors, recognized rolls, approved children and native dialogs opened deliberately from mobile controls. Render/navigation hooks and generic modal flags grant nothing. Scoped requests own confirmations; Settings owns its session. Cover `.mc-mobile-admitted-app` and `.mc-mobile-settings-app` headers/Close despite Common Display Hide UI; preserve its saved preference and desktop. Revoke ownership on teardown; retain notifications/tooltips/menus and Dice So Nice. Ignore mutations wholly inside approved branches while reconciling ownership changes.

Dice rendering resolves explicit static/reduced/normal choices or automatic device-hint selection without reading the canvas or a recovery journal. Historical graphics changes are handled only by upgrade cleanup.

Disable mobile audio from init, before ready/gesture unlock. Block native Sound loading/playback, pending/delayed entry points and AudioContext resume; stop local Sounds, suspend existing/new contexts and pause/block attached or detached HTML media. Block YouTube Player Widget API insertion/bootstrap before iframe/music loading. Keep incoming currentVideo/playlists/currentTime callbacks safe via a dormant interface; block existing widget load/playback/volume without shared writes.

Verify actual widget/saved-track use: zero mobile YouTube API/embed/media requests, Desktop positive control. Never alter Playlists, save playback state or replay/resume on disposal. Remove guards at teardown; mode changes reload. Audible proof requires a phone.

`hidden-canvas-rendering.mjs` skips only native board main-stage screen draws when isolated/hidden. Preserve texture/other-stage rendering and other renderers, including Dice So Nice. Never stop the ticker: token animation, render flags, primary updates and perception depend on it. Keep canvas objects, targeting and moving-token distances active. Reattach on canvasReady; remove guard at teardown. Other scene processing continues.

Optional in-memory API: `setRollTimingEnabled`, `rollTimingSnapshot`, `resetRollTiming`. Separate native/dialog/chat stages from thinking time and time outside Chat; retain at most 20 observations, disposing listeners after 30 seconds or cancellation.

## Packaging

Validation workflow: [AGENTS.md](../AGENTS.md). Build with `py -3 scripts/build_release.py --version <version>`; the builder validates local ZIP contents, manifest references and runtime imports. After publication, verify anonymous HTTP downloads with `py -3 scripts/check_release.py --base-url <release-url> --version <version> --build <commit-sha>`. The canonical release contains `module.json` and `mikelandia-controls.zip`; publication runs `retire_legacy_assets.py` to remove obsolete release assets. Main pushes publish releases. The standalone login has its own build/deployment [runbook](mobile-login.md).

## Offline companion

`offline/controller.mjs` belongs to the authenticated companion runtime scope. It saves only explicitly opted-in, non-GM game/player pairs and pauses across disconnect/resync or scope disposal. The session gateway projects unopened Actors without changing character selection, and supplies Journal access digests. Fresh permission/source receipts prune changed/revoked content before enrichment. Native description, biography and Journal gateways retain their online permission/secret checks; only sanitized prepared display records and permitted images are persisted. Image collection deduplicates Character/Party portraits and image-page sources or embedded images from sanitized text pages where either the Journal or page name contains Handouts (case-insensitive). It never follows Item icons, character rich text, reference previews or linked documents. Access reconciliation retains only currently permitted portraits and qualifying handout images; changed or revoked Journal receipts remove their old images before network work.

Capture passes `readOnly: true` to the description/biography gateways to suppress inline-roll evaluation and embeds while preparing unopened content. Live readers retain their existing defaults.

`offline/cached-app.mjs` supplies cached reads and local navigation to the existing `createAppFrame`, state reducer and feature presenters. It is a data/command adapter, not another sheet renderer. Public control descriptors retain their presentation shape with inert offline revisions; capabilities, editor sources and raw documents are excluded. Mutation controls are disabled/hidden and every command/native-editor/roll fallback independently rejects. Chat navigation is disabled in both frame and provider. Shared rich-text controls accept only same-origin blob images in explicit read-only mode. Local tabs, chooser, disclosures, portraits, references and Journal navigation remain usable. Initiative/Targets are snapshots, never writable.

The offline toolbar reserves its measured height above the shared viewport, including standalone safe-area spacing and enlarged text. The pre-login catalogue keeps one card per game/account and lists all saved PCs; Open retains the shared chooser and Forget removes the whole game/account copy. System display labels use the saved edition rather than exposing internal identifiers.

IndexedDB records include schema version, server/base path, world/system/player identity, opt-in token, capture time and complete payload. Transactional token checks prevent a late save resurrecting forgotten data, including across tabs. Only unchanged permitted records/media survive refresh failures; previews are rechecked. Broadcast notices refresh the open reader, preserving valid navigation. Deleting a game removes its payload/media while preserving other games. Browser eviction and permission changes learned only on reconnect are explicit limits.

`offline/assets.mjs` prepares the existing installed module import graph and styles at their original URLs; the static PWA package does not copy module files. Stage and atomically publish complete runtime caches, retaining the previous cache on failure. The `/mobile/` worker has a static-resource allowlist and never controls `/game`, stores credentials, or caches authenticated document/API responses. Assets shared by other server prefixes remain protected during cleanup. See the [runbook](mobile-login.md#offline-player-library) for scope, limits and deployment requirements.
