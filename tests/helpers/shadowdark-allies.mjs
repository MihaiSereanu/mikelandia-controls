import { createActor, collection } from "./foundry.mjs";

export function addShadowdarkAlly(f, id = "wolf", name = "Ash, Wolf") {
  const npc = createActor({ id, uuid: `Actor.${id}`, type: "NPC", name, img: "", system: {
    attributes: { hp: { value: 5, max: 9 }, ac: { value: 12 } }, move: "near", moveNote: "(climb)",
    abilities: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((id, i) => [id, { mod: 2 - i }])),
    spellcasting: { ability: "int", bonus: 3 }
  } });
  f.config.SHADOWDARK.NPC_MOVES = { near: "Near", doubleNear: "Double Near" };
  f.config.SHADOWDARK.RANGES = { close: "Close", near: "Near" };
  npc.items = collection([
    { id: "bite", name: "Bite", type: "NPC Attack", system: { description: "<p>A tearing bite.</p>", attack: { num: 2 }, bonuses: { attackBonus: 3, damageBonus: 1 }, damage: { value: "1d6", special: "Trip" }, subtext: "Close • Trip" } },
    { id: "howl", name: "Dread Howl", type: "NPC Special Attack", system: { description: "<p>Foes make a DC 12 WIS check.</p>", attack: { num: 1 }, bonuses: { attackBonus: 0 }, ranges: ["near"] } },
    { id: "pounce", name: "Pounce", type: "NPC Special Attack", system: { description: "<p>Knock a foe prone.</p>", attack: { num: 1 }, bonuses: { attackBonus: 2 }, ranges: ["close"] } },
    { id: "scent", name: "Keen Scent", type: "NPC Feature", system: { description: '<p>Track by <strong>scent</strong>.</p><div class="secret">GM secret</div><script>bad()</script>' } },
    { id: "spell", name: "Light", type: "Spell", system: { description: "<p>Creates light.</p>", lost: false, tier: 1 } },
    { id: "lost", name: "Sleep", type: "Spell", system: { description: "<p>Sleeping spell.</p>", lost: true, tier: 1 } }
  ]);
  for (const item of npc.items) { item.parent = npc; item.uuid = `${npc.uuid}.Item.${item.id}`; }
  const native = kind => async (target, config) => {
    f.calls.push({ kind: `npc-${kind}`, target, config, receiver: npc.system });
    config.actorUuid = npc.uuid;
    if (kind === "stat") config.check = { stat: target };
    else config.itemUuid = kind === "attack" ? npc.items.get(target)?.uuid : target;
    if (kind === "spell") config.cast = { spellUuid: target };
    if (!await f.prompt(kind, target, config)) return false;
    const hook = kind === "stat" ? "SD-Stat-Check" : kind === "attack" ? "SD-NPC-Attack" : "SD-NPC-Spell-Cast";
    if (!f.hooks.call(hook, config)) return false;
    if (f.error) throw new Error("native NPC roll failed");
    f.rolls.push({ kind: `npc-${kind}`, target });
    f.hooks.emit("createChatMessage", { user: f.game.user, flags: { shadowdark: { rollConfig: config } }, rolls: [{ total: f.success ? 20 : 1 }] }, {}, f.game.user.id);
    if (kind === "spell" && !f.success) {
      const item = npc.items.find(item => item.uuid === target);
      item.system.lost = true; f.hooks.emit("updateItem", item, { "system.lost": true });
    }
    return f.success;
  };
  npc.system.rollStatCheck = native("stat"); npc.system.rollAttack = native("attack"); npc.system.castSpell = native("spell");
  npc.update = async changes => {
    f.writes.push([npc.uuid, changes]);
    if (Object.hasOwn(changes, "system.attributes.hp.value")) npc.system.attributes.hp.value = changes["system.attributes.hp.value"];
    f.hooks.emit("updateActor", npc, changes); return npc;
  };
  f.game.actors.push(npc);
  return npc;
}
