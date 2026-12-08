/** Optional system mapping; ownership is checked before reading NPC data. */
export function canControlAlly(integration, pc, npc, user) {
  try {
    return !!user && integration.allies?.isPC(pc) === true
      && integration.isActorEligible(pc, user) === true && !npc?.isToken
      && integration.allies.isNPC(npc) === true && integration.isActorEligible(npc, user) === true;
  } catch { return false; }
}

export function readAllies(integration, pc, actors, user, capabilitiesForActor) {
  if (!integration.allies?.isPC(pc)) return [];
  return Array.from(actors?.contents ?? actors ?? []).flatMap(npc => {
    if (!canControlAlly(integration, pc, npc, user)) return [];
    try { return [integration.allies.project(npc, capabilitiesForActor(npc, user) ?? {})]; }
    catch { return []; }
  })
    .sort((a, b) => a.name.localeCompare(b.name) || a.sourceUuid.localeCompare(b.sourceUuid));
}
