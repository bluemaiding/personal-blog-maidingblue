(() => {
  'use strict';
  const wall = document.getElementById('notesWall');
  if (!wall) return;
  const empty = document.getElementById('notesEmpty');
  const count = document.getElementById('notesCount');
  const loadMore = document.getElementById('notesLoadMore');
  let offset = 0;
  let loading = false;
  const monthSections = new Map();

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
    article.append(meta, content);
    return article;
  }

  function appendToMonth(note) {
    const key = note.notedOn.slice(0, 7);
    if (!monthSections.has(key)) {
      const section = document.createElement('section');
      section.className = 'notes-month';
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
      monthSections.set(key, { grid, counter, count: 0 });
    }
    const month = monthSections.get(key);
    month.grid.append(noteElement(note));
    month.count += 1;
    month.counter.textContent = `${month.count} 张便签`;
  }

  async function loadNotes({ reset = false } = {}) {
    if (loading) return;
    loading = true;
    loadMore.disabled = true;
    if (reset) {
      offset = 0;
      monthSections.clear();
      wall.replaceChildren();
      empty.hidden = false;
      empty.textContent = '正在把便签贴到墙上…';
    }
    try {
      const response = await fetch(`/api/notes?limit=50&offset=${offset}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || '便签暂时读取失败');
      data.notes.forEach(appendToMonth);
      offset += data.notes.length;
      count.textContent = `${data.total} 张便签`;
      empty.hidden = offset > 0;
      empty.textContent = offset ? '' : '还没有碎碎念。第一张便签，等你来写。';
      loadMore.hidden = !data.hasMore;
    } catch (error) {
      count.textContent = '暂时未能读取';
      empty.hidden = false;
      empty.textContent = error.message;
      loadMore.hidden = true;
    } finally {
      loading = false;
      loadMore.disabled = false;
    }
  }

  loadMore.addEventListener('click', () => loadNotes());
  loadNotes({ reset: true });
})();
