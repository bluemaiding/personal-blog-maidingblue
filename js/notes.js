(() => {
  'use strict';
  const wall = document.getElementById('notesWall');
  if (!wall) return;
  const empty = document.getElementById('notesEmpty');
  const count = document.getElementById('notesCount');
  const loadMore = document.getElementById('notesLoadMore');
  const directory = document.getElementById('notesDirectory');
  let offset = 0;
  let hasMore = true;
  let loadPromise = null;
  let activeMonth = '';
  let observer = null;
  const monthSections = new Map();
  const directoryLinks = new Map();
  let reactionToken = '';

  function getReactionToken() {
    if (reactionToken) return reactionToken;
    try { reactionToken = localStorage.getItem('bluemaidingReactionId') || ''; } catch { /* Use memory only. */ }
    if (!/^[a-zA-Z0-9-]{20,80}$/.test(reactionToken)) {
      reactionToken = crypto.randomUUID();
      try { localStorage.setItem('bluemaidingReactionId', reactionToken); } catch { /* Use memory only. */ }
    }
    return reactionToken;
  }

  function updateLikeButton(button, liked, likeCount) {
    button.setAttribute('aria-pressed', String(liked));
    button.setAttribute('aria-label', liked ? '取消点赞' : '点赞');
    button.title = liked ? '取消点赞' : '点赞';
    button.querySelector('.note-like-count').textContent = String(likeCount);
  }

  async function toggleLike(button) {
    const liked = button.getAttribute('aria-pressed') === 'true';
    const previousCount = Number(button.querySelector('.note-like-count').textContent);
    const nextLiked = !liked;
    updateLikeButton(button, nextLiked, Math.max(0, previousCount + (nextLiked ? 1 : -1)));
    button.disabled = true;
    try {
      const response = await fetch(`/api/notes/${button.dataset.noteId}/like`, {
        method: nextLiked ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorToken: getReactionToken() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || '点赞失败');
      updateLikeButton(button, data.liked, data.likeCount);
    } catch {
      updateLikeButton(button, liked, previousCount);
      button.title = '操作失败，请重试';
    } finally {
      button.disabled = false;
    }
  }

  function likeElement(note) {
    const footer = document.createElement('div');
    footer.className = 'note-card-footer';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'note-like';
    button.dataset.noteId = note.id;
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"></path></svg><span class="note-like-count">0</span>';
    updateLikeButton(button, Boolean(note.liked), note.likeCount || 0);
    button.addEventListener('click', () => toggleLike(button));
    footer.append(button);
    return footer;
  }


  function noteElement(note) {
    const article = document.createElement('article');
    article.className = 'note-card';
    article.dataset.noteId = note.id;
    const meta = document.createElement('div');
    meta.className = 'note-card-meta';
    const date = document.createElement('time');
    date.className = 'note-card-date';
    date.dateTime = note.notedOn;
    const formattedDate = new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
    }).format(new Date(`${note.notedOn}T00:00:00Z`));
    date.textContent = formattedDate + (note.notedTime ? ` · ${note.notedTime}` : '');
    meta.append(date);
    if (note.mood) {
      const mood = document.createElement('span');
      mood.className = 'note-card-mood';
      mood.textContent = note.mood;
      meta.append(mood);
    }
    const content = document.createElement('div');
    content.className = 'note-card-content';
    content.textContent = note.content;
    article.append(meta, content, likeElement(note));
    return article;
  }

  function setActiveMonth(key) {
    activeMonth = key;
    directoryLinks.forEach((link, month) => {
      link.classList.toggle('active', month === key);
      if (month === key) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  function appendToMonth(note) {
    const key = note.notedOn.slice(0, 7);
    if (!monthSections.has(key)) {
      const section = document.createElement('section');
      section.className = 'notes-month';
      section.dataset.month = key;
      const header = document.createElement('div');
      header.className = 'notes-month-header';
      const heading = document.createElement('h2');
      heading.id = `notes-month-${key}`;
      const [year, month] = key.split('-');
      heading.textContent = `${year} 年 ${Number(month)} 月`;
      const counter = document.createElement('span');
      counter.className = 'notes-month-count';
      counter.textContent = '0 张便签';
      header.append(heading, counter);
      const grid = document.createElement('div');
      grid.className = 'notes-month-grid';
      grid.dataset.month = key;
      section.setAttribute('aria-labelledby', heading.id);
      section.append(header, grid);
      wall.append(section);
      monthSections.set(key, { section, grid, counter, count: 0 });
      if (observer) observer.observe(section);
      if (!activeMonth) setActiveMonth(key);
    }
    const month = monthSections.get(key);
    month.grid.append(noteElement(note));
    month.count += 1;
    month.counter.textContent = `${month.count} 张便签`;
  }

  async function loadNotesBatch({ reset = false } = {}) {
    loadMore.disabled = true;
    if (reset) {
      offset = 0;
      hasMore = true;
      monthSections.clear();
      if (observer) observer.disconnect();
      wall.replaceChildren();
      empty.hidden = false;
      empty.textContent = '正在把便签贴到墙上…';
    }
    try {
      const response = await fetch(`/api/notes?limit=50&offset=${offset}`, {
        headers: { 'X-Visitor-Token': getReactionToken() },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || '便签暂时读取失败');
      data.notes.forEach(appendToMonth);
      offset += data.notes.length;
      hasMore = data.hasMore;
      count.textContent = `${data.total} 张便签`;
      empty.hidden = offset > 0;
      empty.textContent = offset ? '' : '还没有碎碎念。第一张便签，等你来写。';
      loadMore.hidden = !hasMore;
    } catch (error) {
      hasMore = false;
      count.textContent = '暂时未能读取';
      empty.hidden = false;
      empty.textContent = error.message;
      loadMore.hidden = true;
    } finally {
      loadMore.disabled = false;
    }
  }

  function loadNotes(options = {}) {
    if (loadPromise) return loadPromise;
    loadPromise = loadNotesBatch(options);
    return loadPromise.finally(() => { loadPromise = null; });
  }

  async function revealMonth(key) {
    setActiveMonth(key);
    while (!monthSections.has(key) && hasMore) await loadNotes();
    const target = monthSections.get(key)?.section;
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(null, '', `#notes-month-${key}`);
  }

  function buildDirectory(months) {
    directory.replaceChildren();
    directoryLinks.clear();
    if (!months.length) {
      const emptyDirectory = document.createElement('span');
      emptyDirectory.className = 'time-directory-loading';
      emptyDirectory.textContent = '暂无月份';
      directory.append(emptyDirectory);
      return;
    }
    for (const item of months) {
      const key = item.month;
      const [year, month] = key.split('-');
      const link = document.createElement('a');
      link.href = `#notes-month-${key}`;
      link.dataset.month = key;
      const label = document.createElement('span');
      label.textContent = `${year} 年 ${Number(month)} 月`;
      const total = document.createElement('span');
      total.textContent = `${item.count} 张`;
      link.append(label, total);
      link.addEventListener('click', event => {
        event.preventDefault();
        revealMonth(key);
      });
      directory.append(link);
      directoryLinks.set(key, link);
    }
    if (activeMonth) setActiveMonth(activeMonth);
  }

  async function loadDirectory() {
    try {
      const response = await fetch('/api/notes/months');
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || '月份目录暂时读取失败');
      buildDirectory(data.months || []);
    } catch (error) {
      const failure = document.createElement('span');
      failure.className = 'time-directory-loading';
      failure.textContent = error.message;
      directory.replaceChildren(failure);
    }
  }

  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible.length) setActiveMonth(visible[0].target.dataset.month);
    }, { rootMargin: '-15% 0px -70% 0px', threshold: 0 });
  }

  loadMore.addEventListener('click', () => loadNotes());
  Promise.all([loadDirectory(), loadNotes({ reset: true })]).then(() => {
    const match = location.hash.match(/^#notes-month-(\d{4}-\d{2})$/);
    if (match) revealMonth(match[1]);
  });
})();
