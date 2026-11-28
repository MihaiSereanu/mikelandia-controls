import test from "node:test";
import assert from "node:assert/strict";
import { createFoundryCommandGateway, ACTOR_COMMANDS } from "../src/foundry/commands/command-gateway.mjs";
import { warhammerIntegration } from "../src/systems/wfrp4e/integration.mjs";
import { installGlobals } from "./helpers/foundry.mjs";
import { createWarhammerActor, createWarhammerGame } from "./helpers/warhammer.mjs";

function setup(t) {
  const actor = createWarhammerActor({ items: [] }), game = createWarhammerGame([actor]);
  const f = { actor, game, deletions: [], dialogs: [], answer: config => config.yes.callback() };
  for (const type of ["weapon", "armour", "ammunition", "trapping", "container", "money", "spell"]) {
    actor.items.push({ id: type, type, name: type, parent: actor, system: { quantity: { value: 2 } } });
  }
  actor.deleteEmbeddedDocuments = async (type, ids) => {
    f.deletions.push([type, ids]);
    actor.items.splice(actor.items.findIndex(item => item.id === ids[0]), 1);
  };
  installGlobals(t, { game, foundry: { applications: { api: { DialogV2: {
    confirm: config => { f.dialogs.push(config); return f.answer(config); }
  } } } } });
  f.gateway = createFoundryCommandGateway();
  f.actions = () => f.gateway.capabilitiesForActor(actor).profileActions.filter(action => action.id.startsWith("delete:"));
  f.remove = (action = f.actions().find(action => action.id === "delete:trapping")) => f.gateway.execute(ACTOR_COMMANDS.EXECUTE_PROFILE_ACTION,
    { actorSourceUuid: actor.uuid, actionId: action.id, actionRevision: action.revision });
  return f;
}

test("WFRP removal projects only owned equipment and deletes the entire selected stack", async t => {
  const f = setup(t);
  assert.deepEqual(f.actions().map(action => action.id).sort(), ["ammunition", "armour", "container", "trapping", "weapon"].map(id => `delete:${id}`).sort());
  const view = warhammerIntegration.createActorViewRecord(f.actor, f.game.user, f.gateway.capabilitiesForActor);
  const rows = view.panels.find(tab => tab.id === "trappings").sections.flatMap(section => section.rows);
  assert.equal(rows.filter(row => row.removalAction).length, 5);
  assert.equal(rows.find(row => row.id === "money").removalAction, undefined);
  const action = f.actions().find(action => action.id === "delete:trapping");
  assert.equal((await f.remove(action)).cancelled, false);
  assert.deepEqual(f.deletions, [["Item", ["trapping"]]]);
  assert.equal(f.dialogs[0].content, "<p>Do you want to delete trapping?</p>");
  assert.equal(f.dialogs[0].yes.label, "Yes");
  assert.equal(f.dialogs[0].no.label, "No");
  await assert.rejects(f.remove(action));
});

test("No and closing the confirmation leave the item intact", async t => {
  const f = setup(t);
  for (const answer of [false, null, undefined]) {
    f.answer = async () => answer;
    assert.equal((await f.remove()).cancelled, true);
  }
  assert.deepEqual(f.deletions, []);
});

for (const change of ["quantity", "ownership", "hidden", "replaced", "edition", "name"]) {
  test(`WFRP deletion rechecks ${change} inside the Yes callback`, async t => {
    const f = setup(t), item = f.actor.items.find(item => item.id === "trapping");
    f.answer = async config => {
      if (change === "quantity") item.system.quantity.value++;
      if (change === "ownership") f.actor.testUserPermission = () => false;
      if (change === "hidden") item.visible = false;
      if (change === "replaced") f.actor.items.splice(f.actor.items.indexOf(item), 1, { ...item });
      if (change === "edition") f.game.settings.get = () => ({ tests: "4e" });
      if (change === "name") item.name = "Another item";
      return config.yes.callback();
    };
    await assert.rejects(f.remove());
    assert.deepEqual(f.deletions, []);
  });
}

test("WFRP deletion escapes names and requires the confirmation API", async t => {
  const f = setup(t);
  f.actor.items.find(item => item.id === "trapping").name = '<img src=x onerror="bad()">';
  f.answer = async () => false;
  await f.remove();
  assert.match(f.dialogs[0].content, /&lt;img/u);
  assert.ok(!f.dialogs[0].content.includes("<img"));
  globalThis.foundry.applications.api.DialogV2 = null;
  await assert.rejects(f.remove(), { code: "CAPABILITY_UNAVAILABLE" });
  assert.deepEqual(f.deletions, []);
});
