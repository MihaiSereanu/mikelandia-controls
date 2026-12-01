import test from "node:test";
import assert from "node:assert/strict";
import { installWfrpDialog } from "../src/foundry/compatibility/wfrp-dialog.mjs";
import { createTaskScope } from "../src/kernel/lifecycle/task-scope.mjs";
import { createHooks, installGlobals } from "./helpers/foundry.mjs";
import { nativeWfrpDialog } from "./fixtures/wfrp5-dialog-10.2.0.mjs";

function fixture(t, { system = "wfrp4e", edition = "5e" } = {}) {
  const hooks = createHooks(), document = new EventTarget();
  const game = { system: { id: system }, settings: { get: () => ({ tests: edition }) }, i18n: { localize: key => key } };
  installGlobals(t, { Hooks: hooks, foundry: { utils: { setProperty: (object, key, value) => { object[key] = value; } } } });
  const numeric = Object.getOwnPropertyDescriptor(Number, "isNumeric");
  Object.defineProperty(Number, "isNumeric", { configurable: true, value: value => value !== "" && Number.isFinite(Number(value)) });
  t.after(() => { if (numeric) Object.defineProperty(Number, "isNumeric", numeric); else delete Number.isNumeric; });
  const Native = nativeWfrpDialog(game), scope = createTaskScope("dialog-test");
  t.after(() => scope.dispose());
  const installed = installWfrpDialog(scope, game, document);
  const make = ({ initial = 0, script = 0, advantage = 0, disadvantage = 0 } = {}) => {
    const app = new Native();
    Object.assign(app, {
      userEntry: {}, initialFields: { SL: initial }, context: {}, data: { scripts: [] }, ignoreModifiers: new Set(),
      tooltips: Object.fromEntries(["clear", "start", "finish", "add", "getTooltips"].map(key => [key, () => ({})])),
      _defaultFields: () => ({ SL: 0, advantage, disadvantage }), computeInitialFields() {}, _hideScripts() {}, _activateScripts() {},
      async computeScripts() { this.fields.SL += script; await this.hold; }, computeFields() { return this.computeState(); },
      renders: 0, render() { this.renders++; this.pending = this._prepareContext({}); return this.pending.then(() => this); },
      element: { contains: target => target === app.target }, target: {}
    });
    app.original = { change: app._onFieldChange, scripts: app.computeScripts, render: app.render };
    hooks.emit("wfrp4e:createRollDialog", app);
    return app;
  };
  const change = async (app, value, name = "SL", type = "number") => {
    const input = { name, type, value: String(value) };
    app._onFieldChange({ currentTarget: input });
    await app.pending;
    return input;
  };
  const pointer = (type, app) => {
    const event = new Event(type);
    Object.defineProperty(event, "target", { value: app.target });
    document.dispatchEvent(event);
  };
  return { hooks, document, scope, installed, make, change, pointer };
}

for (const options of [{}, { script: 1 }, { script: -2 }, { advantage: 2 }, { advantage: 3 }, { disadvantage: 2 }, { disadvantage: 3 }, { initial: 4, script: 2 }]) {
  test(`displayed SL edits preserve native contributions ${JSON.stringify(options)}`, async t => {
    const f = fixture(t), app = f.make(options);
    await app.render();
    let expected = app.fields.SL;
    for (const delta of [-1, -1, 1, 1, 1, -1]) {
      expected += delta;
      const input = await f.change(app, expected);
      assert.equal(app.fields.SL, expected);
      assert.equal(input.value, String(expected), "underlying adjustment never rewrites the displayed input");
    }
    await f.change(app, -7);
    assert.equal(app.fields.SL, -7);
  });
}

test("modifier changes recalculate naturally after a manual edit", async t => {
  const f = fixture(t), app = f.make({ advantage: 2 });
  await app.render();
  await f.change(app, 0);
  assert.equal(app.fields.SL, 0);
  await f.change(app, 3, "advantage");
  assert.equal(app.fields.SL, 1);
  await f.change(app, 0);
  assert.equal(app.fields.SL, 0);
});

test("blank SL and other native field changes retain their native values", async t => {
  const f = fixture(t), app = f.make();
  await app.render();
  await f.change(app, "");
  assert.equal(app.userEntry.SL, "");
  await f.change(app, "hard", "difficulty", "select-one");
  assert.equal(app.fields.difficulty, "hard");
});

test("blur followed by a counter click retains both edits and renders once after release", async t => {
  const f = fixture(t), app = f.make({ script: 1 });
  await app.render();
  const renders = app.renders;
  f.pointer("pointerdown", app);
  await f.change(app, 7);
  await f.change(app, 6);
  assert.equal(app.renders, renders);
  f.pointer("pointerup", app);
  f.pointer("click", app);
  await new Promise(resolve => setTimeout(resolve, 10));
  await app.pending;
  assert.equal(app.fields.SL, 6);
  assert.equal(app.renders, renders + 1);
});

test("native state clicks combine with the pending edit without a duplicate render", async t => {
  const f = fixture(t), app = f.make();
  await app.render();
  f.pointer("pointerdown", app);
  await f.change(app, 7);
  app.userEntry.advantage = 2;
  await app.render();
  const renders = app.renders;
  f.pointer("click", app);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(app.fields.SL, 8);
  assert.equal(app.renders, renders);
});

test("submission commits focused SL, recomputes, and invokes the native handler once", async t => {
  const f = fixture(t), app = f.make({ script: 1 });
  await app.render();
  Object.assign(app.target, { name: "SL", type: "number", value: "7" });
  f.document.activeElement = app.target;
  let submissions = 0;
  app.options = { form: { handler() { submissions++; assert.equal(this.fields.SL, 7); assert.equal(this.currentFocus, null); } } };
  for (let i = 0; i < 2; i++) {
    const event = new Event("submit", { cancelable: true });
    Object.defineProperty(event, "target", { value: app.target });
    f.document.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
  }
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(app.fields.SL, 7);
  assert.equal(submissions, 1);
});

test("closing a pressed dialog cancels deferred work and restores only owned methods", async t => {
  const f = fixture(t), app = f.make();
  await app.render();
  f.pointer("pointerdown", app);
  await f.change(app, 7);
  f.pointer("pointerup", app);
  const newer = () => {};
  app.computeScripts = newer;
  f.hooks.emit("closeApplicationV2", app);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(app.renders, 1);
  assert.equal(app._onFieldChange, app.original.change);
  assert.equal(app.render, app.original.render);
  assert.equal(app.computeScripts, newer);
  assert.equal(Object.hasOwn(app, "_onFieldChange"), false);
});

test("closing during submission recomputation cannot submit afterward", async t => {
  const f = fixture(t), app = f.make();
  await app.render();
  let release, submissions = 0;
  app.hold = new Promise(resolve => { release = resolve; });
  app.options = { form: { handler() { submissions++; } } };
  const event = new Event("submit", { cancelable: true });
  Object.defineProperty(event, "target", { value: app.target });
  f.document.dispatchEvent(event);
  f.hooks.emit("closeApplicationV2", app);
  release();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(submissions, 0);
});

test("an SL edit in one dialog cannot change another dialog", async t => {
  const f = fixture(t), first = f.make({ script: 1 }), second = f.make({ disadvantage: 3 });
  await first.render(); await second.render();
  f.pointer("pointerdown", first);
  await f.change(first, 7);
  await f.change(second, -4);
  assert.equal(second.fields.SL, -4);
  f.pointer("pointerup", first);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(first.fields.SL, 7);
  assert.equal(second.fields.SL, -4);
});

test("scope disposal restores open dialogs and removes hooks", async t => {
  const f = fixture(t), app = f.make();
  f.hooks.emit("wfrp4e:createRollDialog", app);
  f.scope.dispose();
  assert.equal(app._onFieldChange, app.original.change);
  assert.equal(app.computeScripts, app.original.scripts);
  assert.equal(f.hooks.count("wfrp4e:createRollDialog"), 0);
});

test("other systems remain native", t => {
  const f = fixture(t, { system: "dnd5e" });
  assert.equal(f.installed, false);
  assert.equal(f.hooks.count("wfrp4e:createRollDialog"), 0);
});

test("WFRP4e remains native", t => {
  const four = fixture(t, { edition: "4e" }), app = four.make();
  assert.equal(app._onFieldChange, app.original.change);
});
