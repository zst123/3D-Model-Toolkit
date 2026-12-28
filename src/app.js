import { TOOLS } from './tools.js';

const homeView = document.getElementById('homeView');
const toolView = document.getElementById('toolView');
const toolGrid = document.getElementById('toolGrid');
const backLink = document.getElementById('backLink');
const headerTitleText = document.getElementById('headerTitleText');
const headerCrumb = document.getElementById('headerCrumb');
const themesBar = document.getElementById('themes');

let currentSession = null; // { kind, id?, dispose() }

function route() {
  const hash = location.hash.replace(/^#/, '');
  const match = hash.match(/^\/tool\/([^/?#]+)/);
  const tool = match ? TOOLS.find((t) => t.id === match[1]) : null;

  if (currentSession && (currentSession.kind === 'tool' ? currentSession.id === tool?.id : !tool)) {
    return;
  }
  disposeSession();

  if (tool) mountTool(tool);
  else {
    if (match && !tool) location.replace('#/');
    mountHome();
  }
}

function disposeSession() {
  if (!currentSession) return;
  currentSession.dispose();
  currentSession = null;
}

function mountHome() {
  document.title = '3D Model Toolkit';
  headerTitleText.textContent = '3D Model Toolkit';
  headerCrumb.hidden = true;
  backLink.hidden = true;
  themesBar.hidden = true;
  document.documentElement.style.removeProperty('--accent');

  toolView.hidden = true;
  toolView.replaceChildren();
  homeView.hidden = false;
  window.scrollTo(0, 0);

  toolGrid.replaceChildren();
  let disposed = false;
  const ac = new AbortController();
  const cleanups = [];

  for (const tool of TOOLS) {
    const card = document.createElement('a');
    card.className = 'tool-card';
    card.href = `#/tool/${tool.id}`;

    const art = document.createElement('div');
    art.className = 'card-art';
    art.innerHTML = tool.artSVG || '';
    if (tool.artBadge) {
      const badge = document.createElement('span');
      badge.className = 'art-badge';
      badge.textContent = tool.artBadge;
      art.appendChild(badge);
    }

    const body = document.createElement('div');
    body.className = 'card-body';

    const h3 = document.createElement('h3');
    h3.textContent = tool.title;
    const p = document.createElement('p');
    p.textContent = tool.description;

    const tags = document.createElement('div');
    tags.className = 'tags';
    for (const label of tool.tags || []) {
      const t = document.createElement('span');
      t.className = 'tag';
      t.textContent = label;
      tags.appendChild(t);
    }

    const openRow = document.createElement('div');
    openRow.className = 'open-row';
    openRow.innerHTML = '<span>Open tool</span><span class="arrow" aria-hidden="true">&rarr;</span>';

    body.append(h3, p, tags, openRow);
    card.append(art, body);
    toolGrid.appendChild(card);

    if (tool.mountArt) {
      Promise.resolve(tool.mountArt(art, ac.signal))
        .then((fn) => {
          if (typeof fn !== 'function') return;
          if (disposed) fn();
          else cleanups.push(fn);
        })
        .catch(() => { /* SVG fallback stays visible */ });
    }
  }

  const placeholder = document.createElement('div');
  placeholder.className = 'tool-card placeholder';
  placeholder.innerHTML = `
    <div class="placeholder-plus" aria-hidden="true">+</div>
    <h3>More tools coming soon</h3>
    <p>This toolkit is built to grow — new 3D generators will appear here.</p>
  `;
  toolGrid.appendChild(placeholder);

  currentSession = {
    kind: 'home',
    dispose() {
      disposed = true;
      ac.abort();
      for (const fn of cleanups) fn();
    },
  };
}

function mountTool(tool) {
  document.title = `${tool.title} · 3D Model Toolkit`;
  headerTitleText.textContent = tool.title;
  headerCrumb.hidden = true;
  backLink.hidden = false;
  themesBar.hidden = !tool.hasThemes;

  homeView.hidden = true;
  toolView.hidden = false;
  toolView.replaceChildren();
  window.scrollTo(0, 0);

  let disposed = false;
  let cleanupFn = null;

  Promise.resolve(tool.mount())
    .then((fn) => {
      if (typeof fn !== 'function') return;
      if (disposed) fn();
      else cleanupFn = fn;
    })
    .catch((err) => {
      if (disposed) return;
      console.error(`Failed to start ${tool.title}:`, err);
      const status = document.getElementById('status');
      if (status) {
        status.textContent = 'Could not start this tool (WebGL may be unavailable).';
        status.classList.add('error');
      }
    });

  currentSession = {
    kind: 'tool',
    id: tool.id,
    dispose() {
      disposed = true;
      if (cleanupFn) cleanupFn();
    },
  };
}

window.addEventListener('hashchange', route);
route();
