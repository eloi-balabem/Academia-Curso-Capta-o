// Academia da Captação — frontend (Static Assets)
// Visual alinhado à página pública atual. Auth via Supabase Auth REST (apenas
// identidade); autorização (matrícula/admin) é sempre validada pelo Worker/D1.

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Capas oficiais públicas (migrar para public/brand antes de aposentar a Vercel)
const BRAND_BASE = 'https://academy-cursos.vercel.app/brand/';
const AUTHOR = 'Innovarch';

function isComing(course) {
  return course.coming_soon === 1 && course.is_published !== 1;
}
function authorOf(course) {
  return course.instructor_name || (isComing(course) ? 'MH Assessoria' : AUTHOR);
}

// ---------- Estado ----------
let accessToken = localStorage.getItem('academia_access_token') || '';
let refreshToken = localStorage.getItem('academia_refresh_token') || '';
let tokenExpiresAt = Number(localStorage.getItem('academia_token_expires_at') || 0);
let supabaseConfig = { supabaseUrl: null, supabaseAnonKey: null, authEnabled: false };
let currentUser = null;
let allCourses = [];
let progressByLesson = new Map();
let currentLesson = null;
let currentSlug = null;
let lastSavedPosition = -999;
let authMode = 'login'; // 'login' | 'signup'
const filters = { category: null, query: '' };

function storeSession(session) {
  accessToken = session?.access_token || '';
  refreshToken = session?.refresh_token || '';
  tokenExpiresAt = session?.expires_at ? Number(session.expires_at) * 1000 : 0;
  if (accessToken) {
    localStorage.setItem('academia_access_token', accessToken);
    localStorage.setItem('academia_refresh_token', refreshToken);
    localStorage.setItem('academia_token_expires_at', String(tokenExpiresAt));
  } else {
    clearSession();
  }
}

function clearSession() {
  accessToken = '';
  refreshToken = '';
  tokenExpiresAt = 0;
  localStorage.removeItem('academia_access_token');
  localStorage.removeItem('academia_refresh_token');
  localStorage.removeItem('academia_token_expires_at');
}

// ---------- Supabase Auth (REST) ----------
async function supabaseAuth(path, body, extraHeaders = {}) {
  if (!supabaseConfig.authEnabled) {
    throw new Error(
      'Login por e-mail/senha não configurado neste ambiente (defina SUPABASE_URL e SUPABASE_ANON_KEY no Worker).',
    );
  }
  const res = await fetch(`${supabaseConfig.supabaseUrl}${path}`, {
    method: 'POST',
    headers: { apikey: supabaseConfig.supabaseAnonKey, 'Content-Type': 'application/json', ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error_description || data.msg || data.message || `Erro HTTP ${res.status}`);
  }
  return data;
}

async function ensureFreshToken() {
  if (!accessToken) return;
  if (tokenExpiresAt && Date.now() > tokenExpiresAt - 30_000 && refreshToken) {
    try {
      storeSession(await supabaseAuth('/auth/v1/token?grant_type=refresh_token', { refresh_token: refreshToken }));
    } catch {
      clearSession();
      throw new Error('Sessão expirada. Faça login novamente.');
    }
  }
}

async function apiFetch(path, options = {}) {
  await ensureFreshToken();
  const headers = new Headers(options.headers || {});
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Erro HTTP ${res.status}`);
  return data;
}

// ---------- Views ----------
function showView(view) {
  $('view-home').classList.toggle('hidden', view !== 'home');
  $('view-course').classList.toggle('hidden', view !== 'course');
  $('view-auth').classList.toggle('hidden', view !== 'auth');
  document.querySelectorAll('.ly-nav a[data-nav]').forEach((a) => {
    a.classList.toggle('active', a.dataset.nav === (view === 'course' ? 'cursos' : view));
  });
  $('sidebar').classList.remove('open');
  window.scrollTo({ top: 0 });
}

function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === 'signup';
  $('auth-title').textContent = signup ? 'Criar sua conta' : 'Entrar na plataforma';
  $('auth-lead').textContent = signup
    ? 'Leva menos de um minuto — acesso imediato às aulas gratuitas.'
    : 'Acesse suas trilhas e continue aprendendo.';
  $('btn-login-submit').textContent = signup ? 'Criar conta e entrar' : 'Entrar';
}

function showAuthMessage(text, isError = false) {
  $('auth-status').textContent = text;
  const err = $('auth-error');
  err.textContent = text;
  err.classList.toggle('hidden', !text || !isError);
}

// ---------- Formatação / capas ----------
const brl = (cents) =>
  cents == null ? '' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

function coverUrl(course) {
  const key = course.cover_key || course.thumbnail_key;
  if (key) {
    if (/^https?:\/\//i.test(key)) return key;
    return BRAND_BASE + key.replace(/^\/?brand\//, '');
  }
  const slug = `${course.slug || ''} ${course.title || ''}`.toLowerCase();
  if (slug.includes('empreendedor')) return `${BRAND_BASE}capa-06-trilha-empreendedor.webp`;
  if (slug.includes('empresarial')) return `${BRAND_BASE}capa-07-trilha-empresarial.webp`;
  if (slug.includes('financ')) return `${BRAND_BASE}hero-financeira.webp`;
  if (slug.includes('comunic')) return `${BRAND_BASE}hero-comunicacao.webp`;
  if (slug.includes('lideran') || slug.includes('gest')) return `${BRAND_BASE}hero-lideranca.webp`;
  if (slug.includes('projet')) return `${BRAND_BASE}hero-projetos.webp`;
  if (slug.includes('formacao') || slug.includes('formação')) return `${BRAND_BASE}hero-formacao-captacao.webp`;
  if (slug.includes('captacao') || slug.includes('captação')) return `${BRAND_BASE}hero-captacao.webp`;
  return null;
}

function hoursLabel(course) {
  if (course.hours == null) return '';
  const h = Number(course.hours);
  return Number.isFinite(h) && h > 0 ? `${String(h).replace('.', ',')}h` : '';
}

function priceHtml(course) {
  if (isComing(course)) return '<span class="coming-note">Em breve</span>';
  if (course.price_cents == null) return '';
  const old =
    course.old_price_cents && course.old_price_cents > course.price_cents
      ? `<span class="old">${escapeHtml(brl(course.old_price_cents))}</span>`
      : '';
  return `${old}<span class="now">${escapeHtml(brl(course.price_cents))}</span>` +
    `<span class="inst">ou 3x de ${escapeHtml(brl(Math.round(course.price_cents / 3)))} sem juros</span>`;
}

// ---------- Cards ----------
function coverElement(course, className) {
  const url = coverUrl(course);
  if (!url) {
    const div = document.createElement('div');
    div.className = 'cover-fallback';
    div.textContent = course.title || 'Academia da Captação';
    return div;
  }
  const img = document.createElement('img');
  img.className = className;
  img.src = url;
  img.alt = course.title || '';
  img.loading = 'lazy';
  img.addEventListener('error', () => {
    const div = document.createElement('div');
    div.className = className === 'cover' ? 'cover-fallback' : 'feat-cover';
    div.textContent = course.title || '';
    img.replaceWith(div);
  });
  return img;
}

function createCourseCard(course) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'ccard';
  card.appendChild(coverElement(course, 'cover'));

  const body = document.createElement('div');
  body.className = 'body';
  const tags = document.createElement('div');
  tags.className = 'tags';
  if (course.category) tags.innerHTML += `<span class="chip gold">${escapeHtml(course.category)}</span>`;
  if (course.level) tags.innerHTML += `<span class="chip">${escapeHtml(course.level)}</span>`;
  if (course.coming_soon) tags.innerHTML += `<span class="chip">Em breve</span>`;

  const metaParts = [hoursLabel(course), course.lesson_count != null ? `${course.lesson_count} aulas` : ''].filter(Boolean);
  body.innerHTML = `
    <h3>${escapeHtml(course.title)}</h3>
    <p class="sub">${escapeHtml(course.subtitle || course.description || '')}</p>
    <span class="by">${escapeHtml(authorOf(course))}</span>
    ${metaParts.length ? `<span class="meta">◷ ${escapeHtml(metaParts.join(' · '))}</span>` : ''}
    ${course.price_cents != null || isComing(course) ? `<span class="price">${priceHtml(course)}</span>` : ''}`;
  body.prepend(tags);
  card.appendChild(body);
  card.addEventListener('click', () => loadCourseDetail(course.slug));
  return card;
}

function matchesFilters(c, q) {
  const matchCat = !filters.category || (c.category || 'Geral') === filters.category;
  const matchQ =
    !q || `${c.title} ${c.subtitle || ''} ${c.description || ''} ${c.category || ''}`.toLowerCase().includes(q);
  return matchCat && matchQ;
}

function renderChips() {
  const wrap = $('filter-chips');
  if (!wrap) return;
  const counts = new Map();
  allCourses.forEach((c) => counts.set(c.category || 'Geral', (counts.get(c.category || 'Geral') || 0) + 1));
  wrap.innerHTML = '';
  const mk = (label, value, n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `fchip${filters.category === value ? ' active' : ''}`;
    b.innerHTML = `${escapeHtml(label)}${n != null ? `<span class="n">${n}</span>` : ''}`;
    b.addEventListener('click', () => {
      filters.category = value;
      applyFilters();
    });
    wrap.appendChild(b);
  };
  mk('Todos', null, null);
  [...counts.entries()].sort((a, b) => b[1] - a[1]).forEach(([name, n]) => mk(name, name, n));
}

function applyFilters() {
  renderChips();
  const q = filters.query.trim().toLowerCase();
  const list = allCourses.filter((c) => c.is_published === 1 && matchesFilters(c, q));
  const coming = allCourses.filter((c) => isComing(c) && matchesFilters(c, q));
  const grid = $('courses-grid');
  grid.innerHTML = '';
  list.forEach((c) => grid.appendChild(createCourseCard(c)));
  $('catalog-empty').classList.toggle('hidden', list.length > 0);
  $('catalog-title').textContent = filters.query
    ? `Resultados para "${filters.query}"`
    : filters.category || 'Cursos em Destaque';

  const comingGrid = $('coming-grid');
  comingGrid.innerHTML = '';
  coming.forEach((c) => comingGrid.appendChild(createCourseCard(c)));
  const totalComing = allCourses.filter(isComing).length;
  $('section-coming').classList.toggle('hidden', coming.length === 0);
  $('coming-count').textContent = totalComing;
}

function renderHome() {
  // Destaques do hero
  const published = allCourses.filter((c) => c.is_published === 1);
  const featured = [];
  for (const c of [...published.filter((x) => x.is_featured === 1), ...published]) {
    if (!featured.some((f) => f.id === c.id)) featured.push(c);
    if (featured.length === 3) break;
  }
  const featList = $('featured-list');
  featList.innerHTML = '';
  featured.forEach((course) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'feat-card';
    btn.appendChild(coverElement(course, 'feat-cover'));
    const info = document.createElement('span');
    info.innerHTML = `
      <span class="kicker">Em destaque · ${escapeHtml(authorOf(course))}</span>
      <b>${escapeHtml(course.title)}</b>
      <p>${escapeHtml(course.subtitle || course.description || '')}</p>`;
    btn.appendChild(info);
    btn.addEventListener('click', () => loadCourseDetail(course.slug));
    featList.appendChild(btn);
  });

  applyFilters();

  // Categorias com contagens
  const counts = new Map();
  allCourses.forEach((c) => counts.set(c.category || 'Geral', (counts.get(c.category || 'Geral') || 0) + 1));
  const catGrid = $('categories-grid');
  catGrid.innerHTML = '';
  [...counts.entries()].sort((a, b) => b[1] - a[1]).forEach(([name, n]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat';
    btn.innerHTML = `<span class="ic">${escapeHtml(name.trim().charAt(0).toUpperCase() || '•')}</span>
      <b>${escapeHtml(name)}</b><small>${n} curso${n > 1 ? 's' : ''}</small>`;
    btn.addEventListener('click', () => {
      filters.category = name;
      filters.query = '';
      $('search-input').value = '';
      applyFilters();
      $('section-cursos').scrollIntoView({ behavior: 'smooth' });
    });
    catGrid.appendChild(btn);
  });

  // Seções por categoria (2 principais)
  const sections = $('category-sections');
  sections.innerHTML = '';
  const pubCats = [...new Set(published.map((c) => c.category || 'Geral'))].slice(0, 2);
  pubCats.forEach((name) => {
    const wrap = document.createElement('section');
    wrap.innerHTML = `<div class="section-head"><h2>${escapeHtml(name)}</h2><a href="#">Ver todos</a></div>`;
    const grid = document.createElement('div');
    grid.className = 'grid';
    published.filter((c) => (c.category || 'Geral') === name).forEach((c) => grid.appendChild(createCourseCard(c)));
    wrap.appendChild(grid);
    wrap.querySelector('a').addEventListener('click', (e) => {
      e.preventDefault();
      filters.category = name;
      applyFilters();
      $('section-cursos').scrollIntoView({ behavior: 'smooth' });
    });
    sections.appendChild(wrap);
  });
}

async function loadCourses() {
  try {
    const { courses } = await apiFetch('/api/courses');
    allCourses = courses;
    renderHome();
  } catch (err) {
    $('courses-grid').innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
  }
}

// ---------- Detalhe do curso / player ----------
function formatDuration(seconds) {
  if (!seconds) return '';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m ? `${m}min${s ? ` ${s}s` : ''}` : `${s}s`;
}

async function loadCourseDetail(slug) {
  try {
    const { course, enrolled, modules } = await apiFetch(`/api/courses/${encodeURIComponent(slug)}`);
    currentSlug = slug;

    const url = coverUrl(course);
    $('detail-bg').style.backgroundImage = url ? `url("${url}")` : '';
    $('detail-eyebrow').textContent = [course.category, course.level, authorOf(course)].filter(Boolean).join(' · ');
    $('detail-title').textContent = course.title;
    $('detail-subtitle').textContent = course.subtitle || '';
    $('detail-description').textContent = course.description || '';

    const totalLessons = modules.reduce((acc, m) => acc + m.lessons.length, 0);
    const meta = $('detail-meta');
    meta.innerHTML = '';
    [hoursLabel(course), totalLessons ? `${totalLessons} aulas` : '', course.coming_soon ? 'Em breve' : '']
      .filter(Boolean)
      .forEach((text) => {
        const chip = document.createElement('span');
        chip.className = 'chip';
        chip.textContent = text;
        meta.appendChild(chip);
      });

    $('detail-price').innerHTML = isComing(course)
      ? '<span class="now">Em breve</span><span class="inst">Em produção pelas produtoras parceiras</span>'
      : priceHtml(course);
    const salesBtn = $('detail-sales-btn');
    if (course.sales_url && !enrolled && !isComing(course)) {
      salesBtn.href = course.sales_url;
      salesBtn.classList.remove('hidden');
    } else {
      salesBtn.classList.add('hidden');
    }
    const badge = $('detail-enrollment');
    if (enrolled) {
      badge.textContent = 'Matrícula ativa — acesso completo liberado';
      badge.classList.remove('hidden', 'locked');
    } else {
      badge.textContent = 'Sem matrícula ativa — somente aulas gratuitas (preview)';
      badge.classList.add('hidden');
    }

    const list = $('modules-list');
    list.innerHTML = '';
    for (const mod of modules) {
      const block = document.createElement('div');
      block.className = 'module-block';
      const heading = document.createElement('h3');
      heading.textContent = mod.title;
      block.appendChild(heading);
      for (const lesson of mod.lessons) {
        const done = progressByLesson.get(lesson.id)?.completed;
        const state = lesson.locked ? 'Bloqueada' : done ? 'Concluída ✔' : lesson.is_preview ? 'Gratuita' : 'Liberada';
        const row = document.createElement('button');
        row.type = 'button';
        row.className = `lesson-item${lesson.locked ? ' locked' : ''}`;
        row.innerHTML = `
          <span class="play">${lesson.locked ? '🔒' : '▶'}</span>
          <span class="info">
            <b>${escapeHtml(lesson.title)}</b>
            <span>${escapeHtml([formatDuration(lesson.duration_seconds), lesson.lesson_type].filter(Boolean).join(' · ') || lesson.description || '')}</span>
          </span>
          <span class="badge${lesson.locked ? ' locked' : ''}">${state}</span>`;
        row.addEventListener('click', () => playLesson(lesson));
        block.appendChild(row);
      }
      list.appendChild(block);
    }

    showView('course');
  } catch (err) {
    showAuthMessage(err.message, true);
  }
}

async function saveProgress(positionSeconds, completed) {
  if (!currentLesson || !currentUser) return;
  try {
    await apiFetch(`/api/lessons/${encodeURIComponent(currentLesson.id)}/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed, position_seconds: Math.floor(positionSeconds || 0) }),
    });
    progressByLesson.set(currentLesson.id, { completed, position_seconds: Math.floor(positionSeconds || 0) });
    lastSavedPosition = Math.floor(positionSeconds || 0);
  } catch (err) {
    $('player-status').textContent = `Não foi possível salvar o progresso: ${err.message}`;
  }
}

async function playLesson(lesson) {
  const playerStatus = $('player-status');
  const video = $('lesson-video');
  const pdf = $('lesson-pdf');
  $('player-section').classList.remove('hidden');
  $('player-title').textContent = lesson.title;
  video.pause();
  video.removeAttribute('src');
  pdf.classList.add('hidden');
  video.classList.add('hidden');
  currentLesson = lesson;
  lastSavedPosition = -999;

  if (lesson.locked) {
    playerStatus.textContent = 'Aula bloqueada: é necessária uma matrícula ativa neste curso.';
    $('player-section').scrollIntoView({ behavior: 'smooth' });
    return;
  }
  if (lesson.media_type === 'link' && lesson.link_url) {
    window.open(lesson.link_url, '_blank', 'noopener');
    playerStatus.textContent = 'Material externo aberto em nova guia.';
    return;
  }
  if (!lesson.has_media && !lesson.media_url) {
    const present = progressByLesson.get(lesson.id);
    playerStatus.textContent = present?.completed ? 'Aula concluída ✔' : 'Aula somente leitura (sem vídeo/PDF).';
    if (lesson.content) playerStatus.textContent += ' O conteúdo textual está na lista do curso.';
    return;
  }

  try {
    const { url } = await apiFetch(`/api/media/${encodeURIComponent(lesson.id)}/token`, { method: 'POST' });
    if (lesson.media_type === 'pdf') {
      pdf.src = url;
      pdf.classList.remove('hidden');
      playerStatus.textContent = 'PDF carregado com acesso temporário.';
    } else {
      video.src = url;
      video.classList.remove('hidden');
      const saved = progressByLesson.get(lesson.id);
      video.addEventListener('loadedmetadata', () => {
        if (saved?.position_seconds > 0) {
          video.currentTime = saved.position_seconds;
          playerStatus.textContent = `Continuando de ${Math.floor(saved.position_seconds)}s.`;
        }
      }, { once: true });
      await video.play().catch(() => undefined);
      if (!saved?.position_seconds) playerStatus.textContent = 'Reproduzindo…';
    }
    $('player-section').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    playerStatus.textContent = err.message;
  }
}

// ---------- Usuário ----------
async function refreshUser() {
  const badge = $('user-badge');
  const logoutBtn = $('btn-logout');
  const authTopBtn = $('btn-auth-top');
  if (!accessToken) {
    currentUser = null;
    badge.classList.add('hidden');
    logoutBtn.classList.add('hidden');
    authTopBtn.classList.remove('hidden');
    $('admin-section').classList.add('hidden');
    $('welcome-title').innerHTML = 'Bem-vindo à <em>Academia</em>';
    $('welcome-text').textContent =
      'Acesse suas trilhas, continue de onde parou e conclua cada etapa no seu ritmo.';
    $('btn-welcome-login').classList.remove('hidden');
    $('btn-welcome-signup').classList.remove('hidden');
    showAuthMessage(
      supabaseConfig.authEnabled
        ? 'Faça login ou crie sua conta para acessar as aulas. Visitantes veem o catálogo e as previews.'
        : 'Visitante (login por e-mail/senha não configurado neste ambiente). Você pode colar um JWT de teste abaixo.',
    );
    return;
  }
  try {
    const { user } = await apiFetch('/api/me');
    currentUser = user;
    badge.textContent = `${user.email} (${user.role})`;
    badge.classList.remove('hidden');
    logoutBtn.classList.remove('hidden');
    authTopBtn.classList.add('hidden');
    $('welcome-title').innerHTML = `Olá, <em>${escapeHtml((user.full_name || user.email).split(' ')[0])}</em>`;
    $('welcome-text').textContent = `Conectado como ${user.email}. Bom estudo!`;
    $('btn-welcome-login').classList.add('hidden');
    $('btn-welcome-signup').classList.add('hidden');
    showAuthMessage('Sessão validada pelo Worker e perfil sincronizado no D1.');
    if (user.role === 'admin') $('admin-section').classList.remove('hidden');
    try {
      const { progress } = await apiFetch('/api/progress');
      progressByLesson = new Map(progress.map((p) => [p.lesson_id, p]));
    } catch {
      progressByLesson = new Map();
    }
  } catch (err) {
    clearSession();
    currentUser = null;
    badge.classList.add('hidden');
    logoutBtn.classList.add('hidden');
    authTopBtn.classList.remove('hidden');
    $('admin-section').classList.add('hidden');
    showAuthMessage(err.message, true);
  }
}

// ---------- Eventos ----------
document.querySelectorAll('.ly-nav a[data-nav]').forEach((link) => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    const target = link.dataset.nav;
    if (target === 'conta') {
      if (currentUser) {
        showView('home');
        $('admin-section').scrollIntoView({ behavior: 'smooth' });
      } else {
        setAuthMode('login');
        showView('auth');
      }
    } else if (target === 'cursos') {
      showView('home');
      setTimeout(() => $('section-cursos').scrollIntoView({ behavior: 'smooth' }), 30);
    } else if (target === 'categorias') {
      showView('home');
      setTimeout(() => $('section-categorias').scrollIntoView({ behavior: 'smooth' }), 30);
    } else {
      showView('home');
    }
  });
});

$('btn-menu').addEventListener('click', () => $('sidebar').classList.toggle('open'));
$('btn-explore').addEventListener('click', () => $('section-cursos').scrollIntoView({ behavior: 'smooth' }));
$('btn-back-home').addEventListener('click', () => showView('home'));
$('link-view-all').addEventListener('click', (e) => {
  e.preventDefault();
  filters.category = null;
  filters.query = '';
  $('search-input').value = '';
  applyFilters();
});
$('link-view-cats').addEventListener('click', (e) => {
  e.preventDefault();
  $('section-categorias').scrollIntoView({ behavior: 'smooth' });
});
$('search-input').addEventListener('input', (e) => {
  filters.query = e.target.value;
  applyFilters();
});

function goAuth(mode) {
  setAuthMode(mode);
  showView('auth');
}
$('btn-auth-top').addEventListener('click', () => goAuth('login'));
$('btn-welcome-login').addEventListener('click', () => goAuth('login'));
$('btn-welcome-signup').addEventListener('click', () => goAuth('signup'));
$('btn-signup').addEventListener('click', () => setAuthMode(authMode === 'signup' ? 'login' : 'signup'));

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = $('login-email').value.trim();
  const password = $('login-password').value;
  try {
    showAuthMessage(authMode === 'signup' ? 'Criando sua conta…' : 'Entrando…');
    if (authMode === 'signup') {
      const data = await supabaseAuth('/auth/v1/signup', { email, password });
      if (!data.access_token) {
        showAuthMessage('Conta criada! Verifique seu e-mail para confirmar o cadastro e depois entre.');
        setAuthMode('login');
        return;
      }
      storeSession(data);
      showAuthMessage('Conta criada e sessão iniciada. Bem-vindo(a)!');
    } else {
      storeSession(await supabaseAuth('/auth/v1/token?grant_type=password', { email, password }));
    }
    await refreshUser();
    await loadCourses();
    if (currentSlug) await loadCourseDetail(currentSlug).catch(() => showView('home'));
    else showView('home');
  } catch (err) {
    showAuthMessage(err.message, true);
  }
});

$('btn-recover').addEventListener('click', async () => {
  const email = $('login-email').value.trim();
  if (!email) {
    showAuthMessage('Digite seu e-mail no campo acima para receber o link de recuperação.', true);
    return;
  }
  try {
    await supabaseAuth('/auth/v1/recover', { email, options: { redirectTo: window.location.origin } });
    showAuthMessage('Enviamos um link de recuperação de senha para o seu e-mail.');
  } catch (err) {
    showAuthMessage(err.message, true);
  }
});

$('btn-logout').addEventListener('click', async () => {
  try {
    if (accessToken && supabaseConfig.authEnabled) {
      await supabaseAuth('/auth/v1/logout', null, { Authorization: `Bearer ${accessToken}` });
    }
  } catch {
    // logout local prossegue mesmo se a sessão já tiver sido invalidada
  }
  clearSession();
  currentUser = null;
  currentSlug = null;
  progressByLesson = new Map();
  $('lesson-video').pause();
  await refreshUser();
  await loadCourses();
  showView('home');
});

$('btn-apply-token').addEventListener('click', async () => {
  accessToken = $('jwt-input').value.trim();
  refreshToken = '';
  tokenExpiresAt = 0;
  if (accessToken) {
    localStorage.setItem('academia_access_token', accessToken);
    localStorage.removeItem('academia_refresh_token');
    localStorage.removeItem('academia_token_expires_at');
  }
  await refreshUser();
  await loadCourses();
});

$('btn-mark-complete').addEventListener('click', () => {
  const video = $('lesson-video');
  const position = video.duration && Number.isFinite(video.duration) ? video.duration : video.currentTime || 0;
  saveProgress(position, true).then(() => {
    $('player-status').textContent = 'Aula marcada como concluída ✔';
  });
});

const videoEl = $('lesson-video');
videoEl.addEventListener('timeupdate', () => {
  if (!currentLesson || !currentUser) return;
  if (Math.abs(videoEl.currentTime - lastSavedPosition) >= 10) saveProgress(videoEl.currentTime, false);
});
videoEl.addEventListener('pause', () => saveProgress(videoEl.currentTime, false));
videoEl.addEventListener('ended', () => saveProgress(videoEl.duration || 0, true));

$('admin-course-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await apiFetch('/api/admin/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug: $('admin-course-slug').value.trim(),
        title: $('admin-course-title').value.trim(),
        is_published: true,
      }),
    });
    $('admin-status').textContent = 'Curso criado ✔';
    await loadCourses();
  } catch (err) {
    $('admin-status').textContent = err.message;
  }
});

$('admin-upload-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const lessonId = $('admin-upload-lesson').value.trim();
  const file = $('admin-upload-file').files[0];
  if (!lessonId || !file) return;
  try {
    await ensureFreshToken();
    const res = await fetch(`/api/admin/lessons/${encodeURIComponent(lessonId)}/media`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Erro HTTP ${res.status}`);
    $('admin-status').textContent = `Mídia enviada para a aula ${lessonId} ✔`;
  } catch (err) {
    $('admin-status').textContent = err.message;
  }
});

// ---------- Inicialização ----------
async function init() {
  try {
    supabaseConfig = await (await fetch('/api/config')).json();
  } catch {
    supabaseConfig = { supabaseUrl: null, supabaseAnonKey: null, authEnabled: false };
  }
  if (window.location.hash.includes('access_token=')) {
    const params = new URLSearchParams(window.location.hash.slice(1));
    storeSession({
      access_token: params.get('access_token'),
      refresh_token: params.get('refresh_token'),
      expires_at: params.get('expires_at'),
    });
    history.replaceState(null, '', window.location.pathname);
    showAuthMessage('Sessão restaurada pelo link do e-mail.');
  }
  await refreshUser();
  await loadCourses();
}

init();
