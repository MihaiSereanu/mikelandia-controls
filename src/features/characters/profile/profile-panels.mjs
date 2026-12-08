import { node, icon, vectorIcon } from "../../../ui/primitives/dom.mjs";
import { localizedNumber, localizedText } from "../../../ui/primitives/localized-text.mjs";
import { ACTOR_COMMANDS } from "../../../kernel/state/command-names.mjs";
import { renderProfileInventory } from "./profile-inventory.mjs";
import { renderProfileResourceEditor } from "./profile-resource-editor.mjs";
import { bindDetailsDisclosure } from "../../../ui/primitives/disclosure.mjs";
import { renderProfileConditions } from "./profile-conditions.mjs";
import { renderTargets } from "../../combat/targets.mjs";
import { characterHasTargets } from "../../combat/targeting-surface.mjs";
import { renderEnrichedDescription } from "../../../ui/primitives/enriched-description.mjs";
import { renderProfileTooltip } from "./profile-tooltip.mjs";

/** Profiles provide game labels. This renderer has no system IDs or rule paths. */
export function renderProfilePanels(actor, state, commands, scope, renderNotes = null, presentation = { openSections: new Set() }, embedded = false) {
  const notesLabel = actor.notesTabLabel ?? "Notes";
  const tabs = [...(actor.panels ?? []), ...(actor.allies?.length ? [{ id: "allies", label: localizedText(commands.localize, "MIKELANDIA_CONTROLS.Panels.Allies", "Allies"), sections: [] }] : []), ...(actor.notesAvailable && renderNotes ? [{ id: "notes", label: localizedText(commands.localize, `MIKELANDIA_CONTROLS.Character.Tabs.${notesLabel}`, notesLabel), sections: actor.notesSections ?? [] }] : [])];
  if (!tabs.length) return [];
  const active = tabs.find(tab => tab.id === state.characterTab) ?? tabs[0];
  const inventory = actor.profileInventory && active.id === (actor.profileInventoryTab ?? "inventory") ? renderProfileInventory(actor, commands, scope) : null;
  const prefix = `mc-profile-${actor.sourceUuid.replace(/[^a-zA-Z0-9_-]/gu, "-")}`;
  // Record explicit closures separately so default-open disclosures survive rerenders.
  const closedSections = presentation.closedSections ??= new Set();
  const bindSection = (element, heading, key, defaultOpen = false) => {
    element.open = defaultOpen ? !closedSections.has(key) : presentation.openSections.has(key);
    bindDetailsDisclosure(element, heading, open => {
      if (open) { presentation.openSections.add(key); closedSections.delete(key); }
      else { presentation.openSections.delete(key); closedSections.add(key); }
    }, scope);
  };
  const valueText = row => {
    if (row.format === "boolean") return localizedText(commands.localize,
      row.value ? "MIKELANDIA_CONTROLS.Panels.Active" : "MIKELANDIA_CONTROLS.Panels.Inactive", row.value ? "Active" : "Inactive");
    if (row.format === "text" || (row.format === "display" && typeof row.value === "string")) return row.value;
    const locale = commands.readLocale?.() ?? "en";
    const value = localizedNumber(row.value, locale);
    return row.max === undefined ? value : `${value} / ${localizedNumber(row.max, locale)}`;
  };
  const renderRow = (row, equipmentColumn = false, grouped = false) => {
    if (row.editControl === "checkbox" && row.format === "boolean" && !row.edit) {
      const id = `${prefix}-condition-${row.id}`;
      const input = node("input", { attrs: { id, type: "checkbox", "data-profile-condition": row.id,
        "aria-label": row.label, disabled: !row.action }, on: { change: async () => {
        if (scope.disposed || input.disabled) return;
        input.disabled = true;
        input.setAttribute("aria-busy", "true");
        try { await commands.execute(ACTOR_COMMANDS.EXECUTE_PROFILE_ACTION, { actorSourceUuid: actor.sourceUuid,
          actionId: row.action.id, actionRevision: row.action.revision }); }
        catch (error) { if (!scope.disposed) commands.reportCharacterMutationError?.(error); }
        finally { if (!scope.disposed) { input.checked = row.value; input.disabled = false; input.setAttribute("aria-busy", "false"); } }
      } } }, scope);
      input.checked = row.value;
      const reference = row.tooltip?.length || row.description ? renderProfileTooltip(row.tooltip?.length ? row
        : { ...row, tooltip: [{ label: row.label, bullets: [] }] }, `${id}-explanation`, scope, { showHeadings: false }) : null;
      if (reference && row.description) reference.tooltip.replaceChildren(renderEnrichedDescription(row.description, "",
        { gateway: commands.descriptions, uuid: row.descriptionUuid, scope }).content);
      if (reference) reference.trigger.dataset.profileConditionReference = row.id;
      return node("div", { className: "mc-profile-row mc-profile-checkbox-row", dataset: { profileField: row.id }, children: [
        node("dt", { children: [reference?.trigger ?? node("label", { text: row.label, attrs: { for: id } })] }),
        node("dd", { children: [node("label", { className: "mc-profile-boolean-target", attrs: { for: id }, children: [input] })] }), reference?.tooltip
      ] });
    }
    const descriptionOptions = { gateway: commands.descriptions, uuid: row.descriptionUuid, scope };
    let description;
    if (row.description && !["name", "item-name"].includes(row.descriptionToggle)) {
      const rendered = renderEnrichedDescription(row.description, "", descriptionOptions);
      const { content, text } = rendered;
      if (text && row.descriptionDisplay === "tooltip") {
        const tooltip = node("div", { className: "mc-profile-note-tooltip", children: [content],
          attrs: { id: `${prefix}-note-${row.id}`, popover: "auto", role: "tooltip" } });
        const trigger = node("button", { className: "mc-profile-note-trigger", text,
          attrs: { type: "button", "aria-describedby": tooltip.id, "popovertarget": tooltip.id, "aria-expanded": "false" },
          on: { click: event => {
            // Keep native light dismissal aware of the trigger; toggle here to position immediately.
            event.preventDefault();
            if (tooltip.matches(":popover-open")) { tooltip.hidePopover(); return; }
            tooltip.showPopover();
            const anchor = trigger.getBoundingClientRect();
            const bounds = tooltip.getBoundingClientRect();
            const left = Math.max(8, Math.min(anchor.left, innerWidth - bounds.width - 8));
            const top = anchor.bottom + bounds.height + 8 <= innerHeight ? anchor.bottom + 4 : Math.max(8, anchor.top - bounds.height - 4);
            tooltip.style.left = `${left}px`; tooltip.style.top = `${top}px`;
          } }
        }, scope);
        void rendered.ready?.then(result => { if (!scope.disposed) trigger.textContent = result.text; });
        scope.listen(tooltip, "toggle", () => trigger.setAttribute("aria-expanded", String(tooltip.matches(":popover-open"))));
        description = node("div", { className: "mc-profile-note", children: [trigger, tooltip] });
      } else if (text) description = node("details", { className: "mc-profile-description", children: [
        node("summary", { text: localizedText(commands.localize, "MIKELANDIA_CONTROLS.Panels.Details", "Details") }),
        content
      ] });
    }
    let label = row.action ? node("button", {
      className: "mc-profile-action", attrs: { type: "button", "data-profile-action": row.action.id,
        ...(typeof row.action.active === "boolean" ? { "aria-pressed": String(row.action.active) } : {}) },
      children: [node("span", { text: row.label }), icon(row.action.icon ?? "fa-dice")],
      on: { click: async event => {
        const button = event.currentTarget;
        if (button.disabled || scope.disposed) return;
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        try {
          await commands.execute(ACTOR_COMMANDS.EXECUTE_PROFILE_ACTION, {
            actorSourceUuid: actor.sourceUuid, actionId: row.action.id, actionRevision: row.action.revision
          });
        } catch (error) {
          if (!scope.disposed) commands.reportCharacterMutationError?.(error);
        } finally {
          if (!scope.disposed) { button.disabled = false; button.setAttribute("aria-busy", "false"); }
        }
      } }
    }, scope) : node("span", { text: row.label });
    if (row.descriptionToggle === "item-name" && row.description) {
      const rendered = renderEnrichedDescription(row.description, "", descriptionOptions);
      if (rendered.text.replace(/\u00a0/gu, "").trim() || rendered.content.querySelector("img[src]")) {
        const id = `${prefix}-description-${row.id}`;
        description = node("div", { className: "mc-profile-description", attrs: { id, hidden: true }, children: [rendered.content] });
        label = node("button", { className: "mc-profile-item-disclosure", children: [node("span", { className: "mc-profile-disclosure-arrow", attrs: { "aria-hidden": "true" } }), node("span", { text: row.label })],
          attrs: { type: "button", "aria-expanded": "false", "aria-controls": id },
          on: { click: event => {
            description.hidden = !description.hidden;
            event.currentTarget.setAttribute("aria-expanded", String(!description.hidden));
          } }
        }, scope);
      }
    }
    if (row.columns) return node("div", { className: "mc-profile-row mc-profile-column-row", dataset: { profileField: row.id }, children: [
      node("dt", { children: [label], attrs: { title: row.label } }),
      node("dd", { children: row.columns.map(column => node("span", {
        text: column.value === undefined ? "\u2013" : valueText(column),
        attrs: { "aria-label": `${column.label}: ${column.value === undefined ? "\u2013" : valueText(column)}` },
        dataset: { profileColumn: column.id }
      })) })
    ] });
    const secondary = row.secondaryAction ? node("button", {
      className: "mc-profile-secondary-action", attrs: { type: "button", "data-profile-action": row.secondaryAction.id,
        "aria-label": row.secondaryAction.label, title: row.secondaryAction.label }, children: [icon(row.secondaryAction.icon)],
      on: { click: async event => {
        const button = event.currentTarget;
        if (button.disabled || scope.disposed) return;
        button.disabled = true;
        try { await commands.execute(ACTOR_COMMANDS.EXECUTE_PROFILE_ACTION, { actorSourceUuid: actor.sourceUuid,
          actionId: row.secondaryAction.id, actionRevision: row.secondaryAction.revision }); }
        catch (error) { if (!scope.disposed) commands.reportCharacterMutationError?.(error); }
        finally { if (!scope.disposed) button.disabled = false; }
      } }
    }, scope) : null;
    const resource = row.edit ? renderProfileResourceEditor(row, actor, commands, scope) : null;
    const inlineEquipment = row.equipment?.editControl === "toggle";
    const equipment = row.equipment?.edit ? inlineEquipment
      ? renderProfileResourceEditor({ ...row.equipment, label: row.label }, actor, commands, scope)
      : node("div", { className: "mc-profile-labelled-control", children: [
      renderProfileResourceEditor({ ...row.equipment, label: `${row.equipment.label}: ${row.label}` }, actor, commands, scope)
    ] }) : null;
    let ingredient;
    if (row.ingredient?.edit) {
      const selected = row.ingredient.edit.choices.find(choice => choice.value === row.ingredient.value);
      const label = `${row.ingredient.label}: ${row.label}`;
      const picker = renderProfileTooltip({ label, tooltip: [{ label, bullets: [] }] }, `${prefix}-ingredient-${row.id}`, scope);
      picker.tooltip.setAttribute("role", "dialog");
      picker.tooltip.classList.add("mc-profile-ingredient-picker");
      picker.tooltip.replaceChildren(node("strong", { text: label }),
        renderProfileResourceEditor({ ...row.ingredient, label }, actor, commands, scope));
      picker.tooltip.querySelector("select").autofocus = true;
      picker.trigger.className = "mc-profile-ingredient-trigger";
      picker.trigger.dataset.profileIngredient = row.id;
      picker.trigger.setAttribute("aria-label", `${label}: ${selected?.label ?? localizedText(commands.localize, "None", "None")}`);
      picker.trigger.setAttribute("title", picker.trigger.getAttribute("aria-label"));
      picker.trigger.setAttribute("aria-haspopup", "dialog");
      picker.trigger.setAttribute("aria-controls", picker.tooltip.id);
      picker.trigger.removeAttribute("aria-describedby");
      picker.trigger.replaceChildren(vectorIcon("0 0 24 24", [
        { tag: "path", attrs: { d: "M9 3h6m-5 0v6l-6 10a1.3 1.3 0 0 0 1 2h14a1.3 1.3 0 0 0 1-2L14 9V3M7 15h10", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" } }
      ]), node("span", { text: row.ingredient.quantity ?? "–" }));
      scope.listen(picker.tooltip.querySelector("select"), "change", () => picker.tooltip.hidePopover());
      ingredient = picker;
    }
    if (row.descriptionToggle === "name") {
      const descriptionKey = `${active.id}:spell-description:${row.id}`;
      const lostLabel = localizedText(commands.localize, "MIKELANDIA_CONTROLS.Panels.Lost", "Lost");
      const lossControl = row.lossAction ? node("label", { className: "mc-profile-spell-loss", children: [
        node("input", { attrs: { type: "checkbox", checked: row.lost === true, "aria-label": `${lostLabel}: ${row.label}` },
          dataset: { profileSpellLoss: row.id },
          on: { change: async event => {
            const input = event.currentTarget;
            input.disabled = true;
            try { await commands.execute(ACTOR_COMMANDS.EXECUTE_PROFILE_ACTION, {
              actorSourceUuid: actor.sourceUuid, actionId: row.lossAction.id, actionRevision: row.lossAction.revision
            }); } catch (error) {
              input.checked = row.lost === true;
              if (!scope.disposed) commands.reportCharacterMutationError?.(error);
            } finally { if (!scope.disposed) input.disabled = false; }
          } }
        }, scope), node("span", { text: lostLabel })
      ] }) : null;
      if (row.action) {
        label.replaceChildren(icon(row.action.icon ?? "fa-dice"));
        label.setAttribute("aria-label", `${row.action.icon === "fa-lightbulb" ? localizedText(commands.localize, "Toggle", "Toggle") : localizedText(commands.localize, "Roll", "Roll")} ${row.label}`);
      }
      if (!row.action && row.showCastButton) label = node("button", {
        className: "mc-profile-action", attrs: { type: "button", disabled: true, "aria-label": `${localizedText(commands.localize, "Cast", "Cast")} ${row.label}` },
        children: [icon("fa-dice")]
      });
      const disclosure = node("details", { className: "mc-profile-description mc-profile-spell-description", children: [
        node("summary", { attrs: { title: row.label }, children: [node(row.lost ? "s" : "span", { text: row.label })] }),
        row.details?.length ? node("div", { className: "mc-profile-spell-details", children: row.details.map(text => node("span", { text })) }) : null,
        renderEnrichedDescription(row.description ?? "", "", descriptionOptions).content, lossControl
      ] });
      if (row.lossAction) bindSection(disclosure, disclosure.querySelector("summary"), descriptionKey);
      return node("div", { className: `mc-profile-row mc-profile-spell-row${grouped || row.value === undefined ? " mc-profile-spell-no-value" : ""}`, dataset: { profileField: row.id }, children: [
        node("dt", { children: [disclosure, row.sourceLabel ? node("span", { className: "mc-profile-spell-source", text: row.sourceLabel }) : null] }),
        node("dd", { children: [grouped || row.value === undefined ? null : node("span", { text: `${row.valueLabel ?? ""} ${valueText(row)}`.trim() }), ingredient?.trigger, row.action || row.showCastButton ? label : null] }), ingredient?.tooltip
      ] });
    }
    const properties = row.properties?.length ? node("details", { className: "mc-profile-description mc-profile-properties", children: [
      node("summary", { text: "Qualities & Flaws" }),
      ...row.properties.map(property => node("div", { className: "mc-profile-property", children: [
        node("strong", { text: property.label }), renderEnrichedDescription(property.description, "", { ...descriptionOptions, fragment: true }).content
      ] }))
    ] }) : null;
    const heading = node("dt", { className: "mc-profile-item-name", children: [label, secondary] });
    const removal = row.removalAction ? node("button", {
      className: "mc-profile-item-delete", children: [icon("fa-trash-can")],
      attrs: { type: "button", "aria-label": `Delete ${row.label}`, title: `Delete ${row.label}`, "data-profile-delete": row.id },
      on: { click: async event => {
        const button = event.currentTarget;
        if (button.disabled || scope.disposed) return;
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        try {
          await commands.execute(ACTOR_COMMANDS.EXECUTE_PROFILE_ACTION, {
            actorSourceUuid: actor.sourceUuid, actionId: row.removalAction.id, actionRevision: row.removalAction.revision
          });
        } catch (error) { if (!scope.disposed) commands.reportCharacterMutationError?.(error); }
        finally { if (!scope.disposed) { button.disabled = false; button.setAttribute("aria-busy", "false"); } }
      } }
    }, scope) : null;
    const lock = secondary && resource?.querySelector('[data-profile-counter-lock]');
    if (lock) heading.append(lock);
    const itemQuantity = row.edit?.id.startsWith("quantity:") && row.quantityControls === "edit";
    return node("div", { className: `mc-profile-row${equipmentColumn ? " mc-profile-equipment-row" : ""}`, dataset: { profileField: row.id }, children: [
      heading, row.value === undefined || (row.edit && row.editControl === "counter") || (row.edit?.id.startsWith("quantity:") && !itemQuantity) || row.edit?.id.startsWith("coin-") ? null : node("dd", { className: removal || itemQuantity ? "mc-profile-item-value" : "", children: [
        row.valueLabel ? node("span", { className: "mc-profile-value-label", text: `${row.valueLabel} ` }) : null,
        itemQuantity ? resource : node("span", { text: `${row.valuePrefix ?? ""}${valueText(row)}` }), inlineEquipment ? equipment : null, removal
      ] }), description, properties, itemQuantity ? null : resource, inlineEquipment ? null : equipment
    ] });
  };
  // Keep related small sections together, with the last card using spare width.
  // Larger collections retain the full sheet width for their own responsive rows.
  const sections = active.id === "notes" && !actor.notesAfterSections ? [renderNotes()] : [];
  if (characterHasTargets(actor, active.id)) {
    const targets = renderTargets({ targeting: state.targeting, commands, scope });
    if (targets) sections.push(targets);
  }
  let summary;
  const appendSections = (entries, destination, nested = false) => {
    for (const section of entries) {
      if (section.kind === "group") {
        summary = null;
        const body = node("div", { className: "mc-profile-group-content" });
        appendSections(section.sections, body, true);
        const heading = section.collapsible ? node("summary", { children: [node("h3", { text: section.label })] }) : node("h3", { text: section.label });
        const group = node(section.collapsible ? "details" : "section", { className: "mc-profile-group mc-profile-section", dataset: { profileSection: section.id }, children: [heading, body] });
        if (section.collapsible) {
          const key = `${active.id}:${section.id}`;
          group.open = presentation.openSections.has(key);
          bindDetailsDisclosure(group, heading, open => {
            if (open) presentation.openSections.add(key); else presentation.openSections.delete(key);
          }, scope);
        }
        if (nested) destination.append(group); else destination.push(group);
        continue;
      }
      if (section.kind === "conditions") {
        summary = null;
        sections.push(renderProfileConditions(section, actor, commands, scope, presentation));
        continue;
      }
      const compact = !section.fullWidth && section.layout !== "table" && ["values", "counters"].includes(section.kind) && section.rows.length === 1;
      const inventorySection = inventory && !actor.profileInventoryTab && section.id === "gear";
      const equipmentSection = section.rows.some(row => row.equipment?.edit);
      const equipmentLabel = section.rows.find(row => row.equipment?.edit && row.equipment.editControl !== "toggle")?.equipment.label;
      const heading = [node("h3", { text: section.label }), ...(section.summary ?? []).map(row => node("span", {
        className: "mc-profile-section-metric", dataset: { profileMetric: row.id }, text: `${row.label} ${valueText(row)}`
      }))];
      let disclosure;
      if (section.disclosure) {
        const key = `${active.id}:${section.id}`;
        const summary = node("summary", { text: section.disclosure.label });
        disclosure = node("details", { className: "mc-profile-description", children: [summary, node("p", { text: section.disclosure.text })] });
        disclosure.open = presentation.openSections.has(key);
        bindDetailsDisclosure(disclosure, summary, open => {
          if (open) presentation.openSections.add(key); else presentation.openSections.delete(key);
        }, scope);
      }
      const sectionHeading = (compact || section.fullWidth) && section.label === section.rows[0].label && !section.summary?.length ? null
        : node(section.collapsible ? "summary" : "header", { className: "mc-profile-section-heading", children: [
          ...(inventorySection ? [node("div", { className: "mc-profile-section-title", children: heading }), inventory.button] : heading),
          equipmentLabel ? node("span", { className: "mc-profile-equipment-heading", text: equipmentLabel }) : null,
          ...(section.controls ?? []).filter(row => row.edit).map(row => {
            const reference = row.tooltip ? renderProfileTooltip(row, `${prefix}-control-${row.id}-tooltip`, scope) : null;
            return node("div", { className: "mc-profile-labelled-control", children: [
              reference?.trigger ?? node("span", { text: row.label }), renderProfileResourceEditor(row, actor, commands, scope), reference?.tooltip
            ] });
          })
        ] });
      const rows = section.groupByValue ? [...new Set(section.rows.map(row => row.value))].map(value => {
        const group = section.rows.filter(row => row.value === value);
        const heading = node(section.collapsibleTiers ? "summary" : "h4", { text: `${group[0].valueLabel ?? ""} ${valueText(group[0])}`.trim() });
        const tier = node(section.collapsibleTiers ? "details" : "div", { className: "mc-profile-tier", dataset: { profileTier: value }, children: [
          heading,
          node("dl", { children: group.map(row => renderRow(row, false, true)) })
        ] });
        if (section.collapsibleTiers) bindSection(tier, heading, `${active.id}:${section.id}:tier:${value}`, true);
        return tier;
      }) : [node("dl", { children: section.rows.map(row => renderRow(section.layout === "actions" ? { ...row, value: undefined } : row, Boolean(equipmentLabel))) })];
      let columnHeadings;
      if (section.columns) {
        columnHeadings = node("div", { className: "mc-profile-column-headings", attrs: { "aria-hidden": "true" } });
        const list = rows[0];
        let count = 0;
        const syncHeadings = () => {
          const tracks = getComputedStyle(list).gridTemplateColumns.split(" ").filter(track => parseFloat(track) > 0);
          const next = tracks.length || 1;
          columnHeadings.style.gridTemplateColumns = tracks.join(" ") || "1fr";
          if (next === count) return;
          count = next;
          columnHeadings.replaceChildren(...Array.from({ length: count }, () => node("div", {
            className: "mc-profile-column-heading", children: [node("span"), ...section.columns.map(column => node("span", { text: column.label }))]
          })));
        };
        const observer = new ResizeObserver(syncHeadings);
        observer.observe(list);
        scope.own(() => observer.disconnect());
      }
      const element = node(section.collapsible ? "details" : "section", {
        className: `mc-profile-section mc-profile-${section.kind}${section.fullWidth ? " mc-profile-section-full-width" : ""}${section.collapsible ? " mc-profile-inventory-disclosure" : ""}${equipmentSection ? " mc-profile-equipment-section" : ""}${section.columns ? " mc-profile-column-section" : ""}${section.layout === "inline" ? " mc-profile-section-inline" : section.layout === "table" ? " mc-profile-section-table" : section.layout === "rows" ? " mc-profile-section-rows" : section.layout === "actions" ? " mc-profile-section-actions" : ""}`, dataset: { profileSection: section.id },
        children: [sectionHeading, columnHeadings, inventorySection ? inventory.body : null, ...(section.kind === "text" ? [section.richText
          ? renderEnrichedDescription(section.text, "", { gateway: commands.descriptions, uuid: actor.sourceUuid, scope, fragment: true }).content
          : node("p", { text: section.text })] : rows), disclosure]
      });
      if (section.collapsible && sectionHeading) {
        const key = `${active.id}:${section.id}`;
        bindSection(element, sectionHeading, key, section.defaultOpen);
      }
      if (nested) { destination.append(element); }
      else if (compact) {
        if (!summary) { summary = node("div", { className: `mc-profile-summary${active.summaryLayout === "counter-pairs" ? " mc-profile-summary-triple mc-profile-summary-counter-pairs" : ["paired", "triple"].includes(active.summaryLayout) ? ` mc-profile-summary-${active.summaryLayout}` : ""}` }); sections.push(summary); }
        summary.append(element);
      } else { summary = null; sections.push(element); }
    }
  };
  appendSections(active.sections, sections);
  if (active.id === "allies") {
    const presentations = presentation.allies ??= new Map();
    for (const ally of actor.allies) {
      const hp = ally.panels.flatMap(tab => tab.sections).find(section => section.id === "hp")?.rows[0];
      const heading = node("summary", { className: "mc-ally-heading", children: [node("span", { text: ally.name, attrs: { title: ally.name } }),
        hp ? node("span", { className: "mc-ally-health", text: `HP ${valueText(hp)}` }) : null] });
      if (!presentations.has(ally.sourceUuid)) presentations.set(ally.sourceUuid, { openSections: new Set() });
      const allyCommands = { ...commands, execute: (name, payload) => commands.executeAllyCommand
        ? commands.executeAllyCommand(name, payload) : Promise.reject(new Error("Ally actions are unavailable in saved copies.")) };
      const group = node("details", { className: "mc-profile-section mc-ally", dataset: { allySource: ally.sourceUuid }, children: [heading,
        ...renderProfilePanels(ally, { ...state, characterTab: ally.panels[0]?.id }, allyCommands, scope, null, presentations.get(ally.sourceUuid), true)] });
      bindSection(group, heading, `allies:${ally.sourceUuid}`);
      sections.push(group);
    }
    for (const uuid of presentations.keys()) if (!actor.allies.some(ally => ally.sourceUuid === uuid)) presentations.delete(uuid);
  }
  if (active.id === "notes" && actor.notesAfterSections) sections.push(renderNotes());
  return [
    ...(embedded ? [] : [node("nav", { className: "mc-profile-tabs", attrs: { role: "tablist" }, children: tabs.map(tab => node("button", {
      text: tab.label,
      attrs: { type: "button", role: "tab", id: `${prefix}-tab-${tab.id}`, "aria-controls": `${prefix}-panel-${tab.id}`,
        "aria-selected": String(tab === active), "data-profile-tab": tab.id },
      on: { click: () => commands.selectCharacterTab(tab.id) }
    }, scope)) })]),
    node("div", { className: "mc-profile-content", dataset: { profileId: actor.profileId }, attrs: embedded ? { role: "group", "aria-label": actor.name } : { role: "tabpanel", id: `${prefix}-panel-${active.id}`,
      "aria-labelledby": `${prefix}-tab-${active.id}` }, children: [
        inventory && actor.profileInventoryTab ? node("section", { className: "mc-profile-section mc-profile-inventory-tools", children: [inventory.button, inventory.body] }) : null,
        ...sections
      ] })
  ];
}
