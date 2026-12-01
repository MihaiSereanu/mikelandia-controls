import test from "node:test";
import assert from "node:assert/strict";
import { createShadowdarkFixture } from "./helpers/shadowdark.mjs";
import { createWarhammerActor, createWarhammerGame, addWarhammerConditions } from "./helpers/warhammer.mjs";
import { createActor, createHooks, collection, installGlobals } from "./helpers/foundry.mjs";
import { createFoundrySessionGateway } from "../src/foundry/session/session-gateway.mjs";
import { createFoundryCommandGateway, ACTOR_COMMANDS as C } from "../src/foundry/commands/command-gateway.mjs";
import { createTaskScope } from "../src/kernel/lifecycle/task-scope.mjs";
import { healthStatus } from "../src/systems/combat-health.mjs";
import { readParty } from "../src/systems/party.mjs";
import { resolveSystemIntegration } from "../src/systems/registry.mjs";

function supply(actor, id, name, quantity = 3, overrides = {}) {
  return { id, uuid: `${actor.uuid}.Item.${id}`, parent: actor, type: "Basic", name,
    system: { isPhysical: true, isIdentified: true, stashed: false, quantity, ...overrides } };
}
function setup(t) {
  const f = createShadowdarkFixture();
  installGlobals(t, { game: f.game, Hooks: f.hooks });
  f.actor.system.slots = 10;
  f.actor.system.getSlotUsage = () => ({ total: 4 });
  f.actor.items.push(supply(f.actor, "rations", "Rations"), supply(f.actor, "water", "Waterskin", 1));
  f.gateway = createFoundryCommandGateway();
  f.session = createFoundrySessionGateway({ capabilitiesForActor: f.gateway.capabilitiesForActor });
  f.request = value => {
    const edit = f.session.read().party.members[0].supplies.find(item => item.id === "rations").edit;
    return { actorSourceUuid: f.actor.uuid, resourceId: edit.id, resourceRevision: edit.revision, expectedValue: edit.value, value };
  };
  return f;
}

test("Party lists Observer PCs alphabetically without changing owned Character selection or leaking denied data", t => {
  const f = setup(t);
  const observer = createActor({ id: "observer", uuid: "Actor.observer", type: "Player", name: "Alma",
    testUserPermission: (_user, level) => level === "OBSERVER", items: [] });
  observer.items.push(supply(observer, "rations", "Rations", 2));
  observer.items[0].isOwner = false;
  const denied = createActor({ id: "denied", type: "Player", testUserPermission: () => false });
  Object.defineProperty(denied, "system", { get() { throw new Error("Denied actor data read"); } });
  f.game.actors.push(observer, denied, createActor({ id: "npc", type: "NPC" }),
    createActor({ id: "group", type: "Player", name: "Group" }));
  const snapshot = f.session.read();
  assert.deepEqual(snapshot.party.members.map(member => member.name), ["Alma", "Mara"]);
  assert.equal(snapshot.selectedActor.id, f.actor.id);
  assert.equal(snapshot.actors.some(actor => actor.id === "observer"), false);
  assert.equal(snapshot.party.members[0].supplies[0].quantity, 2);
  assert.equal(snapshot.party.members[0].supplies[0].edit, null);
  assert.deepEqual(snapshot.party.members[1].slots, { used: 4, max: 10 });
});

for (const system of ["shadowdark", "wfrp4e"]) test(`${system} Party title uses only visible PCs' shared immediate folder`, t => {
  const integration = resolveSystemIntegration(system), f = system === "shadowdark" ? createShadowdarkFixture() : { actor: createWarhammerActor() };
  const game = system === "shadowdark" ? f.game : createWarhammerGame([f.actor], { use5e: true });
  installGlobals(t, { game });
  const folder = { id: "pcs", name: "The Lantern Company", folder: { id: "root", name: "Campaign" } };
  f.actor.folder = folder;
  const other = system === "shadowdark" ? createActor({ id: "other", type: "Player" }) : createWarhammerActor({ id: "other" });
  other.folder = folder;
  const denied = createActor({ id: "denied", type: system === "shadowdark" ? "Player" : "character", testUserPermission: () => false });
  Object.defineProperty(denied, "folder", { get() { throw new Error("Denied folder read"); } });
  const read = () => readParty(integration, [f.actor, other, denied], { ...game.user, isGM: false });
  assert.equal(read().title, folder.name);
  other.folder = { id: "different", name: folder.name };
  assert.equal(read().title, null);
  other.folder = null; assert.equal(read().title, null);
  other.folder = folder; folder.name = "Renamed company"; assert.equal(read().title, "Renamed company");
  folder.name = "  "; assert.equal(read().title, null);
  assert.equal(readParty(integration, [], game.user).title, null);
});

test("Actor folder rename, move and deletion refresh the Party title", async t => {
  const f = setup(t), folder = { id: "pcs", type: "Actor", name: "PCs" };
  f.actor.folder = folder;
  const scope = createTaskScope("party-folder"), published = [];
  t.after(() => scope.dispose());
  f.session.watch(scope, snapshot => published.push(snapshot), error => { throw error; });
  folder.name = "The Lantern Company";
  f.hooks.emit("updateFolder", folder, { name: folder.name }); await Promise.resolve();
  assert.equal(published.at(-1).party.title, folder.name);
  f.actor.folder = { id: "other", type: "Actor", name: "New company" };
  f.hooks.emit("updateActor", f.actor, { folder: "other" }); await Promise.resolve();
  assert.equal(published.at(-1).party.title, "New company");
  f.actor.folder = null;
  f.hooks.emit("deleteFolder", folder, {}); await Promise.resolve();
  assert.equal(published.at(-1).party.title, null);
});

test("Party health qualifiers cover exact thresholds, zero and invalid health", t => {
  const f = setup(t);
  for (const [value, status] of [[100, "Healthy"], [51, "Healthy"], [50, "Bloodied"], [11, "Bloodied"], [10, "Critical"], [0, "Critical"]]) {
    assert.equal(healthStatus({ value, max: 100 }), status);
  }
  f.actor.system.attributes.hp.max = 0;
  assert.equal(f.session.read().party.members[0].health, null);
  assert.equal(readParty(resolveSystemIntegration("dnd5e"), f.game.actors, f.game.user), null);
});

test("Supplies include each identified carried stack and reject unrelated, hidden or stashed items", t => {
  const f = setup(t);
  f.actor.items.push(supply(f.actor, "extra", "Ration", 2), supply(f.actor, "stashed", "Waterskin", 5, { stashed: true }),
    supply(f.actor, "secret-water", "Waterskin", 7, { isIdentified: false }), supply(f.actor, "renamed", "Magic waterskin", 1));
  const hidden = supply(f.actor, "hidden", "Rations", 8); hidden.visible = false; f.actor.items.push(hidden);
  const items = f.session.read().party.members[0].supplies;
  assert.deepEqual(items.map(item => [item.name, item.quantity]), [["Rations", 3], ["Ration", 2]]);
});

test("Party quantity writes use native inventory validation for Owner PCs and reject observer, stale and unrelated requests", async t => {
  const f = setup(t);
  const request = f.request(4);
  await f.gateway.execute(C.EDIT_PARTY_SUPPLY, request);
  assert.equal(f.actor.items.get("rations").system.quantity, 4);
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, request), { code: "STALE_STATE" });
  const fresh = f.request(5);
  f.actor.testUserPermission = (_user, level) => level === "OBSERVER";
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, fresh), { code: "FORBIDDEN" });
  f.actor.testUserPermission = () => true;
  for (const mutate of [() => { f.actor.items.get("rations").name = "Waterskin"; }, () => { f.actor.name = "Group"; }]) {
    mutate();
    await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, fresh), { code: "CAPABILITY_UNAVAILABLE" });
  }
});

test("Party retains zero Rations without confirmation and can restock the same Item", async t => {
  const f = setup(t), item = f.actor.items.get("rations");
  installGlobals(t, { foundry: { applications: { api: { DialogV2: { confirm: async () => {
    assert.fail("Party zero quantities must not prompt for removal");
  } } } } } });
  await f.gateway.execute(C.EDIT_PARTY_SUPPLY, f.request(0));
  assert.equal(f.actor.items.get("rations"), item);
  assert.equal(item.system.quantity, 0);
  assert.equal(f.session.read().party.members[0].supplies[0].edit.value, 0);
  await f.gateway.execute(C.EDIT_PARTY_SUPPLY, f.request(5));
  assert.equal(f.actor.items.get("rations"), item);
  assert.equal(item.system.quantity, 5);
});

test("Party zero writes recheck view lifetime and reject stale or revoked requests", async t => {
  const f = setup(t), request = f.request(0);
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, request, { isCurrent: () => false }), { code: "STALE_SESSION" });
  f.actor.items.get("rations").system.quantity = 2;
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, request), { code: "STALE_STATE" });
  const fresh = f.request(0);
  f.actor.testUserPermission = (_user, level) => level === "OBSERVER";
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, fresh), { code: "FORBIDDEN" });
  assert.equal(f.actor.items.get("rations").system.quantity, 2);
});

function missingRequest(f, value) {
  const edit = f.session.read().party.members[0].supplies[0].edit;
  return { actorSourceUuid: f.actor.uuid, resourceId: edit.id, resourceRevision: edit.revision, expectedValue: 0, value };
}
function removeRations(f) {
  f.actor.items.splice(f.actor.items.findIndex(item => item.id === "rations"), 1);
}

test("Missing Party Rations expose zero controls, create native 1/3 and retain zero", async t => {
  const f = setup(t); removeRations(f);
  const row = f.session.read().party.members[0].supplies[0];
  assert.equal(row.quantity, 0); assert.equal(row.edit.min, 0);
  const count = f.actor.items.length;
  await f.gateway.execute(C.EDIT_PARTY_SUPPLY, missingRequest(f, 0));
  assert.equal(f.actor.items.length, count);
  const request = missingRequest(f, 1);
  await f.gateway.execute(C.EDIT_PARTY_SUPPLY, request);
  const created = f.actor.items.at(-1);
  assert.equal(created.name, "Rations"); assert.equal(created.type, "Basic");
  assert.equal(created.system.quantity, 1);
  assert.deepEqual(created.system.slots, { slots_used: 1, per_slot: 3, free_carry: 0 });
  const edit = f.session.read().party.members[0].supplies[0].edit;
  assert.equal(edit.id, `quantity:${created.id}`);
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, request), { code: "CAPABILITY_UNAVAILABLE" });
  await f.gateway.execute(C.EDIT_PARTY_SUPPLY, { ...request, resourceId: edit.id, resourceRevision: edit.revision, expectedValue: 1, value: 0 });
  assert.equal(created.system.quantity, 0); assert.equal(f.actor.items.length, count + 1);
});

test("Missing Party Rations validate input, revision, current access and absence", async t => {
  const f = setup(t); removeRations(f);
  const request = missingRequest(f, 4);
  for (const value of [-1, 0.5, NaN, Infinity, "1"]) {
    await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, { ...request, value }), { code: "INVALID_INPUT" });
  }
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, { ...request, extra: true }), { code: "INVALID_INPUT" });
  for (const change of [{ resourceRevision: "stale" }, { expectedValue: 1 }]) {
    await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, { ...request, ...change }), { code: "STALE_STATE" });
  }
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, request, { isCurrent: () => false }), { code: "STALE_SESSION" });
  f.actor.testUserPermission = (_user, level) => level === "OBSERVER";
  assert.equal(f.session.read().party.members[0].supplies[0].edit, null);
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, request), { code: "FORBIDDEN" });
  f.actor.testUserPermission = () => true;
  f.actor.items.push(supply(f.actor, "external", "Ration", 2));
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, request), { code: "CAPABILITY_UNAVAILABLE" });
  assert.equal(f.actor.items.get("external").system.quantity, 2);
});

test("Missing Party Rations support GM creation, positive entry and reject duplicate in-flight creation", async t => {
  const f = setup(t); removeRations(f);
  f.game.user.isGM = true; f.actor.testUserPermission = user => user.isGM;
  const request = missingRequest(f, 7), create = f.actor.createEmbeddedDocuments;
  let release;
  f.actor.createEmbeddedDocuments = async (...args) => {
    await new Promise(resolve => { release = resolve; });
    return create(...args);
  };
  const pending = f.gateway.execute(C.EDIT_PARTY_SUPPLY, request);
  await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, request), { code: "COMMAND_BUSY" });
  release(); await pending;
  assert.equal(f.actor.items.filter(item => item.name === "Rations").length, 1);
  assert.equal(f.actor.items.at(-1).system.quantity, 7);
});

test("Native GM ownership grants Party supply controls while invalid quantities remain rejected", async t => {
  const f = setup(t);
  f.game.user.isGM = true;
  f.actor.testUserPermission = user => user.isGM;
  assert.ok(f.session.read().party.members[0].supplies[0].edit);
  for (const value of [-1, 1.5, NaN, Infinity, "4"]) {
    await assert.rejects(f.gateway.execute(C.EDIT_PARTY_SUPPLY, f.request(value)), { code: "INVALID_INPUT" });
  }
  await f.gateway.execute(C.EDIT_PARTY_SUPPLY, f.request(8));
  assert.equal(f.actor.items.get("rations").system.quantity, 8);
});

test("Unselected observer HP, supplies and permission hooks publish Party changes", async t => {
  const f = setup(t), other = createActor({ id: "other", uuid: "Actor.other", type: "Player", name: "Zara",
    testUserPermission: (_user, level) => level === "OBSERVER" });
  other.items = collection([supply(other, "rations", "Rations", 2)]);
  f.game.actors.push(other);
  const scope = createTaskScope("party-test"), published = [];
  t.after(() => scope.dispose());
  f.session.watch(scope, snapshot => published.push(snapshot), error => { throw error; });
  other.system.attributes.hp.value = 1;
  f.hooks.emit("updateActor", other, { "system.attributes.hp.value": 1 });
  await Promise.resolve();
  assert.equal(published.at(-1).party.members[1].health.status, "Critical");
  other.items[0].system.quantity = 4;
  f.hooks.emit("updateItem", other.items[0], { "system.quantity": 4 });
  await Promise.resolve();
  assert.equal(published.at(-1).party.members[1].supplies[0].quantity, 4);
  other.testUserPermission = () => false;
  f.hooks.emit("updateActor", other, { ownership: {} });
  await Promise.resolve();
  assert.deepEqual(published.at(-1).party.members.map(member => member.id), [f.actor.id]);
});

for (const use5e of [true]) test(`WFRP 5e Observer Party includes conditions, Injuries and Critical Wounds`, async t => {
  const actor = createWarhammerActor(), game = createWarhammerGame([actor], { use5e });
  const hooks = createHooks();
  installGlobals(t, { game, Hooks: hooks });
  actor.testUserPermission = (_user, level) => level === "OBSERVER";
  addWarhammerConditions(actor, game);
  await actor.addCondition("bleeding", 3); await actor.addCondition("prone", 1); await actor.addCondition("dead", 1);
  for (const [id, type] of [["Torn muscle", "injury"], ["Broken arm", "critical"]]) actor.items.push({ id, name: id, type, parent: actor, isOwner: false });
  const party = createFoundrySessionGateway().read().party;
  assert.equal(party.supplies, false);
  assert.deepEqual(party.members[0].injuries.map(item => item.name), ["Torn muscle", "Broken arm"]);
  assert.deepEqual(party.members[0].conditions.map(condition => [condition.label, condition.value]), [["Bleeding", 3], ["Prone", 1], ["Dead", 1]]);
  assert.equal(party.members[0].health.label, "Wounds");
  const bleedingReference = party.members[0].conditions.find(condition => condition.id === "bleeding");

    assert.ok(bleedingReference.description.some(line => line.includes("Challenging")));

  const session = createFoundrySessionGateway(), scope = createTaskScope("wfrp-party"), snapshots = [];
  t.after(() => scope.dispose());
  session.watch(scope, snapshot => snapshots.push(snapshot), error => { throw error; });
  const bleeding = actor.hasCondition("bleeding");
  bleeding.conditionValue = 4;
  hooks.emit("updateActiveEffect", bleeding, { "system.condition.value": 4 });
  await Promise.resolve();
  assert.equal(snapshots.at(-1).party.members[0].conditions.find(condition => condition.id === "bleeding").value, 4);
  actor.items.at(-1).name = "Healing arm";
  hooks.emit("updateItem", actor.items.at(-1), { name: "Healing arm" });
  await Promise.resolve();
  assert.equal(snapshots.at(-1).party.members[0].injuries.at(-1).name, "Healing arm");
});
