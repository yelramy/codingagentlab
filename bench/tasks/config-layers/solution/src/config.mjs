const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function merge(base, layer) {
  const result = { ...base };
  for (const [name, value] of Object.entries(layer)) {
    const append = name.endsWith('+');
    const key = append ? name.slice(0, -1) : name;
    if (value === null) delete result[key];
    else if (append) result[key] = [...(Array.isArray(result[key]) ? result[key] : []), ...value];
    else if (isObject(value)) result[key] = merge(isObject(result[key]) ? result[key] : {}, value);
    else result[key] = structuredClone(value);
  }
  return result;
}

function lookup(root, path) {
  let value = root;
  for (const key of path.split('.')) {
    if (value === null || typeof value !== 'object' || !(key in value)) {
      throw new Error(`Nothing at "${path}"`);
    }
    value = value[key];
  }
  return value;
}

// Fills in references. `trail` holds the paths being followed, so a loop can be seen.
function fill(value, root, trail) {
  if (Array.isArray(value)) return value.map((item) => fill(item, root, trail));
  if (isObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, root, trail)]));
  }
  if (typeof value !== 'string') return value;

  const follow = (path) => {
    if (trail.includes(path)) throw new Error(`References loop: ${[...trail, path].join(' -> ')}`);
    return fill(lookup(root, path), root, [...trail, path]);
  };
  const whole = /^\$\{([^}]+)\}$/.exec(value);
  if (whole) return follow(whole[1]);
  return value.replace(/\$\{([^}]+)\}/g, (_, path) => String(follow(path)));
}

export function resolve(layers) {
  const merged = layers.reduce(merge, {});
  return fill(merged, merged, []);
}
