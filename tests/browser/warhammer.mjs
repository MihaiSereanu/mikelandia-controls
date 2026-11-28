import { createFoundrySessionGateway } from "/src/foundry/session/session-gateway.mjs";
import { createFoundryCommandGateway } from "/src/foundry/commands/command-gateway.mjs";
import { enableMobileApplications } from "/src/foundry/presentation/mobile-presentation.mjs";
import { renderCharacters } from "/src/features/characters/presenter.mjs";
import { createTaskScope } from "/src/kernel/lifecycle/task-scope.mjs";
import { createHooks } from "/tests/helpers/foundry.mjs";
import {
  createWarhammerActor,
  createWarhammerGame,
  addWarhammerMagic,
  addWarhammerConditions,
} from "/tests/helpers/warhammer.mjs";

const checks = [];
const check = (name, condition) => {
  if (!condition) throw new Error(name);
  checks.push(name);
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 30));
const scope = createTaskScope("browser-warhammer");
try {
  const params = new URLSearchParams(location.search);
  const initial5e = true;
  if (params.has("native-assets")) {
    // Exercise the installed core button defaults without importing unrelated
    // page typography into this focused system fixture.
    const nativeResponse = await fetch("/native-fixture/foundry2.css");
    check(
      "native Foundry stylesheet available for condition buttons",
      nativeResponse.ok,
    );
    const nativeButtonRule = (await nativeResponse.text()).match(
      /a\.button,\s*button\s*\{[^}]+\}/u,
    )?.[0];
    check("native Foundry button defaults found", Boolean(nativeButtonRule));
    const nativeStyles = document.createElement("style");
    nativeStyles.textContent = `@layer modules { ${nativeButtonRule} }`;
    document.head.prepend(nativeStyles);
    const font = new FontFace(
      "Native fixture icons",
      'url("/native-fixture/fa-solid-900.woff2")',
      { weight: "900" },
    );
    document.fonts.add(await font.load());
    const style = document.createElement("style");
    style.textContent =
      '.mc-profile-secondary-action i, .mc-profile-action i { font-family: "Native fixture icons"; font-weight: 900; font-style: normal; } .mc-profile-secondary-action .fa-bed::before { content: "\\f236"; } .mc-profile-action .fa-dice::before { content: "\\f522"; }';
    document.head.append(style);
    const trashStyle = document.createElement("style");
    trashStyle.textContent = '.mc-profile-item-delete i, .mc-profile-equipment-toggle i { font-family: "Native fixture icons"; font-weight: 900; font-style: normal; } .mc-profile-item-delete .fa-trash-can::before { content: "\\f2ed"; } .mc-profile-equipment-toggle .fa-hand::before { content: "\\f256"; } .mc-profile-equipment-toggle .fa-backpack::before { content: "\\f5d4"; }';
    document.head.append(trashStyle);
  }
  let use5e = initial5e;
  if (params.has("unprotected")) document.querySelector("main").removeAttribute("data-mc-style-authority");
  document.querySelector("main").dataset.formFactor =
    params.get("layout") ?? "phone";
  if (params.has("large"))
    document
      .querySelector("main")
      .style.setProperty("font-size", "24px", "important");
  globalThis.Hooks = createHooks();
  const portrait =
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#38434f"/><circle cx="40" cy="27" r="15" fill="#b3bdc4"/><path d="M12 80V66a28 28 0 0 1 56 0v14" fill="#b3bdc4"/></svg>',
    );
  const actor = createWarhammerActor({ img: portrait });
  const equipmentToasts = [];
  globalThis.ui = { notifications: { info: (message, options) => equipmentToasts.push({ message, options }) } };
  const deletedItems = [];
  actor.deleteEmbeddedDocuments = async (type, ids) => {
    check("Deletion uses native embedded Item API", type === "Item" && ids.length === 1);
    const item = actor.items.find(item => item.id === ids[0]);
    deletedItems.push(item);
    actor.items.splice(actor.items.indexOf(item), 1);
    Hooks.emit("deleteItem", item, {});
    return [item];
  };
  actor.system.details = { status: { value: "Brass 3" } };
  actor.system.details.move = { value: 4, walk: "8", run: "16" };
  actor.system.details.experience = { current: 100, spent: 200, total: 300 };
  actor.system.autoCalc = { walk: true, run: true };
  actor.characteristics = { t: { bonus: 3 } };
  actor.itemTags = { skill: [] };
  const nativeWrites = [],
    nativeResourceEffects = [];
  let nativeWoundCalls = 0;
  actor.update = async (...args) => {
    nativeWrites.push(args);
    for (const [path, value] of Object.entries(args[0])) {
      if (
        !/^system\.status\.(?:(?:wounds|fortune|fate|corruption)\.value|momentum|mount\.mounted)$/u.test(
          path,
        )
      )
        throw new Error(`unexpected resource path ${path}`);
      const keys = path.split(".");
      keys.slice(0, -1).reduce((record, key) => record[key], actor)[
        keys.at(-1)
      ] = value;
      if (path === "system.status.corruption.value")
        nativeResourceEffects.push("corruption");
      if (path === "system.status.momentum")
        nativeResourceEffects.push("momentum");

    }
    Hooks.emit("updateActor", actor, args[0]);
    return actor;
  };
  actor.setWounds = (value) => {
    nativeWoundCalls++;
    return actor.update({ "system.status.wounds.value": value });
  };
  addWarhammerMagic(actor, use5e);
  const npc = createWarhammerActor({
    id: "npc",
    uuid: "Actor.npc",
    name: "Guard Captain",
    type: "npc",
    img: portrait,
  });
  for (const key of ["system", "items"])
    Object.defineProperty(npc, key, {
      get() {
        throw new Error("unmapped NPC data read");
      },
    });
  actor.items.push({
    id: "injection",
    type: "skill",
    name: '<img id="profile-injection" src=x onerror="window.profileInjected=true">',
    system: {
      total: { value: 10 },
      advanced: { value: "bsc" },
      grouped: { value: "noSpec" },
    },
  });
  globalThis.game = createWarhammerGame([actor, npc]);
  const conditionCalls = addWarhammerConditions(actor, game, Hooks);
  game.user.character = actor;
  game.settings.get = (namespace, key) =>
    namespace === "wfrp4e"
      ? key === "editionSettings"
        ? params.has("edition102") ? { tests: use5e ? "5e" : "4e" } : { use5e }
        : false
      : undefined;
  game.combat = {
    id: "combat",
    getCombatantByActor: (source) =>
      source === actor ? { id: "combatant", actor } : null,
  };
  game.i18n = {
    localize: (key) =>
      key === "TYPES.Actor.character"
        ? "Player Character"
        : key === "TYPES.Actor.npc"
          ? "Non-Player Character"
          : key,
  };
  const applications = enableMobileApplications(scope, {
    getExistingApplications: () => [],
    isNativeDialog: (app) => app?.fixtureNativeRoll === true,
  });
  let nativeDialog;
  const nativeRolls = [];
  const nativeSetups = [];
  let nativeAmmo = 4;
  class WarhammerRollDialogV2 extends EventTarget {}
  globalThis.warhammer = { apps: { WarhammerRollDialogV2 } };
  const setupTest = (kind, target, options = {}, context = {}) =>
    new Promise((resolve) => {
      nativeSetups.push({ kind, target, use5e, context, options });
      let settled = false;
      const dialog = Object.assign(new WarhammerRollDialogV2(), {
        actor,
        fixtureNativeRoll: true,
        options: Object.freeze({ modal: true, ...options }),
        element: document.createElement("section"),
        close() {
          this.element.remove();
          Hooks.emit("closeApplicationV2", this);
          if (!settled && this.options.resolveClose) {
            settled = true;
            resolve(undefined);
          }
          this.dispatchEvent(new Event("close"));
        },
      });
      dialog.resolve = resolve;
      const finish = (test) => {
        settled = true;
        dialog.submitted = true;
        resolve(test);
        dialog.close();
      };
      dialog.element.className = "application dialog";
      dialog.element.innerHTML =
        '<header class="window-header">Native Test<button type="button" data-action="close" aria-label="Close">X</button></header><form class="window-content"><label>Modifier <input name="modifier" type="number" value="0"></label><button type="button" data-native-roll>Roll</button><button type="button" data-native-cancel>Cancel</button></form>';
      dialog.element.querySelector("[data-native-roll]").onclick = () => {
        const modifier = Number(dialog.element.querySelector("input").value);
        finish({
          actor,
          roll: async () => {
            nativeRolls.push({ kind, target, use5e, modifier });
            if (kind === "weapon" && target.system.isRanged) nativeAmmo--;
            if (kind === "channel-spell")
              target.system.cn.SL = (target.system.cn.SL ?? 0) + 2;
            if (kind === "channel-wind")
              actor.system.status.channelling.value += 2;
            game.messages.push({
              id: `test-${nativeRolls.length}`,
              content: "Native test result",
            });
          },
        });
      };
      dialog.element.querySelector("[data-native-cancel]").onclick = () =>
        dialog.close();
      dialog.element.querySelector('[data-action="close"]').onclick = () =>
        dialog.close();
      document.body.append(dialog.element);
      Hooks.emit("renderApplicationV2", dialog, dialog.element);
      nativeDialog = dialog;
    });
  actor.setupCharacteristic = (key, context, options) =>
    setupTest("characteristic", key, options, context);
  actor.setupSkill = (skill, context, options) =>
    setupTest("skill", skill, options, context);
  actor.setupWeapon = (weapon, context, options) =>
    setupTest("weapon", weapon, options);
  actor.setupCast = (spell, context, options) =>
    setupTest("cast", spell, options);
  actor.setupChannelling = (wind, context, options) =>
    setupTest("channel-wind", wind, options);
  const commandGateway = createFoundryCommandGateway({
    getHooks: () => {
      throw new Error("D&D orchestration used by a Warhammer action");
    },
  });
  const session = createFoundrySessionGateway({
    capabilitiesForActor: commandGateway.capabilitiesForActor,
  });
  let state;
  let screen;
  let openedSource = "";
  let watchError;
  const notices = [];
  const commands = {
    reportCharacterMutationError: (error) => notices.push(error.message),
    localize: (key, fallback) =>
      game.i18n.localize(key) === key ? fallback : game.i18n.localize(key),
    openNativeActorEditor: async (request) => {
      openedSource = request.actorSourceUuid;
    },
    execute: (name, payload) =>
      commandGateway.execute(name, payload, {
        isCurrent: () =>
          !scope.disposed &&
          state.snapshot.selectedActorSourceUuid === payload.actorSourceUuid,
      }),
    selectCharacterTab: (tab) => {
      state = { ...state, characterTab: tab };
      screen.__mcUpdateCharacter({ state, commands });
    },
    selectActor: (uuid) => {
      state = { ...state, snapshot: session.selectCharacterSource(uuid) };
      screen.__mcUpdateCharacter({ state, commands });
    },
  };
  state = {
    characterTab: "overview",
    snapshot: session.watch(
      scope,
      (snapshot) => {
        state = { ...state, snapshot };
        screen.__mcUpdateCharacter({ state, commands });
      },
      (error) => {
        watchError = error;
      },
    ),
  };
  screen = renderCharacters({ state, commands, scope });
  const viewport = document.createElement("div");
  viewport.className = "mc-viewport";
  viewport.append(screen);
  document.querySelector("main").append(viewport);
  await tick();
  if (document.querySelector("main").dataset.formFactor === "phone") {
    const origin = viewport.getBoundingClientRect().top;
    check(
      "protected phone header reserves exactly four pixels",
      getComputedStyle(screen).paddingTop === "4px" &&
        Math.abs(
          screen
            .querySelector(".mc-native-sheet-identity")
            .getBoundingClientRect().top -
            origin -
            4,
        ) < 1,
    );
    check(
      "portrait and name both clear the content top",
      [".mc-native-sheet-identity img", ".mc-native-sheet-identity h2"].every(
        (selector) =>
          screen.querySelector(selector).getBoundingClientRect().top >=
          origin + 4,
      ),
    );
  }
  const clickTab = async (id) => {
    screen.querySelector(`[data-profile-tab="${id}"]`).click();
    await tick();
  };
  check(
    "portrait preserves the top of the image",
    getComputedStyle(screen.querySelector(".mc-native-sheet-identity img"))
      .objectPosition === "50% 0%",
  );
  const field = (id) => {
    const copy = screen
      .querySelector(`[data-profile-field="${id}"]`)
      ?.cloneNode(true);
    const counter = copy?.querySelector(".mc-profile-counter");
    if (counter) {
      const value = counter.querySelector("[data-profile-edit]").textContent;
      counter.remove();
      copy.append(value);
    }
    copy
      ?.querySelectorAll("[data-profile-resource]")
      .forEach((editor) => editor.remove());
    return copy;
  };
  const encumbranceFits = () => {
    const row = screen.querySelector('[data-profile-field="encumbrance"]');
    const label = row.querySelector("dt"),
      value = row.querySelector("dd");
    const range = document.createRange();
    range.selectNodeContents(label.querySelector("span"));
    const lines = [...range.getClientRects()].filter((rect) => rect.width > 0);
    const bounds = row.getBoundingClientRect(),
      labelBounds = label.getBoundingClientRect(),
      valueBounds = value.getBoundingClientRect();
    return (
      lines.length === 1 &&
      labelBounds.right <= valueBounds.left &&
      valueBounds.right <= bounds.right + 1 &&
      Math.abs(
        labelBounds.top +
          labelBounds.bottom -
          (valueBounds.top + valueBounds.bottom),
      ) < 2
    );
  };
  check(
    "profile provides native Main/Combat/Skills tabs",
    ["Main", "Combat", "Skills"].every((label) =>
      [...screen.querySelectorAll('[role="tab"]')].some(
        (tab) => tab.textContent === label,
      ),
    ),
  );
  check(
    "initial shared tab defaults to Main",
    screen.querySelector('[role="tab"][aria-selected="true"]').textContent ===
      "Main",
  );
  check(
    "native Wounds label and current/max are retained",
    field("wounds")?.textContent === "Wounds9 / 13",
  );
  check(
    "prepared characteristic totals are used",
    field("ws")?.querySelector('[data-profile-column="total"]')?.textContent === "41",
  );
  check(
    "zero Fortune remains visible",
    field("fortune")?.textContent === "Fortune0",
  );
  const cardRect = (id) =>
    screen
      .querySelector(`[data-profile-section="${id}"]`)
      .getBoundingClientRect();
  const woundsRect = cardRect("wounds"),
    corruptionRect = cardRect("corruption"),
    fateRect = cardRect("fate"),
    fortuneRect = cardRect("fortune");
  check(
    "Wounds and Corruption share the first resource row",
    Math.abs(woundsRect.top - corruptionRect.top) < 1 &&
      woundsRect.right <= corruptionRect.left,
  );
  check(
    "Fate and Fortune share the second resource row",
    Math.abs(fateRect.top - fortuneRect.top) < 1 &&
      fateRect.right <= fortuneRect.left &&
      fateRect.top >= Math.max(woundsRect.bottom, corruptionRect.bottom),
  );
  check(
    "paired card controls fit without overlap",
    ["wounds", "corruption", "fate", "fortune"].every((id) => {
      const card = cardRect(id);
      const controls = [
        ...screen
          .querySelector(`[data-profile-section="${id}"]`)
          .querySelectorAll(
            "[data-profile-counter-delta], [data-profile-edit]",
          ),
      ].map((button) => button.getBoundingClientRect());
      const overlap = (a, b) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const lock = screen
        .querySelector(
          `[data-profile-section="${id}"] [data-profile-counter-lock]`,
        )
        .getBoundingClientRect();
      const label = screen
        .querySelector(`[data-profile-section="${id}"] dt span`)
        .getBoundingClientRect();
      const bed = screen
        .querySelector(
          `[data-profile-section="${id}"] .mc-profile-secondary-action`,
        )
        ?.getBoundingClientRect();
      return (
        !overlap(lock, label) &&
        (!bed ||
          (!overlap(bed, label) &&
            !overlap(bed, lock) &&
            bed.width >= 44 &&
            bed.height >= 44)) &&
        controls.every(
          (rect, index) =>
            rect.left >= card.left &&
            rect.right <= card.right &&
            rect.width >= 44 &&
            rect.height >= 44 &&
            controls.slice(index + 1).every((other) => !overlap(rect, other)),
        )
      );
    }),
  );
  check(
    "four resource cards begin individually locked",
    ["wounds", "fortune", "fate", "corruption"].every((id) => {
      const row = screen.querySelector(`[data-profile-field="${id}"]`);
      return (
        row
          .querySelector("[data-profile-counter-lock]")
          .getAttribute("aria-pressed") === "true" &&
        [
          ...row.querySelectorAll(
            "[data-profile-counter-delta], [data-profile-edit]",
          ),
        ].every((button) => button.disabled)
      );
    }),
  );
  screen.querySelector('[data-profile-counter-lock="fate"]').click();
  check(
    "unlocking one card preserves other locks",
    !screen.querySelector('[data-profile-edit="fate"]').disabled &&
      screen.querySelector('[data-profile-edit="wounds"]').disabled,
  );
  screen.querySelector('[data-profile-counter-lock="fate"]').click();
  check(
    "XP shows Current Spent Total as a read-only table",
    ["xp-current", "xp-spent", "xp-total"]
      .map((id) => field(id)?.textContent)
      .join(",") === "Current100,Spent200,Total300" &&
      !screen.querySelector(
        '[data-profile-section="experience"] [data-profile-resource]',
      ),
  );
  const woundsLabel = screen.querySelector(
    '[data-profile-field="wounds"] dt > span',
  );
  const labelRange = document.createRange();
  labelRange.selectNodeContents(woundsLabel);
  check(
    "Wounds heading stays readable as a whole word",
    [...labelRange.getClientRects()].filter((rect) => rect.width > 0).length ===
      1,
  );
  const headingRects = [
    woundsLabel,
    screen.querySelector('[data-profile-action="rest"]'),
    screen.querySelector('[data-profile-counter-lock="wounds"]'),
  ].map((element) => element.getBoundingClientRect());
  check(
    "Wounds label bed and lock occupy one header row",
    headingRects.every(
      (rect) =>
        Math.abs(
          rect.top +
            rect.height / 2 -
            headingRects[0].top -
            headingRects[0].height / 2,
        ) < 1,
    ) &&
      headingRects.every(
        (rect, index) =>
          index === 0 || headingRects[index - 1].right <= rect.left + 1,
      ),
  );
  const centeredValues = (section) =>
    [
      ...screen.querySelectorAll(`[data-profile-section="${section}"] dd`),
    ].every((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const text = range.getBoundingClientRect(),
        cell = element.getBoundingClientRect();
      return (
        getComputedStyle(element).textAlign === "center" &&
        Math.abs(text.left + text.width / 2 - cell.left - cell.width / 2) < 1
      );
    });
  check(
    "XP values are centered within their cells",
    centeredValues("experience"),
  );
  const xpCells = [
    ...screen.querySelectorAll(
      '[data-profile-section="experience"] .mc-profile-row',
    ),
  ].map((element) => element.getBoundingClientRect());
  check(
    "XP remains a separate three-cell row below resource pairs",
    xpCells.every((rect) => Math.abs(rect.top - xpCells[0].top) < 1) &&
      xpCells[0].top >= Math.max(fateRect.bottom, fortuneRect.bottom),
  );
  check(
    "edition-specific Resolve visibility matches native sheet",
    !!field("resolve") === !use5e,
  );
  check(
    "resource inputs open only on deliberate Edit",
    !screen.querySelector(
      ".mc-profile-content input, .mc-profile-content textarea, .mc-profile-content [contenteditable]",
    ),
  );
  check(
    "D&D terminology is absent",
    !/Hit Points|Death Saves|Spell Slots|Attunement|Long Rest/.test(
      screen.textContent,
    ),
  );
  check(
    "Main fits the emulated viewport",
    screen.getBoundingClientRect().right <= innerWidth + 1,
  );
  check(
    "embedded chooser does not scroll the profile on mount",
    window.scrollY === 0,
  );
  if (!params.has("layout-only") && !params.has("profile-improvements") && !params.has("removal")) {
    const characteristicButton = screen.querySelector(
      '[data-profile-action="characteristic:ws"]',
    );
    characteristicButton.click();
    await tick();
    check(
      "Characteristic button opens an admitted native test dialog",
      nativeDialog?.element.classList.contains("mc-mobile-admitted-app") &&
        nativeSetups.at(-1).target === "ws",
    );
    check(
      "pending test prevents duplicate taps",
      characteristicButton.disabled &&
        characteristicButton.getAttribute("aria-busy") === "true",
    );
    check(
      "native test dialog fits the viewport",
      nativeDialog.element.getBoundingClientRect().left >= -1 &&
        nativeDialog.element.getBoundingClientRect().right <= innerWidth + 1,
    );
    nativeDialog.element.querySelector("input").focus();
    nativeDialog.element.querySelector("input").value = "7";
    nativeDialog.element.querySelector("[data-native-roll]").click();
    await tick();
    check(
      "native dialog input reaches the native roll",
      nativeRolls.length === 1 &&
        nativeRolls[0].modifier === 7 &&
        nativeRolls[0].use5e === use5e,
    );
    check(
      "native result stays in Chat",
      game.messages.length === 1 && !screen.querySelector(".mc-roll-result"),
    );
    characteristicButton.click();
    await tick();
    nativeDialog.element.querySelector("[data-native-cancel]").click();
    await tick();
    check(
      "native cancellation releases the button without rolling",
      !characteristicButton.disabled &&
        nativeRolls.length === 1 &&
        applications.admissions.size === 0,
    );
    for (const dismiss of ["header", "mobile"]) {
      characteristicButton.click();
      await tick();
      const reopened = nativeDialog;
      check(
        `${dismiss} dismissal can reopen the same action`,
        characteristicButton.disabled && reopened.element.isConnected,
      );
      if (dismiss === "header")
        reopened.element.querySelector('[data-action="close"]').click();
      else applications.admissions.closeTopmost();
      await tick();
      check(
        `${dismiss} dismissal releases the action silently`,
        !characteristicButton.disabled &&
          nativeRolls.length === 1 &&
          notices.length === 0,
      );
    }
    await clickTab("combat");
    check(
      "combat resource follows the edition",
      field("momentum")?.textContent === "MomentumActive",
    );
    check(
      "Combat starts with native Encumbrance current/max",
      screen.querySelector(".mc-profile-content [data-profile-section]").dataset
        .profileSection === "encumbrance" &&
        field("encumbrance")?.textContent === "Encumbrance4.5 / 8",
    );
    check(
      "Encumbrance is read-only",
      !screen.querySelector(
        '[data-profile-field="encumbrance"] [data-profile-resource]',
      ),
    );
    check(
      "Combat Encumbrance label and value fit on one line",
      encumbranceFits(),
    );
    check(
      "Combat movement table preserves native auto-calculated units",
      ["move", "walk", "run"].map((id) => field(id)?.textContent).join(",") ===
        "Move4,Walk8 yds,Run16 yds" &&
        !screen.querySelector(
          '[data-profile-section="movement"] [data-profile-resource]',
        ),
    );
    check(
      "movement values are centered within their cells",
      centeredValues("movement"),
    );
    if (use5e && innerWidth < 500)
      check(
        "phone Momentum stacks below Encumbrance",
        screen
          .querySelector('[data-profile-section="momentum"]')
          .getBoundingClientRect().top >=
          screen
            .querySelector('[data-profile-section="encumbrance"]')
            .getBoundingClientRect().bottom,
      );
    const penalty = () =>
      screen.querySelector('[data-profile-section="encumbrance"] details');
    const injuries = () =>
      screen.querySelector('[data-profile-section="injuries"]');
    check(
      "no penalty toggle or injury card without native data",
      !penalty() && !injuries(),
    );
    actor.system.status.encumbrance.state = 1.5;
    const fullInjuryNotes =
      "Keep the arm bound.\nRest daily. " +
      "Avoid strenuous use until recovered. ".repeat(12).trim();
    const injury = {
      id: "injury",
      name: "Broken Arm",
      type: "injury",
      parent: actor,
      system: {
        description: {
          value: `<p>Keep the arm <strong>bound.</strong></p><p><em>${fullInjuryNotes.split("\n")[1]}</em></p><span class="secret">Secret note</span><script>window.injuryInjected=true</script>`,
        },
        gmdescription: { value: "GM injury secret" },
        duration: { value: "1d10", permanent: false },
      },
    };
    actor.items.push(injury);
    Hooks.emit("updateActor", actor, {});
    await tick();
    check(
      "penalties start collapsed",
      penalty() &&
        !penalty().open &&
        penalty().querySelector("summary").textContent === "Penalties",
    );
    penalty().querySelector("summary").click();
    check("penalties expand on press", penalty().open);
    check("Combat no longer includes Injuries", !injuries());
    await clickTab("effects");
    check(
      "Effects includes Conditions followed by Injuries",
      [...screen.querySelectorAll(".mc-profile-content [data-profile-section]")]
        .slice(0, 2)
        .map((el) => el.dataset.profileSection)
        .join() === "conditions,injuries",
    );
    check(
      "Engaged is excluded from condition tracking",
      !screen.querySelector(
        '[data-condition-choice="engaged"], [data-condition-id="engaged"]',
      ),
    );
    const psychology = {
      id: "hatred",
      type: "psychology",
      name: "Hatred (Gabriella)",
      parent: actor,
      system: {
        description: {
          value: "Remember what happened in the village. ".repeat(12),
        },
      },
    };
    actor.items.push(psychology);
    const alignmentItems = [
      { id: "alignment-mutation", type: "mutation", name: "Big Eyes", parent: actor,
        system: { description: { value: "like whale" } } },
      { id: "alignment-disease", type: "disease", name: "Disease", parent: actor,
        system: { show: true, description: { value: "Ghoul fever" } } },
      { id: "alignment-no-notes", type: "psychology", name: "Fear", parent: actor, system: {} },
    ];
    actor.items.push(...alignmentItems);
    Hooks.emit("updateItem", psychology, {});
    await tick();
    await document.fonts.ready;
    const textBounds = element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect();
    };
    const alignmentRows = ["injury", "hatred", ...alignmentItems.map(item => item.id)]
      .map(id => screen.querySelector(`[data-profile-field="${id}"]`));
    for (const row of alignmentRows) {
      const name = textBounds(row.querySelector("dt > span"));
      const texts = [row.querySelector(".mc-profile-note-trigger"), row.querySelector("dd > span")]
        .filter(element => element?.textContent).map(textBounds);
      check(`${row.dataset.profileField} text shares the item-name baseline`,
        texts.every(bounds => Math.abs(bounds.bottom - name.bottom) < 1));
    }
    check("Effects item rows have equal heights with and without Notes",
      alignmentRows.every(row => Math.abs(row.getBoundingClientRect().height - alignmentRows[0].getBoundingClientRect().height) < 1));
    const hatred = screen.querySelector('[data-profile-field="hatred"]');
    const hatredName = hatred.querySelector("dt"),
      hatredNotes = hatred.querySelector(".mc-profile-note-trigger");
    const nameRange = document.createRange();
    nameRange.selectNodeContents(hatredName.firstElementChild);
    check(
      "Psychology name takes its natural single-line width",
      hatredName.textContent === "Hatred (Gabriella)" &&
        hatredName.scrollWidth <= hatredName.clientWidth + 1 &&
        getComputedStyle(hatredName).textOverflow !== "ellipsis" &&
        [...nameRange.getClientRects()].filter((rect) => rect.width > 0)
          .length === 1,
    );
    check(
      "only Notes shrink and ellipsize beside full item names",
      hatredNotes.scrollWidth > hatredNotes.clientWidth &&
        getComputedStyle(hatredNotes).textOverflow === "ellipsis" &&
        hatredName.getBoundingClientRect().right <=
          hatredNotes.getBoundingClientRect().left,
    );
    psychology.name =
      "Hatred (Gabriella and every inhabitant of the village of Wolfenburg) "
        .repeat(8)
        .trim();
    Hooks.emit("updateItem", psychology, {});
    await tick();
    const longRow = screen.querySelector('[data-profile-field="hatred"]');
    check(
      "oversized names remain single-line with local scrolling and tappable Notes",
      longRow.scrollWidth > longRow.clientWidth &&
        longRow.querySelector("dt").scrollWidth <=
          longRow.querySelector("dt").clientWidth + 1 &&
        longRow
          .querySelector(".mc-profile-note-trigger")
          .getBoundingClientRect().width >= 44 &&
        document.documentElement.scrollWidth <= innerWidth + 1,
    );
    actor.items.splice(actor.items.indexOf(psychology), 1);
    for (const item of alignmentItems) actor.items.splice(actor.items.indexOf(item), 1);
    Hooks.emit("updateActor", actor, {});
    await tick();
    const conditionPicker = screen.querySelector(
      ".mc-profile-condition-picker",
    );
    conditionPicker.scrollIntoView({ block: "center" });
    conditionPicker.click();
    await tick();
    const conditionMenu = screen.querySelector(".mc-profile-condition-menu");
    const menuBounds = conditionMenu.getBoundingClientRect();
    check(
      "condition menu leaves outside space and caps its height",
      conditionMenu.matches(":popover-open") &&
        menuBounds.height <= innerHeight / 2 + 1 &&
        menuBounds.left >= 16 &&
        menuBounds.right <= innerWidth - 16 &&
        menuBounds.top >= 16 &&
        menuBounds.bottom <= innerHeight - 16,
    );
    const choiceList = conditionMenu.querySelector(
      ".mc-profile-condition-choices",
    );
    check(
      "long condition choices scroll inside menu",
      choiceList.scrollHeight > choiceList.clientHeight &&
        getComputedStyle(choiceList).overflowY === "auto",
    );
    for (const theme of ["light", "dark"]) {
      const shell = document.querySelector("main"),
        original = shell.dataset.theme;
      shell.dataset.theme = theme;
      getComputedStyle(conditionPicker).color;
      conditionPicker
        .getAnimations()
        .forEach((animation) => animation.finish());
      check(
        `${theme} condition menu uses app colors`,
        getComputedStyle(conditionMenu).backgroundColor ===
          getComputedStyle(conditionPicker).backgroundColor &&
          getComputedStyle(conditionMenu).color ===
            getComputedStyle(conditionPicker).color,
      );
      if (original === undefined) delete shell.dataset.theme;
      else shell.dataset.theme = original;
    }
    conditionMenu.querySelector("header button").click();
    await tick();
    check(
      "condition Close dismisses and returns focus",
      !conditionMenu.matches(":popover-open") &&
        document.activeElement === conditionPicker,
    );
    conditionPicker.click();
    await tick();
    conditionPicker.click();
    await tick();
    check(
      "condition trigger toggles closed",
      !conditionMenu.matches(":popover-open") &&
        conditionPicker.getAttribute("aria-expanded") === "false",
    );
    let editedCondition;
    const chooseCondition = (id) => {
      editedCondition = id;
      screen.querySelector(".mc-profile-condition-picker").click();
      screen.querySelector(`[data-condition-choice="${id}"]`).click();
    };
    const conditionEditor = () =>
      screen.querySelector(`[data-condition-id="${editedCondition}"]`);
    chooseCondition("bleeding");
    check(
      "condition choice closes menu",
      !screen
        .querySelector(".mc-profile-condition-menu")
        .matches(":popover-open"),
    );
    check(
      "condition selection reveals zero without applying",
      conditionEditor().querySelector("output").value === "0" &&
        !actor.hasCondition("bleeding") &&
        conditionEditor().querySelector(".mc-profile-condition-controls button")
          .disabled &&
        !conditionEditor().querySelector("[data-condition-apply]"),
    );
    conditionEditor().querySelector('[aria-label="Increase Bleeding"]').click();
    await tick();
    check(
      "increment preserves selection and shows native condition action",
      actor.hasCondition("bleeding").conditionValue === 1 &&
        conditionEditor().querySelector("[data-condition-apply]"),
    );
    const picker = screen.querySelector(".mc-profile-condition-picker");
    const bounds = [
      ...conditionEditor().querySelectorAll(
        ".mc-profile-condition-name, output, button",
      ),
    ].map((element) => element.getBoundingClientRect());
    check(
      "picker stays separate above condition rows",
      picker.getBoundingClientRect().bottom <=
        conditionEditor().getBoundingClientRect().top,
    );
    check(
      "condition name count and Apply share one row",
      bounds.every(
        (rect) =>
          Math.abs(
            rect.top + rect.height / 2 - bounds[0].top - bounds[0].height / 2,
          ) < 2,
      ) &&
        bounds.every((rect) => rect.right <= innerWidth + 1) &&
        document.documentElement.scrollWidth <= innerWidth + 1,
    );
    check(
      "condition dropdown and buttons retain touch height",
      [picker, ...conditionEditor().querySelectorAll("button")].every(
        (element) => element.getBoundingClientRect().height >= 44,
      ),
    );
    check(
      "listed conditions leave dropdown and show count in their row",
      !screen.querySelector('[data-condition-choice="bleeding"]') &&
        conditionEditor().querySelector("output").value === "1",
    );
    conditionEditor().querySelector("[data-condition-apply]").click();
    await tick();
    check(
      "same-row Apply executes native script with selected Actor",
      conditionCalls.at(-1)[0] === "apply" &&
        conditionCalls.at(-1)[1] === actor,
    );
    await actor.addCondition("fatigued", 1);
    await tick();
    const bleedingRow = screen.querySelector('[data-condition-id="bleeding"]');
    const fatiguedRow = screen.querySelector('[data-condition-id="fatigued"]');
    const stepperPositions = (row) =>
      [
        ...row.querySelectorAll(
          ".mc-profile-condition-controls > button, output",
        ),
      ]
        .slice(0, 3)
        .map((element) => element.getBoundingClientRect().left);
    check(
      "numbered conditions align steppers with and without native actions",
      stepperPositions(bleedingRow).every(
        (left, index) =>
          Math.abs(left - stepperPositions(fatiguedRow)[index]) < 1,
      ),
    );
    check(
      "condition names start at the same left edge under native button styling",
      [bleedingRow, fatiguedRow].every((row) => {
        const name = row.querySelector(".mc-profile-condition-name");
        const range = document.createRange();
        range.selectNodeContents(name);
        return (
          Math.abs(
            range.getBoundingClientRect().left -
              row.getBoundingClientRect().left,
          ) < 1
        );
      }),
    );
    await actor.removeCondition("fatigued", 1);
    await tick();
    screen.querySelector('[data-condition-dismiss="fatigued"]').click();
    {
      const conditionName = conditionEditor().querySelector(
        ".mc-profile-condition-name",
      );
      conditionName.click();
      await tick();
      const tooltip = conditionEditor().querySelector(
        ".mc-profile-condition-tooltip",
      );
      check(
        "condition click opens supplied formatted bullets without headings",
        tooltip.matches(":popover-open") &&
          tooltip.querySelectorAll("li").length === 7 &&
          tooltip.querySelectorAll("strong").length > 0 &&
          !tooltip.querySelector("h1, h2, h3") &&
          !tooltip.textContent.includes("**"),
      );
      const rect = tooltip.getBoundingClientRect();
      check(
        "long condition reference is scrollable and viewport bounded",
        tooltip.scrollHeight > tooltip.clientHeight &&
          rect.left >= 0 &&
          rect.right <= innerWidth &&
          rect.top >= 0 &&
          rect.bottom <= innerHeight,
      );
      conditionName.click();
      await tick();
      check(
        "clicking condition again closes reference",
        !tooltip.matches(":popover-open") &&
          conditionName.getAttribute("aria-expanded") === "false",
      );
    }
    conditionEditor()
      .querySelector(".mc-profile-condition-controls button")
      .click();
    await tick();
    check(
      "decrement to zero removes native condition and Apply",
      !actor.hasCondition("bleeding") &&
        !conditionEditor().querySelector("[data-condition-apply]"),
    );
    chooseCondition("prone");
    check(
      "picker adds a second independent inactive row",
      screen.querySelectorAll(".mc-profile-condition-editor").length === 2 &&
        !actor.hasCondition("prone"),
    );
    conditionEditor()
      .querySelector(".mc-profile-condition-controls button")
      .click();
    await tick();
    check(
      "unnumbered condition uses native toggle",
      actor.hasCondition("prone") &&
        conditionEditor()
          .querySelector(".mc-profile-condition-controls button")
          .getAttribute("aria-pressed") === "true" &&
        !conditionEditor().querySelector("output"),
    );
    conditionEditor()
      .querySelector(".mc-profile-condition-controls button")
      .click();
    await tick();
    check("toggle removes condition", !actor.hasCondition("prone"));
    conditionEditor().querySelector("[data-condition-dismiss]").click();
    check(
      "inactive row can leave list without changing native conditions",
      !conditionEditor() &&
        screen.querySelector('[data-condition-choice="prone"]'),
    );
    await actor.addCondition("prone", 1);
    await tick();
    check(
      "externally active condition appears automatically",
      conditionEditor()?.querySelector('button[aria-pressed="true"]'),
    );
    conditionEditor()
      .querySelector(".mc-profile-condition-controls button")
      .click();
    await tick();
    const noteTrigger = () =>
      injuries().querySelector(".mc-profile-note-trigger");
    {
      const beforeReferences = conditionCalls.length;
      for (const definition of game.wfrp4e.config.statusEffects.filter(
        (entry) => !["dead", "engaged"].includes(entry.id),
      )) {
        if (!screen.querySelector(`[data-condition-id="${definition.id}"]`))
          chooseCondition(definition.id);
        const row = screen.querySelector(
          `[data-condition-id="${definition.id}"]`,
        );
        const trigger = row.querySelector(".mc-profile-condition-name");
        trigger.scrollIntoView({ block: "center", behavior: "instant" });
        trigger.click();
        const tooltip = row.querySelector(".mc-profile-condition-tooltip");
        check(
          `${definition.name} reference retains formatted bullets without headers`,
          tooltip?.matches(":popover-open") &&
            tooltip.querySelector("li") &&
            tooltip.querySelector("strong, li") &&
            !tooltip.querySelector("h1, h2, h3") &&
            !tooltip.textContent.includes("**"),
        );
        if (definition.id === "grappling")
          check(
            "Grappling uses the 5e Strength rules",
            tooltip.textContent.includes("Opposed Strength Test") &&
              !tooltip.textContent.includes("higher Advantage"),
          );
        trigger.click();
        row.querySelector("[data-condition-dismiss]").click();
      }
      check(
        "viewing condition references never applies conditions",
        conditionCalls.length === beforeReferences,
      );
    }
    const noteTooltip = () =>
      injuries().querySelector(".mc-profile-note-tooltip");
    check(
      "injury row removes Notes and Duration labels and retains duration",
      injuries()?.textContent.includes("Broken Arm") &&
        injuries().textContent.includes("1d10 days") &&
        !injuries().querySelector(
          ".mc-profile-value-label, input, a, details",
        ) &&
        !injuries().textContent.includes("Notes") &&
        !injuries().textContent.includes("Duration"),
    );
    const nameBounds = injuries().querySelector("dt").getBoundingClientRect();
    const noteBounds = noteTrigger().getBoundingClientRect();
    const durationBounds = injuries()
      .querySelector("dd")
      .getBoundingClientRect();
    check(
      "injury name notes and duration share one horizontal row",
      Math.abs(
        nameBounds.top +
          nameBounds.height / 2 -
          noteBounds.top -
          noteBounds.height / 2,
      ) < 2 &&
        Math.abs(
          durationBounds.top +
            durationBounds.height / 2 -
            noteBounds.top -
            noteBounds.height / 2,
        ) < 2 &&
        nameBounds.right <= noteBounds.left &&
        noteBounds.right <= durationBounds.left,
    );
    check(
      "long injury notes truncate with ellipses",
      getComputedStyle(noteTrigger()).textOverflow === "ellipsis" &&
        getComputedStyle(noteTrigger()).whiteSpace === "nowrap" &&
        noteTrigger().scrollWidth > noteTrigger().clientWidth,
    );
    check(
      "full injury note tooltip starts hidden",
      !noteTooltip().matches(":popover-open"),
    );
    noteTrigger().click();
    await tick();
    check(
      "pressing injury notes opens full formatted tooltip",
      noteTooltip().matches(":popover-open") &&
        [...noteTooltip().querySelectorAll("p")]
          .map((p) => p.textContent)
          .join("\n") === fullInjuryNotes &&
        noteTooltip().querySelector("strong") &&
        noteTooltip().querySelector("em") &&
        !noteTrigger().querySelector("strong, em") &&
        noteTrigger().getAttribute("aria-expanded") === "true",
    );
    const tipBounds = noteTooltip().getBoundingClientRect();
    check(
      "injury tooltip stays within viewport",
      tipBounds.left >= 0 &&
        tipBounds.right <= innerWidth &&
        tipBounds.top >= 0 &&
        tipBounds.bottom <= innerHeight,
    );
    noteTrigger().click();
    await tick();
    check(
      "pressing notes again dismisses the tooltip",
      !noteTooltip().matches(":popover-open") &&
        noteTrigger().getAttribute("aria-expanded") === "false",
    );
    check(
      "injury notes exclude GM notes and unsafe markup",
      !injuries().textContent.includes("secret") &&
        !injuries().textContent.includes("Secret") &&
        !window.injuryInjected &&
        !injuries().querySelector("script"),
    );
    check(
      "Effects injuries fit the viewport",
      document.documentElement.scrollWidth <= innerWidth + 1,
    );
    injury.system.duration.permanent = true;
    Hooks.emit("updateItem", injury, {});
    await tick();
    check(
      "native refresh updates Effects injuries",
      injuries().textContent.includes("Permanent") &&
        !injuries().textContent.includes("1d10"),
    );
    await clickTab("main");
    await clickTab("combat");
    check("tab changes preserve open penalties", penalty().open);
    commands.selectActor(npc.uuid);
    await tick();
    commands.selectActor(actor.uuid);
    await tick();
    await clickTab("combat");
    check(
      "switching characters resets penalties closed",
      penalty() && !penalty().open,
    );
    penalty().querySelector("summary").click();
    penalty().querySelector("summary").click();
    check("penalties collapse on second press", !penalty().open);
    injury.visible = false;
    actor.system.status.encumbrance.state = 1;
    Hooks.emit("updateActor", actor, {});
    await tick();
    check(
      "penalties and hidden injuries disappear after native updates",
      !penalty() && !injuries(),
    );
    await clickTab("effects");
    check("hidden injuries disappear from Effects", !injuries());
    await clickTab("combat");
    actor.items.splice(actor.items.indexOf(injury), 1);
    actor.system.status.encumbrance.current = "9.75";
    actor.system.status.encumbrance.max = 10;
    Hooks.emit("updateActor", actor, {
      "system.status.encumbrance.current": "9.75",
    });
    await tick();
    check(
      "Combat encumbrance refreshes prepared decimal strings",
      field("encumbrance")?.textContent === "Encumbrance9.75 / 10",
    );
    await clickTab("trappings");
    check(
      "Trappings starts with the same native Encumbrance counter",
      screen.querySelector(".mc-profile-content [data-profile-section]").dataset
        .profileSection === "encumbrance" &&
        field("encumbrance")?.textContent === "Encumbrance9.75 / 10",
    );
    check(
      "Encumbrance fits the viewport",
      document.documentElement.scrollWidth <= innerWidth + 1,
    );
    check(
      "Trappings Encumbrance label and value fit on one line",
      encumbranceFits(),
    );
    check(
      "Trappings shows read-only native Social Status",
      field("social-status")?.textContent === "Social StatusBrass 3" &&
        !screen.querySelector(
          '[data-profile-field="social-status"] [data-profile-resource]',
        ),
    );
    actor.system.details.status.value = "Silver 2";
    Hooks.emit("updateActor", actor, {
      "system.details.status.value": "Silver 2",
    });
    await tick();
    check(
      "Social Status refreshes after native updates",
      field("social-status")?.textContent === "Social StatusSilver 2",
    );
    actor.system.details.status.value = "";
    Hooks.emit("updateActor", actor, { "system.details.status.value": "" });
    await tick();
    check("missing Social Status is omitted", !field("social-status"));
    await clickTab("combat");
    await clickTab("skills");
    check(
      "skill totals are read from native prepared data",
      field("athletics")?.textContent === "Athletics46654" &&
        field("language")?.textContent === "Language (Magick)481462",
    );
    screen.querySelector('[data-profile-action="skill:athletics"]').click();
    await tick();
    check(
      "Skill action uses its exact native item",
      nativeSetups.at(-1).target ===
        actor.items.find((item) => item.id === "athletics"),
    );
    nativeDialog.element.querySelector("[data-native-roll]").click();
    await tick();
    check(
      "Skill action rolls once through the shared gateway",
      nativeRolls.length === 2 && nativeRolls[1].kind === "skill",
    );
    check(
      "unidentified items and hidden skills are omitted",
      !/Unidentified Weapon|Hidden Skill/.test(screen.textContent),
    );
    check(
      "skill names render as text rather than HTML",
      !document.querySelector("#profile-injection") &&
        !globalThis.profileInjected &&
        screen.textContent.includes('<img id="profile-injection"'),
    );
    check(
      "Skills fits the emulated viewport",
      screen.getBoundingClientRect().right <= innerWidth + 1 &&
        document.documentElement.scrollWidth <= innerWidth + 1,
    );
    await clickTab("combat");
    check(
      "native weapon groups appear on Combat",
      screen.textContent.includes("Melee Weapon(s)") &&
        screen.textContent.includes("Ranged Weapon(s)"),
    );
    check(
      "native DamageString values retain their Damage labels",
      field("sword")?.textContent === "SwordDamage +7" &&
        field("handgun")?.textContent === "HandgunDamage +8+ 1d10",
    );
    const sword = actor.items.find((item) => item.id === "sword");
    const handgun = actor.items.find((item) => item.id === "handgun");
    sword.system.properties = { qualities: { accurate: { key: "accurate", display: "Accurate", value: 1 } } };
    game.wfrp4e.config.qualityDescriptions = { accurate: "<p>Native <strong>accurate</strong> rules.</p>" };
    actor.system.characteristics.t.bonus = 3;
    actor.system.status.armour = { shield: 2, ...Object.fromEntries(["head", "body", "lArm", "rArm", "lLeg", "rLeg"].map(loc => [loc, { value: loc === "body" ? 2 : 0 }])) };
    actor.items.push({ id: "mail", name: "Mail Shirt", type: "armour", parent: actor, system: {
      isEquipped: true, protects: { body: true }, currentAP: { body: 2 },
      properties: { flaws: { partial: { key: "partial", display: "Partial" } } }
    } });
    game.wfrp4e.config.flawDescriptions = { partial: "<p>Partial coverage.</p>" };
    Hooks.emit("updateActor", actor, {});
    await tick();
    const armourGroup = screen.querySelector('[data-profile-section="armour"]');
    check("Armour starts collapsed", !armourGroup.open);
    const armourHeadingStyle = getComputedStyle(armourGroup.querySelector("summary h3"));
    const weaponHeadingStyle = getComputedStyle(screen.querySelector('[data-profile-section="melee-weapons"] h3'));
    check("Armour uses the same card and heading size as weapons", armourGroup.classList.contains("mc-profile-section") &&
      armourHeadingStyle.fontSize === weaponHeadingStyle.fontSize && armourHeadingStyle.fontWeight === weaponHeadingStyle.fontWeight && armourHeadingStyle.lineHeight === weaponHeadingStyle.lineHeight);
    armourGroup.querySelector("summary").click();
    check("Armour heading expands the complete breakdown", armourGroup.open);
    check("Armour follows the weapon groups with six native locations", armourGroup?.querySelectorAll("[data-profile-section]").length === 6 &&
      Boolean(screen.querySelector('[data-profile-section="ranged-weapons"]').compareDocumentPosition(armourGroup) & Node.DOCUMENT_POSITION_FOLLOWING));
    const bodyArmour = armourGroup.querySelector('[data-profile-section="armour-body"]');
    check("Armour shows native totals and equipped protecting pieces", bodyArmour.textContent.includes("Armour AP 2") && bodyArmour.textContent.includes("Shield AP 2") && bodyArmour.textContent.includes("Toughness Bonus 3") && bodyArmour.textContent.includes("Mail Shirt"));
    const qualityDisclosure = field("sword").querySelector(".mc-profile-properties");
    check("Weapon qualities start collapsed", qualityDisclosure && !qualityDisclosure.open);
    qualityDisclosure.querySelector("summary").click();
    check("Weapon qualities expand formatted native descriptions", qualityDisclosure.open && qualityDisclosure.querySelector("strong").textContent === "Accurate" && qualityDisclosure.querySelector(".mc-description-content strong").textContent === "accurate");
    const armourDisclosure = bodyArmour.querySelector(".mc-profile-properties");
    armourDisclosure.querySelector("summary").click();
    check("Armour flaws expand beneath their item", armourDisclosure.open && armourDisclosure.textContent.includes("Partial coverage."));
    check("Armour fits the viewport", document.documentElement.scrollWidth <= innerWidth + 1);
    await clickTab("main");
    await clickTab("combat");
    const retainedArmour = screen.querySelector('[data-profile-section="armour"]');
    check("Armour retains its open state through tab changes", retainedArmour.open);
    retainedArmour.querySelector("summary").click();
    check("Armour heading collapses the complete breakdown", !retainedArmour.open && !retainedArmour.querySelector(".mc-profile-group-content").checkVisibility());
    const mail = actor.items.find(item => item.id === "mail");
    const coat = { id: "coat", name: "Travel Coat", type: "trapping", parent: actor, system: { trappingType: { value: "clothingAccessories" } } };
    const backpack = { id: "backpack", name: "Backpack", type: "container", parent: actor, system: { wearable: { value: true } } };
    actor.items.push(coat, backpack,
      { id: "chest", name: "Chest", type: "container", parent: actor, system: { wearable: { value: false }, equipped: { value: false }, quantity: { value: 1 } } },
      { id: "book", name: "Book", type: "trapping", parent: actor, system: { trappingType: { value: "booksDocuments" }, equipped: { value: false }, quantity: { value: 1 } } },
      { id: "coin", name: "Gold Crown", type: "money", parent: actor, system: { quantity: { value: 1 } } },
      { id: "shot", name: "Shot", type: "ammunition", parent: actor, system: { quantity: { value: 4 } } });
    const equipmentWrites = [];
    for (const item of [sword, handgun, mail, coat, backpack]) {
      item.system.equipped = { value: true };
      item.system.quantity = { value: 1 };
      item.update = async changes => {
        equipmentWrites.push([item.id, changes]);
        item.system.equipped.value = changes["system.equipped.value"];
        item.system.isEquipped = item.system.equipped.value;
        Hooks.emit("updateItem", item, changes);
        return item;
      };
    }
    const mount = { id: "horse", uuid: "Actor.horse", name: "Reik", visible: false, isOwner: false, system: { status: { wounds: { value: 12, max: 18 } } } };
    actor.mount = mount;
    actor.system.status.mount = { id: mount.id, mounted: false, isToken: false };
    Hooks.emit("updateActor", actor, {});
    await tick();
    const mounts = () => screen.querySelector('[data-profile-section="mounts"]');
    check("Assigned mount appears below Armour while dismounted", mounts()?.textContent.includes("Reik") && mounts().textContent.includes("12 / 18") &&
      Boolean(screen.querySelector('[data-profile-section="armour"]').compareDocumentPosition(mounts()) & Node.DOCUMENT_POSITION_FOLLOWING));
    check("Assigned horse remains visible on its rider without separate horse permission", mount.visible === false && mount.isOwner === false && Boolean(mounts()));
    check("Mounted checkbox sits beside Movement", Boolean(screen.querySelector('[data-profile-section="movement"] header [data-profile-resource-input="mounted"]')));
    check("Mount wounds are read-only", !mounts().querySelector("dl input, dl button"));
    const mountRulesTrigger = screen.querySelector('[data-profile-section="movement"] .mc-profile-section-tooltip-trigger');
    check("Mount rules match the active edition", Boolean(mountRulesTrigger) === use5e);
    {
      const writesBefore = nativeWrites.length;
      mountRulesTrigger.scrollIntoView({ block: "center" });
      mountRulesTrigger.click();
      const tooltip = screen.querySelector('[data-profile-section="movement"] [role="tooltip"]');
      check("Mount rules open with h3 automation headings", tooltip.matches(":popover-open") &&
        [...tooltip.querySelectorAll("h3")].map(heading => heading.textContent).join() === "Mount Rules,Automated,Not Automated");
      check("Mount rules explain the native Dodge discrepancy", tooltip.textContent.includes("−2 SL") && tooltip.textContent.includes("Trick Rider"));
      const bounds = tooltip.getBoundingClientRect();
      check("Mount rules fit and scroll within the viewport", bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom <= innerHeight &&
        getComputedStyle(tooltip).overflowY === "auto");
      mountRulesTrigger.click();
      check("Retapping Mounted closes its rules without actor writes or toggling mounted state", !tooltip.matches(":popover-open") && nativeWrites.length === writesBefore && actor.system.status.mount.mounted === false);
    }
    screen.querySelector('[data-profile-resource-input="mounted"]').click();
    await tick();
    check("Mounted checkbox uses native rider update", actor.system.status.mount.mounted === true && nativeWrites.at(-1)[0]["system.status.mount.mounted"] === true);
    screen.querySelector('[data-profile-resource-input="mounted"]').click();
    await tick();
    check("Dismount keeps mount information visible", actor.system.status.mount.mounted === false && mounts()?.textContent.includes("Reik"));
    mount.system.status.wounds.value = 9;
    Hooks.emit("updateActor", mount, { "system.status.wounds.value": 9 });
    await tick();
    check("Mount wounds refresh when the mount changes", mounts().textContent.includes("9 / 18"));
    for (const name of ["Light Warhorse", "Reikland Imperial Warhorse"]) {
      mount.name = name;
      Hooks.emit("updateActor", mount, { name });
      await tick();
      const nameRow = mounts().querySelector(
        '[data-profile-field="mount-name"]',
      );
      const woundsRow = mounts().querySelector(
        '[data-profile-field="mount-wounds"]',
      );
      const label = nameRow.querySelector("dt").getBoundingClientRect();
      const value = nameRow.querySelector("dd").getBoundingClientRect();
      const nameBounds = nameRow.getBoundingClientRect(),
        woundsBounds = woundsRow.getBoundingClientRect();
      check(
        `${name}: Name label and value stay on one line`,
        Math.abs(label.top + label.height / 2 - value.top - value.height / 2) <
          2 &&
          nameRow.querySelector("dd").scrollWidth <=
            nameRow.querySelector("dd").clientWidth + 1,
      );
      check(
        `${name}: Wounds keeps only its content width`,
        woundsBounds.width < 170,
      );
      check(
        `${name}: boxes fit beside each other or Wounds moves below`,
        nameBounds.right <= woundsBounds.left + 1 ||
          woundsBounds.top >= nameBounds.bottom - 1,
      );
      check(
        `${name}: Mounts stays within the viewport`,
        mounts().scrollWidth <= mounts().clientWidth &&
          document.documentElement.scrollWidth <= innerWidth + 1,
      );
    }
    mount.name = "Reik";
    Hooks.emit("updateActor", mount, { name: mount.name });
    await tick();
    check("Mounted checkbox has a 44px touch target", screen.querySelector('[data-profile-resource="mounted"] label').getBoundingClientRect().height >= 44);
    await clickTab("trappings");
    const inventoryIds = ["money", "weapons", "armour", "ammunition", "trappings", "containers"];
    const inventorySection = id => screen.querySelector(`[data-profile-section="${id}"]`);
    for (const id of inventoryIds) {
      const section = inventorySection(id);
      check(`${id} inventory starts collapsed`, section.tagName === "DETAILS" && !section.open && !section.querySelector("dl").checkVisibility());
      const heading = section.querySelector(":scope > summary");
      check(`${id} disclosure heading has a touch target`, heading.getBoundingClientRect().height >= 44);
      heading.click();
      check(`${id} heading opens its inventory once`, section.open && section.querySelector("dl").checkVisibility() && heading.getAttribute("aria-expanded") === "true");
    }
    check("Encumbrance remains visible outside inventory disclosures", inventorySection("encumbrance").tagName === "SECTION" && inventorySection("encumbrance").checkVisibility());
    Hooks.emit("updateActor", actor, {});
    await tick();
    check("Inventory open states survive native refresh", inventoryIds.every(id => inventorySection(id).open));
    await clickTab("main");
    await clickTab("trappings");
    check("Inventory open states survive tab changes", inventoryIds.every(id => inventorySection(id).open));
    inventorySection("money").querySelector(":scope > summary").click();
    check("Each inventory section closes independently", !inventorySection("money").open && inventorySection("weapons").open && !inventorySection("money").querySelector("dl").checkVisibility());
    for (const id of ["weapons", "armour", "trappings", "containers"]) {
      const section = screen.querySelector(`[data-profile-section="${id}"]`);
      check(`${id} has no Equipped heading or checkbox column`, !section.querySelector(".mc-profile-equipment-heading, .mc-profile-equipment-row, input[type=checkbox]"));
      check(`${id} has inline equipment status buttons`, section.querySelector(".mc-profile-equipment-toggle"));
      check(`${id} retains full-width inventory rows`, section.querySelector(".mc-profile-row").getBoundingClientRect().width >= section.querySelector("dl").clientWidth - 1);
      check(`${id} item rows omit repeated Equipped text`, [...section.querySelectorAll(".mc-profile-row")].every(row => !row.textContent.includes("Equipped")));
    }
    for (const id of ["money", "ammunition"]) check(`${id} omits the equipment heading`, !screen.querySelector(`[data-profile-section="${id}"] .mc-profile-equipment-heading`));
    for (const id of ["book", "chest"]) check(`${id} has no equipment checkbox`, !screen.querySelector(`[data-profile-resource-input="equipped:${id}"]`));
    for (const item of [sword, mail, coat, backpack]) {
      const checkbox = () => screen.querySelector(`[data-profile-resource-input="equipped:${item.id}"]`);
      check(`${item.type} equipment starts equipped`, checkbox()?.getAttribute("aria-pressed") === "true" && checkbox().querySelector(".fa-hand"));
      const equipmentRow = checkbox().closest(".mc-profile-row");
      const equipmentName = equipmentRow.querySelector("dt").getBoundingClientRect();
      const equipmentControl = checkbox().getBoundingClientRect();
      const equipmentQuantity = equipmentRow.querySelector("dd").getBoundingClientRect();
      check(`${item.type} name quantity and Equipped share one row`,
        equipmentName.top < equipmentControl.bottom && equipmentName.bottom > equipmentControl.top &&
        equipmentQuantity.top < equipmentControl.bottom && equipmentQuantity.bottom > equipmentControl.top);
      checkbox().click();
      await tick();
      check(`${item.type} unequip persists through native item update`, checkbox().getAttribute("aria-pressed") === "false" && checkbox().querySelector(".fa-backpack") && equipmentWrites.at(-1)[0] === item.id && equipmentWrites.at(-1)[1]["system.equipped.value"] === false);
      check(`${item.type} unequip shows a success toast`, equipmentToasts.at(-1)?.message === `Unequipped ${item.name}`);
      await clickTab("combat");
      if (item === sword || item === mail) check(`${item.type} unequip refreshes Combat`, item === sword ? !screen.querySelector('[data-profile-action="weapon:sword"]')
        : !screen.querySelector('[data-profile-section="armour-body"] [data-profile-field="mail"]'));
      await clickTab("trappings");
      checkbox().click();
      await tick();
      check(`${item.type} equip restores native state`, checkbox().getAttribute("aria-pressed") === "true" && checkbox().querySelector(".fa-hand") && item.system.isEquipped);
      check(`${item.type} equip shows a success toast`, equipmentToasts.at(-1)?.message === `Equipped ${item.name}`);
    }
    check("Equipment checkboxes fit the viewport", document.documentElement.scrollWidth <= innerWidth + 1);
    commands.selectActor(npc.uuid);
    await tick();
    commands.selectActor(actor.uuid);
    await tick();
    await clickTab("trappings");
    check("Changing characters resets inventory disclosures closed", inventoryIds.every(id => !inventorySection(id).open));
    await clickTab("combat");
    check("Reequipping restores Combat weapons and armour", screen.querySelector('[data-profile-action="weapon:sword"]') && screen.querySelector('[data-profile-section="armour-body"] [data-profile-field="mail"]'));
    delete actor.system.status.mount;
    delete actor.mount;
    nativeWrites.length = 0;
    Hooks.emit("updateActor", actor, {});
    await tick();
    check("Removing assigned mount hides Mounted and Mounts", !mounts() && !screen.querySelector('[data-profile-resource-input="mounted"]'));
    screen.querySelector('[data-profile-action="weapon:sword"]').click();
    await tick();
    check(
      "weapon attack opens a native dialog for the exact equipped Item",
      nativeSetups.at(-1).kind === "weapon" &&
        nativeSetups.at(-1).target === sword,
    );
    nativeDialog.element.querySelector("[data-native-roll]").click();
    await tick();
    check(
      "melee attack rolls once through the native callback",
      nativeRolls.length === 3 &&
        nativeRolls[2].target === sword &&
        nativeAmmo === 4,
    );
    screen.querySelector('[data-profile-action="weapon:handgun"]').click();
    await tick();
    nativeDialog.element.querySelector("[data-native-cancel]").click();
    await tick();
    check(
      "cancelled ranged attacks do not consume ammunition",
      nativeAmmo === 4 && nativeRolls.length === 3,
    );
    screen.querySelector('[data-profile-action="weapon:handgun"]').click();
    await tick();
    check(
      "ranged setup receives the exact equipped Item",
      nativeSetups.at(-1).target === handgun,
    );
    nativeDialog.element.querySelector("[data-native-roll]").click();
    await tick();
    check(
      "ranged attack consumption belongs to the native callback",
      nativeAmmo === 3 &&
        nativeRolls.length === 4 &&
        nativeRolls[3].target === handgun,
    );
    screen.querySelector('[data-profile-action="weapon:sword"]').click();
    await tick();
    sword.system.isEquipped = false;
    Hooks.emit("updateItem", sword, { "system.equipped.value": false });
    await tick();
    check(
      "equipment changes remove stale mobile attack controls",
      !screen.querySelector('[data-profile-action="weapon:sword"]'),
    );
    nativeDialog.element.querySelector("[data-native-roll]").click();
    await tick();
    check(
      "a stale native attack confirmation does not roll",
      nativeRolls.length === 4 && applications.admissions.size === 0,
    );
    sword.system.isEquipped = true;
    Hooks.emit("updateItem", sword, { "system.equipped.value": true });
    await tick();
    check(
      "re-equipping refreshes the current attack descriptor",
      !!screen.querySelector('[data-profile-action="weapon:sword"]'),
    );
    check(
      "Combat weapon panels fit the emulated viewport",
      screen.getBoundingClientRect().right <= innerWidth + 1 &&
        document.documentElement.scrollWidth <= innerWidth + 1,
    );
    use5e = initial5e;
    Hooks.emit(
      "updateSetting",
      { key: "wfrp4e.editionSettings" },
      {},
      {},
      "player",
    );
    await tick();
    actor.items.find(item => item.id === "lore").system.description = { value: "<p>A <strong>fiery</strong> bolt.</p><p>Second paragraph.</p><span class='secret'>Hidden spell text</span>" };
    Hooks.emit("updateActor", actor, {});
    await tick();
    await clickTab("magic");
    check(
      "Magic uses native Petty Spell and Lore Spell groups",
      screen.textContent.includes("Petty Spell") &&
        screen.textContent.includes("Lore Spell"),
    );
    check(
      "Lore spells display native CN while Petty spells show names",
      field("lore")?.querySelector("summary")?.textContent === "Bolt" && field("lore")?.querySelector("dd")?.textContent === "CN 4" &&
        field("petty")?.textContent === "Light",
    );
    check(
      "Wind channelling follows the edition",
      !!screen.querySelector('[data-profile-action="wind:aqshy"]') === use5e,
    );
    check(
      "Magic fits the emulated viewport",
      screen.getBoundingClientRect().right <= innerWidth + 1 &&
        document.documentElement.scrollWidth <= innerWidth + 1,
    );
    const magicRolls = nativeRolls.length;
    const spellDisclosure = field("lore").querySelector("details");
    check("Spell descriptions start collapsed", !spellDisclosure.open);
    spellDisclosure.querySelector("summary").click();
    check("Spell name expands rich description without rolling", spellDisclosure.open && nativeRolls.length === magicRolls && spellDisclosure.querySelector("strong").textContent === "fiery" && !spellDisclosure.textContent.includes("Hidden spell text"));
    spellDisclosure.querySelector("summary").click();
    check("Spell name collapses without rolling", !spellDisclosure.open && nativeRolls.length === magicRolls);
    screen.querySelector('[data-profile-action="spell:lore"]').click();
    await tick();

    check(
      "magic setup receives the exact spell and correct workflow",
      nativeSetups.at(-1).target ===
        actor.items.find((item) => item.id === "lore") &&
        nativeSetups.at(-1).kind === "cast",
    );
    nativeDialog.element.querySelector("[data-native-roll]").click();
    await tick();
    check(
      "magic confirmation rolls once and retains native chat",
      nativeRolls.length === magicRolls + 1 &&
        game.messages.length === nativeRolls.length,
    );
    screen.querySelector('[data-profile-action="spell:petty"]').click();
    await tick();
    check(
      "Petty spells go directly to native casting setup",
      nativeSetups.at(-1).kind === "cast" &&
        nativeSetups.at(-1).target.id === "petty",
    );
    nativeDialog.element.querySelector("[data-native-cancel]").click();
    await tick();
    check(
      "cancelled magic preserves native resources",
      nativeRolls.length === magicRolls + 1 &&
        actor.system.status.channelling.value === 3 &&
        applications.admissions.size === 0,
    );
    {
      screen.querySelector('[data-profile-action="wind:aqshy"]').click();
      await tick();
      check(
        "5e Wind setup receives a key rather than a spell",
        nativeSetups.at(-1).target === "aqshy" &&
          nativeSetups.at(-1).kind === "channel-wind",
      );
      nativeDialog.element.querySelector("[data-native-roll]").click();
      await tick();
      check(
        "5e native Wind confirmation rolls once",
        nativeRolls.length === magicRolls + 2,
      );
      check(
        "5e channelled power belongs to the native callback",
        actor.system.status.channelling.value === 5,
      );
    }
    const beforeStaleMagic = nativeRolls.length;
    screen.querySelector('[data-profile-action="spell:lore"]').click();
    await tick();

    const loreSpell = actor.items.find((item) => item.id === "lore");
    loreSpell.visible = false;
    Hooks.emit("updateItem", loreSpell, {});
    await tick();
    check(
      "hidden spells remove mobile magic controls",
      !screen.querySelector('[data-profile-action="spell:lore"]'),
    );
    nativeDialog.element.querySelector("[data-native-roll]").click();
    await tick();
    check(
      "stale spell confirmation cannot roll",
      nativeRolls.length === beforeStaleMagic &&
        applications.admissions.size === 0,
    );
    loreSpell.visible = true;
    Hooks.emit("updateItem", loreSpell, {});
    await tick();
    await clickTab("main");
    const edit = async (id) => {
      const lock = screen.querySelector(`[data-profile-counter-lock="${id}"]`);
      if (lock?.getAttribute("aria-pressed") === "true") lock.click();
      screen.querySelector(`[data-profile-edit="${id}"]`).click();
      await tick();
      return screen.querySelector(`[data-profile-resource-input="${id}"]`);
    };
    const saveResource = async (input) => {
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input
        .closest("form")
        .querySelector("[data-profile-resource-save]")
        .click();
      await tick();
    };
    check(
      "native rolls did not cause Mikelandia Controls resource writes",
      nativeWrites.length === 0,
    );
    let resourceInput = await edit("wounds");
    check(
      "Wounds editor retains native limits, selectable text and keyboard focus",
      resourceInput.max === "13" &&
        resourceInput.min === "0" &&
        resourceInput.type === "text" &&
        document.activeElement === resourceInput &&
        resourceInput.selectionStart === 0 &&
        resourceInput.selectionEnd === resourceInput.value.length,
    );
    resourceInput.value = "0";
    resourceInput
      .closest("form")
      .querySelector("[data-profile-resource-cancel]")
      .click();
    await tick();
    check(
      "cancelling a resource editor performs no update",
      nativeWrites.length === 0 &&
        !screen.querySelector("[data-profile-resource-input]"),
    );
    resourceInput = await edit("wounds");
    resourceInput.value = "14";
    await saveResource(resourceInput);
    check(
      "resource form rejects values over the native maximum",
      nativeWrites.length === 0 && resourceInput.validity.customError,
    );
    resourceInput.value = "";
    await saveResource(resourceInput);
    check(
      "empty input cannot become zero",
      nativeWrites.length === 0 && resourceInput.validity.valueMissing,
    );
    resourceInput.value = "0";
    await saveResource(resourceInput);
    check(
      "saving zero Wounds invokes the native setter and refreshes",
      nativeWoundCalls === 1 &&
        nativeWrites.length === 1 &&
        field("wounds").textContent === "Wounds0 / 13",
    );
    check(
      "resource save does not create a roll or extra chat",
      nativeRolls.length === beforeStaleMagic &&
        game.messages.length === nativeRolls.length,
    );
    resourceInput = await edit("fortune");
    resourceInput.value = "5";
    await saveResource(resourceInput);
    check(
      "Fortune may exceed Fate as on the native sheet",
      field("fortune").textContent === "Fortune5" &&
        nativeWrites.at(-1).length === 1,
    );
    resourceInput = await edit("corruption");
    resourceInput.value = "8";
    await saveResource(resourceInput);
    check(
      "Corruption may exceed its threshold and retains native side effects",
      field("corruption").textContent === "Corruption8 / 7" &&
        nativeResourceEffects.includes("corruption"),
    );
    const beforeStaleSave = nativeWrites.length;
    resourceInput = await edit("wounds");
    resourceInput.value = "2";
    actor.system.status.wounds.value = 1;
    await saveResource(resourceInput);
    check(
      "a stale resource save is rejected with a toast, not sheet text",
      nativeWrites.length === beforeStaleSave &&
        notices.at(-1).includes("This resource changed") &&
        !screen.textContent.includes("This resource changed"),
    );
    resourceInput
      .closest("form")
      .querySelector("[data-profile-resource-cancel]")
      .click();
    Hooks.emit("updateActor", actor, {});
    await tick();
    resourceInput = await edit("wounds");
    use5e = !use5e;
    resourceInput.value = "2";
    await saveResource(resourceInput);
    check(
      "a changed edition invalidates an editor with a toast",
      nativeWrites.length === beforeStaleSave &&
        notices.at(-1).includes("no longer available") &&
        !screen.textContent.includes("no longer available"),
    );
    use5e = initial5e;
    Hooks.emit("updateSetting", { key: "wfrp4e.editionSettings" }, {});
    await tick();
    resourceInput = await edit("wounds");
    const staleForm = resourceInput.closest("form");
    commands.selectActor(npc.uuid);
    await tick();
    staleForm.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    await tick();
    check(
      "actor selection disposes a draft resource editor without saving",
      nativeWrites.length === beforeStaleSave,
    );
    commands.selectActor(actor.uuid);
    await tick();
    await clickTab("combat");
    {
      resourceInput = screen.querySelector(
        '[data-profile-resource-input="momentum"]',
      );
      check(
        "Momentum uses a labeled checkbox",
        resourceInput.type === "checkbox" &&
          resourceInput.getAttribute("aria-label") === "Momentum",
      );
      const momentumAligned = () => {
        const input = screen
          .querySelector('[data-profile-resource-input="momentum"]')
          .getBoundingClientRect();
        const value = screen
          .querySelector('[data-profile-field="momentum"] dd')
          .getBoundingClientRect();
        return (
          input.height === 20 &&
          Math.abs(
            input.top + input.height / 2 - value.top - value.height / 2,
          ) <= 1
        );
      };
      check(
        "Active Momentum checkbox is centered beside its value",
        momentumAligned(),
      );
      check(
        "Momentum has no pencil or save form",
        !screen.querySelector('[data-profile-edit="momentum"]') &&
          !resourceInput.closest("form"),
      );
      const execute = commands.execute;
      let complete;
      commands.execute = () =>
        new Promise((resolve) => {
          complete = resolve;
        });
      resourceInput.click();
      check(
        "Momentum disables while saving",
        resourceInput.disabled &&
          resourceInput.getAttribute("aria-busy") === "true",
      );
      complete({ cancelled: true });
      await tick();
      check(
        "cancelled Momentum restores its value",
        resourceInput.checked && !resourceInput.disabled,
      );
      commands.execute = async () => {
        throw new Error("Momentum write failed");
      };
      resourceInput.click();
      await tick();
      check(
        "failed Momentum restores its value and reports the error",
        resourceInput.checked &&
          !resourceInput.disabled &&
          notices.at(-1) === "Momentum write failed",
      );
      commands.execute = execute;
      resourceInput.click();
      await tick();
      check(
        "Momentum updates natively and refreshes",
        field("momentum").textContent === "MomentumInactive" &&
          nativeResourceEffects.includes("momentum"),
      );
      resourceInput = screen.querySelector(
        '[data-profile-resource-input="momentum"]',
      );
      check("Momentum checkbox refreshes off", !resourceInput.checked);
      check(
        "Inactive Momentum checkbox is centered beside its value",
        momentumAligned(),
      );
      resourceInput.click();
      await tick();
      check(
        "Momentum toggles back on immediately",
        screen.querySelector('[data-profile-resource-input="momentum"]')
          .checked && field("momentum").textContent === "MomentumActive",
      );
    }
    check(
      "resource editors fit the emulated viewport",
      document.documentElement.scrollWidth <= innerWidth + 1,
    );
    await clickTab("main");
    actor.system.status.wounds.value = 0;
    Hooks.emit("updateActor", actor, { "system.status.wounds.value": 0 });
    await tick();
    check(
      "native actor updates refresh zero-valued counters",
      field("wounds")?.textContent === "Wounds0 / 13",
    );
    for (const id of ["wounds", "fortune", "fate", "corruption"]) {
      const lock = screen.querySelector(`[data-profile-counter-lock="${id}"]`);
      if (lock.getAttribute("aria-pressed") === "true") lock.click();
      const value = actor.system.status[id].value;
      screen
        .querySelector(
          `[data-profile-field="${id}"] [data-profile-counter-delta="1"]`,
        )
        .click();
      await tick();
      check(
        `${id} plus saves immediately through native updates`,
        actor.system.status[id].value === value + 1,
      );
      screen
        .querySelector(
          `[data-profile-field="${id}"] [data-profile-counter-delta="-1"]`,
        )
        .click();
      await tick();
      check(
        `${id} minus saves immediately through native updates`,
        actor.system.status[id].value === value,
      );
    }
    [...screen.querySelectorAll("button")]
      .find((button) => button.textContent === "Open Foundry Sheet")
      .click();
    await tick();
    check(
      "native-sheet fallback uses the exact actor source",
      openedSource === actor.uuid,
    );
    screen.querySelector(".mc-character-select-trigger").click();
    screen.querySelector('[data-actor-source="Actor.npc"]').click();
    await tick();
    check(
      "unmapped NPCs retain safe native access",
      !screen.querySelector(".mc-profile-content") &&
        screen.querySelector("h2").textContent === "Guard Captain",
    );
    screen.querySelector(".mc-character-select-trigger").click();
    screen.querySelector('[data-actor-source="Actor.hero"]').click();
    await tick();
    use5e = initial5e;
    actor.system.status.wounds.value = 9;
    Hooks.emit(
      "updateSetting",
      { key: "wfrp4e.editionSettings" },
      {},
      {},
      "player",
    );
    await tick();
    check(
      "session watcher remains healthy after profile/native transitions",
      !watchError && state.snapshot.selectedActor.presentation === "profile",
    );
    check(
      "profile updates do not scroll to the actor chooser",
      window.scrollY === 0,
    );
    for (const [id, type, system] of [
      [
        "rope",
        "trapping",
        {
          quantity: { value: 2 },
          description: {
            value:
              "<p>A <strong>sturdy rope</strong></p><p>Second paragraph<br>Next line</p><ul><li>Climb</li><li>Tie</li></ul>",
          },
        },
      ],
      [
        "talent",
        "talent",
        {
          description: {
            value:
              "<h5>Talent rules</h5><p>A <em>native talent</em></p><p>Second paragraph</p><ol><li>First step</li></ol><table><tr><th>Roll</th><th>Result</th></tr><tr><td>1</td><td>" +
              "LongCell".repeat(45) +
              '</td></tr></table><span class="secret">Talent secret</span><a href="javascript:window.descriptionInjected=true" onclick="window.descriptionInjected=true">Unsafe link</a><img src="x" onerror="window.descriptionInjected=true"><button>Native action</button><script>window.descriptionInjected=true</script>',
          },
        },
      ],
    ]) {
      const item = {
        id,
        name: id,
        type,
        system,
        parent: actor,
        uuid: `${actor.uuid}.Item.${id}`,
      };
      actor.items.push(item);
      Hooks.emit("createItem", item, {});
    }
    await tick();
    await clickTab("trappings");
    check(
      "Trappings has a mobile tab with native quantity",
      screen
        .querySelector('[data-profile-field="rope"]')
        .textContent.includes("2"),
    );
    const ropeSection = screen.querySelector('[data-profile-section="trappings"]');
    check("New inventory content respects collapsed state", !ropeSection.open);
    ropeSection.querySelector(":scope > summary").click();
    screen.querySelector('[data-profile-field="rope"] details').open = true;
    check(
      "Trappings descriptions are readable on mobile",
      screen.querySelector('[data-profile-field="rope"] details').textContent.includes("A sturdy rope"),
    );
    const ropeDescription = screen.querySelector(
      '[data-profile-field="rope"] .mc-description-content',
    );
    check(
      "Trappings retains paragraphs emphasis line breaks and lists",
      ropeDescription.querySelectorAll("p").length === 2 &&
        ropeDescription.querySelector("strong") &&
        ropeDescription.querySelector("br") &&
        ropeDescription.querySelectorAll("li").length === 2,
    );
    const ropeParagraphs = ropeDescription.querySelectorAll("p");
    check(
      "description paragraphs have visible separation",
      ropeParagraphs[1].getBoundingClientRect().top >
        ropeParagraphs[0].getBoundingClientRect().bottom + 4,
    );
    await clickTab("talents");
    check(
      "Talents has its own nonempty mobile tab",
      screen
        .querySelector('[data-profile-field="talent"]')
        .textContent.includes("A native talent"),
    );
    screen.querySelector('[data-profile-field="talent"] details').open = true;
    await tick();
    const talentDescription = screen.querySelector(
      '[data-profile-field="talent"] .mc-description-content',
    );
    check(
      "Talents retains headings paragraphs emphasis numbered lists and tables",
      talentDescription.querySelector("h5") &&
        talentDescription.querySelectorAll("p").length === 2 &&
        talentDescription.querySelector("em") &&
        talentDescription.querySelector("ol li") &&
        talentDescription.querySelectorAll("td").length === 2,
    );
    check(
      "formatted descriptions exclude secrets executable attributes and controls",
      !talentDescription.textContent.includes("Talent secret") &&
        !talentDescription.querySelector(
          'script, button, [onclick], [onerror], [href^="javascript:"]',
        ) &&
        !window.descriptionInjected,
    );
    check(
      "new tabs fit the phone and tablet widths",
      document.documentElement.scrollWidth <= innerWidth + 1,
    );
    await clickTab("main");
    const restButton = () =>
      screen.querySelector('[data-profile-action="rest"]');
    const execute = commands.execute;
    let finishSave;
    commands.execute = () =>
      new Promise((resolve) => {
        finishSave = resolve;
      });
    const pendingInput = await edit("wounds");
    pendingInput.closest("form").requestSubmit();
    await tick();
    check(
      "numeric save disables the relocated Wounds lock",
      screen.querySelector('[data-profile-counter-lock="wounds"]').disabled &&
        pendingInput.disabled,
    );
    check(
      "recovery remains independent during a counter save",
      !restButton().disabled,
    );
    finishSave({ cancelled: true });
    await tick();
    check(
      "numeric completion restores the relocated Wounds lock",
      !screen.querySelector('[data-profile-counter-lock="wounds"]').disabled,
    );
    screen
      .querySelector(
        '[data-profile-field="wounds"] [data-profile-counter-delta="1"]',
      )
      .click();
    await tick();
    check(
      "instant adjustment disables the relocated Wounds lock",
      screen.querySelector('[data-profile-counter-lock="wounds"]').disabled,
    );
    finishSave({ cancelled: true });
    await tick();
    check(
      "instant completion restores the relocated Wounds lock",
      !screen.querySelector('[data-profile-counter-lock="wounds"]').disabled,
    );
    commands.execute = execute;
    const beforeRecovery = {
      rolls: nativeRolls.length,
      writes: nativeWrites.length,
      messages: game.messages.length,
    };
    restButton().click();
    await tick();
    check(
      "recovery opens native Toughness fallback with native context",
      nativeSetups.at(-1).kind === "characteristic" &&
        nativeSetups.at(-1).target === "t" &&
        JSON.stringify(nativeSetups.at(-1).context) ===
          JSON.stringify({ rest: true, tb: 3, skipTargets: true }) &&
        nativeSetups.at(-1).options.resolveClose,
    );
    check("recovery prevents duplicate taps", restButton().disabled);
    nativeDialog.element.querySelector("[data-native-cancel]").click();
    await tick();
    check(
      "recovery cancellation releases its control without healing",
      !restButton().disabled &&
        nativeRolls.length === beforeRecovery.rolls &&
        nativeWrites.length === beforeRecovery.writes,
    );
    const endurance = {
      id: "endurance",
      name: "Endurance",
      type: "skill",
      parent: actor,
      system: {},
    };
    actor.items.push(endurance);
    actor.itemTags.skill = [endurance];
    Hooks.emit("updateActor", actor, {});
    await tick();
    restButton().click();
    await tick();
    check(
      "recovery prefers exact native Endurance item",
      nativeSetups.at(-1).kind === "skill" &&
        nativeSetups.at(-1).target === endurance,
    );
    nativeDialog.element.querySelector("[data-native-roll]").click();
    await tick();
    check(
      "recovery rolls once into Chat without direct Wounds writes",
      nativeRolls.length === beforeRecovery.rolls + 1 &&
        game.messages.length === beforeRecovery.messages + 1 &&
        nativeWrites.length === beforeRecovery.writes,
    );
  }
  if (params.has("profile-improvements")) {
    const coin = actor.items.find(item => item.type === "money") ?? { id: "coin", name: "Gold Crown", type: "money", parent: actor, system: { quantity: { value: 1 } } };
    if (!actor.items.includes(coin)) actor.items.push(coin);
    coin.update = async changes => { coin.system.quantity.value = changes["system.quantity.value"]; Hooks.emit("updateItem", coin, changes); return coin; };
    const creations = [];
    actor.createEmbeddedDocuments = async (type, data) => { creations.push(data[0]); return data; };
    const pack = { documentName: "Item", visible: true, title: "Consumer's Guide", getIndex: async () => [{ _id: "rope", name: "Rope", type: "trapping" }],
      getDocument: async id => ({ id, type: "trapping", toObject: () => ({ _id: id, name: "Rope", type: "trapping", system: { quantity: { value: 1 } } }) }) };
    game.packs = new Map([["world.wfrp5-consumers-guide", pack]]);
    Hooks.emit("updateActor", actor, {});
    await tick();
    await clickTab("trappings");
    const money = screen.querySelector('[data-profile-section="money"]');
    if (!money.open) money.querySelector("summary").click();
    screen.querySelector('[data-profile-edit="quantity:coin"]').click();
    const amount = screen.querySelector('[data-profile-resource-input="quantity:coin"]');
    const moneyForm = amount.closest("form");
    const moneyButtons = [...moneyForm.querySelectorAll("button")].map(button => button.getBoundingClientRect());
    const moneyBounds = moneyForm.getBoundingClientRect();
    check("Money Save and Cancel share a full-width row below the centered input", Math.abs(moneyButtons[0].top - moneyButtons[1].top) < 1 && Math.abs(moneyButtons[0].width - moneyButtons[1].width) < 1 && Math.abs(moneyButtons[0].left - moneyBounds.left) < 1 && Math.abs(moneyButtons[1].right - moneyBounds.right) < 1 && moneyButtons[0].top >= amount.getBoundingClientRect().bottom && Math.abs((amount.getBoundingClientRect().left + amount.getBoundingClientRect().right) / 2 - (moneyBounds.left + moneyBounds.right) / 2) < 1);
    amount.value = "0";
    amount.closest("form").requestSubmit();
    await tick();
    check("Money number saves zero without removing the denomination", coin.system.quantity.value === 0 && actor.items.includes(coin));
    const add = () => screen.querySelector('[data-profile-add-item]');
    check("Trappings Add is text and spans the toolbar row", add().textContent === "Add" && !add().querySelector("i") && add().getBoundingClientRect().width >= add().parentElement.clientWidth - 28);
    add().click();
    check("WFRP Add opens the requested trapping choices", document.querySelector('[data-profile-item-mode="custom"]').textContent === "Add Trapping" && document.querySelector('[data-profile-item-mode="catalog"]').textContent === "Search Catalogue");
    document.querySelector('[data-profile-item-mode="custom"]').click();
    const form = screen.querySelector(".mc-profile-custom-item");
    check("Add is hidden while its trapping editor is open", !add().checkVisibility());
    form.querySelector('[aria-label="Item name"]').value = "Travel lantern";
    for (const [id, value] of [["quantity", "2"], ["encumbrance", "0.5"], ["ss", "3"]]) form.querySelector(`[data-profile-trapping-field="${id}"]`).value = value;
    form.querySelector("textarea").value = "First line\nSecond line";
    check("Custom trapping form fits the viewport", document.documentElement.scrollWidth <= innerWidth + 1);
    check("Price has one heading above the three coin labels", form.querySelector("legend").textContent === "Price" && [...form.querySelectorAll("fieldset label")].map(label => label.textContent).join() === "GC,SS,BP");
    for (const ids of [["quantity", "encumbrance"], ["gc", "ss", "bp"]]) {
      const bounds = ids.map(id => form.querySelector(`[data-profile-trapping-field="${id}"]`).getBoundingClientRect());
      check(`${ids.join("/")} inputs share one grid row`, bounds.every(rect => Math.abs(rect.top - bounds[0].top) < 1 && rect.right <= innerWidth + 1));
    }
    const trappingQuantity = form.querySelector('[data-profile-trapping-field="quantity"]');
    trappingQuantity.value = "1.5"; trappingQuantity.dispatchEvent(new Event("input", { bubbles: true }));
    check("Custom trapping quantities reject fractions", !trappingQuantity.checkValidity());
    trappingQuantity.value = "2"; trappingQuantity.dispatchEvent(new Event("input", { bubbles: true }));
    form.requestSubmit();
    await tick();
    check("Custom trapping saves every requested native field", creations[0]?.type === "trapping" && creations[0].system.quantity.value === 2 && creations[0].system.encumbrance.value === 0.5 && creations[0].system.price.ss === 3 && creations[0].system.description.value === "First line<br>Second line");
    add().click();
    document.querySelector('[data-profile-item-mode="catalog"]').click();
    await tick();
    const search = screen.querySelector('input[type="search"]');
    search.value = "missing"; search.dispatchEvent(new Event("input", { bubbles: true }));
    check("Catalogue search filters results", !screen.querySelector("[data-profile-catalog-item]"));
    search.value = "rope"; search.dispatchEvent(new Event("input", { bubbles: true }));
    screen.querySelector("[data-profile-catalog-item]").click();
    await tick();
    check("Catalogue selection copies the requested item", creations[1]?.name === "Rope" && creations[1]._id === undefined);
    add().click();
    document.querySelector('[data-profile-item-mode="custom"]').click();
    screen.querySelector('[data-profile-inventory-cancel]').click();
    check("Cancelling custom trapping creation performs no write", creations.length === 2 && !screen.querySelector(".mc-profile-custom-item"));
    const spell = actor.items.find(item => item.id === "lore");
    Object.assign(spell.system, { Range: "35 yards", Target: "1", Duration: "Instant", magicMissile: { value: true }, Damage: 3, description: { value: "<p>A magical bolt.</p>" } });
    spell.system.currentIng = { value: "" };
    spell.update = async changes => { spell.system.currentIng.value = changes["system.currentIng.value"]; Hooks.emit("updateItem", spell, changes); return spell; };
    const ingredient = { id: "ash", name: "Fine ash from an ancient oak", type: "trapping", parent: actor,
      system: { trappingType: { value: "ingredient" }, spellIngredient: { value: spell.id }, quantity: { value: 2 } } };
    ingredient.update = async changes => { ingredient.system.quantity.value = changes["system.quantity.value"]; Hooks.emit("updateItem", ingredient, changes); return ingredient; };
    actor.items.push(ingredient);
    Hooks.emit("updateItem", spell, {});
    await tick();
    await clickTab("magic");
    const ingredientSelect = () => screen.querySelector('[data-profile-resource-input="ingredient:lore"]');
    check("Ingredient selector offers None and linked quantities", ingredientSelect().value === "" && ingredientSelect().options[0].textContent === "None" && ingredientSelect().options[1].textContent.endsWith("(2)"));
    check("Petty spells have no ingredient selector", !screen.querySelector('[data-profile-field="petty"] select'));
    const ingredientButton = () => screen.querySelector('[data-profile-ingredient="lore"]');
    const picker = () => screen.querySelector('.mc-profile-ingredient-picker');
    check("Ingredient picker starts closed and button shows None", !picker().matches(":popover-open") && ingredientButton().textContent === "\u2013");
    ingredientButton().click();
    await tick();
    check("Ingredient button opens a picker without expanding the spell", picker().matches(":popover-open") && !screen.querySelector('[data-profile-field="lore"] details').open);
    const pickerBounds = picker().getBoundingClientRect();
    check("Ingredient picker fits viewport", pickerBounds.left >= 0 && pickerBounds.right <= innerWidth + 1 && pickerBounds.top >= 0 && pickerBounds.bottom <= innerHeight + 1);
    ingredientButton().click();
    check("Retapping ingredient button closes picker", !picker().matches(":popover-open"));
    ingredientButton().click();
    ingredientSelect().value = "ash";
    ingredientSelect().dispatchEvent(new Event("change", { bubbles: true }));
    await tick();
    check("Selecting an ingredient persists native spell assignment", spell.system.currentIng.value === "ash" && ingredientSelect().value === "ash");
    check("Selected ingredient quantity appears on button and picker closes", ingredientButton().textContent === "2" && !picker().matches(":popover-open"));
    screen.querySelector('[data-profile-action="spell:lore"]').click();
    await tick();

    nativeDialog.element.querySelector("[data-native-cancel]").click();
    await tick();
    check("Cancel preserves selected ingredient quantity", ingredient.system.quantity.value === 2);
    {
      screen.querySelector('[data-profile-action="spell:lore"]').click();
      await tick();
      nativeDialog.element.querySelector("[data-native-roll]").click();
      await tick();
      check("Completed 5e cast consumes one ingredient and refreshes label", ingredient.system.quantity.value === 1 && ingredientSelect().options[1].textContent.endsWith("(1)"));
    }
    ingredientButton().click();
    ingredientSelect().value = "";
    ingredientSelect().dispatchEvent(new Event("change", { bubbles: true }));
    await tick();
    check("None saves without spending ingredients", spell.system.currentIng.value === "" && ingredient.system.quantity.value === 1);
    ingredientButton().click();
    ingredientSelect().value = "ash";
    ingredientSelect().dispatchEvent(new Event("change", { bubbles: true }));
    await tick();
    const buttonBounds = ingredientButton().getBoundingClientRect();
    const spellBounds = screen.querySelector('[data-profile-field="lore"]').getBoundingClientRect();
    const summaryBounds = screen.querySelector('[data-profile-field="lore"] summary').getBoundingClientRect();
    const rollBounds = screen.querySelector('[data-profile-action="spell:lore"]').getBoundingClientRect();
    check("Ingredient button shares spell and roll row with touch-sized target", buttonBounds.left >= spellBounds.left && buttonBounds.right <= rollBounds.left && buttonBounds.height >= 44 && buttonBounds.width >= 44 && Math.abs(buttonBounds.top - rollBounds.top) < 2 && Math.abs(buttonBounds.top - summaryBounds.top) < 2 && document.documentElement.scrollWidth <= innerWidth + 1);
    const spellName = spell.name;
    spell.name = "The exceptionally lengthy name of a magical spell";
    Hooks.emit("updateItem", spell, {});
    await tick();
    const longSummary = screen.querySelector('[data-profile-field="lore"] summary');
    const longLabel = longSummary.querySelector("span");
    const longControls = screen.querySelector('[data-profile-field="lore"] dd').getBoundingClientRect();
    check("Long spell names ellipsize and retain their full title without overlapping controls", longSummary.title === spell.name && getComputedStyle(longLabel).textOverflow === "ellipsis" && longLabel.getBoundingClientRect().right <= longControls.left + 1 && document.documentElement.scrollWidth <= innerWidth + 1);
    spell.name = spellName;
    Hooks.emit("updateItem", spell, {});
    await tick();
    const details = screen.querySelector('[data-profile-field="lore"] details');
    details.querySelector("summary").click();
    check("Expanded spell includes native details beside description", details.open && ["Range: 35 yards", "Target: 1", "Duration: Instant", "Magic Missile: +3"].every(text => details.textContent.includes(text)));
    check("Spell detail chips fit the viewport", document.documentElement.scrollWidth <= innerWidth + 1);
    details.scrollIntoView({ block: "center" });
    if (params.get("profile-improvements") === "custom") {
      await clickTab("trappings"); add().click(); document.querySelector('[data-profile-item-mode="custom"]').click();
      screen.querySelector('.mc-profile-custom-item input').value = "Travel lantern";
      add().closest("section")?.scrollIntoView({ block: "start" });
    }
    if (params.get("profile-improvements") === "money") {
      await clickTab("trappings");
      const money = screen.querySelector('[data-profile-section="money"]');
      if (!money.open) money.querySelector("summary").click();
      screen.querySelector('[data-profile-edit="quantity:coin"]').click();
      money.scrollIntoView({ block: "center" });
    }
  }
  if (params.has("layout-only")) {
    await clickTab("effects");
    screen.querySelector(".mc-profile-condition-picker").click();
    screen.querySelector('[data-condition-choice="bleeding"]').click();
    screen
      .querySelector(
        '.mc-profile-condition-controls [aria-label="Increase Bleeding"]',
      )
      .click();
    await tick();
    const editorBounds = [
      ...screen.querySelectorAll(
        ".mc-profile-condition-editor :is(.mc-profile-condition-name, button, output)",
      ),
    ].map((element) => element.getBoundingClientRect());
    check(
      "conditions remain one row at narrow enlarged text",
      editorBounds.every(
        (rect) =>
          Math.abs(
            rect.top +
              rect.height / 2 -
              editorBounds[0].top -
              editorBounds[0].height / 2,
          ) < 2,
      ) &&
        editorBounds.every((rect) => rect.right <= innerWidth + 1) &&
        document.documentElement.scrollWidth <= innerWidth + 1,
    );
    await actor.addCondition("fatigued", 1);
    await tick();
    const narrowRows = ["bleeding", "fatigued"].map((id) =>
      screen.querySelector(`[data-condition-id="${id}"]`),
    );
    check(
      "mixed condition counters align at narrow enlarged text",
      Math.abs(
        narrowRows[0].querySelector("output").getBoundingClientRect().left -
          narrowRows[1].querySelector("output").getBoundingClientRect().left,
      ) < 1,
    );
    check(
      "mixed condition rows retain local overflow at narrow enlarged text",
      document.documentElement.scrollWidth <= innerWidth + 1 &&
        narrowRows.every(
          (row) => row.getBoundingClientRect().right <= innerWidth + 1,
        ),
    );
    await clickTab("combat");
    const movementCells = [
      ...screen.querySelectorAll(
        '[data-profile-section="movement"] .mc-profile-row',
      ),
    ].map((element) => element.getBoundingClientRect());
    check(
      "movement retains three readable cells at narrow enlarged text",
      movementCells.length === 3 &&
        movementCells.every(
          (rect) =>
            Math.abs(rect.top - movementCells[0].top) < 1 &&
            rect.left >= 0 &&
            rect.right <= innerWidth,
        ),
    );
    check(
      "movement values retain native units at narrow enlarged text",
      ["move", "walk", "run"].map((id) => field(id)?.textContent).join(",") ===
        "Move4,Walk8 yds,Run16 yds",
    );
    check(
      "movement values are centered at narrow enlarged text",
      centeredValues("movement"),
    );
    await clickTab("main");
    screen
      .querySelector(".mc-profile-summary-counter-pairs")
      .scrollIntoView({ block: "center" });
  }
  if (["effects", "condition-reference"].includes(params.get("preview"))) {
    await clickTab("effects");
    if (!screen.querySelector('[data-condition-id="bleeding"]')) {
      screen.querySelector(".mc-profile-condition-picker").click();
      screen.querySelector('[data-condition-choice="bleeding"]').click();
    }
    if (!actor.hasCondition("bleeding")) {
      screen
        .querySelector(
          '.mc-profile-condition-controls [aria-label="Increase Bleeding"]',
        )
        .click();
      await tick();
    }
    if (params.get("preview") === "effects") {
      for (const id of ["ablaze", "fatigued", "blinded"]) {
        if (!actor.hasCondition(id)) {
          await actor.addCondition(id, 1);
          await tick();
        }
      }
    }
    if (!actor.items.some((item) => item.type === "injury")) {
      actor.items.push({
        id: "preview-injury",
        type: "injury",
        name: "Broken Arm",
        parent: actor,
        system: {
          description: { value: "Keep the arm bound until it heals." },
          duration: { value: "1d10", permanent: false },
        },
      });
      Hooks.emit("updateActor", actor, {});
      await tick();
    }
    if (params.get("preview") === "condition-reference") {
      const trigger = screen.querySelector(
        '[data-condition-id="bleeding"] .mc-profile-condition-name',
      );
      trigger.scrollIntoView({ block: "center" });
      await tick();
      trigger.click();
      await tick();
    }
  }
  if (params.get("preview") === "trappings") {
    actor.system.details.status.value = "Brass 3";
    Hooks.emit("updateActor", actor, { "system.details.status.value": "Brass 3" });
    await tick();
    await clickTab("trappings");
    for (const section of screen.querySelectorAll(".mc-profile-inventory-disclosure")) {
      if (section.open) section.querySelector(":scope > summary").click();
    }
    check("Social Status stays visible beside collapsed inventory", screen.querySelector('[data-profile-section="social-status"]').tagName === "SECTION" && screen.querySelector('[data-profile-field="social-status"]').checkVisibility());
    screen.querySelector('[data-profile-section="encumbrance"]').scrollIntoView({ block: "start" });
  }
  if (params.has("removal")) {
    for (const item of actor.items.filter(item => ["sword", "handgun"].includes(item.id))) {
      item.system.quantity = { value: 1 };
      item.system.equipped = { value: item.id !== "handgun" };
    }
    for (const [id, type, name, quantity, extra] of [
      ["coin", "money", "Gold Crown", 3, {}],
      ["mail", "armour", "Mail Shirt", 1, { equipped: { value: true } }],
      ["shot", "ammunition", "Shot", 4, {}],
      ["book", "trapping", "Book", 1, {}],
      ["rope", "trapping", "Rope", 2, {}],
      ["coat", "trapping", "Travel Coat", 1, { equipped: { value: true }, trappingType: { value: "clothingAccessories" } }],
      ["pack", "container", "Backpack", 1, { equipped: { value: true }, wearable: { value: true } }]
    ]) actor.items.push({ id, type, name, parent: actor, system: { quantity: { value: quantity }, ...extra } });
    for (const item of actor.items.filter(item => item.id !== "weapon")) item.update = async data => {
      if ("system.equipped.value" in data) item.system.equipped.value = data["system.equipped.value"];
      if ("system.quantity.value" in data) item.system.quantity.value = data["system.quantity.value"];
      Hooks.emit("updateItem", item, data);
      return item;
    };
    Hooks.emit("updateActor", actor, {});
    await tick();
    await clickTab("trappings");
    for (const section of screen.querySelectorAll(".mc-profile-inventory-disclosure")) {
      if (!section.open) section.querySelector(":scope > summary").click();
    }
    for (const id of ["weapons", "armour", "ammunition", "trappings", "containers"]) {
      const section = screen.querySelector(`[data-profile-section="${id}"]`);
      const buttons = [...section.querySelectorAll("[data-profile-delete]")];
      check(`${id} rows have deletion buttons`, buttons.length > 0);
      for (const button of buttons) {
        const bounds = button.getBoundingClientRect();
        const row = button.closest(".mc-profile-row").getBoundingClientRect();
        check(`${button.dataset.profileDelete} delete has a 44px touch target and stays in its row`, bounds.width >= 44 && bounds.height >= 44 && bounds.right <= row.right + 1 && bounds.left >= row.left);
        const controls = button.parentElement;
        check(`${button.dataset.profileDelete} trash is rightmost`, controls.lastElementChild === button);
        const toggle = controls.querySelector(".mc-profile-equipment-toggle");
        if (toggle) {
          const equipBounds = toggle.getBoundingClientRect();
          check(`${button.dataset.profileDelete} equip toggle precedes trash with its own touch target`, equipBounds.width >= 44 && equipBounds.height >= 44 && equipBounds.right <= bounds.left);
          check(`${button.dataset.profileDelete} retains a full-width inventory row`, row.width >= controls.closest("dl").clientWidth - 1);
        }
      }
      const quantity = section.querySelector('[data-profile-edit^="quantity:"]');
      check(`${id} quantity is a separate tappable control`, quantity && quantity.getBoundingClientRect().width >= 44 && !section.querySelector("[data-profile-quantity-delta]"));
      quantity.click();
      const input = section.querySelector('[data-profile-resource-input^="quantity:"]');
      check(`${id} editor opens with numeric keyboard and selected value`, input?.inputMode === "numeric" && input.selectionStart === 0 && input.selectionEnd === input.value.length);
      const form = input.closest("form"), bounds = form.getBoundingClientRect();
      check(`${id} open editor fits the viewport`, bounds.left >= 0 && bounds.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1);
      const editingRow = input.closest(".mc-profile-row"), nameBounds = editingRow.querySelector("dt").getBoundingClientRect();
      check(`${id} editor stays below its item name`, bounds.top >= nameBounds.bottom - 1 && bounds.bottom <= editingRow.getBoundingClientRect().bottom + 1);
      section.querySelector("[data-profile-resource-cancel]").click();
    }
    check("Money has no delete controls", !screen.querySelector('[data-profile-section="money"] [data-profile-delete]'));
    check("Inline equipment lists omit the Equipped heading", !screen.querySelector(".mc-profile-equipment-heading"));
    const coat = actor.items.find(item => item.id === "coat");
    const coatToggle = () => screen.querySelector('[data-profile-resource-input="equipped:coat"]');
    for (const value of [false, true]) {
      const before = equipmentToasts.length;
      coatToggle().click();
      await tick();
      check(`Inline toggle saves ${value} and changes its icon`, coat.system.equipped.value === value && coatToggle().getAttribute("aria-pressed") === String(value) && coatToggle().querySelector(value ? ".fa-hand" : ".fa-backpack"));
      check(`Inline toggle announces ${value} through one toast`, equipmentToasts.length === before + 1 && equipmentToasts.at(-1).message === `${value ? "Equipped" : "Unequipped"} Travel Coat`);
    }
    const updateCoat = coat.update, previousToasts = equipmentToasts.length;
    coat.update = async () => { throw new Error("Equipment update denied"); };
    coatToggle().click();
    await tick();
    check("Failed equipment updates retain state and show no success toast", coatToggle().getAttribute("aria-pressed") === "true" && !coatToggle().disabled && equipmentToasts.length === previousToasts && notices.at(-1) === "Equipment update denied");
    coat.update = updateCoat;
    const handgunName = screen.querySelector('[data-profile-section="weapons"] [data-profile-field="handgun"] dt > span');
    check("Handgun stays on one line beside or above its controls", handgunName.getClientRects().length === 1);
    const trappingHeading = screen.querySelector('[data-profile-section="trappings"] h3');
    const headingText = document.createRange();
    headingText.selectNodeContents(trappingHeading);
    check("Trappings heading stays on one line", headingText.getClientRects().length === 1);
    const rope = actor.items.find(item => item.id === "rope");
    const ropeRow = () => screen.querySelector('[data-profile-section="trappings"] [data-profile-field="rope"]');
    for (const value of [1, 0]) {
      ropeRow().querySelector('[data-profile-edit="quantity:rope"]').click();
      const input = ropeRow().querySelector('[data-profile-resource-input="quantity:rope"]');
      input.value = String(value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      ropeRow().querySelector("form").requestSubmit();
      await tick();
      check(`Rope quantity saves ${value} without deleting the stack`, rope.system.quantity.value === value && actor.items.includes(rope) && ropeRow().querySelector('[data-profile-edit="quantity:rope"]').textContent === String(value));
    }
    ropeRow().querySelector('[data-profile-edit="quantity:rope"]').click();
    ropeRow().querySelector('[data-profile-resource-input="quantity:rope"]').value = "5";
    ropeRow().querySelector("[data-profile-resource-cancel]").click();
    check("Cancelling quantity edit preserves zero and its trash button", rope.system.quantity.value === 0 && ropeRow().querySelector("[data-profile-delete]"));
    const target = { id: "delete-test", name: "Spare rope", type: "trapping", parent: actor, system: { quantity: { value: 2 } } };
    actor.items.push(target);
    Hooks.emit("createItem", target, {});
    await tick();
    let confirmation, closeConfirmation;
    globalThis.foundry = { applications: { api: { DialogV2: { confirm: config => {
      confirmation = config;
      return new Promise(resolve => { closeConfirmation = resolve; });
    } } } } };
    const remove = () => screen.querySelector('[data-profile-delete="delete-test"]');
    remove().click();
    await tick();
    check("Delete opens the requested Yes/No question", confirmation.content === "<p>Do you want to delete Spare rope?</p>" && confirmation.yes.label === "Yes" && confirmation.no.label === "No");
    check("Delete stays busy while confirmation is open", remove().disabled && remove().getAttribute("aria-busy") === "true");
    closeConfirmation(false);
    await tick();
    check("No preserves the stack and reenables deletion", actor.items.includes(target) && !remove().disabled && !deletedItems.includes(target));
    remove().click();
    await tick();
    commands.selectActor(npc.uuid);
    await tick();
    let stale = false;
    try { await confirmation.yes.callback(); } catch { stale = true; }
    closeConfirmation(false);
    await tick();
    check("Changing character while confirming prevents deletion", stale && actor.items.includes(target));
    commands.selectActor(actor.uuid);
    await tick();
    await clickTab("trappings");
    for (const section of screen.querySelectorAll(".mc-profile-inventory-disclosure")) {
      if (!section.open) section.querySelector(":scope > summary").click();
    }
    remove().click();
    await tick();
    await confirmation.yes.callback();
    closeConfirmation(true);
    await tick();
    check("Yes removes the entire stack and refreshes its row", deletedItems.includes(target) && !actor.items.includes(target) && !remove());
    check("Equipment deletion layout fits the viewport", document.documentElement.scrollWidth <= innerWidth + 1);
    if (params.has("quantity-preview")) {
      ropeRow().scrollIntoView({ block: "center" });
      ropeRow().querySelector('[data-profile-edit="quantity:rope"]').click();
    }
  }
  if (params.get("preview") === "equipment" || (params.has("removal") && !params.has("quantity-preview"))) {
    await clickTab("trappings");
    for (const section of screen.querySelectorAll(".mc-profile-inventory-disclosure")) {
      if (!section.open) section.querySelector(":scope > summary").click();
    }
    screen.querySelector('[data-profile-section="weapons"]').scrollIntoView({ block: "start" });
  }
  if (params.get("preview") === "mounts") {
    actor.mount = { id: "horse", uuid: "Actor.horse", name: "Light Warhorse", system: { status: { wounds: { value: 22, max: 22 } } } };
    actor.system.status.mount = { id: "horse", mounted: false, isToken: false };
    Hooks.emit("updateActor", actor, {});
    await tick();
    await clickTab("combat");
    screen.querySelector('[data-profile-section="mounts"]').scrollIntoView({ block: "center" });
  }
  if (params.get("preview") === "armour") {
    await clickTab("combat");
    const armourGroup = screen.querySelector('[data-profile-section="armour"]');
    if (!armourGroup.open) armourGroup.querySelector("summary").click();
    screen.querySelectorAll(".mc-profile-properties").forEach(details => { details.open = true; });
    screen.querySelector('[data-profile-section="armour"]').scrollIntoView({ block: "center" });
  }
  if (params.get("preview") === "magic") {
    const spell = actor.items.find(item => item.id === "lore");
    spell.system.lore.value = ["fire"];
    spell.system.cn.value = 4;
    Hooks.emit("updateActor", actor, {});
    await tick();
    await clickTab("magic");
    screen.querySelectorAll(".mc-profile-spell-description").forEach(details => { details.open = true; });
    screen.querySelector('[data-profile-section="lore-spells"]').scrollIntoView({ block: "center" });
  }
  if (["skills", "characteristics"].includes(params.get("preview"))) {
    const skills = params.get("preview") === "skills";
    if (!skills) {
      actor.system.characteristics.ws = { initial: 30, advances: 10, modifier: 5, value: 45 };
      actor.system.characteristics.bs = { initial: 0, advances: 0, value: 0 };
      actor.system.characteristics.s = { value: 30 };
      actor.system.characteristics.t = { initial: 25, advances: 5 };
    }
    actor.items.find(item => item.id === "injection").name = "Unlinked Skill";
    for (const [index, name] of ["Climb", "Cool", "Dodge", "Endurance", "Gossip", "Intuition", "Navigation", "Perception"].entries()) {
      actor.items.push({ id: `extra-${index}`, name, type: "skill", parent: actor, system: {
        advanced: { value: index < 6 ? "bsc" : "adv" }, grouped: { value: "noSpec" },
        characteristic: { value: "ag" }, advances: { value: index * 5 }, total: { value: 46 + index * 5 }
      } });
    }
    Hooks.emit("updateActor", actor, {});
    await tick();
    await clickTab("main");
    for (const id of ["xp-current", "xp-spent", "xp-total"]) {
      check(`${id} remains read-only`, Boolean(field(id)) && !field(id).querySelector("button, input, select"));
    }
    await clickTab(skills ? "skills" : "main");
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (const section of screen.querySelectorAll(".mc-profile-column-section")) {
      const rows = [...section.querySelectorAll(".mc-profile-row")];
      const first = rows[0].getBoundingClientRect();
      const columns = rows.filter(row => Math.abs(row.getBoundingClientRect().top - first.top) < 1).length;
      const headers = [...section.querySelectorAll(".mc-profile-column-heading")];
      check(`${section.dataset.profileSection} repeats headers per column`, headers.length === columns);
      check(`${section.dataset.profileSection} uses muted regular headers`, getComputedStyle(headers[0]).fontWeight === "400");
      check(`${section.dataset.profileSection} responsive column count`, params.get("layout") === "tablet" ? columns > 1 : columns === 1);
      for (let i = 0; i < rows.length; i++) {
        const values = [...rows[i].querySelectorAll("[data-profile-column]")];
        const bounds = values.map(value => value.getBoundingClientRect());
        const headerValues = [...headers[i % columns].children].slice(1);
        check(`${rows[i].dataset.profileField} numbers align below headers`, bounds.every((rect, index) => Math.abs(rect.right - headerValues[index].getBoundingClientRect().right) < 1));
        check(`${rows[i].dataset.profileField} stays on one line`, bounds.every(rect => Math.abs(rect.top - bounds[0].top) < 1) && rows[i].getBoundingClientRect().height <= 62);
        check(`${rows[i].dataset.profileField} numbers stay within row`, bounds.at(-1).right <= rows[i].getBoundingClientRect().right);
      }
    }
    if (skills) {
      check("prepared skill values and zero Advances stay visible", field("athletics").textContent === "Athletics46654" && field("melee").querySelector('[data-profile-column="advances"]').textContent === "0");
      check("missing native fields show unavailable rather than invented values", field("injection").querySelector('[data-profile-column="base"]').textContent === "\u2013");
    } else {
      const values = id => [...field(id).querySelectorAll('[data-profile-column]')].map(cell => cell.textContent).join("/");
      check("characteristic totals include native modifiers", values("ws") === "30/10/45");
      check("zero characteristic values stay visible", values("bs") === "0/0/0");
      check("missing characteristic values use dashes", values("s") === "\u2013/\u2013/30" && values("t") === "25/5/\u2013");
      check("characteristic columns are read-only and retain roll action", !screen.querySelector('[data-profile-section="characteristics"] input') && Boolean(field("ws").querySelector('[data-profile-action="characteristic:ws"]')));
    }
    if (params.get("layout") === "tablet") {
      const section = screen.querySelector(`[data-profile-section="${skills ? "basic-skills" : "characteristics"}"]`);
      section.style.maxWidth = "280px";
      await new Promise(resolve => setTimeout(resolve, 60));
      check("headers follow a narrower available width", section.querySelectorAll(".mc-profile-column-heading").length === 1);
      section.style.removeProperty("max-width");
      await new Promise(resolve => setTimeout(resolve, 60));
      check("headers return after widening", section.querySelectorAll(".mc-profile-column-heading").length > 1);
      const list = section.querySelector("dl");
      const rest = [...list.children].slice(1);
      rest.forEach(row => row.remove());
      await new Promise(resolve => setTimeout(resolve, 60));
      check("a single row has no empty-column heading", section.querySelectorAll(".mc-profile-column-heading").length === 1);
      list.append(...rest);
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    if (skills) {
      const athletics = actor.items.find(item => item.id === "athletics");
      athletics.system.advances.value = 7;
      athletics.system.total.value = 55;
      Hooks.emit("updateItem", athletics, {});
      await tick();
      check("native skill refresh updates Advances and total", field("athletics").textContent === "Athletics46755");
    } else {
      actor.system.characteristics.ws.advances = 11;
      actor.system.characteristics.ws.value = 46;
      Hooks.emit("updateActor", actor, {});
      await tick();
      check("native characteristic refresh updates Advances and total", [...field("ws").querySelectorAll('[data-profile-column]')].map(cell => cell.textContent).join("/") === "30/11/46");
    }
    check("numeric columns fit viewport", document.documentElement.scrollWidth <= innerWidth + 1);
    screen.querySelector(`[data-profile-section="${skills ? "basic-skills" : "characteristics"}"]`).scrollIntoView({ block: "start" });
  }
  document.querySelector("#results").textContent = JSON.stringify({
    status: "passed",
    width: innerWidth,
    height: innerHeight,
    checks,
  });
} catch (error) {
  scope.dispose();
  document.querySelector("#results").textContent = JSON.stringify({
    status: "failed",
    checks,
    error: error.stack,
  });
}
