import { localizeFoundry } from "../foundry/settings/localization.mjs";
import { localizedText } from "../ui/primitives/localized-text.mjs";

const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const validId = value => typeof value === "string" && /^[a-z][a-z0-9-]{0,63}$/u.test(value);

/** Read code-owned mappings only. Paths never become update payloads or methods. */
export function readProfilePath(document, path) {
  if (typeof path !== "string") return undefined;
  const keys = path.split(".");
  if (keys.some(key => !/^[a-zA-Z0-9_-]+$/u.test(key) || FORBIDDEN_KEYS.has(key))) return undefined;
  try { return keys.reduce((value, key) => value?.[key], document); }
  catch { return undefined; }
}

/** Shared prepared-value projection with explicitly supplied native actions. */
export function createProfilePanels(actor, profile, { localize = localizeFoundry, ...context } = {}) {
  const actions = new Map((Array.isArray(context.actions) ? context.actions : []).filter(action =>
    action && typeof action.id === "string" && typeof action.revision === "string").map(action => [action.id, action]));
  const actionFor = id => actions.has(id) ? { action: Object.freeze({ id, revision: actions.get(id).revision,
    ...(typeof actions.get(id).active === "boolean" ? { active: actions.get(id).active } : {}),
    ...(actions.get(id).icon === "fa-lightbulb" ? { icon: "fa-lightbulb" } : {}) }) } : {};
  const edits = new Map((Array.isArray(context.edits) ? context.edits : []).filter(edit => edit && typeof edit.id === "string" && /^(?:[a-z][a-z0-9-]{0,63}|(?:quantity|equipped|ingredient):[a-zA-Z0-9_-]{1,128})$/u.test(edit.id)
    && typeof edit.revision === "string" && ["integer", "number", "boolean", "choice"].includes(edit.kind)).map(edit => [edit.id, edit]));
  const editFor = (id, value) => {
    const edit = edits.get(id);
    if (!edit || edit.value !== value) return {};
    return { edit: Object.freeze({ id, revision: edit.revision, kind: edit.kind,
      ...(["integer", "number", "choice"].includes(edit.kind) ? { min: edit.min, ...(edit.max !== undefined ? { max: edit.max } : {}),
        ...(Array.isArray(edit.choices) ? { choices: Object.freeze(edit.choices.map(choice => Object.freeze({ value: choice.value, label: String(choice.label) }))) } : {}) } : {}) }) };
  };
  const label = entry => typeof entry.label === "string" && entry.label.trim()
    ? localizedText(localize, entry.labelKey ?? entry.label, entry.label) : "";
  const enabled = entry => {
    try { return entry.when === undefined || (typeof entry.when === "function" && entry.when(context, actor) === true); }
    catch { return false; }
  };
  const scalar = (value, format = "number") => format === "number"
    ? typeof value === "number" && Number.isFinite(value)
    : format === "boolean" ? typeof value === "boolean"
      : format === "display" ? (typeof value === "number" && Number.isFinite(value)) || (typeof value === "string" && value.trim().length > 0)
      : format === "text" && typeof value === "string" && value.trim().length > 0;
  const tooltipFor = entry => {
    try {
      const groups = entry.readTooltip?.(actor, context);
      if (!Array.isArray(groups)) return {};
      const tooltip = Object.freeze(groups.filter(group => scalar(group?.label, "text") && Array.isArray(group.bullets))
        .map(group => Object.freeze({ label: label(group), bullets: Object.freeze(group.bullets.filter(text => scalar(text, "text"))) })));
      return tooltip.length ? { tooltip } : {};
    } catch { return {}; }
  };
  const rows = entries => {
    const seen = new Set();
    return Object.freeze((Array.isArray(entries) ? entries : []).flatMap(entry => {
      if (!entry || !validId(entry.id) || seen.has(entry.id) || !enabled(entry) || !label(entry)) return [];
      let value;
      try { value = typeof entry.read === "function" ? entry.read(actor, context) : readProfilePath(actor, entry.path); }
      catch { return []; }
      const columns = entry.columns?.map(column => {
        const value = readProfilePath(actor, column.path);
        return Object.freeze({ id: column.id, label: label(column), ...(scalar(value) ? { value } : {}) });
      });
      if (!scalar(value, entry.format) && !columns?.some(column => column.value !== undefined)) return [];
      seen.add(entry.id);
      const max = entry.readMax ? entry.readMax(actor, context) : entry.maxPath ? readProfilePath(actor, entry.maxPath) : undefined;
      return [Object.freeze({ id: entry.id, label: label(entry), value, format: entry.format ?? "number",
        ...(columns ? { columns: Object.freeze(columns) } : {}),
        ...tooltipFor(entry),
        ...(entry.editControl === "checkbox" && entry.format === "boolean" ? { editControl: "checkbox" } : {}),
        ...(entry.editControl === "counter" ? { editControl: "counter" } : {}),
        ...actionFor(entry.actionId),
        ...(actions.has(entry.secondaryActionId) ? { secondaryAction: Object.freeze({ ...actionFor(entry.secondaryActionId).action,
          label: actions.get(entry.secondaryActionId).label,
          icon: ["fa-bed"].includes(actions.get(entry.secondaryActionId).icon) ? actions.get(entry.secondaryActionId).icon : "fa-dice" }) } : {}),
        ...editFor(entry.editId, value),
        ...(typeof value === "number" && typeof max === "number" && Number.isFinite(max) ? { max } : {}) })];
    }));
  };
  const section = entry => {
    if (!entry || !validId(entry.id) || !enabled(entry) || !label(entry)) return null;
    if (entry.kind === "group") {
      const children = (entry.sections ?? []).map(section).filter(Boolean);
      return children.length ? Object.freeze({ id: entry.id, label: label(entry), kind: "group", collapsible: entry.collapsible === true, sections: Object.freeze(children) }) : null;
    }
    if (["values", "counters"].includes(entry.kind)) {
      const projected = rows(entry.fields);
      let disclosure;
      try {
        const text = entry.disclosure?.read?.(actor, context);
        if (scalar(text, "text") && label(entry.disclosure)) disclosure = Object.freeze({ label: label(entry.disclosure), text });
      } catch { /* Missing native data leaves the disclosure unavailable. */ }
      return projected.length ? Object.freeze({ id: entry.id, label: label(entry), kind: entry.kind, rows: projected, summary: rows(entry.summary), controls: rows(entry.controls),
        ...(entry.columns ? { columns: Object.freeze(entry.columns.map(column => Object.freeze({ id: column.id, label: label(column) }))) } : {}),
        ...(entry.fullWidth === true ? { fullWidth: true } : {}),
        ...(disclosure ? { disclosure } : {}),
        ...(["inline", "table", "actions"].includes(entry.layout) ? { layout: entry.layout } : {}) }) : null;
    }
    if (entry.kind === "text") {
      const value = readProfilePath(actor, entry.path);
      return scalar(value, "text") ? Object.freeze({ id: entry.id, label: label(entry), kind: "text", text: value }) : null;
    }
    if (entry.kind === "items" && Array.isArray(entry.itemTypes)) {
      let items;
      try {
        const source = typeof entry.readItems === "function" ? entry.readItems(actor, context) : readProfilePath(actor, entry.collectionPath);
        items = Array.from(source?.contents ?? source ?? []);
      } catch { return null; }
      const projected = [];
      const seen = new Set();
      for (const item of items) {
        try {
          if (!entry.itemTypes.includes(item?.type) || item.visible === false
            || (entry.include && entry.include(item, context, actor) !== true)) continue;
          const id = String(item.id ?? "");
          const name = readProfilePath(item, entry.namePath ?? "name");
          const value = typeof entry.readValue === "function" ? entry.readValue(item, context, actor) : readProfilePath(item, entry.valuePath);
          if (!id || seen.has(id) || !scalar(name, "text") || ((entry.valuePath !== undefined || typeof entry.readValue === "function") && !scalar(value, entry.format))) continue;
          seen.add(id);
          const properties = typeof entry.readProperties === "function" ? entry.readProperties(item, context, actor) : [];
          projected.push(Object.freeze({ id, label: name, value, format: entry.format ?? "number",
            ...(entry.columns ? { columns: Object.freeze(entry.columns.map(column => {
              const value = column.read(item, context, actor);
              return Object.freeze({ id: column.id, label: label(column), ...(scalar(value) ? { value } : {}) });
            })) } : {}),
            ...(entry.numericEditorLayout === "stacked" ? { numericEditorLayout: "stacked" } : {}),
            ...(typeof entry.readDetails === "function" ? { details: Object.freeze(entry.readDetails(item, context, actor).filter(value => typeof value === "string")) } : {}),
            ...(entry.editControl === "checkbox" && entry.format === "boolean" ? { editControl: "checkbox" } : {}),
            ...(entry.readLost ? { lost: entry.readLost(item) === true } : {}),
            ...(entry.showCastButton === true ? { showCastButton: true } : {}),
            ...(entry.lossActionIdPrefix && actions.has(`${entry.lossActionIdPrefix}:${id}`)
              ? { lossAction: actionFor(`${entry.lossActionIdPrefix}:${id}`).action } : {}),
            ...(entry.removalActionIdPrefix && actions.has(`${entry.removalActionIdPrefix}:${id}`)
              ? { removalAction: actionFor(`${entry.removalActionIdPrefix}:${id}`).action } : {}),
            ...(entry.readSourceLabel ? { sourceLabel: String(entry.readSourceLabel(item) ?? "") } : {}),
            ...((typeof readProfilePath(item, entry.descriptionPath) === "string" || properties?.length)
              ? { descriptionUuid: String(item.uuid ?? `${actor.uuid}.Item.${id}`) } : {}),
            ...(["name", "item-name"].includes(entry.descriptionToggle) ? { descriptionToggle: entry.descriptionToggle } : {}),
            ...(Array.isArray(properties) && properties.length ? { properties: Object.freeze(properties.filter(property => scalar(property?.label, "text")).map(property => Object.freeze({
              label: property.label, description: typeof property.description === "string" ? property.description : "", kind: property.kind === "flaw" ? "flaw" : "quality"
            }))) } : {}),
            ...(typeof readProfilePath(item, entry.descriptionPath) === "string" ? { description: readProfilePath(item, entry.descriptionPath) } : {}),
            ...(entry.descriptionDisplay === "tooltip" ? { descriptionDisplay: "tooltip" } : {}),
            ...(typeof entry.valueLabel === "string" && entry.valueLabel.trim() ? { valueLabel: localizedText(localize, entry.valueLabelKey ?? entry.valueLabel, entry.valueLabel) } : {}),
            ...(typeof entry.valuePrefix === "string" ? { valuePrefix: entry.valuePrefix } : {}),
            ...(entry.ingredientEditable && edits.has(`ingredient:${id}`) ? { ingredient: Object.freeze({
              label: localizedText(localize, "Ingredient", "Ingredient"), value: edits.get(`ingredient:${id}`).value,
              quantity: edits.get(`ingredient:${id}`).quantity,
              ...editFor(`ingredient:${id}`, edits.get(`ingredient:${id}`).value)
            }) } : {}),
            ...(entry.quantityEditable ? editFor(`quantity:${id}`, value) : {}),
            ...(entry.quantityEditable && entry.quantityControls === "edit" ? { quantityControls: "edit" } : {}),
            ...(entry.equipmentEditable && edits.has(`equipped:${id}`) ? { equipment: Object.freeze({
              id: `equipped:${id}`, label: edits.get(`equipped:${id}`).choices ? localizedText(localize, "Equipment", "Equipment") : localizedText(localize, "Equipped", "Equipped"), value: edits.get(`equipped:${id}`).value,
              format: edits.get(`equipped:${id}`).kind === "boolean" ? "boolean" : "number", editControl: entry.equipmentControl === "toggle" ? "toggle" : "checkbox",
              ...editFor(`equipped:${id}`, edits.get(`equipped:${id}`).value)
            }) } : {}),
            ...actionFor(validId(entry.actionIdPrefix) ? `${entry.actionIdPrefix}:${id}` : undefined) }));
        } catch { /* A malformed item cannot expose extra fields or break a section. */ }
      }
      projected.sort(entry.compareRows ?? ((a, b) => a.label.localeCompare(b.label)));
      return projected.length || entry.keepEmpty === true ? Object.freeze({ id: entry.id, label: label(entry), kind: "items", rows: Object.freeze(projected), summary: rows(entry.summary),
        ...(entry.columns ? { columns: Object.freeze(entry.columns.map(column => Object.freeze({ id: column.id, label: label(column) }))) } : {}),
        ...(entry.groupByValue === true ? { groupByValue: true } : {}),
        ...(entry.collapsibleTiers === true ? { collapsibleTiers: true } : {}),
        ...(entry.defaultOpen === true ? { defaultOpen: true } : {}),
        ...(entry.collapsible === true ? { collapsible: true } : {}),
        ...(entry.layout === "rows" ? { layout: "rows" } : {}) }) : null;
    }
    return null;
  };
  const seenTabs = new Set();
  const tabs = [];
  for (const tab of Array.isArray(profile?.tabs) ? profile.tabs : []) {
    if (!tab || !validId(tab.id) || seenTabs.has(tab.id) || !enabled(tab) || !label(tab)) continue;
    const seenSections = new Set();
    const sections = (Array.isArray(tab.sections) ? tab.sections : []).flatMap(entry => {
      const result = section(entry);
      if (!result || seenSections.has(result.id)) return [];
      seenSections.add(result.id);
      return [result];
    });
    if (!sections.length) continue;
    seenTabs.add(tab.id);
    tabs.push(Object.freeze({ id: tab.id, label: label(tab), sections: Object.freeze(sections),
      ...(["paired", "triple", "counter-pairs"].includes(tab.summaryLayout) ? { summaryLayout: tab.summaryLayout } : {}) }));
  }
  return Object.freeze(tabs);
}
