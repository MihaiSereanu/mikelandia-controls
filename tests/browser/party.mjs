import { createActor, collection } from "/tests/helpers/foundry.mjs";
import { createShadowdarkFixture } from "/tests/helpers/shadowdark.mjs";
import { createWarhammerActor, addWarhammerConditions } from "/tests/helpers/warhammer.mjs";

export async function checkParty({ f, store, uiCommands, root, check, tick, params }) {
  const shadowdark = game.system.id === "shadowdark";
  const avatar = color => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${color}"/><circle cx="32" cy="24" r="12" fill="#e8cfb0"/><path d="M10 64Q10 39 32 39Q54 39 54 64" fill="#d6b765"/></svg>`)}`;
  f.actor.img = avatar("#3a5147");
  game.user.isGM = false;
  if (params.has("large")) document.documentElement.style.fontSize = "22px";
  if (params.has("unprotected")) {
    await uiCommands.updateSetting({ namespace: "mikelandia-controls", key: "protectMcStyling", value: false });
  }
  const physical = { isPhysical: true, isIdentified: true, stashed: false, quantity: 3, slots: { per_slot: 3, slots_used: 1 } };
  const addSupplies = actor => {
    actor.items.push(...[["rations", "Rations", 3], ["water", "Waterskin", 2], ["stash", "Rations", 10]].map(([id, name, quantity]) => ({
      id, name, type: "Basic", parent: actor, uuid: `${actor.uuid}.Item.${id}`, isOwner: actor.isOwner,
      system: { ...physical, quantity, stashed: id === "stash" }
    })));
    actor.system.slots = 10;
    actor.system.getSlotUsage = () => ({ total: actor.items.reduce((total, item) => total + (item.system?.isPhysical && !item.system.stashed ? item.system.quantity : 0), 0) });
  };
  const observer = shadowdark ? createActor({ type: "Player" }) : createWarhammerActor();
  observer.id = "observer"; observer.uuid = "Actor.observer";
  observer.name = "Alma of the Long and Winding Road";
  observer.img = avatar("#514356");
  observer.isOwner = false;
  let permitted = true;
  observer.testUserPermission = (_user, level) => permitted && level === "OBSERVER";
  observer.items = collection([]);
  const owned = shadowdark ? createShadowdarkFixture().actor : createWarhammerActor();
  owned.img = "";
  owned.id = "second"; owned.uuid = "Actor.second"; owned.name = "Bryn";
  for (const item of owned.items) { item.parent = owned; item.uuid = `${owned.uuid}.Item.${item.id}`; }
  if (shadowdark) {
    addSupplies(f.actor); addSupplies(observer); addSupplies(owned);
    observer.items.splice(observer.items.findIndex(item => item.id === "rations"), 1);
    const create = owned.createEmbeddedDocuments;
    owned.createEmbeddedDocuments = async (...args) => {
      const created = await create(...args);
      for (const item of created) f.hooks.emit("createItem", item, {});
      return created;
    };
    const write = owned.updateEmbeddedDocuments;
    owned.updateEmbeddedDocuments = async (...args) => {
      const result = await write(...args);
      for (const update of args[1]) f.hooks.emit("updateItem", owned.items.get(update._id), update);
      return result;
    };
  } else {
    for (const actor of [f.actor, observer, owned]) {
      addWarhammerConditions(actor, game, f.hooks);
      await actor.addCondition("bleeding", 2);
      await actor.addCondition("prone", 1);
      actor.items.push({ id: "injury", type: "injury", name: "Torn muscle", parent: actor, isOwner: actor.isOwner },
        { id: "critical", type: "critical", name: "Broken arm", parent: actor, isOwner: actor.isOwner });
    }
  }
  const pcFolder = { id: "pcs", type: "Actor", name: "PCs" };
  for (const actor of [f.actor, observer, owned]) actor.folder = pcFolder;
  const denied = createActor({ id: "denied", uuid: "Actor.denied", name: "Secret PC", type: shadowdark ? "Player" : "character", testUserPermission: () => false });
  game.actors.push(observer, owned, denied, createActor({ id: "npc", type: shadowdark ? "NPC" : "creature", name: "Non-PC" }));
  if (shadowdark) game.actors.push(createActor({ id: "group", type: "Player", name: "Group" }));
  f.hooks.emit("createActor", observer); f.hooks.emit("createActor", owned); await tick();
  const originalSelection = store.state.selectedActorSourceUuid;
  root.querySelector('[data-route="party"]').click(); await tick();
  check("Party appears immediately after Character", [...root.querySelectorAll(".mc-main-nav-item")].filter(button => !button.hidden).map(button => button.dataset.route).join(",") === "characters,party,chat,journals,combat,settings");
  check("Party navigation opens its screen", store.state.route === "party" && !!root.querySelector(".mc-party-screen"));
  check("Party roster includes Observer PCs alphabetically", [...root.querySelectorAll("[data-party-actor] h2")].map(node => node.textContent).join(",") === `${observer.name},Bryn,${f.actor.name}`);
  check("Party excludes denied PCs, NPCs and Group", !root.querySelector(".mc-party-screen").textContent.match(/Secret PC|Non-PC|Group/));
  check("Party shows portraits next to names and a missing-portrait fallback", root.querySelectorAll(".mc-party-roster .mc-party-identity img").length === 2
    && !!root.querySelector('[data-party-actor="second"] .mc-party-portrait .fa-user'));
  observer.img = avatar("#596171"); f.hooks.emit("updateActor", observer, { img: observer.img }); await tick();
  check("Party portraits refresh with actor updates", root.querySelector('[data-party-actor="observer"] img').getAttribute("src") === observer.img);
  const portraitButton = root.querySelector('[data-party-actor="observer"] button.mc-party-portrait');
  check("Party portraits are accessible buttons and missing portraits stay decorative", portraitButton.getAttribute("aria-label").includes(observer.name)
    && !root.querySelector('[data-party-actor="second"] button.mc-party-portrait'));
  portraitButton.click(); await tick();
  const viewer = root.querySelector(".mc-image-viewer");
  check("Party portrait opens the correct full-screen image", viewer?.querySelector("img").getAttribute("src") === observer.img
    && viewer.getAttribute("aria-label") === observer.name && store.state.route === "party");
  viewer.querySelector('button[aria-label="Zoom in"]').click();
  const stage = viewer.querySelector(".mc-image-viewer-stage");
  check("Party portrait supports zoom", Number(stage.dataset.scale) > 1);
  f.hooks.emit("updateActor", f.actor, {}); await tick();
  check("Party refresh retains the open viewer and zoom", root.querySelector(".mc-image-viewer") === viewer && Number(stage.dataset.scale) > 1);
  viewer.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await tick();
  check("Escape closes the Party portrait without leaving Party", !root.querySelector(".mc-image-viewer") && !store.state.portraitImage && store.state.route === "party");
  check("Party heading uses the common PC folder while the navigation stays Party", root.querySelector(".mc-party-screen h1").textContent === "PCs"
    && root.querySelector('[data-route="party"]').textContent.includes("Party"));
  pcFolder.name = "The Lantern Company"; f.hooks.emit("updateFolder", pcFolder, { name: pcFolder.name }); await tick();
  check("Folder renaming refreshes the Party heading", root.querySelector(".mc-party-screen h1").textContent === pcFolder.name);
  observer.folder = null; f.hooks.emit("updateActor", observer, { folder: null }); await tick();
  check("Unfiled PCs make the heading fall back to Party", root.querySelector(".mc-party-screen h1").textContent === "Party");
  observer.folder = { id: "elsewhere", name: pcFolder.name }; f.hooks.emit("updateActor", observer, { folder: "elsewhere" }); await tick();
  check("Distinct folders with identical names fall back to Party", root.querySelector(".mc-party-screen h1").textContent === "Party");
  observer.folder = pcFolder; f.hooks.emit("updateActor", observer, { folder: pcFolder.id }); await tick();
  check("Moving PCs into the shared folder restores its name", root.querySelector(".mc-party-screen h1").textContent === pcFolder.name);
  check("Party retains Character selection", store.state.selectedActorSourceUuid === originalSelection);
  const health = shadowdark ? observer.system.attributes.hp : observer.system.status.wounds;
  health.max = 20; health.value = 10;
  f.hooks.emit("updateActor", observer, {}); await tick();
  check("Observer HP updates live with Bloodied qualifier", root.querySelector('[data-party-actor="observer"] .mc-party-health').textContent.includes("10 / 20")
    && root.querySelector('[data-party-actor="observer"] .mc-party-health-status').textContent === "Bloodied");
  if (shadowdark) {
    const observerCard = () => root.querySelector('[data-party-supplies-actor="observer"]');
    const ownedCard = () => root.querySelector('[data-party-supplies-actor="second"]');
    check("Observer supplies are readable with no edit controls", observerCard().textContent.includes("Rations") && observerCard().querySelectorAll("button:not(.mc-party-portrait)").length === 0);
    check("Each PC has one card containing HP, Gear Slots and Rations", root.querySelectorAll(".mc-party-member").length === 3
      && [...root.querySelectorAll(".mc-party-member")].every(card => card.querySelector(".mc-party-health") && card.querySelector(".mc-party-slots") && card.querySelector("[data-party-item]")));
    check("Missing Observer Rations show zero without mutation controls", observerCard().querySelector('[data-party-item="rations-missing"]').textContent.includes("0")
      && !observerCard().querySelector('[data-profile-edit]'));
    check("Supplies also shows portraits next to PC names", !!observerCard().querySelector(".mc-party-identity img"));
    observerCard().querySelector("button.mc-party-portrait").click(); await tick();
    check("Supplies portrait opens the same full-screen viewer", root.querySelector(".mc-image-viewer img")?.getAttribute("src") === observer.img);
    root.querySelector(".mc-image-viewer header button").click(); await tick();
    check("Close returns to Supplies with Character selection unchanged", !root.querySelector(".mc-image-viewer") && store.state.route === "party" && store.state.selectedActorSourceUuid === originalSelection);
    const savedName = observer.name;
    observer.name = `${savedName} ${"with an exceptionally long name ".repeat(8)}`;
    f.hooks.emit("updateActor", observer, { name: observer.name }); await tick();
    const header = observerCard().querySelector(".mc-party-supply-header");
    const name = header.querySelector("h2"), slots = header.querySelector(".mc-party-slots");
    const nameBounds = name.getBoundingClientRect(), slotsBounds = slots.getBoundingClientRect();
    check("Supplies name and Gear Slots share one row", Math.abs((nameBounds.top + nameBounds.bottom) / 2 - (slotsBounds.top + slotsBounds.bottom) / 2) < 2);
    check("Long supply names use an ellipsis and preserve the full name", name.scrollWidth > name.clientWidth && getComputedStyle(name).textOverflow === "ellipsis"
      && getComputedStyle(name).whiteSpace === "nowrap" && name.title === observer.name);
    check("Gear Slots never wraps or overlaps the name", getComputedStyle(slots).whiteSpace === "nowrap" && nameBounds.right <= slotsBounds.left
      && header.scrollWidth <= header.clientWidth + 1 && slotsBounds.right <= observerCard().getBoundingClientRect().right);
    observer.name = savedName;
    f.hooks.emit("updateActor", observer, { name: savedName }); await tick();
    check("Only carried rations appear, with no waterskin rows or placeholder", observerCard().querySelectorAll("[data-party-item]").length === 1
      && !root.querySelector(".mc-party-supplies").textContent.includes("Waterskin"));
    check("Owner supply controls work independently of Character selection", !!ownedCard().querySelector('[data-profile-edit="quantity:rations"]'));
    const buttons = [...ownedCard().querySelector('[data-party-item="rations"]').querySelectorAll("button")].map(button => button.getBoundingClientRect());
    const statusBounds = ownedCard().querySelector(".mc-party-health-status").getBoundingClientRect();
    check("Rations plus aligns with the right edge of the health status", Math.abs(buttons.at(-1).right - statusBounds.right) < 2);
    check("Read-only Rations align with the right edge of health status", Math.abs(observerCard().querySelector(".mc-party-supply-row > span:last-child").getBoundingClientRect().right
      - observerCard().querySelector(".mc-party-health-status").getBoundingClientRect().right) < 2);
    check("Supply quantity controls fit one row with touch targets", buttons.length === 3 && buttons.every(button => button.width >= 44 && button.height >= 44 && Math.abs(button.top - buttons[0].top) < 2));
    ownedCard().querySelector('[data-party-item="rations"] [data-profile-quantity-delta="1"]').click(); await tick();
    check("Party edits the requested owned PC only", owned.items.get("rations").system.quantity === 4
      && f.actor.items.get("rations").system.quantity === 3 && store.state.selectedActorSourceUuid === originalSelection);
    ownedCard().querySelector('[data-profile-edit="quantity:rations"]').click();
    const input = ownedCard().querySelector("input"); input.value = "6"; input.dispatchEvent(new Event("input"));
    pcFolder.name = "Lantern Company"; f.hooks.emit("updateFolder", pcFolder, { name: pcFolder.name }); await tick();
    check("Folder heading updates preserve supply drafts and focus", ownedCard().querySelector("input") === input && document.activeElement === input && input.value === "6"
      && root.querySelector(".mc-party-screen h1").textContent === pcFolder.name);
    health.value = 2; f.hooks.emit("updateActor", observer, {}); await tick();
    check("Unrelated health updates retain the supply draft and focus", ownedCard().querySelector("input") === input && input.value === "6" && document.activeElement === input);
    owned.system.attributes.hp.value = 1; f.hooks.emit("updateActor", owned, {}); await tick();
    check("Same PC health updates retain the supply draft and focus", ownedCard().querySelector("input") === input && input.value === "6" && document.activeElement === input);
    input.closest("form").requestSubmit(); await tick();
    check("Party quantity editor saves through native inventory", owned.items.get("rations").system.quantity === 6 && owned.items.get("water").system.quantity === 2);
    const rationItem = owned.items.get("rations");
    ownedCard().querySelector('[data-profile-edit="quantity:rations"]').click();
    const zeroInput = ownedCard().querySelector("input"); zeroInput.value = "0";
    zeroInput.closest("form").requestSubmit(); await tick();
    check("Saving zero retains the editable Rations stack without a dialog", owned.items.get("rations") === rationItem && rationItem.system.quantity === 0
      && !!ownedCard().querySelector('[data-profile-edit="quantity:rations"]') && !document.querySelector("dialog[open]"));
    ownedCard().querySelector('[data-party-item="rations"] [data-profile-quantity-delta="1"]').click(); await tick();
    check("Zero Rations can be restocked with plus", owned.items.get("rations") === rationItem && rationItem.system.quantity === 1);
    ownedCard().querySelector('[data-party-item="rations"] [data-profile-quantity-delta="-1"]').click(); await tick();
    check("Decrementing to zero also retains Rations", owned.items.get("rations") === rationItem && rationItem.system.quantity === 0);
    await owned.deleteEmbeddedDocuments("Item", [rationItem.id]); f.hooks.emit("deleteItem", rationItem, {}); await tick();
    const missingRow = () => ownedCard().querySelector('[data-party-item="rations-missing"]');
    check("Missing Owner Rations keep minus/zero/plus with minus disabled", missingRow().querySelectorAll("button").length === 3
      && missingRow().querySelector('[data-profile-quantity-delta="-1"]').disabled && !missingRow().querySelector('[data-profile-quantity-delta="1"]').disabled);
    missingRow().querySelector('[data-profile-edit]').click();
    ownedCard().querySelector("input").closest("form").requestSubmit(); await tick();
    check("Saving missing Rations at zero creates nothing", !owned.items.some(item => item.name === "Rations" && !item.system.stashed));
    missingRow().querySelector('[data-profile-quantity-delta="1"]').click(); await tick();
    const added = owned.items.find(item => item.name === "Rations" && !item.system.stashed);
    check("Plus creates one carried Ration at 1/3", added?.system.quantity === 1 && added.system.slots.per_slot === 3
      && added.system.slots.slots_used === 1 && !!ownedCard().querySelector(`[data-profile-edit="quantity:${added.id}"]`));
    await owned.deleteEmbeddedDocuments("Item", [added.id]); f.hooks.emit("deleteItem", added, {}); await tick();
    missingRow().querySelector('[data-profile-edit]').click();
    const createInput = ownedCard().querySelector("input"); createInput.value = "5";
    createInput.closest("form").requestSubmit(); await tick();
    const restocked = owned.items.find(item => item.name === "Rations" && !item.system.stashed);
    check("Direct entry creates the requested Rations quantity", restocked?.system.quantity === 5 && restocked.system.slots.per_slot === 3);
    const previous = restocked.system.quantity;
    ownedCard().querySelector('[data-profile-edit]').click();
    const staleInput = ownedCard().querySelector("input"); staleInput.value = "9";
    owned.testUserPermission = (_user, level) => level === "OBSERVER";
    staleInput.closest("form").requestSubmit(); await tick();
    check("Ownership revocation rejects an open supply edit", restocked.system.quantity === previous);
    f.hooks.emit("updateActor", owned, { ownership: {} }); await tick();
    check("Revoked owner controls become read-only", ownedCard().querySelectorAll("button:not(.mc-party-portrait)").length === 0);
  } else {
    check("WFRP shows Conditions with values, Injuries and Critical Wounds", [...root.querySelectorAll("[data-party-actor]")].every(card =>
      card.textContent.includes("Bleeding 2") && card.textContent.includes("Prone") && card.textContent.includes("Torn muscle") && card.textContent.includes("Broken arm")));
    check("WFRP Party has no mutation controls or Supplies region", root.querySelectorAll(".mc-party-screen [data-profile-action], .mc-party-screen .mc-profile-condition-controls, .mc-party-screen input").length === 0 && !root.querySelector(".mc-party-supplies"));
    {
      const trigger = root.querySelector('[data-party-actor="observer"] [data-party-condition="bleeding"]');
      const effectsBefore = JSON.stringify(observer.effects.map(effect => [effect.conditionId, effect.conditionValue]));
      trigger.click(); await tick();
      const tooltip = document.getElementById(trigger.getAttribute("aria-describedby"));
      check("Observer condition names open read-only tooltips", tooltip.matches(":popover-open") && trigger.getAttribute("aria-expanded") === "true");
      check("Condition tooltips use the existing 5e rules", tooltip.textContent.includes("Challenging"));
      trigger.click(); await tick();
      check("Retapping the condition dismisses its tooltip without mutation", !tooltip.matches(":popover-open") && JSON.stringify(observer.effects.map(effect => [effect.conditionId, effect.conditionValue])) === effectsBefore);
    }
    await observer.removeCondition("bleeding", 2); await tick();
    check("WFRP conditions refresh for observer PCs", !root.querySelector('[data-party-actor="observer"]').textContent.includes("Bleeding"));
  }
  permitted = false; f.hooks.emit("updateActor", observer, { ownership: {} }); await tick();
  check("Observer revocation removes the PC immediately", !root.querySelector('[data-party-actor="observer"]') && !root.querySelector('[data-party-supplies-actor="observer"]'));
  permitted = true; f.hooks.emit("updateActor", observer, { ownership: {} }); await tick();
  const viewport = root.querySelector(".mc-viewport");
  viewport.scrollTop = 40;
  const scroll = viewport.scrollTop;
  health.value = 0; f.hooks.emit("updateActor", observer, {}); await tick();
  check("Party preserves reading position during health updates", Math.abs(viewport.scrollTop - scroll) < 2);
  check("Zero health is Critical", root.querySelector('[data-party-actor="observer"] .mc-party-health-status').textContent === "Critical");
  check("Party content fits the viewport width", viewport.scrollWidth <= viewport.clientWidth + 1);
  const nav = root.querySelector(".mc-bottom-nav"), rect = nav.getBoundingClientRect();
  check("Six navigation routes fit the viewport", rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1
    && (rect.height > rect.width || getComputedStyle(nav).gridTemplateColumns.split(" ").length === 6));
  root.querySelector('[data-route="characters"]').click(); await tick();
  let outsidePartyRejected = false;
  try { await uiCommands.editPartySupply({ actorSourceUuid: f.actor.uuid }); } catch { outsidePartyRejected = true; }
  check("Party supply actions reject calls outside the Party route", outsidePartyRejected);
  check("Character remains available with its original selection", store.state.route === "characters" && store.state.selectedActorSourceUuid === originalSelection);
  root.querySelector('[data-route="party"]').click(); await tick();
  await tick();
  if (shadowdark) {
    await f.actor.deleteEmbeddedDocuments("Item", ["rations"]); await tick();
    check("Missing Rations controls remain available after reopening Party", !!root.querySelector(`[data-party-actor="${f.actor.id}"] [data-profile-edit="quantity:rations-missing"]`));
  }
  viewport.scrollTop = 0;
  if (params.has("supplies")) {
    root.querySelector(`[data-party-supplies-actor="${f.actor.id}"]`).scrollIntoView({ block: "center" });
    root.querySelector(`[data-party-supplies-actor="${f.actor.id}"] [data-profile-edit="quantity:rations-missing"]`).click();
    await tick();
    check("Open supply editor fits viewport width", viewport.scrollWidth <= viewport.clientWidth + 1);
  }
}
