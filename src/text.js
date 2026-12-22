// Quiz question. Descriptions that start with an article read as "It is a small generator…"; others stand alone.
export function questionText(description) {
  const what = description.split(/(?<=\.)\s/)[0];
  return `Which part is highlighted? ${/^(an?|the)\s/i.test(what) ? `It is ${what[0].toLowerCase()}${what.slice(1)}` : what}`;
}

// Heading while a model is built. Questions and long topics don't fit "Building your …".
export function buildingTitle(topic) {
  const t = topic.trim().replace(/^(an?|the|my|your)\s+/i, "");
  return !t || t.length > 40 || /\?|^(how|what|why|when|where|who|which)\b/i.test(t) ? "Building your model" : `Building your ${t}`;
}
