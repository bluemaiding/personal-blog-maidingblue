# Bluemaiding Blog

Personal blog hosted on Cloudflare Pages at `bluemaiding.pages.dev`.

## Tech Stack
- Pure HTML + CSS + JavaScript (no framework, no build step)
- CSS variables for theming: pale green / apricot surfaces, blue ink, white button text; standalone reading pages retain an optional dark theme with localStorage persistence
- Fonts: Inter, Noto Serif SC, JetBrains Mono (Google Fonts)

## Structure
```
index.html          — Home + 单页应用(SPA)：文章/项目/联系 为 #page-* 区段；文章类别全部平铺，
                       语种/文体下拉可组合筛选，列表按年份排列；直达 #articles（自带内联 CSS/JS）
                       Wiki 为 #page-wiki 区段（导航「Wiki」），直达 #wiki，正文走 #wiki/<slug>
about.html          — 关于页（独立页，使用 css/style.css + js/main.js）
projects.html       — 项目页（独立页）
notes.html          — 碎碎念便签墙（独立页）：公开日期、心情和纯文本内容，数据来自 D1
css/notes.css       — 便签墙、管理页便签编辑器与紧凑列表样式
js/notes.js         — 公开便签墙加载、分页与安全 DOM 渲染
css/style.css       — about / projects / 文章详情页 的样式
css/garden.css      — 全站共享视觉层（浅绿/浅橙底色、蓝色文字、纸页卡片、常驻导航）；
                       index/memory 直接加载，style.css 通过 @import 加载；旧样式包在 legacy 层
js/main.js          — 主题切换、项目渲染、导航/滚动/移动菜单（供 about/projects/文章详情页）
js/site-footer.js   — 全站共享的问候语、累计访问与留言管理入口；index/memory/admin 直接加载，
                      其他独立页面由 main.js 动态加载，统计数据来自 /api/stats
js/articles-data.js — 文章列表数据（由 _gen-data.js 从 posts/*.html 自动生成，唯一数据源）
js/wiki-data.js     — Wiki 目录数据（由 _gen-wiki.js 从 wiki/**/*.md 自动生成）
_gen-data.js        — 从文章页提取元数据 → js/articles-data.js
_gen-wiki.js        — 扫描 wiki/<分类>/**/*.md 的 frontmatter + 字数 → js/wiki-data.js
wiki/               — Wiki 源文件(.md)：circuits=电子电路 / it=信息技术 / basics=基础入门帖；
                       分类下的子目录名 = 侧栏分组名
_reading.js         — 给各文章页 .article-meta 注入「字数 · 阅读时间」(node _reading.js apply)
_PULL_ARTICLE.md    — 从本地 docx 拉文章进博客的完整流程（pandoc + 弯引号还原 + 同步）
posts/              — 文章详情页（hello-world.html 可作模板）
_redirects          — (可选) Cloudflare SPA 回退 /* -> /index.html 200
```

## Key Design Decisions
- 混合架构：index.html 是 SPA（文章列表已并入其 `#page-articles`，hash 路由 `#articles` 直达）；about / projects / 文章详情页 为独立多页，共享 `css/style.css` + `js/main.js`
- 文章数据单一来源：`_gen-data.js` 从每个 `posts/article-*.html` 的 `.article-meta` 提取 年份/类别/文体/语言 → `js/articles-data.js`（修改文章后重跑即可，避免多处数据漂移）
- 字数/阅读时间直接 baked 进各文章页 `.article-meta`（中文 300 字/分钟、英文 200 词/分钟）
- Wiki 是「运行时渲染」：`.md` 原样发布，页面用 CDN 的 marked + DOMPurify + highlight.js + KaTeX 现场渲染，
  所以没有 md→html 构建步骤；`_gen-wiki.js` 只生成目录（标题/分组/字数）。首次进 Wiki 才注入这些 CDN 依赖，
  Verilog/VHDL 语言包单独补（highlight.js common 包不含 HDL）。本地预览必须用 http（`npx serve`），
  直接 file:// 打开时浏览器 fetch 不到 .md
- 数学式（`$…$` / `$$…$$`）在交给 marked 之前先摘成 `%%MATHn%%` 占位、渲染后回填再交给 KaTeX，
  否则 marked 会把 `$x_i$` 的 `_` 当斜体、把 `\` 当转义；代码块内的 `$` 不参与
- Wiki 顶部分类 tab 用 `.wiki-tab`（刻意不复用 `.category-tab` 的类名绑定：`initCategoryTabs()` 全局选中
  `.category-tab` 并写文章筛选状态），样式与 `.category-tab` 共享同一组规则
- hash 路由支持二级段：`#wiki/<slug>` 深链到具体条目；slug 非 ASCII 文件名退化为 `<分类>-N`
- 项目区一律实时取 GitHub API，不硬编码（原先的假数据已删：不存在的 ESP32 Smart Home、编造的 ★8/fork2、
  已改名的 website-personally-use、404 的 data-scripts、链接为 # 的「个人知识库」）；首页预览挑 `CONFIG.pinned`
- `backdrop-filter: blur(12px)` nav glass effect
- IntersectionObserver for scroll fade-in animations
- Mobile hamburger menu at 768px breakpoint
- External links (GitHub, Twitter, Email) open in new tabs with `target="_blank"`

## External Links (configured)
- GitHub: https://github.com/bluemaiding
- X (Twitter): https://x.com/bluemaiding
- Email: mailto:bluemaiding@126.com
- All external links use `target="_blank" rel="noopener noreferrer"`

## How to Edit
- **Article provenance**: 用户于 2026-11-02 确认既有 article-65（大一总结）及 article-67（加减法思考）来自 Markdown，其余既有编号文章来自 DOCX，清单在 `_article-sources.json`。新导入按扩展名决定解析器，HTML 的 `source-format` 元数据优先于历史清单，`_gen-data.js` 输出 `sourceFormat`。不通过题材、页面外观推测来源，不把来源标记当作恢复了旧 Word 字体。
- **GUI publishing**: 双击根目录 `打开博客发布器.cmd`，支持 MD/TXT/DOCX → 文章或 Wiki、分类、预览、保存与 GitHub 推送。DOCX 字体通过 OOXML 继承解析保留；新文章加载 `js/article-math.js` 渲染 LaTeX。后端位于 `publisher/`，仅本机访问，状态在被忽略的 `.publisher-state/`。使用说明见 `docs/PUBLISHER.md`。不要把仅保存改成自动提交，不要混入其他暂存修改。
- **Personal info**: edit name/bio/skills in index.html
- **Add a post**: 在 `posts/` 新建 `article-X.html`（可复制 hello-world.html），填好 `<div class="article-meta">` 的 年份/类别/文体/语言；然后 `node _reading.js apply`（注入字数）+ `node _gen-data.js`（刷新列表数据）
- **Article filters**: `ARTICLE_CATEGORIES` 与真实文章数据合并生成平铺类别，不再保留「碎碎念 / 技术性文档 / 杂文」空分类。语种、文体与类别取交集；重置清空三项，空交集显示真实空状态。每个年份组同时显示篇数与累计字数（中文按字、英文按词，缺数据时标注未统计），筛选时同步重算。不要自动重分类已有文章。
- **Add a wiki entry**: 把 `.md` 放进 `wiki/circuits|it|basics/`（= 电子电路/信息技术/基础入门帖），可再建子目录当分组；
  文件开头可选 frontmatter `title / group / date / order / tags`（不写也能渲染）；然后 `node _gen-wiki.js` 刷新目录。
  细节与示例见 `wiki/basics/wiki-writing-guide.md`（上线后可删）
- **Pull a post from local docx**: 按 `_PULL_ARTICLE.md` 走（pandoc 转换 → 还原中文弯引号 → `node _reading.js apply` → `node _gen-data.js`）
- **Add a project**: 不用改代码——项目卡片全部实时来自 GitHub API（`users/bluemaiding/repos`），在 GitHub 建仓库即自动上站。
  首页预览挑 `CONFIG.pinned`（index.html）里列的仓库名，仓库改名后要同步；`projects.html` 由 js/main.js 渲染全部仓库
- **New article page**: copy posts/hello-world.html as template
- **Change colors/layout**: edit `css/garden.css`, the shared unlayered visual system. Earlier index/memory inline CSS and style.css rules are in `@layer legacy`, so garden.css wins without specificity escalation. Preserve article font roles in style.css. Light is the default; explicit saved dark preference still works on standalone pages.
- **Change social links**: replace `github.com/bluemaiding`, `x.com/bluemaiding`, `bluemaiding@126.com` across all files

## Deploy
1. Push to GitHub
2. Cloudflare Pages → connect repo → no build command → output dir `/`
3. Custom domain: `bluemaiding.pages.dev`

## Local Preview
```bash
cd blog
npx serve . -l 3000
```

Static preview is enough for reading pages. The public guestbook and visit counter require the Wrangler preview below.

## Guestbook and Public Statistics
- `worker/` contains the same-origin Worker API and the HTML visit-counting middleware. `D1Repository` isolates SQL from routing, validation and security code.
- `migrations/0001_guestbook.sql` uses a SQLite-compatible schema for the total counter, moderated messages and hashed submission-rate fingerprints.
- The counter increments once per browser in a 30-minute cookie window. It is a public visit count, not a unique-person identifier or a replacement for private analytics.
- New messages are always `pending`. Only `approved` messages appear publicly. Admin actions use a bearer token, and the admin page stores it only in `sessionStorage`.
- Production submission requires Turnstile. Rate-limit fingerprints use `IP_HASH_SALT`; raw IP addresses are never written to D1. Message HTML is rendered with `textContent`, not `innerHTML`.
- `/admin.html` is deliberately absent from public navigation but is not a secret URL; every admin API still requires `ADMIN_TOKEN`.
- The admin page also creates, edits and deletes owner-authored sticky notes on `notes.html`. Public notes are grouped into chronological month sections, each with a heading and loaded-note count. A persistent month directory uses `/api/notes/months` for complete real counts; choosing an unloaded month loads pages until reaching it, then scrolls and marks the directory link active. On desktop it stays beside the wall, while mobile shows a visible two-column directory above the notes. Within and across months, notes sort by `noted_on DESC`, then `noted_time DESC`, independently of creation time; pagination merges into existing month sections. The grid reads newest left-to-right across the top row and older notes below. Notes have an optional mood and plain-text content; publishing requires the admin token and never Turnstile because visitors cannot write notes. Empty moods render no mood pill, which is used by confirmed historical imports.
- The admin page exports all messages and sticky notes as versioned JSON (version 2). For a future self-hosted server, keep the API routes and SQL schema, replace the D1 repository with a Node/SQLite or PostgreSQL adapter, and import that JSON.

### Confirmed Historical Note Import
`scripts/import-notes.ps1` imports a user-confirmed JSON file with `count` and a `notes` array. Each note needs `sourceReviewId`, `sourceCommentId`, `notedOn`, `notedTime` and `content`; imported notes use an empty mood. Run it in a visible PowerShell window:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/import-notes.ps1 -InputPath "C:\path\to\confirmed-notes-import.json"
```

The admin password is hidden and never saved. Before posting, the script fetches all existing public notes and skips exact content/date/time matches. It stops rather than retrying an uncertain request; rerunning the same command resumes safely. Progress is written to `.publisher-state/netease-import-report.json`. The source JSON remains outside the repository unless the user explicitly chooses to archive it.

### Sticky-Note Reactions
Each note has a heart button with a public like count. `POST /api/notes/:id/like` and the same route with `DELETE` toggle the current browser's reaction. A random local browser ID is hashed before storage; no account, raw IP or name is stored. Reactions are idempotent, and deleting a note deletes its reactions. Exported notes include aggregate `likeCount` but never visitor hashes. This is a lightweight guest reaction, not a strict anti-bot election counter.

### Windows Sticky-Note GUI
Double-click `写碎碎念.cmd` in the repository root. It launches `scripts/notes_gui.py` with Python 3 and Tkinter, without third-party Python packages. The GUI accepts server URL, admin password, date, time, optional mood and content, then calls `POST /api/admin/notes`; successful notes are public immediately and do not require a Git commit or site rebuild.

After the first successful publish, `scripts/windows_credential.py` encrypts the admin password with the current Windows user's DPAPI key in `.publisher-state/notes-admin-credential.txt`; later launches reuse it without asking. The file contains ciphertext only and is ignored by Git and public assets. Server-side authentication remains enabled. `BLOG_NOTES_URL` can override the default server for local development. Run `npm run test:gui` for validation and DPAPI unit tests, `npm run test:gui-api` for a real local publish, and `npm run test:gui-full` for empty-mood publishing plus encrypted credential reuse on the next launch.

### Full Local Preview and Tests
```bash
npm install
cp .dev.vars.example .dev.vars  # Fill local-only values; .dev.vars is ignored.
npm run db:migrate:local
npm run dev                     # http://127.0.0.1:8787

npm test                        # Validation and security tests
npm run db:migrate:local
npm run test:api               # Requires npm run dev on port 3000
npm run test:notes             # Sticky-note CRUD, validation and portable export
npm run test:ui                # Also requires Chrome; optional BLOG_SCREENSHOT_DIR
npm run test:notes-ui          # Publish/edit/delete notes and verify desktop/mobile walls
npm run test:notes-order       # Date/time desc independent of creation order; row-wise visual order
npm run test:notes-months      # Month sections merge pagination without duplicates
npm run test:notes-likes       # Two visitors, idempotent likes, cancellation and browser persistence
npm run test:footer            # Shared footer on every page type, including mobile and memory gallery
```

For the standard test commands, start the preview with `npm run dev -- --port 3000`.
`TEST_ADMIN_TOKEN` selects the local admin token for tests; `BLOG_URL` selects another local preview.

### Cloudflare Production
Current production uses D1 database `bluemaiding-blog`, the real binding in `wrangler.jsonc`, and two Workers that serve the same assets and database: `website-latest` and `blog`. The Turnstile widget allows both public Workers hostnames.

After changing the schema, run `npm run db:migrate:remote`. To rotate the admin password and production secrets on both Workers, run `scripts/configure-production-secrets.ps1` in a local PowerShell window. The password is hidden, the random salt is generated locally, the Turnstile secret is read directly by that local script, and no secret is written to the repository.

Deploy both Workers and run the read-only production checks:
```bash
npm run deploy:all
npm run test:production
```

Do not run `wrangler d1 create bluemaiding-blog` again for the existing site. If building a separate new environment, create its own D1 database, replace `database_id`, apply migrations, create a Turnstile widget for that environment's hostnames, and configure fresh secrets.

The smoke suite creates no messages and needs no admin password. It checks health, public stats and messages, Turnstile configuration, unauthorized admin rejection, private-asset exclusions and visit cookies. Real visitor submission still requires a human to pass Turnstile; automated tests must not bypass it.
