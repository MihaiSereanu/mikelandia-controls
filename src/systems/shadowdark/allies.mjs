import { createProfilePanels } from "../profile-view.mjs";
import { abilities, ownedItem, isShadowdarkItemTracker } from "./context.mjs";
import { localizeFoundry } from "../../foundry/settings/localization.mjs";
import { ACTOR_COMMANDS } from "../../kernel/state/command-names.mjs";
import { CommandError } from "../../foundry/commands/command-error.mjs";

const integer = value => Number.isSafeInteger(value) && value >= 0;
export const isShadowdarkNPC = actor => actor?.type === "NPC";
const items = actor => Array.from(actor.items?.contents ?? actor.items ?? []);
const itemSections = [
  ["attacks", "Attacks", "NPC Attack", "npc-attack"],
  ["special-attacks", "Special Attacks", "NPC Special Attack", "npc-attack"],
  ["spells", "Spells", "Spell", "npc-spell"],
  ["features", "Features", "NPC Feature", null]
];

export function npcHPEdits(actor) {
  const { value, max } = actor.system?.attributes?.hp ?? {};
  return typeof actor.update === "function" && integer(value) && integer(max)
    ? [{ id: "hp", kind: "integer", min: 0, max, value, revision: JSON.stringify(["NPC-hp", max]) }] : [];
}

export function npcActions(actor, hooks) {
  if (typeof hooks?.on !== "function" || typeof hooks?.off !== "function" || typeof hooks?.call !== "function") return [];
  const actions = typeof actor.system?.rollStatCheck === "function" ? abilities.map(id => ({ id: `npc-stat:${id}`, revision: npcRevision(actor), label: id })) : [];
  for (const item of items(actor)) {
    if (!ownedItem(actor, String(item.id))) continue;
    const attack = item.type === "NPC Attack" || (item.type === "NPC Special Attack" && !!item.system.bonuses?.attackBonus);
    const kind = attack && typeof actor.system.rollAttack === "function" ? "npc-attack"
      : item.type === "Spell" && !item.system.lost && typeof actor.system.castSpell === "function" ? "npc-spell" : null;
    if (kind) actions.push({ id: `${kind}:${item.id}`, label: item.name, revision: npcRevision(actor, item) });
  }
  return actions;
}

function npcRevision(actor, item) {
  return JSON.stringify([actor.type, actor.system.abilities, actor.system.spellcasting, item?.type, item?.system]);
}

export const shadowdarkAllies = Object.freeze({
  isPC: actor => actor?.type === "Player" && !isShadowdarkItemTracker(actor),
  isNPC: isShadowdarkNPC,
  project(actor, capabilities = {}) {
    const field = (id, label, path, extra = {}) => ({ id, label, path, ...extra });
    const move = globalThis.CONFIG?.SHADOWDARK?.NPC_MOVES?.[actor.system.move];
    const profile = { tabs: [{ id: "npc", label: "Ally", summaryLayout: "triple", sections: [
      { id: "hp", kind: "counters", label: "HP", fields: [field("hp", "HP", "system.attributes.hp.value", { maxPath: "system.attributes.hp.max", editId: "hp", editControl: "counter" })] },
      { id: "ac", kind: "values", label: "AC", fields: [field("ac", "AC", "system.attributes.ac.value")] },
      { id: "movement", kind: "values", label: "Movement", fields: [field("movement", "Movement", null, { format: "text", read: () => [move ? localizeFoundry(move) : actor.system.move, actor.system.moveNote].filter(Boolean).join(" ") })] },
      { id: "stats", kind: "values", label: "Stats", fields: abilities.map(id => field(id, id.toUpperCase(), `system.abilities.${id}.mod`, { actionId: `npc-stat:${id}` })) },
      ...itemSections.map(([id, label, type, prefix]) => ({ id, label, kind: "items", collectionPath: "items", itemTypes: [type],
        descriptionPath: "system.description", ...(prefix ? { actionIdPrefix: prefix } : {}),
        ...(type.includes("Attack") ? { readDetails: attackDetails, descriptionToggle: "name" }
          : type === "Spell" ? { descriptionToggle: "name", showCastButton: true, readLost: item => item.system.lost } : {}) }))
    ] }] };
    return { id: String(actor.id), sourceUuid: String(actor.uuid), name: String(actor.name), numericEditorLayout: "stacked",
      panels: createProfilePanels(actor, profile, { actions: capabilities.profileActions, edits: capabilities.profileEdits }) };
  }
});

function attackDetails(item) {
  const s = item.system, bonus = s.bonuses?.attackBonus;
  const damage = [s.damage?.value, s.bonuses?.damageBonus ? `${s.bonuses.damageBonus > 0 ? "+" : ""}${s.bonuses.damageBonus}` : ""].join("");
  const ranges = s.ranges?.map(range => localizeFoundry(globalThis.CONFIG?.SHADOWDARK?.RANGES?.[range] ?? range)).join("/");
  return [s.attack?.num ? `Attacks: ${s.attack.num}` : "", Number.isFinite(bonus) ? `Attack: ${bonus >= 0 ? "+" : ""}${bonus}` : "",
    damage ? `Damage: ${damage}` : "", s.subtext || ranges].filter(Boolean);
}

/** NPC methods use their own hooks and ID contracts, distinct from PC rolls. */
export async function executeNPC(name, payload, context, game, hooks) {
  const fail = code => new CommandError(code, "This ally action changed or is no longer available.");
  const { actor, sourceUuid, assertCurrent } = context;
  assertCurrent();
  if (name === ACTOR_COMMANDS.EDIT_PROFILE_RESOURCE) {
    if (Object.keys(payload).some(key => !["actorSourceUuid", "actorId", "resourceId", "resourceRevision", "expectedValue", "value"].includes(key))) throw fail("INVALID_INPUT");
    const edit = npcHPEdits(actor).find(edit => edit.id === payload.resourceId);
    if (!edit) throw fail("CAPABILITY_UNAVAILABLE");
    if (payload.resourceRevision !== edit.revision || payload.expectedValue !== edit.value) throw fail("STALE_STATE");
    if (!integer(payload.value) || payload.value > edit.max) throw fail("INVALID_INPUT");
    const updated = payload.value === edit.value || await actor.update({ "system.attributes.hp.value": payload.value });
    return { ok: true, actorSourceUuid: sourceUuid, cancelled: !updated };
  }
  if (name !== ACTOR_COMMANDS.EXECUTE_PROFILE_ACTION) throw fail("CAPABILITY_UNAVAILABLE");
  if (Object.keys(payload).some(key => !["actorSourceUuid", "actorId", "actionId", "actionRevision"].includes(key))) throw fail("INVALID_INPUT");
  const action = npcActions(actor, hooks).find(action => action.id === payload.actionId);
  if (!action) throw fail("CAPABILITY_UNAVAILABLE");
  if (action.revision !== payload.actionRevision) throw fail("STALE_STATE");
  const [kind, id] = action.id.split(":"), model = actor.system;
  const item = kind === "npc-stat" ? null : ownedItem(actor, id);
  const config = {}, userId = game.user.id;
  const hook = kind === "npc-stat" ? "SD-Stat-Check" : kind === "npc-spell" ? "SD-NPC-Spell-Cast" : "SD-NPC-Attack";
  let seen = false, rolled = false, failure;
  const matches = current => current?.actorUuid === sourceUuid && (item ? current.itemUuid === item.uuid : current.check?.stat === id)
    && (kind !== "npc-spell" || current.cast?.spellUuid === item.uuid);
  const guard = current => {
    if (current !== config) return;
    try {
      assertCurrent();
      if (actor.system !== model || (item && ownedItem(actor, id) !== item) || !matches(current)
        || !npcActions(actor, hooks).some(next => next.id === action.id && next.revision === action.revision)) throw fail("STALE_STATE");
      seen = true;
    } catch (error) { failure = error; return false; }
  };
  const completed = (message, _options, initiatingUserId) => {
    const author = message?.author?.id ?? message?.user?.id ?? message?.user ?? initiatingUserId;
    if (seen && message?.rolls?.length && String(author) === String(userId)
      && (!initiatingUserId || String(initiatingUserId) === String(userId)) && matches(message.flags?.shadowdark?.rollConfig)) rolled = true;
  };
  hooks.on(hook, guard); hooks.on("createChatMessage", completed);
  try {
    context.rollTiming?.mark("native-invoked");
    if (kind === "npc-stat") await model.rollStatCheck(id, config);
    else if (kind === "npc-spell") await model.castSpell(item.uuid, config);
    else await model.rollAttack(item.id, config);
    if (failure) throw failure;
    return { ok: true, actorSourceUuid: sourceUuid, cancelled: !seen, rolled, nativeHandled: true };
  } finally { hooks.off(hook, guard); hooks.off("createChatMessage", completed); }
}
