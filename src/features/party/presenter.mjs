import { node, icon } from "../../ui/primitives/dom.mjs";
import { localizedText } from "../../ui/primitives/localized-text.mjs";
import { renderProfileResourceEditor } from "../characters/profile/profile-resource-editor.mjs";
import { renderImageViewer } from "../../ui/media/image-viewer.mjs";
import { renderProfileTooltip } from "../characters/profile/profile-tooltip.mjs";

export function renderParty({ state, commands, scope }) {
  const text = (key, fallback) => localizedText(commands.localize, `MIKELANDIA_CONTROLS.Party.${key}`, fallback);
  const roster = node("div", { className: "mc-party-roster" });
  const heading = node("h1");
  const screen = node("section", { className: "mc-party-screen", children: [
    heading, roster
  ] });
  let rosterKey = "", suppliesKey = "", suppliesScope, rosterScope;
  let portraitImage, portraitViewer, portraitScope;
  screen.updateParty = (party, image = null) => {
    heading.textContent = party?.title || text("Title", "Party");
    if (image !== portraitImage) {
      portraitImage = image;
      portraitScope?.dispose();
      portraitViewer?.remove();
      portraitViewer = null;
      if (image) {
        portraitScope = scope.child("party-portrait");
        portraitViewer = renderImageViewer(image, commands.closeCharacterPortrait, portraitScope, { localize: commands.localize });
        screen.append(portraitViewer);
      }
    }
    const members = party?.members ?? [];
    const nextRosterKey = JSON.stringify([party?.supplies, members.map(({ id, name, img, conditions, injuries }) => ({ id, name, img, conditions, injuries }))]);
    if (nextRosterKey !== rosterKey) {
      rosterKey = nextRosterKey;
      suppliesKey = "";
      rosterScope?.dispose();
      rosterScope = scope.child("party-roster");
      roster.replaceChildren(...members.map(member => {
        const details = [];
        if (member.conditions) {
          details.push(node("div", { className: "mc-party-conditions", children: [
            node("strong", { text: `${text("Conditions", "Conditions")}: ` }),
            ...(member.conditions.length ? member.conditions.map(condition => conditionReference(member, condition)) : [text("None", "None")])
          ] }));
          for (const [type, key, label] of [["injury", "Injuries", "Injuries"], ["critical", "CriticalWounds", "Critical Wounds"]]) {
            details.push(detail(key, label, member.injuries.filter(item => item.type === type).map(item => item.name)));
          }
        }
        return node("article", { className: "mc-party-member", dataset: { partyActor: member.id, ...(party?.supplies ? { partySuppliesActor: member.id } : {}) }, children: [
          node("div", { className: party?.supplies ? "mc-party-supply-header" : "mc-party-header", children: [
            node("div", { className: "mc-party-identity", children: [portrait(member, rosterScope), node("h2", { text: member.name, attrs: { title: member.name } })] })
          ] }),
          node("p", { className: "mc-party-health" }), ...details,
          party?.supplies ? node("div", { className: "mc-party-supplies" }) : null
        ] });
      }));
      if (!members.length) roster.append(node("p", { className: "mc-party-empty", text: text("Empty", "No PCs available with Observer access.") }));
    }
    // Update health in place so quantity drafts and focus survive HP changes.
    const cards = [...roster.children];
    members.forEach((member, index) => {
      const health = member.health, row = cards[index].querySelector(".mc-party-health");
      row.dataset.health = health?.status?.toLowerCase() ?? "unknown";
      row.replaceChildren(node("span", { text: health ? `${localizedText(commands.localize, health.labelKey, health.label)} ${health.value} / ${health.max}` : text("HealthUnavailable", "Health unavailable") }));
      if (health) row.append(node("span", { className: "mc-party-health-status", text: localizedText(commands.localize, `MIKELANDIA_CONTROLS.Targets.${health.status}`, health.status) }));
    });
    const nextSuppliesKey = JSON.stringify([party?.supplies, members.map(({ id, sourceUuid, name, img, slots, supplies }) => ({ id, sourceUuid, name, img, slots, supplies }))]);
    if (nextSuppliesKey === suppliesKey) return;
    suppliesKey = nextSuppliesKey;
    suppliesScope?.dispose();
    suppliesScope = scope.child("party-supplies");
    if (!party?.supplies) return;
    const supplyCommands = { ...commands, execute: (_name, payload) => commands.editPartySupply(payload) };
    members.forEach((member, index) => {
      const card = cards[index].querySelector(".mc-party-supplies");
      card.replaceChildren();
      const header = cards[index].querySelector(".mc-party-supply-header");
      header.querySelector(".mc-party-slots")?.remove();
      header.append(node("p", { className: "mc-party-slots", dataset: { overCapacity: String(Boolean(member.slots && member.slots.used > member.slots.max)) },
        text: `${text("GearSlots", "Gear Slots")}: ${member.slots ? `${member.slots.used} / ${member.slots.max}` : "—"}` }));
      const items = member.supplies.filter(item => item.kind === "rations");
      if (!items.length) card.append(node("p", { className: "mc-party-supply-empty", text: `${text("Rations", "Rations")}: 0` }));
      for (const item of items) {
        const label = `${member.name}: ${item.name}`;
        card.append(node("div", { className: "mc-party-supply-row", dataset: { partyItem: item.id }, children: [
          node("span", { text: item.name }),
          item.edit ? renderProfileResourceEditor({ label, value: item.quantity, edit: item.edit },
            { sourceUuid: member.sourceUuid, numericEditorLayout: "stacked" }, supplyCommands, suppliesScope)
            : node("span", { text: item.quantity })
        ] }));
      }
    });
  };
  function detail(key, fallback, values) {
    return node("p", { className: "mc-party-detail", children: [node("strong", { text: `${text(key, fallback)}: ` }),
      values.join(", ") || text("None", "None")] });
  }
  function portrait(member, owner) {
    const fallback = icon("fa-user");
    const holder = node(member.img ? "button" : "span", {
      className: "mc-party-portrait",
      attrs: member.img ? { type: "button", "aria-label": `${localizedText(commands.localize, "MIKELANDIA_CONTROLS.NativeSheet.ViewPortrait", "View portrait")}: ${member.name}` } : { "aria-hidden": "true" },
      on: member.img ? { click: () => commands.openCharacterPortrait({ src: member.img, name: member.name }) } : undefined,
      children: [fallback]
    }, owner);
    if (member.img) {
      const img = node("img", { attrs: { src: member.img, alt: "", loading: "lazy", decoding: "async" },
        on: { error: () => holder.replaceChildren(fallback) } }, owner);
      holder.replaceChildren(img);
    }
    return holder;
  }
  function conditionReference(member, condition) {
    const label = `${condition.label}${condition.numbered ? ` ${condition.value}` : ""}`;
    const description = condition.description ?? [];
    if (!description.some(line => line.trim())) return node("span", { text: label });
    const id = `mc-party-condition-${member.sourceUuid.replace(/[^a-zA-Z0-9_-]/gu, "-")}-${condition.id}`;
    const { trigger, tooltip } = renderProfileTooltip({ label,
      tooltip: [{ label: condition.label, bullets: description }] }, id, rosterScope, { showHeadings: false });
    trigger.dataset.partyCondition = condition.id;
    return node("span", { className: "mc-party-condition-reference", children: [trigger, tooltip] });
  }
  screen.updateParty(state.snapshot?.party, state.portraitImage);
  return screen;
}
