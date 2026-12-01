import { healthStatus } from "./combat-health.mjs";

/** Party reads are independent of the owned Character directory. */
export function readParty(integration, actors, user) {
  if (!integration.party) return null;
  const members = Array.from(actors?.contents ?? actors ?? []).flatMap(actor => {
    try {
      if (actor.isToken || !integration.party.isPC(actor) || !user
        || (!user.isGM && actor.testUserPermission?.(user, "OBSERVER") !== true)) return [];
      const health = integration.readCombatHealth(actor);
      return [Object.freeze({ id: String(actor.id), sourceUuid: String(actor.uuid), name: String(actor.name), img: String(actor.img ?? ""),
        folder: actor.folder ? { id: String(actor.folder.id), name: String(actor.folder.name ?? "").trim() } : null,
        health: health ? { ...health, status: healthStatus(health) } : null,
        ...integration.party.readMember(actor, user) })];
    } catch { return []; }
  }).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const folder = members[0]?.folder;
  const title = folder?.name && members.every(member => member.folder?.id === folder.id) ? folder.name : null;
  return Object.freeze({ title, supplies: integration.party.supplies === true, members: Object.freeze(members) });
}

