import test from "node:test";
import assert from "node:assert/strict";
import { controlsGuideSections } from "../src/features/help/controls-guide-model.mjs";
import { createFoundryPreferencesGateway, registerPreferences } from "../src/foundry/settings/preferences.mjs";
import { createFoundryActionSessionGateway } from "../src/foundry/commands/action-session-gateway.mjs";
import { sessionInvalidationForHook } from "../src/foundry/session/session-gateway.mjs";
import { resolveSystemIntegration } from "../src/systems/registry.mjs";
import { createActor, createGame, installGlobals } from "./helpers/foundry.mjs";

function setup(t, system = "wfrp4e", initial = {}) {
  const game = createGame([], system), writes = [], stored = new Map(Object.entries(initial)), registered = new Map();
  game.i18n = { lang: "en", localize: key => key };
  game.settings = {
    settings: registered,
    get(namespace, key) { return stored.has(`${namespace}.${key}`) ? stored.get(`${namespace}.${key}`) : registered.get(`${namespace}.${key}`)?.default; },
    async set(namespace, key, value) { writes.push([namespace, key, value]); stored.set(`${namespace}.${key}`, value); return value; },
    register(namespace, key, definition) { registered.set(`${namespace}.${key}`, { ...definition, namespace, key }); }
  };
  installGlobals(t, { game });
  registerPreferences({ isMobilePresentation: () => true });
  const gateway = createFoundryPreferencesGateway({ getGame: () => game, getNavigator: () => ({}) });
  return { game, gateway, writes, stored, registered };
}
test("legacy audio opt-out no longer exposes a mobile or native preference", t => {
  const f = setup(t, "shadowdark", { "mikelandia-controls.muteMobileAudio": false });
  assert.equal(f.registered.has("mikelandia-controls.muteMobileAudio"), false);
  assert.equal(f.gateway.snapshot().fields.some(field => field.key === "muteMobileAudio"), false);
  assert.deepEqual(f.writes, []);
});

for (const system of ["shadowdark", "wfrp4e", "dnd5e"]) {
  test(`${system} Move to Chat preference defaults off, saves a Boolean and restores off`, async t => {
    const f = setup(t, system);
    const key = "moveToChatAfterRoll", namespace = "mikelandia-controls";
    const definition = f.registered.get(`${namespace}.${key}`);
    assert.equal(definition.scope, "client");
    assert.equal(definition.default, false);
    assert.equal(f.gateway.moveToChatAfterRoll(), false);
    assert.equal(f.gateway.snapshot().fields.find(field => field.key === key).defaultValue, false);
    await assert.rejects(f.gateway.set({ key, value: "true" }));
    await f.gateway.set({ key, value: true });
    assert.equal(f.gateway.moveToChatAfterRoll(), true);
    await f.gateway.restoreDefaults();
    assert.equal(f.gateway.moveToChatAfterRoll(), false);
  });
}
test("native desktop exposes only the interface selector", t => {
  const f = setup(t, "dnd5e");
  const menus = [];
  f.game.settings.registerMenu = (...args) => menus.push(args);
  registerPreferences({ isMobilePresentation: () => false, openControlsGuide: () => {} });
  assert.deepEqual([...f.registered.values()].filter(field => field.config).map(field => field.key), ["mode"]);
  assert.deepEqual(menus, []);
});
test("desktop Tablet mode exposes the same companion settings and help as mobile", t => {
  const f = setup(t, "dnd5e");
  const menus = [];
  f.game.settings.registerMenu = (...args) => menus.push(args);
  registerPreferences({ isMobilePresentation: () => true, openControlsGuide: () => {} });
  assert.equal(f.registered.get("mikelandia-controls.mode").config, true);
  assert.equal(f.registered.get("mikelandia-controls.theme").config, true);
  assert.equal(menus.length, 1);
});

test("mobile native opt-out keeps only the native Foundry mode selector", t => {
  const f = setup(t, "dnd5e");
  const menus = [];
  f.game.settings.registerMenu = (...args) => menus.push(args);
  registerPreferences({ isMobilePresentation: () => false, openControlsGuide: () => {} });
  assert.deepEqual([...f.registered.values()].filter(field => field.config).map(field => field.key), ["mode"]);
  assert.ok(Object.hasOwn(f.registered.get("mikelandia-controls.mode").choices, "native"));
  assert.deepEqual(menus, []);
});
test("legacy native-interface aliases become a selected native choice in Foundry settings", t => {
  for (const legacy of ["desktop", "off"]) {
    const f = setup(t, "shadowdark", { "mikelandia-controls.mode": legacy });
    assert.equal(f.stored.get("mikelandia-controls.mode"), "native");
    assert.equal(f.gateway.snapshot().mode, "native");
  }
});
for (const system of ["wfrp4e", "shadowdark", "custom"]) {
  test(`${system} exposes effective shared preferences without changing saved D&D choices`, t => {
    const initial = { "mikelandia-controls.colorScheme": "class", "mikelandia-controls.headerArtwork": "obsolete", "mikelandia-controls.quickbarSource": "character",
      "mikelandia-controls.showActionSummaries": true, "mikelandia-controls.compactActionSummaries": true, "mikelandia-controls.characterFavouritesSource": "tidy" };
    const f = setup(t, system, initial);
    const snapshot = f.gateway.snapshot();
    assert.equal(snapshot.colorScheme, "neutral"); assert.equal(snapshot.headerArtwork, "off");
    assert.equal(snapshot.showActionSummaries, false); assert.equal(snapshot.compactActionSummaries, false);
    assert.equal(snapshot.characterFavouritesSource, "off"); assert.deepEqual(snapshot.characterCollections, {});
    const color = snapshot.fields.find(field => field.key === "colorScheme");
    assert.equal(color.value, "neutral"); assert.equal(color.choices.some(choice => choice.value === "class"), false);
    for (const key of ["headerArtwork", "headerArtworkOpacity", "showActionSummaries", "compactActionSummaries", "characterFavouritesSource"]) {
      assert.equal(snapshot.fields.some(field => field.key === key), false);
      assert.equal(f.registered.get(`mikelandia-controls.${key}`).config, false);
    }
    assert.equal(f.registered.get("mikelandia-controls.colorScheme").config, false, "native class picker stays hidden; shared mobile colors remain available");
    assert.deepEqual(f.writes, []); for (const [key, value] of Object.entries(initial)) assert.equal(f.stored.get(key), value);
  });
  test(`${system} direct preference writes cannot enable D&D-only features`, async t => {
    const f = setup(t, system);
    for (const [key, value] of [["headerArtwork", "race"], ["showActionSummaries", true], ["characterFavouritesSource", "core"], ["colorScheme", "class"]]) {
      await assert.rejects(f.gateway.set({ key, value }), /unavailable for the current game/);
    }
    await assert.rejects(f.gateway.setCharacterCollectionPreference({ key: "spellFilter", value: "prepared" }), /unavailable for the current game/);
    assert.deepEqual(f.writes, []);
    await f.gateway.set({ key: "colorScheme", value: "red" });
    assert.equal(f.gateway.frame().colorScheme, "red");
  });
  test(`${system} Restore Defaults preserves unsupported game preferences`, async t => {
    const initial = { "mikelandia-controls.colorScheme": "class", "mikelandia-controls.headerArtwork": "race", "mikelandia-controls.quickbarSource": "character",
      "mikelandia-controls.characterSpellFilter": "prepared", "mikelandia-controls.characterFavouritesSource": "tidy", "mikelandia-controls.showActionSummaries": true };
    const f = setup(t, system, initial);
    await f.gateway.restoreDefaults();
    for (const [key, value] of Object.entries(initial)) assert.equal(f.stored.get(key), value);
    assert.equal(f.writes.some(([_namespace, key]) => ["characterFavouritesSource", "characterSpellFilter", "headerArtwork", "quickbarSource", "showActionSummaries"].includes(key)), false);
  });
}
test("D&D keeps its native appearance and summary settings", async t => {
  const f = setup(t, "dnd5e");
  const snapshot = f.gateway.snapshot();
  assert.equal(snapshot.colorScheme, "class"); assert.equal(snapshot.headerArtwork, "automatic");
  assert.equal(snapshot.showActionSummaries, true);
  for (const key of ["headerArtwork", "headerArtworkOpacity", "showActionSummaries", "compactActionSummaries"]) {
    assert.equal(snapshot.fields.some(field => field.key === key), true); assert.equal(f.registered.get(`mikelandia-controls.${key}`).config, true);
  }
  await f.gateway.set({ key: "headerArtwork", value: "race" });
  assert.equal(f.gateway.character().headerArtwork, "race"); assert.equal(f.gateway.controls().characterPresentation, "legacy");
});
for (const systemId of ["wfrp4e", "shadowdark", "custom"]) {
  test(`${systemId} guide describes actual controls and omits D&D gestures`, () => {
    const sections = controlsGuideSections({ systemId, characterPresentation: systemId === "custom" ? "native" : "profile", presentation: "tablet" });
    const keys = sections.flatMap(section => section.entries);
    for (const key of ["Chooser", "Rows", "NativeHold", "Hold", "Availability", "DndOverview"]) assert.equal(keys.includes(key), false);
    for (const key of ["Portrait", "NativeChooser", "NativeSheet", "Tablet"]) assert.equal(keys.includes(key), true);
    assert.equal(keys.includes("Counters"), systemId !== "custom");
    assert.equal(keys.includes("WarhammerEffects"), systemId === "wfrp4e");
    assert.equal(keys.includes("ShadowdarkInventory"), systemId === "shadowdark");
  });
}
test("D&D guide retains its existing character gestures", () => {
  const keys = controlsGuideSections({ systemId: "dnd5e", actorType: "group" }).flatMap(section => section.entries);
  for (const key of ["Portrait", "Chooser", "Rows", "Members"]) assert.equal(keys.includes(key), true);
  assert.equal(keys.includes("GroupSupplies"), true);
  assert.equal(keys.includes("DndSpells"), false);
  const vehicleKeys = controlsGuideSections({ actorType: "vehicle" }).flatMap(section => section.entries);
  assert.equal(vehicleKeys.includes("VehicleCargo"), true);
  assert.equal(vehicleKeys.includes("Members"), false);
});
test("profile guide follows available tabs, Notes and Warhammer edition", () => {
  for (const profileTabs of [["abilities"], ["abilities", "allies"]]) {
    const sections = controlsGuideSections({ systemId: "shadowdark", characterPresentation: "profile", profileTabs });
    assert.equal(sections.flatMap(section => section.entries).includes("ShadowdarkAllies"), profileTabs.includes("allies"));
  }
  for (const edition of ["5e"]) {
    const sections = controlsGuideSections({ systemId: "wfrp4e", characterPresentation: "profile", edition,
      profileTabs: ["main", "combat", "effects"], notesAvailable: false });
    const keys = sections.flatMap(section => section.entries);
    assert.equal(keys.includes(`WarhammerCombat${edition}`), true);
    assert.equal(keys.includes("WarhammerMagic"), false);
    assert.equal(keys.includes("WarhammerNotes"), false);
    assert.equal(keys.includes("ConditionReferences"), edition === "5e");
    assert.deepEqual(sections[0].entries, ["CharacterTab", "ChatTab", "JournalsTab", "InitiativeTab", "SettingsTab"]);
  }
});
test("integration contributions own item-specific directory refreshes", () => {
  const item = { type: "class", parent: createActor() };
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    assert.equal(sessionInvalidationForHook(hook, item, {}, resolveSystemIntegration("dnd5e")).directoryActorId, "hero");
    for (const system of ["wfrp4e", "shadowdark", "custom"]) assert.equal(sessionInvalidationForHook(hook, item, {}, resolveSystemIntegration(system)).directoryActorId, undefined);
  }
});
for (const system of ["wfrp4e", "shadowdark", "custom"]) {
  test(`${system} cannot enter D&D message-summary parsing through direct mount`, async () => {
    const game = createGame([], system);
    Object.defineProperty(game, "messages", { get() { throw new Error("must not parse messages"); } });
    const result = await createFoundryActionSessionGateway({ getGame: () => game, getDocument: () => { throw new Error("must not mount a D&D summary"); } }).mount({}, { rootMessageId: "message" }, {});
    assert.equal(result.ok, false);
  });
}
