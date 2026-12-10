const ApiPolicePack = (() => {
  const FORMAT = 'api-police-pack';
  const VERSION = 1;
  const METHODS = ['ANY', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
  const MATCH_TYPES = ['contains', 'wildcard'];
  const MODES = ['replace', 'patch'];
  const PACK_KEYS = ['format', 'version', 'name', 'description', 'rules'];
  const RULE_KEYS = [
    'name',
    'description',
    'urlPattern',
    'matchType',
    'method',
    'mode',
    'enabled',
    'status',
    'contentType',
    'body',
    'patches',
  ];

  const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';
  const isHttpStatus = (value) => Number.isInteger(value) && value >= 100 && value <= 599;

  function validatePatches(patches) {
    if (!Array.isArray(patches) || patches.length === 0) {
      return 'Patches must be a non-empty JSON array.';
    }

    const isValidPatch = (patch) =>
      isPlainObject(patch) &&
      isNonEmptyString(patch.path) &&
      'value' in patch &&
      (patch.where === undefined || isPlainObject(patch.where)) &&
      Object.keys(patch).every((key) => ['path', 'value', 'where'].includes(key));

    return patches.every(isValidPatch)
      ? null
      : 'Each patch needs a "path" string and a "value"; "where" must be an object; no other fields are allowed.';
  }

  function validateRule(rule) {
    if (!rule.urlPattern) {
      return 'Target URL pattern is required.';
    }

    if (rule.mode === 'patch') {
      return validatePatches(rule.patches);
    }

    if (!isHttpStatus(rule.status)) {
      return 'Status code must be a valid HTTP status (100-599).';
    }

    return null;
  }

  function validatePackRule(packRule) {
    if (!isPlainObject(packRule)) return 'Rule must be an object.';

    const unknownKey = Object.keys(packRule).find((key) => !RULE_KEYS.includes(key));
    if (unknownKey) return `Unknown field "${unknownKey}".`;

    if (!isNonEmptyString(packRule.name)) return '"name" is required.';
    if (packRule.description !== undefined && typeof packRule.description !== 'string') {
      return '"description" must be a string.';
    }
    if (!isNonEmptyString(packRule.urlPattern)) return '"urlPattern" is required.';
    if (packRule.matchType !== undefined && !MATCH_TYPES.includes(packRule.matchType)) {
      return `"matchType" must be one of: ${MATCH_TYPES.join(', ')}.`;
    }
    if (packRule.method !== undefined && !METHODS.includes(packRule.method)) {
      return `"method" must be one of: ${METHODS.join(', ')}.`;
    }
    if (!MODES.includes(packRule.mode)) return `"mode" must be one of: ${MODES.join(', ')}.`;
    if (packRule.enabled !== undefined && typeof packRule.enabled !== 'boolean') {
      return '"enabled" must be true or false.';
    }

    if (packRule.mode === 'patch') {
      const replaceOnlyKey = ['status', 'contentType', 'body'].find((key) => key in packRule);
      if (replaceOnlyKey) return `Patch rules cannot define "${replaceOnlyKey}".`;
      return validatePatches(packRule.patches);
    }

    if ('patches' in packRule) return 'Replace rules cannot define "patches".';
    if (!isHttpStatus(packRule.status)) return '"status" must be an HTTP status (100-599).';
    if (!('body' in packRule)) return '"body" is required for replace rules.';
    if (packRule.contentType !== undefined && !isNonEmptyString(packRule.contentType)) {
      return '"contentType" must be a non-empty string.';
    }

    return null;
  }

  function toRule(packRule) {
    const isPatch = packRule.mode === 'patch';
    const body = typeof packRule.body === 'string' ? packRule.body : JSON.stringify(packRule.body ?? '', null, 2);

    return {
      id: crypto.randomUUID(),
      name: packRule.name.trim(),
      description: packRule.description || '',
      urlPattern: packRule.urlPattern.trim(),
      matchType: packRule.matchType || 'contains',
      method: packRule.method || 'ANY',
      mode: packRule.mode,
      status: isPatch ? 200 : packRule.status,
      contentType: packRule.contentType || 'application/json',
      body: isPatch ? '' : body,
      patches: isPatch ? packRule.patches : [],
      enabled: packRule.enabled !== false,
    };
  }

  function toPackRule(rule) {
    const base = {
      name: rule.name || rule.urlPattern,
      ...(rule.description ? { description: rule.description } : {}),
      urlPattern: rule.urlPattern,
      matchType: rule.matchType,
      method: rule.method,
      mode: rule.mode === 'patch' ? 'patch' : 'replace',
      enabled: rule.enabled,
    };

    return base.mode === 'patch'
      ? { ...base, patches: rule.patches }
      : { ...base, status: rule.status, contentType: rule.contentType, body: rule.body };
  }

  function toPack(rules, { name, description }) {
    return {
      format: FORMAT,
      version: VERSION,
      name,
      ...(description ? { description } : {}),
      rules: rules.map(toPackRule),
    };
  }

  function parsePack(text) {
    const pack = JSON.parse(text);

    if (!isPlainObject(pack) || pack.format !== FORMAT) {
      throw new Error(`Not a rule pack: "format" must be "${FORMAT}".`);
    }
    if (pack.version !== VERSION) {
      throw new Error(`Unsupported pack version ${pack.version}; this extension reads version ${VERSION}.`);
    }

    const unknownKey = Object.keys(pack).find((key) => !PACK_KEYS.includes(key));
    if (unknownKey) throw new Error(`Unknown pack field "${unknownKey}".`);

    if (!isNonEmptyString(pack.name)) {
      throw new Error('The pack needs a "name": importing the same name again replaces that pack.');
    }
    if (pack.description !== undefined && typeof pack.description !== 'string') {
      throw new Error('Pack "description" must be a string.');
    }

    if (!Array.isArray(pack.rules) || pack.rules.length === 0) {
      throw new Error('The pack has no rules.');
    }

    pack.rules.forEach((packRule, index) => {
      const error = validatePackRule(packRule);
      if (error) throw new Error(`Rule ${index + 1}: ${error}`);
    });

    return { name: pack.name.trim(), description: pack.description || '', rules: pack.rules.map(toRule) };
  }

  return { FORMAT, VERSION, validatePatches, validateRule, validatePackRule, toPack, parsePack };
})();

if (typeof module !== 'undefined') {
  module.exports = ApiPolicePack;
}
