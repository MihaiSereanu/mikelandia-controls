import { readWarhammerContext } from "../../systems/wfrp4e/context.mjs";

/** Phone/Tablet only: edit final SL and retain clicks across native blur changes. */
export function installWfrpDialog(scope, game = globalThis.game, document = globalThis.document) {
  if (game?.system?.id !== "wfrp4e") return false;
  const dialogs = new Map();
  let pressed = null;
  let timer = null;
  const find = target => [...dialogs.values()].find(state => state.dialog.element?.contains(target));
  const finish = () => {
    clearTimeout(timer);
    timer = null;
    const state = pressed;
    pressed = null;
    if (state?.deferred) state.dialog.render(true);
  };
  const release = () => {
    if (!pressed) return;
    // Let the native click handler run before replacing the pressed control.
    clearTimeout(timer);
    timer = setTimeout(finish, 0);
  };
  scope.listen(document, "pointerdown", event => {
    finish();
    pressed = find(event.target) ?? null;
  }, true);
  for (const type of ["pointerup", "pointercancel", "click"]) scope.listen(document, type, release, true);
  const submit = event => {
    const state = find(event.target);
    if (!state || (event.type === "keypress" && event.key !== "Enter")) return;
    const dialog = state.dialog, handler = dialog.options?.form?.handler;
    if (typeof handler !== "function") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (state.submitting) return;
    state.submitting = true;
    // Native submission can read old fields or run twice while blur rerenders.
    const focused = document.activeElement;
    if (dialog.element.contains(focused) && focused.name) dialog._onFieldChange({ currentTarget: focused });
    dialog.currentFocus = null;
    dialog.submitted = false;
    state.deferred = false;
    void dialog.render(true).then(() => { if (!state.closed) return handler.call(dialog, event); }).catch(error => {
      state.submitting = false;
      console.error("Mikelandia Controls | WFRP dialog submission failed", error);
      globalThis.ui?.notifications?.error?.(error.message);
    });
  };
  scope.listen(document, "submit", submit, true);
  scope.listen(document, "keypress", submit, true);
  scope.own(() => { clearTimeout(timer); pressed = null; });
  scope.hook("wfrp4e:createRollDialog", dialog => {
    if (!readWarhammerContext(game) || dialogs.has(dialog)
      || !["computeScripts", "_onFieldChange", "render"].every(key => typeof dialog?.[key] === "function")) return;
    const child = scope.child("wfrp-dialog");
    const state = { dialog, deferred: false, changing: false, beforeScripts: 0 };
    dialogs.set(dialog, state);
    child.own(() => {
      state.closed = true;
      dialogs.delete(dialog);
      if (pressed === state) { clearTimeout(timer); timer = null; pressed = null; }
    });
    const wrap = (key, makeWrapper) => {
      const descriptor = Object.getOwnPropertyDescriptor(dialog, key);
      const wrapper = makeWrapper(dialog[key]);
      dialog[key] = wrapper;
      child.own(() => {
        if (dialog[key] !== wrapper) return;
        if (descriptor) Object.defineProperty(dialog, key, descriptor);
        else delete dialog[key];
      });
    };
    wrap("computeScripts", original => function (...args) {
      // Initial fields are already applied; only subsequent contributions repeat.
      state.beforeScripts = Number(this.fields.SL);
      return original.apply(this, args);
    });
    wrap("_onFieldChange", original => function (event) {
      if (state.closed) return;
      const input = event.currentTarget;
      const offset = Number(this.fields.SL) - state.beforeScripts;
      if (input.name === "SL" && input.value !== "" && Number.isFinite(Number(input.value)) && Number.isFinite(offset)) {
        event = { currentTarget: { name: "SL", type: input.type, value: String(Number(input.value) - offset) } };
      }
      state.changing = true;
      try { return original.call(this, event); }
      finally { state.changing = false; }
    });
    wrap("render", original => function (...args) {
      if (state.changing && (pressed === state || state.submitting)) {
        state.deferred = true;
        return Promise.resolve(this);
      }
      state.deferred = false;
      return original.apply(this, args);
    });
    if (typeof dialog.close === "function") wrap("close", original => function (...args) {
      state.closed = true;
      child.dispose();
      return original.apply(this, args);
    });
    state.dispose = () => child.dispose();
  });
  scope.hook("closeApplicationV2", dialog => dialogs.get(dialog)?.dispose());
  return true;
}
