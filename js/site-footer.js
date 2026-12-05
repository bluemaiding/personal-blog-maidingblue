let statsPromise;

function updateStats(stats) {
  const numberFormat = new Intl.NumberFormat('zh-CN');
  document.querySelectorAll('[data-total-visits]').forEach(element => {
    element.textContent = numberFormat.format(stats.totalVisits || 0);
    element.removeAttribute('title');
  });
  document.querySelectorAll('[data-approved-messages]').forEach(element => {
    element.textContent = numberFormat.format(stats.approvedMessages || 0);
  });
}

export function loadSiteStats({ refresh = false } = {}) {
  if (!statsPromise || refresh) {
    statsPromise = fetch('/api/stats')
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || '访问统计暂时不可用');
        updateStats(data);
        return data;
      })
      .catch(error => {
        statsPromise = undefined;
        document.querySelectorAll('[data-total-visits]').forEach(element => {
          element.textContent = '—';
          element.title = '访问统计暂时不可用';
        });
        throw error;
      });
  }
  return statsPromise;
}

function mountFooter() {
  if (document.querySelector('[data-site-footer]')) return;
  const footer = document.createElement('footer');
  footer.className = 'site-footer';
  footer.dataset.siteFooter = '';
  footer.setAttribute('aria-label', '站点信息与访问统计');
  footer.innerHTML = `
    <div class="contact-sign site-footer-content">
      <span>从南京大学仙林校区向您问好 🌊</span>
      <span class="site-footer-separator" aria-hidden="true">·</span>
      <a class="site-footer-visits" href="/#contact">累计访问 <strong data-total-visits>—</strong></a>
      <span class="site-footer-separator" aria-hidden="true">·</span>
      <a class="site-footer-admin" href="/admin.html" aria-label="进入留言管理页">管理</a>
    </div>`;
  document.body.append(footer);
}

function initSiteFooter() {
  mountFooter();
  loadSiteStats().catch(() => {});
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSiteFooter, { once: true });
} else {
  initSiteFooter();
}
