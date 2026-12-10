(function () {
  let rules = [];
  let globalEnabled = true;

  console.log('%c[API Response Modder] interceptor loaded on this page', 'color: #1a56db; font-weight: bold;');

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (data && data.source === 'api-response-modder' && data.type === 'rules-update') {
      rules = data.rules;
      globalEnabled = data.globalEnabled;
      console.log('%c[API Response Modder] rules updated', 'color: #1a56db; font-weight: bold;', { rules, globalEnabled });
    }
  });

  function matchesPattern(url, pattern, matchType) {
    if (matchType === 'wildcard') {
      const escaped = pattern
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*');
      return new RegExp('^' + escaped + '$').test(url);
    }
    return url.includes(pattern);
  }

  function findRule(url, method) {
    if (!globalEnabled) return null;
    for (const rule of rules) {
      if (!rule.enabled) continue;
      if (rule.method !== 'ANY' && rule.method !== method) continue;
      if (matchesPattern(url, rule.urlPattern, rule.matchType)) return rule;
    }
    return null;
  }

  const PATH_TOKEN = /([^.[\]]+)|\[(\*|\d+)\]/g;

  function parsePath(path) {
    return Array.from(path.matchAll(PATH_TOKEN), (match) => (match[1] !== undefined ? match[1] : match[2]));
  }

  function matchesWhere(node, where) {
    if (!where) return true;
    return Object.entries(where).every(([field, expected]) => node[field] === expected);
  }

  function applyPatch(node, tokens, value, where) {
    if (node === null || typeof node !== 'object') return;

    const [token, ...remaining] = tokens;
    const keys = token === '*' ? Object.keys(node) : [token];

    for (const key of keys) {
      if (remaining.length > 0) {
        applyPatch(node[key], remaining, value, where);
      } else if (matchesWhere(node, where)) {
        node[key] = structuredClone(value);
      }
    }
  }

  function patchPayload(payload, patches) {
    for (const { path, value, where } of patches) {
      applyPatch(payload, parsePath(path), value, where);
    }
    return payload;
  }

  function patchText(text, patches) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return text;
    }
    return JSON.stringify(patchPayload(parsed, patches));
  }

  function memoizeLast(transform) {
    let lastInput;
    let lastOutput;
    let hasRun = false;
    return (input) => {
      if (!hasRun || input !== lastInput) {
        lastInput = input;
        lastOutput = transform(input);
        hasRun = true;
      }
      return lastOutput;
    };
  }

  function getRequestUrl(input) {
    if (typeof input === 'string') return input;
    if (input instanceof URL) return input.href;
    if (input && typeof input.url === 'string') return input.url;
    return String(input);
  }

  const NULL_BODY_STATUSES = [101, 204, 205, 304];

  const originalFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = getRequestUrl(input);
    const method = ((init && init.method) || (input && typeof input.method === 'string' && input.method) || 'GET').toUpperCase();
    const rule = findRule(url, method);

    if (!rule) {
      return originalFetch(input, init);
    }

    console.log(
      `%c[API Response Modder] matched ${method} ${url} (${rule.mode === 'patch' ? 'patch' : 'replace'})`,
      'color: #1a56db; font-weight: bold;',
      { rule, request: { url, method, init } }
    );

    if (rule.mode === 'patch') {
      return originalFetch(input, init).then(async (response) => {
        const text = await response.clone().text();
        const patchedText = patchText(text, rule.patches);
        if (patchedText === text) return response;
        return new Response(patchedText, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        });
      });
    }

    const hasNullBody = NULL_BODY_STATUSES.includes(rule.status);
    return Promise.resolve(
      new Response(hasNullBody ? null : rule.body, {
        status: rule.status,
        headers: { 'Content-Type': rule.contentType },
      })
    );
  };

  const OriginalXHR = window.XMLHttpRequest;

  function patchXhrResponse(xhr, rule) {
    const readResponseText = Object.getOwnPropertyDescriptor(OriginalXHR.prototype, 'responseText').get;
    const readResponse = Object.getOwnPropertyDescriptor(OriginalXHR.prototype, 'response').get;
    const patchTextOnce = memoizeLast((text) => patchText(text, rule.patches));
    const patchObjectOnce = memoizeLast((payload) => patchPayload(structuredClone(payload), rule.patches));

    Object.defineProperty(xhr, 'responseText', {
      configurable: true,
      get() {
        const text = readResponseText.call(xhr);
        return xhr.readyState === 4 ? patchTextOnce(text) : text;
      },
    });

    Object.defineProperty(xhr, 'response', {
      configurable: true,
      get() {
        const response = readResponse.call(xhr);
        if (xhr.readyState !== 4) return response;
        if (typeof response === 'string') return patchTextOnce(response);
        if (xhr.responseType === 'json' && response !== null && typeof response === 'object') {
          return patchObjectOnce(response);
        }
        return response;
      },
    });
  }

  function PatchedXHR() {
    const xhr = new OriginalXHR();
    let matchedRule = null;

    const originalOpen = xhr.open.bind(xhr);
    xhr.open = function (method, url, ...rest) {
      xhr.__arm_method = method.toUpperCase();
      xhr.__arm_url = getRequestUrl(url);
      matchedRule = findRule(xhr.__arm_url, xhr.__arm_method);
      return originalOpen(method, url, ...rest);
    };

    const originalSend = xhr.send.bind(xhr);
    xhr.send = function (body) {
      if (!matchedRule) {
        return originalSend(body);
      }

      const rule = matchedRule;
      console.log(
        `%c[API Response Modder] matched XHR ${xhr.__arm_method || ''} ${xhr.__arm_url || ''} (${rule.mode === 'patch' ? 'patch' : 'replace'})`,
        'color: #1a56db; font-weight: bold;',
        { rule, requestBody: body }
      );

      if (rule.mode === 'patch') {
        patchXhrResponse(xhr, rule);
        return originalSend(body);
      }

      Object.defineProperty(xhr, 'readyState', { value: 4, configurable: true });
      Object.defineProperty(xhr, 'status', { value: rule.status, configurable: true });
      Object.defineProperty(xhr, 'statusText', { value: 'OK', configurable: true });
      Object.defineProperty(xhr, 'responseText', { value: rule.body, configurable: true });
      Object.defineProperty(xhr, 'response', { value: rule.body, configurable: true });
      Object.defineProperty(xhr, 'getAllResponseHeaders', {
        value: () => `content-type: ${rule.contentType}\r\n`,
        configurable: true,
      });
      Object.defineProperty(xhr, 'getResponseHeader', {
        value: (name) => (name.toLowerCase() === 'content-type' ? rule.contentType : null),
        configurable: true,
      });

      setTimeout(() => {
        xhr.dispatchEvent(new Event('readystatechange'));
        xhr.dispatchEvent(new Event('load'));
        xhr.dispatchEvent(new Event('loadend'));
      }, 0);
    };

    return xhr;
  }

  PatchedXHR.prototype = OriginalXHR.prototype;
  window.XMLHttpRequest = PatchedXHR;
})();
