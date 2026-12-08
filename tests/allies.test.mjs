import test from "node:test";
import assert from "node:assert/strict";
import { createShadowdarkFixture } from "./helpers/shadowdark.mjs";
import { addShadowdarkAlly } from "./helpers/shadowdark-allies.mjs";
import { createActor, installGlobals } from "./helpers/foundry.mjs";
import { createFoundryCommandGateway, ACTOR_COMMANDS as C } from "../src/foundry/commands/command-gateway.mjs";
import { createFoundrySessionGateway } from "../src/foundry/session/session-gateway.mjs";
import { createTaskScope } from "../src/kernel/lifecycle/task-scope.mjs";
import { actorDocument } from "../src/offline/content.mjs";

function setup(t) {
  const f = createShadowdarkFixture();
  installGlobals(t, { game: f.game, Hooks: f.hooks, CONFIG: f.config });
  f.npc = addShadowdarkAlly(f);
  f.gateway = createFoundryCommandGateway();
  f.session = createFoundrySessionGateway({ capabilitiesForActor: f.gateway.capabilitiesForActor });
  f.action = id => { const a = f.gateway.capabilitiesForActor(f.npc).profileActions.find(a => a.id === id);
    return { actorSourceUuid: f.npc.uuid, actionId: a.id, actionRevision: a.revision }; };
  f.edit = value => { const e = f.gateway.capabilitiesForActor(f.npc).profileEdits[0];
    return { actorSourceUuid: f.npc.uuid, resourceId: e.id, resourceRevision: e.revision, expectedValue: e.value, value }; };
  return f;
}

test("Allies reads owned world NPCs only, sorts names and keeps PC/native NPC selection", t => {
  const f = setup(t), denied = createActor({ id: "denied", type: "NPC", testUserPermission: () => false });
  Object.defineProperty(denied, "system", { get() { throw new Error("denied data read"); } });
  f.game.actors.push(denied);
  const token = addShadowdarkAlly(f, "token"); token.isToken = true;
  addShadowdarkAlly(f, "bear", "A Bear");
  const snapshot = f.session.read();
  assert.deepEqual(snapshot.selectedActor.allies.map(n => n.id), ["bear", "wolf"]);
  assert.equal(snapshot.selectedActor.id, f.actor.id);
  assert.equal(f.session.canControlAlly(f.actor.uuid, token.uuid), false);
  assert.equal(f.session.canControlAlly(f.actor.uuid, f.npc.uuid), true);
  assert.equal(f.session.selectCharacterSource(f.npc.uuid).selectedActor.presentation, "native");
  f.session.selectCharacterSource(f.actor.uuid); f.actor.name = "Group";
  assert.equal(f.session.read().selectedActor.allies, undefined);
});

test("NPC panels show modifiers, native movement, attacks, Features and lost spells without actions", t => {
  const f = setup(t), ally = f.session.read().selectedActor.allies[0], sections = ally.panels[0].sections;
  assert.equal(sections.find(s => s.id === "movement").rows[0].value, "Near (climb)");
  assert.equal(sections.find(s => s.id === "stats").rows[0].value, 2);
  assert.equal(sections.find(s => s.id === "attacks").rows[0].action.id, "npc-attack:bite");
  assert.equal(sections.find(s => s.id === "special-attacks").rows.find(r => r.id === "howl").action, undefined);
  assert.equal(sections.find(s => s.id === "special-attacks").rows.find(r => r.id === "pounce").action.id, "npc-attack:pounce");
  assert.ok(sections.find(s => s.id === "special-attacks").rows.find(r => r.id === "pounce").details.includes("Close"));
  assert.ok(sections.find(s => s.id === "features").rows[0].description.includes("scent"));
  assert.equal(sections.find(s => s.id === "spells").rows.find(r => r.id === "lost").action, undefined);
  assert.deepEqual(f.session.readOfflineActor(f.actor.uuid).allies, ally ? [ally] : []);
});

test("NPC HP writes current only, rejects invalid, stale and forbidden updates", async t => {
  const f = setup(t), stale = f.edit(2);
  for (const value of [-1, 10, 1.5, "2"]) await assert.rejects(f.gateway.execute(C.EDIT_PROFILE_RESOURCE, f.edit(value)), { code: "INVALID_INPUT" });
  await assert.rejects(f.gateway.execute(C.EDIT_PROFILE_RESOURCE, { ...f.edit(2), path: "system.attributes.hp.max" }), { code: "INVALID_INPUT" });
  await f.gateway.execute(C.EDIT_PROFILE_RESOURCE, f.edit(0));
  assert.deepEqual(f.writes, [[f.npc.uuid, { "system.attributes.hp.value": 0 }]]);
  assert.equal(f.npc.system.attributes.hp.max, 9);
  await assert.rejects(f.gateway.execute(C.EDIT_PROFILE_RESOURCE, stale), { code: "STALE_STATE" });
  const request = f.edit(1); f.npc.testUserPermission = () => false;
  await assert.rejects(f.gateway.execute(C.EDIT_PROFILE_RESOURCE, request), { code: "FORBIDDEN" });
});

test("offline Allies use prepared display records and change access receipts on revocation", async t => {
  const f = setup(t), live = f.session.readOfflineActor(f.actor.uuid);
  const saved = await actorDocument(live, { html: text => text, enrich: async () => "sanitized description" });
  const row = saved.view.allies[0].panels[0].sections.find(s => s.id === "stats").rows[0];
  assert.equal(row.action.revision, "offline");
  assert.equal(saved.view.allies[0].panels[0].sections.find(s => s.id === "features").rows[0].description, "sanitized description");
  const stamp = JSON.stringify(live);
  f.npc.testUserPermission = () => false;
  const next = f.session.readOfflineActor(f.actor.uuid);
  assert.deepEqual(next.allies, []);
  assert.notEqual(JSON.stringify(next), stamp);
  assert.equal(f.session.read().selectedActorSourceUuid, f.actor.uuid);
});

test("NPC native stat, ID-based attacks and UUID-based spells roll once and clean up hooks", async t => {
  const f = setup(t);
  for (const id of ["npc-stat:str", "npc-attack:bite", "npc-attack:pounce", "npc-spell:spell"]) {
    const result = await f.gateway.execute(C.EXECUTE_PROFILE_ACTION, f.action(id));
    assert.equal(result.rolled, true); assert.equal(result.cancelled, false);
  }
  assert.deepEqual(f.calls.map(c => c.target), ["str", "bite", "pounce", `${f.npc.uuid}.Item.spell`]);
  assert.equal(f.rolls.length, 4);
  for (const hook of ["SD-Stat-Check", "SD-NPC-Attack", "SD-NPC-Spell-Cast", "createChatMessage"]) assert.equal(f.hooks.count(hook), 0);
  f.success = false;
  await f.gateway.execute(C.EXECUTE_PROFILE_ACTION, f.action("npc-spell:spell"));
  assert.equal(f.npc.items.get("spell").system.lost, true);
  assert.equal(f.gateway.capabilitiesForActor(f.npc).profileActions.some(a => a.id === "npc-spell:spell"), false);
});

test("NPC prompt cancellation, changed Items, permission loss and view lifetime prevent rolls", async t => {
  const f = setup(t);
  f.prompt = async () => false;
  assert.equal((await f.gateway.execute(C.EXECUTE_PROFILE_ACTION, f.action("npc-stat:str"))).cancelled, true);
  for (const change of [() => { f.npc.items.get("bite").system.bonuses.attackBonus++; }, () => { f.npc.testUserPermission = () => false; }]) {
    f.npc.testUserPermission = () => true;
    const request = f.action("npc-attack:bite");
    f.prompt = async () => { change(); return true; };
    await assert.rejects(f.gateway.execute(C.EXECUTE_PROFILE_ACTION, request));
  }
  f.npc.testUserPermission = () => true;
  let current = true; f.prompt = async () => { current = false; return true; };
  await assert.rejects(f.gateway.execute(C.EXECUTE_PROFILE_ACTION, f.action("npc-stat:str"), { isCurrent: () => current }), { code: "STALE_SESSION" });
  assert.equal(f.rolls.length, 0);
  assert.equal(f.hooks.count("SD-NPC-Attack"), 0);
});

test("Allies roster refreshes for creation, HP, Items, permission grant/revocation and deletion", async t => {
  const f = setup(t), scope = createTaskScope("allies-refresh"); t.after(() => scope.dispose());
  let snapshot; f.session.watch(scope, s => { snapshot = s; }, error => { throw error; });
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const bear = addShadowdarkAlly(f, "bear", "Bear"); f.hooks.emit("createActor", bear, {}); await tick();
  assert.equal(snapshot.selectedActor.allies.length, 2);
  await f.npc.update({ "system.attributes.hp.value": 3 }); await tick();
  assert.equal(snapshot.selectedActor.allies[0].panels[0].sections[0].rows[0].value, 3);
  f.npc.items.get("scent").name = "Better Scent"; f.hooks.emit("updateItem", f.npc.items.get("scent"), {}); await tick();
  assert.equal(snapshot.selectedActor.allies[0].panels[0].sections.find(s => s.id === "features").rows[0].label, "Better Scent");
  f.npc.testUserPermission = () => false; f.hooks.emit("updateActor", f.npc, { ownership: {} }); await tick();
  assert.deepEqual(snapshot.selectedActor.allies.map(n => n.id), ["bear"]);
  f.npc.testUserPermission = () => true; f.hooks.emit("updateActor", f.npc, { ownership: {} }); await tick();
  assert.equal(snapshot.selectedActor.allies.length, 2);
  f.game.actors.splice(f.game.actors.indexOf(bear), 1); f.hooks.emit("deleteActor", bear, {}); await tick();
  assert.equal(snapshot.selectedActor.allies.length, 1);
});
