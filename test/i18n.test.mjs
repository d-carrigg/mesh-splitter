import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createTranslator, resolveLanguage, translateError } from "../app/i18n.js";

test("the OrcaSlicer language takes precedence over the WebView locale", () => {
  assert.equal(resolveLanguage("de_DE", ["en-US"]), "de");
  assert.equal(resolveLanguage("en_US", ["de-DE"]), "en");
  assert.equal(resolveLanguage("fr_FR", ["de-DE"]), "en");
  assert.equal(resolveLanguage("", ["fr-FR", "de-AT"]), "de");
});

test("German messages interpolate values without translating user content", () => {
  const german = createTranslator("de");
  const english = createTranslator("en");
  const name = "Robot & {0}.stl";
  assert.equal(german("loadedFromThePlate", name), `„${name}“ vom Druckbett geladen`);
  assert.equal(english("loadedFromThePlate", name), `Loaded ${name} from the plate`);
});

test("known application errors localize while preserving provider diagnostics", () => {
  assert.equal(translateError("de", "Not enough faces in scope."), "Im ausgewählten Bereich sind zu wenige Flächen vorhanden.");
  assert.equal(translateError("de", "3MF part missing: Objects/a.3mf"), "3MF-Teil fehlt: Objects/a.3mf");
  assert.equal(translateError("de", "Custom provider HTTP 429: upstream rate limit"), "Custom provider HTTP 429: upstream rate limit");
});

test("markup and editor reference catalog message IDs", () => {
  const html = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
  const editor = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");
  const ids = [
    ...Array.from(html.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g), ([, id]) => id),
    ...Array.from(editor.matchAll(/uiText\("([^"]+)"/g), ([, id]) => id),
  ];
  const english = createTranslator("en"), german = createTranslator("de");
  assert.ok(ids.length > 0);
  for (const id of new Set(ids)) {
    assert.equal(typeof english(id), "string", id);
    assert.equal(typeof german(id), "string", id);
  }
});
