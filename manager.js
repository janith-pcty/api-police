const api = typeof browser !== 'undefined' ? browser : chrome;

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
const rulesBody = document.getElementById('rulesBody');
const emptyState = document.getElementById('emptyState');
const replaceFields = document.getElementById('replaceFields');
const patchFields = document.getElementById('patchFields');
const packMessage = document.getElementById('packMessage');
const importFile = document.getElementById('importFile');

function loadRules() {
  return api.storage.local.get('rules').then((data) => data.rules || []);
}

function saveRules(rules) {
  return api.storage.local.set({ rules });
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

function renderRules(rules) {
  rulesBody.innerHTML = '';
  emptyState.style.display = rules.length === 0 ? 'block' : 'none';

  rules.forEach((rule) => {
    const tr = document.createElement('tr');

    const enabledTd = document.createElement('td');
    const enabledCheckbox = document.createElement('input');
    enabledCheckbox.type = 'checkbox';
    enabledCheckbox.checked = rule.enabled;
    enabledCheckbox.addEventListener('change', async () => {
      const all = await loadRules();
      const target = all.find((r) => r.id === rule.id);
      target.enabled = enabledCheckbox.checked;
      await saveRules(all);
    });
    enabledTd.appendChild(enabledCheckbox);

    const nameTd = document.createElement('td');
    nameTd.textContent = rule.name || '';
    nameTd.title = rule.description || '';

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
      const all = await loadRules();
      await saveRules(all.filter((r) => r.id !== rule.id));
      refresh();
    });

    actionsTd.appendChild(editBtn);
    actionsTd.appendChild(deleteBtn);

    tr.appendChild(enabledTd);
    tr.appendChild(nameTd);
    tr.appendChild(modeTd);
    tr.appendChild(methodTd);
    tr.appendChild(patternTd);
    tr.appendChild(statusTd);
    tr.appendChild(actionsTd);
    rulesBody.appendChild(tr);
  });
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

async function refresh() {
  const rules = await loadRules();
  renderRules(rules);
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

  const all = await loadRules();
  const existingIndex = all.findIndex((r) => r.id === rule.id);
  if (existingIndex >= 0) {
    all[existingIndex] = { ...all[existingIndex], ...rule };
  } else {
    all.push(rule);
  }

  await saveRules(all);
  resetForm();
  refresh();
});

document.getElementById('exportRules').addEventListener('click', async () => {
  const rules = await loadRules();
  if (rules.length === 0) {
    packMessage.textContent = 'There are no rules to export.';
    return;
  }

  const pack = ApiPolicePack.toPack(rules);
  const url = URL.createObjectURL(new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'api-police-rules.json';
  link.click();
  URL.revokeObjectURL(url);
  packMessage.textContent = `Exported ${rules.length} rule(s).`;
});

document.getElementById('importRules').addEventListener('click', () => importFile.click());

importFile.addEventListener('change', async () => {
  const [file] = importFile.files;
  importFile.value = '';
  if (!file) return;

  try {
    const { rules: imported } = ApiPolicePack.parsePack(await file.text());
    const all = await loadRules();
    await saveRules([...all, ...imported]);
    packMessage.textContent = `Imported ${imported.length} rule(s). Nothing was overwritten.`;
    refresh();
  } catch (error) {
    packMessage.textContent = `Import failed: ${error.message}`;
  }
});

form.mode.addEventListener('change', updateModeFields);
document.getElementById('clearForm').addEventListener('click', resetForm);

updateModeFields();
refresh();
