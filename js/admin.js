(() => {
  'use strict';

  const login = document.getElementById('adminLogin');
  const loginForm = document.getElementById('adminLoginForm');
  const loginButton = document.getElementById('adminLoginButton');
  const loginStatus = document.getElementById('adminLoginStatus');
  const tokenInput = document.getElementById('adminToken');
  const app = document.getElementById('adminApp');
  const filter = document.getElementById('adminFilter');
  const list = document.getElementById('adminList');
  const empty = document.getElementById('adminEmpty');
  const status = document.getElementById('adminStatus');
  const loadMore = document.getElementById('adminLoadMore');
  const sessionKey = 'bluemaidingAdminToken';
  const statusLabels = { pending: '待审核', approved: '已公开', rejected: '已撤下' };

  let token = '';
  let offset = 0;
  let loading = false;

  try { token = sessionStorage.getItem(sessionKey) || ''; } catch { /* Keep the token in memory only. */ }

  function setStatus(element, message, tone = 'neutral') {
    element.textContent = message;
    element.dataset.tone = tone;
    element.hidden = !message;
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${token}` },
    });
    const isDownload = (response.headers.get('Content-Disposition') || '').includes('attachment');
    const data = isDownload ? null : await response.json().catch(() => ({}));
    if (response.status === 401) {
      logout();
      throw new Error('管理密码不正确或已失效，请重新输入。');
    }
    if (!response.ok) throw new Error(data.error || `请求失败（${response.status}）`);
    return { data, response };
  }

  function saveToken() {
    try {
      if (token) sessionStorage.setItem(sessionKey, token);
      else sessionStorage.removeItem(sessionKey);
    } catch { /* Session storage is optional. */ }
  }

  function logout() {
    token = '';
    saveToken();
    tokenInput.value = '';
    app.hidden = true;
    login.hidden = false;
    list.replaceChildren();
  }

  function messageElement(message) {
    const article = document.createElement('article');
    article.className = 'admin-message';
    article.dataset.messageId = message.id;

    const top = document.createElement('div');
    top.className = 'admin-message-top';
    const name = document.createElement('span');
    name.className = 'admin-message-name';
    name.textContent = message.nickname || '匿名朋友';
    const badge = document.createElement('span');
    badge.className = 'admin-badge';
    badge.dataset.status = message.status;
    badge.textContent = statusLabels[message.status];
    const time = document.createElement('time');
    time.className = 'admin-message-time';
    time.dateTime = message.createdAt;
    time.textContent = new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).format(new Date(message.createdAt));
    top.append(name, badge, time);

    const content = document.createElement('div');
    content.className = 'admin-message-content';
    content.textContent = message.content;

    const actions = document.createElement('div');
    actions.className = 'admin-message-actions';
    if (message.status !== 'approved') actions.append(actionButton('公开', 'approve', message.id));
    if (message.status !== 'rejected') actions.append(actionButton('撤下', 'reject', message.id, 'secondary'));
    actions.append(actionButton('删除', 'delete', message.id, 'danger'));
    article.append(top, content, actions);
    return article;
  }

  function actionButton(label, action, id, style = '') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `admin-button ${style}`.trim();
    button.textContent = label;
    button.addEventListener('click', () => moderate(action, id, button));
    return button;
  }

  async function moderate(action, id, button) {
    if (action === 'delete' && !window.confirm('确定永久删除这条留言吗？此操作无法恢复。')) return;
    button.disabled = true;
    setStatus(status, '');
    try {
      let successMessage;
      if (action === 'delete') {
        await api(`/api/admin/messages/${id}`, { method: 'DELETE' });
        successMessage = '留言已永久删除。';
      } else {
        const nextStatus = action === 'approve' ? 'approved' : 'rejected';
        await api(`/api/admin/messages/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        });
        successMessage = nextStatus === 'approved' ? '留言已公开。' : '留言已撤下。';
      }
      await loadMessages({ reset: true });
      setStatus(status, successMessage, 'success');
    } catch (error) {
      setStatus(status, error.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  async function loadMessages({ reset = false } = {}) {
    if (loading) return;
    loading = true;
    loadMore.disabled = true;
    if (reset) {
      offset = 0;
      list.replaceChildren();
      empty.hidden = false;
      empty.textContent = '正在读取留言…';
    }
    try {
      const query = new URLSearchParams({ limit: '100', offset: String(offset) });
      if (filter.value) query.set('status', filter.value);
      const { data } = await api(`/api/admin/messages?${query}`);
      data.messages.forEach(message => list.append(messageElement(message)));
      offset += data.messages.length;
      empty.hidden = offset > 0;
      const labels = { pending: '待审核', approved: '公开', rejected: '已撤下', '': '任何状态' };
      empty.textContent = offset ? '' : `当前没有${labels[filter.value]}留言。`;
      loadMore.hidden = !data.hasMore;
    } catch (error) {
      empty.hidden = false;
      empty.textContent = error.message;
      loadMore.hidden = true;
    } finally {
      loading = false;
      loadMore.disabled = false;
    }
  }

  async function enter() {
    if (!token) return;
    loginButton.disabled = true;
    setStatus(loginStatus, '');
    try {
      const query = new URLSearchParams({ limit: '1', offset: '0', status: 'pending' });
      await api(`/api/admin/messages?${query}`);
      saveToken();
      login.hidden = true;
      app.hidden = false;
      await loadMessages({ reset: true });
    } catch (error) {
      setStatus(loginStatus, error.message, 'error');
    } finally {
      loginButton.disabled = false;
    }
  }

  loginForm.addEventListener('submit', event => {
    event.preventDefault();
    token = tokenInput.value;
    enter();
  });
  filter.addEventListener('change', () => loadMessages({ reset: true }));
  loadMore.addEventListener('click', () => loadMessages());
  document.getElementById('adminRefresh').addEventListener('click', () => loadMessages({ reset: true }));
  document.getElementById('adminLogout').addEventListener('click', logout);
  document.getElementById('adminExport').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    setStatus(status, '');
    try {
      const { response } = await api('/api/admin/export');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `bluemaiding-blog-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setStatus(status, '完整数据已导出为 JSON 文件。', 'success');
    } catch (error) {
      setStatus(status, error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });

  if (token) enter();
})();
