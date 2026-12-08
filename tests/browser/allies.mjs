import { addShadowdarkAlly } from "/tests/helpers/shadowdark-allies.mjs";
import { createActor } from "/tests/helpers/foundry.mjs";
import { ACTOR_COMMANDS as C } from "/src/kernel/state/command-names.mjs";

export async function checkAllies({ f, store, uiCommands, root, check, tick, params }) {
  game.user.isGM = false;
  f.actor.img = "";
  globalThis.CONFIG = { ...globalThis.CONFIG, ...f.config };
  if (params.has("large")) document.documentElement.style.fontSize = "22px";
  if (params.has("unprotected")) await uiCommands.updateSetting({ namespace: "mikelandia-controls", key: "protectMcStyling", value: false });
  check("Allies tab absent without owned NPCs", !root.querySelector('[data-profile-tab="allies"]'));
  const npc = addShadowdarkAlly(f), bear = addShadowdarkAlly(f, "bear", "Bryn, Bear");
  const denied = createActor({ id: "denied", type: "NPC", name: "Hidden NPC", testUserPermission: () => false });
  Object.defineProperty(denied, "system", { get() { throw new Error("denied NPC read"); } });
  game.actors.push(denied);
  Hooks.emit("createActor", npc, {}); await tick();
  check("granting owned NPCs adds Allies tab", !!root.querySelector('[data-profile-tab="allies"]'));
  const tab = async id => { uiCommands.selectCharacterTab(id); await tick(); };
  await tab("allies");
  const cards = () => [...root.querySelectorAll(".mc-ally")];
  const card = () => root.querySelector(`[data-ally-source="${npc.uuid}"]`);
  const toggle = async element => { element.querySelector(":scope > summary").click(); await tick(); };
  check("world-owned roster alphabetized and collapsed", cards().length === 2 && cards().every(c => !c.open)
    && cards()[0].dataset.allySource === npc.uuid);
  check("collapsed headers show name and current/max HP", card().querySelector("summary").textContent.includes("Ash, Wolf")
    && card().querySelector("summary").textContent.includes("HP 5 / 9"));
  await toggle(cards()[0]); await toggle(cards()[1]);
  check("multiple allies can remain expanded", cards().every(c => c.open));
  check("AC, native movement and six stat modifiers visible", card().textContent.includes("Near (climb)")
    && card().querySelector('[data-profile-field="ac"] dd').textContent === "12"
    && card().querySelectorAll('[data-profile-section="stats"] [data-profile-action]').length === 6);
  check("native styles retain readable NPC values", getComputedStyle(card().querySelector('[data-profile-field="ac"] dd')).color === getComputedStyle(root).color);
  check("attack summary shows number, bonus and damage", card().textContent.includes("Attacks: 2") && card().textContent.includes("Damage: 1d6+1"));
  check("Features preserve formatting and strip secrets/scripts", card().querySelector('[data-profile-section="features"] strong').textContent === "scent"
    && !card().textContent.includes("GM secret") && !card().querySelector("script"));
  check("zero-bonus special is readable with no fabricated roll", card().textContent.includes("Foes make a DC 12 WIS check.")
    && !card().querySelector('[data-profile-action="npc-attack:howl"]'));
  check("lost spell remains readable with disabled casting", !!card().querySelector('[data-profile-field="lost"] s')
    && card().querySelector('[data-profile-field="lost"] button[disabled]'));
  const bite = card().querySelector('[data-profile-field="bite"] details');
  bite.querySelector("summary").click(); await tick();
  check("attack names disclose details without rolling", bite.open && f.rolls.length === 0 && bite.textContent.includes("Damage: 1d6+1"));
  const feature = card().querySelector('[data-profile-section="features"] details');
  feature.querySelector("summary").click(); await tick();
  check("Features expand to readable formatted text", feature.open && feature.querySelector("strong").getBoundingClientRect().height > 0);
  const minus = () => card().querySelector('[data-profile-counter-delta="-1"]');
  check("HP starts locked", minus().disabled);
  card().querySelector('[data-profile-counter-lock="hp"]').click();
  minus().click(); await tick();
  check("HP minus changes NPC only and retains open cards", npc.system.attributes.hp.value === 4 && f.actor.system.attributes.hp.value === 7
    && npc.system.attributes.hp.max === 9 && cards().every(c => c.open) && card().querySelector("summary").textContent.includes("4 / 9"));
  card().querySelector('[data-profile-edit="hp"]').click(); await tick();
  let input = card().querySelector('[data-profile-resource-input="hp"]');
  input.value = "3"; input.dispatchEvent(new Event("input", { bubbles: true }));
  const form = input.closest("form"), buttons = [...form.querySelectorAll("button")];
  check("HP numeric editor fits and has usable Save/Cancel", input.getBoundingClientRect().right <= innerWidth
    && buttons.every(b => b.getBoundingClientRect().height >= 44));
  form.requestSubmit(); await tick();
  check("numeric save updates native NPC HP", npc.system.attributes.hp.value === 3);
  card().querySelector('[data-profile-edit="hp"]').click(); await tick();
  card().querySelector('[data-profile-resource-input="hp"]').value = "1";
  card().querySelector('[data-profile-resource-cancel]').click(); await tick();
  check("numeric cancel leaves native HP", npc.system.attributes.hp.value === 3);
  await tab("abilities"); await tab("allies");
  check("disclosure state survives tab navigation", cards().every(c => c.open));
  for (const id of ["npc-stat:str", "npc-attack:bite", "npc-attack:pounce", "npc-spell:spell"]) {
    const before = f.rolls.length;
    card().querySelector(`[data-profile-action="${id}"]`).click(); await tick();
    check(`${id} rolls once through full kernel without selecting NPC`, f.rolls.length === before + 1
      && store.state.selectedActorSourceUuid === f.actor.uuid);
  }
  const getRequest = () => { const row = store.state.snapshot.selectedActor.allies.find(a => a.sourceUuid === npc.uuid)
    .panels[0].sections.find(s => s.id === "stats").rows[0];
    return { actorSourceUuid: npc.uuid, actionId: row.action.id, actionRevision: row.action.revision }; };
  const rejected = async operation => { try { await operation(); return false; } catch { return true; } };
  const request = getRequest();
  check("ordinary Character command cannot target an ally", await rejected(() => uiCommands.execute(C.EXECUTE_PROFILE_ACTION, request)));
  check("Allies entry point rejects unrelated commands", await rejected(() => uiCommands.executeAllyCommand(C.ADD_PROFILE_ITEM, request)));
  await tab("abilities");
  check("Allies command rejects inactive tab", await rejected(() => uiCommands.executeAllyCommand(C.EXECUTE_PROFILE_ACTION, request)));
  await tab("allies");
  const before = f.rolls.length;
  f.prompt = async () => { await tab("abilities"); return true; };
  check("leaving Allies during native prompt cancels roll", await rejected(() => uiCommands.executeAllyCommand(C.EXECUTE_PROFILE_ACTION, request))
    && f.rolls.length === before);
  f.prompt = async () => true;
  await tab("allies");
  await uiCommands.updateSetting({ namespace: "mikelandia-controls", key: "moveToChatAfterRoll", value: true });
  await uiCommands.executeAllyCommand(C.EXECUTE_PROFILE_ACTION, getRequest()); await tick();
  check("completed ally rolls honor Move to Chat without changing PC", store.state.route === "chat" && store.state.selectedActorSourceUuid === f.actor.uuid);
  uiCommands.navigate("characters"); await tick(); await tab("allies");
  f.prompt = async () => false;
  await uiCommands.executeAllyCommand(C.EXECUTE_PROFILE_ACTION, getRequest()); await tick();
  check("cancelled ally rolls keep Allies open", store.state.route === "characters" && store.state.characterTab === "allies");
  f.prompt = async () => true;
  await uiCommands.updateSetting({ namespace: "mikelandia-controls", key: "moveToChatAfterRoll", value: false });
  f.actor.testUserPermission = () => false;
  check("fresh PC ownership is required for related actor actions", await rejected(() => uiCommands.executeAllyCommand(C.EXECUTE_PROFILE_ACTION, getRequest())));
  f.actor.testUserPermission = () => true;
  npc.testUserPermission = () => false; Hooks.emit("updateActor", npc, { ownership: {} }); await tick();
  check("revoking NPC ownership removes its card", !card());
  bear.testUserPermission = () => false; Hooks.emit("updateActor", bear, { ownership: {} }); await tick();
  check("revoking last NPC hides Allies and falls back to Main", !root.querySelector('[data-profile-tab="allies"]')
    && root.querySelector('[data-profile-tab="abilities"]').getAttribute("aria-selected") === "true");
  npc.testUserPermission = () => true; bear.testUserPermission = () => true;
  Hooks.emit("updateActor", npc, { ownership: {} }); await tick(); await tab("allies");
  for (const element of cards()) if (!element.open) await toggle(element);
  root.querySelector(".mc-viewport").scrollTop = 0;
  check("Allies content fits viewport", document.documentElement.scrollWidth <= innerWidth + 1
    && [...root.querySelectorAll(".mc-ally, .mc-ally .mc-profile-section")].every(e => e.getBoundingClientRect().right <= innerWidth + 1));
  if (params.get("preview") === "collapsed") {
    for (const element of cards()) if (element.open) await toggle(element);
    check("collapsed ally list fits above navigation", cards().at(-1).getBoundingClientRect().bottom <= root.querySelector(".mc-bottom-nav").getBoundingClientRect().top);
  }
  if (params.get("preview") === "details") {
    card().querySelector('[data-profile-field="bite"] details').open = true;
    card().querySelector('[data-profile-section="features"] details').open = true;
    await tick();
    card().querySelector('[data-profile-section="attacks"]').scrollIntoView({ block: "start" });
  }
}
