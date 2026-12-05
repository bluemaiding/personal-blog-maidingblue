(() => {
  'use strict';

  const form = document.getElementById('guestbookForm');
  if (!form) return;

  const nicknameInput = document.getElementById('guestbookNickname');
  const contentInput = document.getElementById('guestbookContent');
  const submitButton = document.getElementById('guestbookSubmit');
  const submitLabel = document.getElementById('guestbookSubmitLabel');
  const formStatus = document.getElementById('guestbookFormStatus');
  const characterCount = document.getElementById('guestbookCharacterCount');
  const turnstileContainer = document.getElementById('guestbookTurnstile');
  const list = document.getElementById('guestbookList');
  const empty = document.getElementById('guestbookEmpty');
  const loadMoreButton = document.getElementById('guestbookLoadMore');
  const refreshButton = document.getElementById('guestbookRefresh');
  const numberFormat = new Intl.NumberFormat('zh-CN');

  let offset = 0;
  let loading = false;
  let started = false;
  let configPromise;
  let turnstilePromise;
  let turnstileWidget = null;

  async function api(path, options = {}) {
    const response = await fetch(path, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `请求失败（${response.status}）`);
    return data;
  }

  function setStatus(element, message, tone = 'neutral') {
    element.textContent = message;
    element.dataset.tone = tone;
    element.hidden = !message;
  }

  function getConfig() {
    if (!configPromise) {
      configPromise = api('/api/config').catch(error => {
        configPromise = undefined;
        throw error;
      });
    }
    return configPromise;
  }

  function updateCount() {
    characterCount.textContent = `${[...contentInput.value].length} / 500`;
  }

  function updateStats(stats) {
    document.querySelectorAll('[data-total-visits]').forEach(element => {
      element.textContent = numberFormat.format(stats.totalVisits || 0);
    });
    document.querySelectorAll('[data-approved-messages]').forEach(element => {
      element.textContent = numberFormat.format(stats.approvedMessages || 0);
    });
  }

  async function loadStats() {
    updateStats(await api('/api/stats'));
  }

  function messageElement(message) {
    const article = document.createElement('article');
    article.className = 'guestbook-message';
    article.dataset.messageId = message.id;

    const avatar = document.createElement('div');
    avatar.className = 'guestbook-message-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = message.nickname ? [...message.nickname][0] : '匿';

    const body = document.createElement('div');
    const meta = document.createElement('div');
    meta.className = 'guestbook-message-meta';
    const name = document.createElement('span');
    name.className = 'guestbook-message-name';
    name.textContent = message.nickname || '匿名朋友';
    const time = document.createElement('time');
    time.className = 'guestbook-message-time';
    time.dateTime = message.createdAt;
    time.textContent = new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(message.createdAt));
    meta.append(name, time);

    const content = document.createElement('div');
    content.className = 'guestbook-message-content';
    content.textContent = message.content;
    body.append(meta, content);
    article.append(avatar, body);
    return article;
  }

  async function loadMessages({ reset = false } = {}) {
    if (loading) return;
    loading = true;
    loadMoreButton.disabled = true;
    if (reset) {
      offset = 0;
      list.replaceChildren();
      empty.hidden = false;
      empty.textContent = '正在读取留言…';
    }
    try {
      const data = await api(`/api/messages?limit=20&offset=${offset}`);
      if (reset) list.replaceChildren();
      data.messages.forEach(message => list.append(messageElement(message)));
      offset += data.messages.length;
      empty.hidden = offset > 0;
      empty.textContent = offset ? '' : '还没有公开留言，第一句等你来写。';
      loadMoreButton.hidden = !data.hasMore;
    } catch (error) {
      empty.hidden = false;
      empty.textContent = `留言暂时读取失败：${error.message}`;
      loadMoreButton.hidden = true;
    } finally {
      loading = false;
      loadMoreButton.disabled = false;
    }
  }

  async function setupTurnstile(config) {
    if (!config.turnstileRequired || !config.turnstileSiteKey || turnstileWidget !== null) return;
    if (!turnstilePromise) {
      turnstilePromise = new Promise((resolve, reject) => {
        const render = () => {
          turnstileWidget = window.turnstile.render(turnstileContainer, {
            sitekey: config.turnstileSiteKey,
            theme: 'light',
          });
          resolve();
        };
        if (window.turnstile) {
          render();
          return;
        }
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.onload = render;
        script.onerror = () => reject(new Error('人机验证组件加载失败，请检查网络后刷新。'));
        document.head.append(script);
      }).catch(error => {
        turnstilePromise = undefined;
        throw error;
      });
    }
    await turnstilePromise;
  }

  async function ensureGuestbook({ force = false } = {}) {
    if (started && !force) return;
    started = true;
    try {
      const config = await getConfig();
      await setupTurnstile(config);
      if (config.turnstileRequired && !config.turnstileSiteKey) {
        setStatus(formStatus, '留言功能正在完成防刷配置，暂时无法提交。', 'error');
      }
      await Promise.all([loadStats(), loadMessages({ reset: true })]);
    } catch (error) {
      setStatus(formStatus, `留言服务暂时不可用：${error.message}`, 'error');
      empty.hidden = false;
      empty.textContent = '留言服务暂时不可用，请稍后刷新。';
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!contentInput.value.trim()) {
      setStatus(formStatus, '先写一点内容再提交吧。', 'error');
      contentInput.focus();
      return;
    }
    submitButton.disabled = true;
    submitLabel.textContent = '正在提交…';
    setStatus(formStatus, '');
    try {
      const config = await getConfig();
      if (config.turnstileRequired && !config.turnstileSiteKey) {
        throw new Error('留言功能正在完成防刷配置，请稍后再试。');
      }
      await setupTurnstile(config);
      const turnstileToken = config.turnstileRequired
        ? window.turnstile.getResponse(turnstileWidget)
        : 'local-development';
      if (!turnstileToken) throw new Error('请先完成人机验证。');
      const result = await api('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: nicknameInput.value,
          content: contentInput.value,
          turnstileToken,
        }),
      });
      form.reset();
      updateCount();
      if (config.turnstileRequired && turnstileWidget !== null) {
        window.turnstile.reset(turnstileWidget);
      }
      setStatus(formStatus, result.message, 'success');
    } catch (error) {
      if (turnstileWidget !== null && window.turnstile) window.turnstile.reset(turnstileWidget);
      setStatus(formStatus, error.message, 'error');
    } finally {
      submitButton.disabled = false;
      submitLabel.textContent = '提交留言';
    }
  });

  contentInput.addEventListener('input', updateCount);
  loadMoreButton.addEventListener('click', () => loadMessages());
  refreshButton.addEventListener('click', () => ensureGuestbook({ force: true }));
  window.addEventListener('hashchange', () => {
    if (location.hash.split('/')[0] === '#contact') ensureGuestbook();
  });
  if (location.hash.split('/')[0] === '#contact') ensureGuestbook();
  updateCount();
})();
