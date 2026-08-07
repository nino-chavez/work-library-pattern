// Consumer-local copy of Blueprint's dependency-free actor-output YAML subset
// parser. Keeping the parser beside this adapter makes the portal build
// reproducible without turning Work Library behavior into a Blueprint change.

function stripComment(line) {
  let quote = null;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quote) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === "#" && (index === 0 || /\s/.test(line[index - 1]))) {
      return line.slice(0, index);
    }
  }
  return line;
}

function splitTop(value, separator) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let current = "";
  for (const character of value) {
    if (quote) {
      current += character;
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      current += character;
      continue;
    }
    if ("{[(".includes(character)) depth += 1;
    if ("}])".includes(character)) depth -= 1;
    if (character === separator && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += character;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

function parseScalar(raw) {
  const value = raw.trim();
  if (value.startsWith("{")) {
    const object = {};
    for (const part of splitTop(value.replace(/^\{|\}$/g, ""), ",")) {
      const separator = part.indexOf(": ");
      if (separator === -1) throw new Error(`flow-map entry has no "key: value": ${part.trim()}`);
      object[part.slice(0, separator).trim()] = parseScalar(part.slice(separator + 2));
    }
    return object;
  }
  if (value.startsWith("[")) {
    return splitTop(value.replace(/^\[|\]$/g, ""), ",").map(parseScalar);
  }
  const unquoted = value.replace(/^["']|["']$/g, "");
  return unquoted === "null" || unquoted === "" ? null : unquoted;
}

export function parseYamlSubset(text) {
  const lines = [];
  for (const raw of text.split("\n")) {
    const withoutComment = stripComment(raw);
    if (!withoutComment.trim()) continue;
    lines.push({
      indent: withoutComment.match(/^ */)[0].length,
      text: withoutComment.trim(),
    });
  }

  let index = 0;

  function parseNode(minimumIndent) {
    if (index >= lines.length || lines[index].indent < minimumIndent) return null;
    return lines[index].text.startsWith("- ")
      ? parseList(lines[index].indent)
      : parseMap(lines[index].indent);
  }

  function parseMap(indent) {
    const object = {};
    while (index < lines.length && lines[index].indent === indent && !lines[index].text.startsWith("- ")) {
      const line = lines[index];
      const match = line.text.match(/^([A-Za-z0-9_.\/-]+):(?:\s+(.*))?$/);
      if (!match) throw new Error(`unparseable map line: "${line.text}"`);
      index += 1;
      object[match[1]] = match[2] !== undefined && match[2] !== ""
        ? parseScalar(match[2])
        : index < lines.length && lines[index].indent > indent
          ? parseNode(indent + 1)
          : null;
    }
    return object;
  }

  function parseList(indent) {
    const array = [];
    while (index < lines.length && lines[index].indent === indent && lines[index].text.startsWith("- ")) {
      const rest = lines[index].text.slice(2);
      const mapEntry = rest.match(/^([A-Za-z0-9_.\/-]+):(?:\s+(.*))?$/);
      if (mapEntry) {
        lines[index] = { indent: indent + 2, text: rest };
        array.push(parseMap(indent + 2));
      } else {
        array.push(parseScalar(rest));
        index += 1;
      }
    }
    return array;
  }

  const document = parseNode(0) ?? {};
  if (index < lines.length) throw new Error(`trailing unparsed content at: "${lines[index].text}"`);
  return document;
}
