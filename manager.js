const api = typeof browser !== 'undefined' ? browser : chrome;

const MY_RULES_ID = '__my-rules__';
const MY_RULES_NAME = 'My rules';

const form = {
  ruleId: document.getElementById('ruleId'),
  name: document.getElementById('name'),
  urlPattern: document.getElementById('urlPattern'),
  mode: document.getElementById('mode'),
  matchType: document.getElementById('matchType'),
  method: document.getElementById('method'),
  status: document.getElementById('status'),
  contentType: document.getElementById('contentType'),
  body: document.getElementById('body'),
  patches: document.getElementById('patches'),
  enabled: document.getElementById('enabled'),
};

const formTitle = document.getElementById('formTitle');
const formError = document.getElementById('formError');
const packsContainer = document.getElementById('packs');
const emptyState = document.getElementById('emptyState');
const replaceFields = document.getElementById('replaceFields');
const patchFields = document.getElementById('patchFields');
const packMessage = document.getElementById('packMessage');
const importFile = document.getElementById('importFile');

const openSectionIds = new Set([MY_RULES_ID]);

async function loadState() {
  const data = await api.storage.local.get(['rules', 'packs']);
  return { rules: data.rules || [], packs: data.packs || [] };
}

function saveState({ rules, packs }) {
  return api.storage.local.set({ rules, packs });
}

function pruneEmptyPacks(rules, packs) {
  const usedPackIds = new Set(rules.map((rule) => rule.packId));
  return packs.filter((pack) => usedPackIds.has(pack.id));
}

function updateModeFields() {
  const isPatch = form.mode.value === 'patch';
  replaceFields.style.display = isPatch ? 'none' : 'block';
  patchFields.style.display = isPatch ? 'block' : 'none';
}

function resetForm() {
  form.ruleId.value = '';
  form.name.value = '';
  form.urlPattern.value = '';
  form.mode.value = 'replace';
  form.matchType.value = 'contains';
  form.method.value = 'ANY';
  form.status.value = '200';
  form.contentType.value = 'application/json';
  form.body.value = '';
  form.patches.value = '';
  form.enabled.checked = true;
  formTitle.textContent = 'New Rule';
  formError.textContent = '';
  updateModeFields();
}

function loadIntoForm(rule) {
  form.ruleId.value = rule.id;
  form.name.value = rule.name || '';
  form.urlPattern.value = rule.urlPattern;
  form.mode.value = rule.mode === 'patch' ? 'patch' : 'replace';
  form.matchType.value = rule.matchType;
  form.method.value = rule.method;
  form.status.value = rule.status;
  form.contentType.value = rule.contentType;
  form.body.value = rule.body;
  form.patches.value = rule.patches && rule.patches.length ? JSON.stringify(rule.patches, null, 2) : '';
  form.enabled.checked = rule.enabled;
  formTitle.textContent = 'Edit Rule';
  formError.textContent = '';
  updateModeFields();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function buildSections(rules, packs) {
  const packIds = new Set(packs.map((pack) => pack.id));
  const ownRules = rules.filter((rule) => !rule.packId || !packIds.has(rule.packId));

  const sections = [];
  if (ownRules.length > 0) {
    sections.push({ id: MY_RULES_ID, name: MY_RULES_NAME, description: '', rules: ownRules, isPack: false });
  }

  packs.forEach((pack) => {
    sections.push({
      id: pack.id,
      name: pack.name,
      description: pack.description || '',
      rules: rules.filter((rule) => rule.packId === pack.id),
      isPack: true,
    });
  });

  return sections;
}

function isSameRule(rule, packRule) {
  return (
    rule.name === packRule.name &&
    rule.urlPattern === packRule.urlPattern &&
    rule.method === packRule.method &&
    (rule.mode === 'patch' ? 'patch' : 'replace') === packRule.mode
  );
}

function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rules';
}

function downloadJson(fileName, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function createRuleRow(rule) {
  const tr = document.createElement('tr');

  const enabledTd = document.createElement('td');
  const enabledCheckbox = document.createElement('input');
  enabledCheckbox.type = 'checkbox';
  enabledCheckbox.checked = rule.enabled;
  enabledCheckbox.addEventListener('change', async () => {
    const state = await loadState();
    const target = state.rules.find((r) => r.id === rule.id);
    target.enabled = enabledCheckbox.checked;
    await saveState(state);
    refresh();
  });
  enabledTd.appendChild(enabledCheckbox);

  const nameTd = document.createElement('td');
  nameTd.textContent = rule.name || '';
  if (rule.description) {
    const steps = document.createElement('details');
    steps.className = 'rule-steps';
    const stepsSummary = document.createElement('summary');
    stepsSummary.textContent = 'Test steps';
    const stepsText = document.createElement('p');
    stepsText.textContent = rule.description;
    steps.appendChild(stepsSummary);
    steps.appendChild(stepsText);
    nameTd.appendChild(steps);
  }

  const modeTd = document.createElement('td');
  modeTd.textContent = rule.mode === 'patch' ? 'Patch' : 'Replace';

  const methodTd = document.createElement('td');
  methodTd.textContent = rule.method;

  const patternTd = document.createElement('td');
  patternTd.className = 'pattern';
  patternTd.textContent = rule.urlPattern;

  const statusTd = document.createElement('td');
  statusTd.textContent = rule.mode === 'patch' ? 'real' : rule.status;

  const actionsTd = document.createElement('td');
  const editBtn = document.createElement('button');
  editBtn.className = 'link';
  editBtn.textContent = 'Edit';
  editBtn.addEventListener('click', () => loadIntoForm(rule));

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'link';
  deleteBtn.textContent = 'Delete';
  deleteBtn.addEventListener('click', async () => {
    const state = await loadState();
    const rules = state.rules.filter((r) => r.id !== rule.id);
    await saveState({ rules, packs: pruneEmptyPacks(rules, state.packs) });
    refresh();
  });

  actionsTd.appendChild(editBtn);
  actionsTd.appendChild(deleteBtn);

  [enabledTd, nameTd, modeTd, methodTd, patternTd, statusTd, actionsTd].forEach((td) => tr.appendChild(td));
  return tr;
}

function createRulesTable(rules) {
  const table = document.createElement('table');
  const head = document.createElement('thead');
  const headRow = document.createElement('tr');
  ['Enabled', 'Name', 'Mode', 'Method', 'URL Pattern', 'Status', ''].forEach((label) => {
    const th = document.createElement('th');
    th.textContent = label;
    headRow.appendChild(th);
  });
  head.appendChild(headRow);

  const body = document.createElement('tbody');
  rules.forEach((rule) => body.appendChild(createRuleRow(rule)));

  table.appendChild(head);
  table.appendChild(body);
  return table;
}

function createSection(section) {
  const enabledCount = section.rules.filter((rule) => rule.enabled).length;
  const totalCount = section.rules.length;

  const details = document.createElement('details');
  details.className = 'pack';
  details.dataset.sectionId = section.id;
  details.open = openSectionIds.has(section.id);
  details.addEventListener('toggle', () => {
    if (details.open) {
      openSectionIds.add(section.id);
    } else {
      openSectionIds.delete(section.id);
    }
  });

  const summary = document.createElement('summary');
  summary.title = 'Click to expand or collapse';

  const chevron = document.createElement('span');
  chevron.className = 'pack-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.textContent = '▶';

  const masterToggle = document.createElement('input');
  masterToggle.type = 'checkbox';
  masterToggle.className = 'pack-toggle';
  masterToggle.title = 'Turn every rule in this section on or off';
  masterToggle.checked = totalCount > 0 && enabledCount === totalCount;
  masterToggle.indeterminate = enabledCount > 0 && enabledCount < totalCount;
  masterToggle.addEventListener('change', async () => {
    const ids = new Set(section.rules.map((rule) => rule.id));
    const state = await loadState();
    state.rules.forEach((rule) => {
      if (ids.has(rule.id)) rule.enabled = masterToggle.checked;
    });
    await saveState(state);
    refresh();
  });

  const nameLabel = document.createElement('span');
  nameLabel.className = 'pack-name';
  nameLabel.textContent = section.name;

  const badge = document.createElement('span');
  badge.className = 'pack-badge';
  badge.textContent = `${enabledCount} of ${totalCount} on`;

  const exportBtn = document.createElement('button');
  exportBtn.className = 'secondary';
  exportBtn.textContent = 'Export';
  exportBtn.addEventListener('click', (event) => {
    event.preventDefault();
    const pack = ApiPolicePack.toPack(section.rules, { name: section.name, description: section.description });
    downloadJson(`${slugify(section.name)}.json`, pack);
    packMessage.textContent = `Exported "${section.name}" (${totalCount} rule(s)).`;
  });

  summary.appendChild(chevron);
  summary.appendChild(masterToggle);
  summary.appendChild(nameLabel);
  summary.appendChild(badge);
  summary.appendChild(exportBtn);

  if (section.isPack) {
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'secondary';
    deleteBtn.textContent = 'Delete pack';
    deleteBtn.addEventListener('click', async (event) => {
      event.preventDefault();
      if (!window.confirm(`Delete the pack "${section.name}" and its ${totalCount} rule(s)?`)) return;

      const state = await loadState();
      const rules = state.rules.filter((rule) => rule.packId !== section.id);
      await saveState({ rules, packs: state.packs.filter((pack) => pack.id !== section.id) });
      openSectionIds.delete(section.id);
      packMessage.textContent = `Deleted the pack "${section.name}".`;
      refresh();
    });
    summary.appendChild(deleteBtn);
  } else {
    const deleteAllBtn = document.createElement('button');
    deleteAllBtn.className = 'secondary';
    deleteAllBtn.textContent = 'Delete all';
    deleteAllBtn.addEventListener('click', async (event) => {
      event.preventDefault();
      if (!window.confirm(`Delete all ${totalCount} rule(s) in "${section.name}"? Packs are not affected.`)) return;

      const ids = new Set(section.rules.map((rule) => rule.id));
      const state = await loadState();
      const rules = state.rules.filter((rule) => !ids.has(rule.id));
      await saveState({ rules, packs: pruneEmptyPacks(rules, state.packs) });
      packMessage.textContent = `Deleted ${totalCount} rule(s) from "${section.name}".`;
      refresh();
    });
    summary.appendChild(deleteAllBtn);
  }

  const body = document.createElement('div');
  body.className = 'pack-body';
  if (section.description) {
    const description = document.createElement('p');
    description.className = 'pack-description';
    description.textContent = section.description;
    body.appendChild(description);
  }
  body.appendChild(createRulesTable(section.rules));

  details.appendChild(summary);
  details.appendChild(body);
  return details;
}

async function refresh() {
  const { rules, packs } = await loadState();
  packsContainer.innerHTML = '';
  emptyState.style.display = rules.length === 0 ? 'block' : 'none';
  buildSections(rules, packs).forEach((section) => packsContainer.appendChild(createSection(section)));
}

function readPatchesFromForm() {
  const text = form.patches.value.trim();
  if (!text) return [];

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

document.getElementById('saveRule').addEventListener('click', async () => {
  const isPatch = form.mode.value === 'patch';
  const patches = isPatch ? readPatchesFromForm() : [];

  if (isPatch && patches === null) {
    formError.textContent = 'Patches must be valid JSON.';
    return;
  }

  const rule = {
    id: form.ruleId.value || crypto.randomUUID(),
    name: form.name.value.trim(),
    urlPattern: form.urlPattern.value.trim(),
    mode: form.mode.value,
    matchType: form.matchType.value,
    method: form.method.value,
    status: Number(form.status.value),
    contentType: form.contentType.value.trim() || 'application/json',
    body: form.body.value,
    patches,
    enabled: form.enabled.checked,
  };

  const error = ApiPolicePack.validateRule(rule);
  if (error) {
    formError.textContent = error;
    return;
  }

  const state = await loadState();
  const existingIndex = state.rules.findIndex((r) => r.id === rule.id);
  if (existingIndex >= 0) {
    state.rules[existingIndex] = { ...state.rules[existingIndex], ...rule };
  } else {
    state.rules.push(rule);
  }

  await saveState(state);
  resetForm();
  refresh();
});

document.getElementById('exportRules').addEventListener('click', async () => {
  const { rules } = await loadState();
  if (rules.length === 0) {
    packMessage.textContent = 'There are no rules to export.';
    return;
  }

  const pack = ApiPolicePack.toPack(rules, { name: 'API Police rules' });
  downloadJson('api-police-rules.json', pack);
  packMessage.textContent = `Exported ${rules.length} rule(s).`;
});

document.getElementById('importRules').addEventListener('click', () => importFile.click());

importFile.addEventListener('change', async () => {
  const [file] = importFile.files;
  importFile.value = '';
  if (!file) return;

  try {
    const imported = ApiPolicePack.parsePack(await file.text());
    const state = await loadState();
    const existingPack = state.packs.find((pack) => pack.name === imported.name);

    if (existingPack) {
      const confirmed = window.confirm(
        `A pack named "${imported.name}" is already imported. Replace its rules with this file? ` +
          'Your on/off choices and edits in that pack will be reset.',
      );
      if (!confirmed) {
        packMessage.textContent = 'Import cancelled. Nothing changed.';
        return;
      }
    }

    const packId = existingPack ? existingPack.id : crypto.randomUUID();
    const packRules = imported.rules.map((rule) => ({ ...rule, packId }));

    const knownPackIds = new Set(state.packs.map((pack) => pack.id));
    const matchingOwnRules = existingPack
      ? []
      : state.rules.filter(
          (rule) =>
            (!rule.packId || !knownPackIds.has(rule.packId)) &&
            imported.rules.some((packRule) => isSameRule(rule, packRule)),
        );
    const shouldAbsorbOwnRules =
      matchingOwnRules.length > 0 &&
      window.confirm(
        `${matchingOwnRules.length} rule(s) in "${MY_RULES_NAME}" match this pack (probably from an earlier import). ` +
          'OK moves them into the pack, so they are not duplicated and their on/off choices reset. ' +
          'Cancel keeps them as separate rules.',
      );
    const absorbedIds = new Set(shouldAbsorbOwnRules ? matchingOwnRules.map((rule) => rule.id) : []);

    const otherRules = state.rules.filter((rule) => rule.packId !== packId && !absorbedIds.has(rule.id));
    const firstExistingIndex = existingPack
      ? state.rules.findIndex((rule) => rule.packId === packId)
      : state.rules.findIndex((rule) => absorbedIds.has(rule.id));
    const insertAt = firstExistingIndex === -1 ? otherRules.length : firstExistingIndex;
    otherRules.splice(insertAt, 0, ...packRules);

    const packMeta = { id: packId, name: imported.name, description: imported.description };
    const packs = existingPack
      ? state.packs.map((pack) => (pack.id === packId ? packMeta : pack))
      : [...state.packs, packMeta];

    await saveState({ rules: otherRules, packs });
    openSectionIds.add(packId);
    const absorbedNote = absorbedIds.size > 0 ? ` Moved ${absorbedIds.size} matching rule(s) out of "${MY_RULES_NAME}".` : '';
    packMessage.textContent = `${existingPack ? 'Updated' : 'Imported'} the pack "${imported.name}" (${packRules.length} rule(s)).${absorbedNote}`;
    refresh();
  } catch (error) {
    packMessage.textContent = `Import failed: ${error.message}`;
  }
});

form.mode.addEventListener('change', updateModeFields);
document.getElementById('clearForm').addEventListener('click', resetForm);

updateModeFields();
refresh();
