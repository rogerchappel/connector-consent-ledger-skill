import { readFile } from "node:fs/promises";

export async function readPlan(file) {
  const text = await readFile(file, "utf8");
  return parsePlanText(text, file);
}

export function parsePlanText(text, label = "input") {
  const trimmed = text.trim();
  if (!trimmed) throw planError(label, "plan is blank");
  if (/^(?:[\[{]|"|-?\d|null\b|true\b|false\b)/.test(trimmed)) {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      const location = jsonErrorLocation(trimmed, error);
      throw planError(label, `invalid JSON${location}: ${error.message}`);
    }
    return normalizePlan(parsed, label);
  }
  return normalizePlan(parseTinyYaml(trimmed, label), label);
}

export function normalizePlan(plan, label = "input") {
  if (Array.isArray(plan)) return validatedPlan({ actions: plan }, label);
  if (!isObject(plan)) {
    throw planError(label, "plan root must be an object or array");
  }
  if (Object.hasOwn(plan, "actions")) {
    if (!Array.isArray(plan.actions)) {
      throw planError(label, "actions must be an array");
    }
    return validatedPlan(plan, label);
  }
  if (hasRecognizedActionField(plan)) {
    return validatedPlan({ actions: [plan] }, label);
  }
  throw planError(label, "unrecognized plan object; expected an actions array, an action array, or a single action object");
}

function validatedPlan(plan, label) {
  for (const field of ["name", "source"]) {
    if (Object.hasOwn(plan, field)) validatePlanLabel(plan[field], label, field);
  }
  plan.actions.forEach((action, index) => {
    if (!isObject(action)) {
      throw planError(label, `actions[${index}] must be an object`);
    }
    if (!hasRecognizedActionField(action)) {
      throw planError(label, `actions[${index}] has no recognized action fields`);
    }
    if (!Object.hasOwn(action, "connector")) {
      throw planError(label, `actions[${index}].connector is required and must be a non-empty string`);
    }
    for (const field of ACTION_STRING_FIELDS) {
      if (Object.hasOwn(action, field)) {
        validateNonEmptyString(action[field], label, `actions[${index}].${field}`);
      }
    }
    validateSideEffectAliases(action, label, index);
    if (Object.hasOwn(action, "evidence")) {
      validateEvidence(action.evidence, label, `actions[${index}].evidence`);
    }
    if (Object.hasOwn(action, "state") && action.state !== "blocked") {
      throw planError(label, `actions[${index}].state must be exactly "blocked"`);
    }
  });
  return plan;
}

function validatePlanLabel(value, label, field) {
  if (typeof value !== "string" || !value.trim() || /[\u0000-\u001f\u007f]/.test(value)) {
    throw planError(label, `${field} must be a non-empty single-line string without control characters`);
  }
}

const ACTION_STRING_FIELDS = [
  "id", "connector", "action", "operation", "target", "sideEffect",
  "side_effect", "effect", "risk"
];

const SIDE_EFFECT_FIELDS = ["sideEffect", "side_effect", "effect", "risk"];

function validateSideEffectAliases(action, label, index) {
  const aliases = SIDE_EFFECT_FIELDS
    .filter((field) => Object.hasOwn(action, field))
    .map((field) => ({ field, value: normalizeSideEffect(action[field]) }));
  if (new Set(aliases.map(({ value }) => value)).size > 1) {
    throw planError(
      label,
      `actions[${index}] has conflicting side-effect aliases: ${aliases.map(({ field }) => field).join(", ")}`
    );
  }
}

function normalizeSideEffect(value) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function validateNonEmptyString(value, label, path) {
  if (typeof value !== "string" || !value.trim()) {
    throw planError(label, `${path} must be a non-empty string`);
  }
}

function validateEvidence(value, label, path) {
  if (typeof value === "string") {
    if (!value.trim()) {
      throw planError(label, `${path} must be a non-empty string or an array of non-empty strings`);
    }
    return;
  }
  if (!Array.isArray(value)) {
    throw planError(label, `${path} must be a non-empty string or an array of non-empty strings`);
  }
  value.forEach((entry, index) => validateNonEmptyString(entry, label, `${path}[${index}]`));
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasRecognizedActionField(action) {
  return [
    "id", "connector", "action", "operation", "target", "sideEffect",
    "side_effect", "effect", "risk", "state", "evidence"
  ].some((field) => Object.hasOwn(action, field));
}

function planError(label, message) {
  return new Error(`${label}: ${message}`);
}

function jsonErrorLocation(text, error) {
  const match = error.message.match(/position (\d+)/i);
  if (!match) return "";
  const position = Number(match[1]);
  const before = text.slice(0, position);
  const line = before.split("\n").length;
  const column = position - before.lastIndexOf("\n");
  return ` at line ${line}, column ${column}`;
}

function parseTinyYaml(text, label) {
  const lines = text.split(/\r?\n/);
  let root = {};
  let currentKey = null;
  let currentItem = null;
  let nestedSequence = null;
  for (const raw of lines) {
    const line = stripYamlComment(raw);
    if (!line.trim()) continue;
    const keyMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (keyMatch && !raw.startsWith(" ")) {
      if (Array.isArray(root)) throw new Error(`Unsupported YAML shape in ${label}: ${raw}`);
      const [, key, value] = keyMatch;
      if (Object.hasOwn(root, key)) {
        throw planError(label, `duplicate YAML mapping key "${key}"`);
      }
      if (value) root[key] = scalar(value);
      else {
        root[key] = [];
        currentKey = key;
      }
      nestedSequence = null;
      continue;
    }
    const nestedItemMatch = line.match(/^(\s+)-(?:\s(.*))?$/);
    if (nestedItemMatch && nestedSequence && nestedItemMatch[1].length > nestedSequence.indent) {
      currentItem[nestedSequence.key].push(scalar(nestedItemMatch[2] ?? ""));
      continue;
    }
    const itemMatch = line.match(/^\s*-\s*([A-Za-z0-9_-]+):\s*(.*)$/);
    if (itemMatch && (currentKey || !/^\s/.test(raw))) {
      currentItem = { [itemMatch[1]]: scalar(itemMatch[2]) };
      if (currentKey) root[currentKey].push(currentItem);
      else {
        if (!Array.isArray(root)) root = [];
        root.push(currentItem);
      }
      nestedSequence = null;
      continue;
    }
    const propMatch = line.match(/^(\s+)([A-Za-z0-9_-]+):\s*(.*)$/);
    if (propMatch && currentItem) {
      const [, indent, key, value] = propMatch;
      if (value) {
        currentItem[key] = scalar(value);
        nestedSequence = null;
      } else {
        currentItem[key] = [];
        nestedSequence = { key, indent: indent.length };
      }
      continue;
    }
    throw new Error(`Unsupported YAML shape in ${label}: ${raw}`);
  }
  return root;
}

function stripYamlComment(line) {
  let quote = null;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quote === '"' && character === "\\") {
      index += 1;
      continue;
    }
    if (character === quote) {
      if (quote === "'" && line[index + 1] === "'") {
        index += 1;
      } else {
        quote = null;
      }
      continue;
    }
    if (!quote && (character === '"' || character === "'")) {
      quote = character;
      continue;
    }
    if (!quote && character === "#" && index > 0 && /\s/.test(line[index - 1])) {
      return line.slice(0, index).trimEnd();
    }
  }
  return line;
}

function scalar(value) {
  const trimmed = value.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed.replace(/^['"]|['"]$/g, "");
}
