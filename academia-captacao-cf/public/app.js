// Academia da Captação — frontend (Static Assets)
// Auth via Supabase Auth REST (apenas identidade). A autorização (matrícula,
// papel admin) é sempre validada pelo Worker/D1.

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Estado da sessão ----------
let accessToken = localStorage.getItem('academia_access_token') || '';
let refreshToken = localStorage.getItem('academia_refresh_token') || '';
let tokenExpiresAt = Number(localStorage.getItem('academia_token_expires_at') || 0);
let supabaseConfig = { supabaseUrl: null, supabaseAnonKey: null, authEnabled: false };
let currentUser = null;
let progressByLesson = new Map();
let currentLesson = null;
let lastSavedPosition = -999;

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
    headers: {
      apikey: supabaseConfig.supabaseAnonKey,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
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
      const session = await supabaseAuth('/auth/v1/token?grant_type=refresh_token', {
        refresh_token: refreshToken,
      });
      storeSession(session);
    } catch {
      clearSession();
      throw new Error('Sessão expirada. Faça login novamente.');
    }
  }
}

// ---------- API do Worker ----------
async function apiFetch(path, options = {}) {
  await ensureFreshToken();
  const headers = new Headers(options.headers || {});
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Erro HTTP ${res.status}`);
  }
  return data;
}

// ---------- Player + progresso ----------
async function saveProgress(positionSeconds, completed) {
  if (!currentLesson || !currentUser) return;
  try {
    await apiFetch(`/api/lessons/${encodeURIComponent(currentLesson.id)}/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed, position_seconds: Math.floor(positionSeconds || 0) }),
    });
    progressByLesson.set(currentLesson.id, {
      completed,
      position_seconds: Math.floor(positionSeconds || 0),
    });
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
  playerStatus.textContent = 'Preparando a aula…';
  video.pause();
  video.removeAttribute('src');
  pdf.classList.add('hidden');
  video.classList.add('hidden');
  currentLesson = lesson;
  lastSavedPosition = -999;

  if (lesson.locked) {
    playerStatus.textContent = 'Aula bloqueada: é necessária uma matrícula ativa neste curso.';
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
    return;
  }

  try {
    // Token curto (5 min) emitido pelo Worker para uso no <video>/<iframe>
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
      playerStatus.textContent = saved?.position_seconds ? 'Aula em reprodução.' : 'Reproduzindo…';
    }
  } catch (err) {
    playerStatus.textContent = err.message;
  }
}

// ---------- UI: usuário/cursos/detalhe ----------
async function refreshUser() {
  const badge = $('user-badge');
  const logoutBtn = $('btn-logout');
  if (!accessToken) {
    currentUser = null;
    badge.classList.add('hidden');
    logoutBtn.classList.add('hidden');
    $('admin-section').classList.add('hidden');
    $('auth-status').textContent = supabaseConfig.authEnabled
      ? 'Faça login ou crie sua conta para acessar as aulas. Visitantes veem o catálogo e as previews.'
      : 'Visitante (login por e-mail/senha não configurado neste ambiente). Você pode colar um JWT de teste abaixo.';
    return;
  }
  try {
    const { user } = await apiFetch('/api/me');
    currentUser = user;
    badge.textContent = `${user.email} (${user.role})`;
    badge.classList.remove('hidden');
    logoutBtn.classList.remove('hidden');
    $('auth-status').textContent = 'Sessão validada pelo Worker e perfil sincronizado no D1.';
    if (user.role === 'admin') $('admin-section').classList.remove('hidden');
    // Progresso salvo para retomar as aulas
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
    $('admin-section').classList.add('hidden');
    $('auth-status').textContent = err.message;
  }
}

async function loadCourses() {
  const grid = $('courses-grid');
  grid.innerHTML = '';
  try {
    const { courses } = await apiFetch('/api/courses');
    if (!courses.length) {
      grid.innerHTML = '<p class="muted">Nenhum curso publicado ainda.</p>';
      return;
    }
    for (const course of courses) {
      const card = document.createElement('article');
      card.className = 'card';
      card.innerHTML = `
        <h3>${escapeHtml(course.title)}</h3>
        <p class="muted">${escapeHtml(course.subtitle || course.description || '')}</p>
        ${course.coming_soon ? '<span class="badge locked">Em breve</span>' : ''}
        <button class="btn" type="button">Ver conteúdo</button>`;
      card.querySelector('button').addEventListener('click', () => loadCourseDetail(course.slug));
      grid.appendChild(card);
    }
  } catch (err) {
    grid.innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
  }
}

async function loadCourseDetail(slug) {
  try {
    const { course, enrolled, modules } = await apiFetch(`/api/courses/${encodeURIComponent(slug)}`);
    $('detail-title').textContent = course.title;
    $('detail-subtitle').textContent = course.subtitle || '';
    $('detail-description').textContent = course.description || '';
    const enrollmentEl = $('detail-enrollment');
    enrollmentEl.textContent = enrolled ? 'Acesso completo liberado' : 'Sem matrícula ativa (somente previews)';
    enrollmentEl.className = enrolled ? 'badge' : 'badge locked';
    const list = $('modules-list');
    list.innerHTML = '';

    for (const mod of modules) {
      const modEl = document.createElement('div');
      const heading = document.createElement('h3');
      heading.textContent = mod.title;
      modEl.appendChild(heading);
      for (const lesson of mod.lessons) {
        const row = document.createElement('div');
        row.className = 'lesson-item';
        const done = progressByLesson.get(lesson.id)?.completed;
        const badgeText = lesson.locked ? 'Bloqueada' : lesson.is_preview ? 'Preview' : done ? 'Concluída ✔' : 'Liberada';
        const info = document.createElement('div');
        info.innerHTML = `<strong>${escapeHtml(lesson.title)}</strong>
          <div class="muted">${escapeHtml(lesson.description || '')}</div>`;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-secondary';
        button.textContent = badgeText;
        button.addEventListener('click', () => playLesson(lesson));
        row.appendChild(info);
        row.appendChild(button);
        modEl.appendChild(row);
      }
      list.appendChild(modEl);
    }
    $('course-detail').classList.remove('hidden');
    $('course-detail').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    $('auth-status').textContent = err.message;
  }
}

// ---------- Eventos ----------
$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = $('login-email').value.trim();
  const password = $('login-password').value;
  try {
    $('auth-status').textContent = 'Entrando…';
    const session = await supabaseAuth('/auth/v1/token?grant_type=password', { email, password });
    storeSession(session);
    await refreshUser();
    await loadCourses();
  } catch (err) {
    $('auth-status').textContent = err.message;
  }
});

$('btn-signup').addEventListener('click', async () => {
  const email = $('login-email').value.trim();
  const password = $('login-password').value;
  if (!email || !password) {
    $('auth-status').textContent = 'Informe e-mail e senha para criar a conta.';
    return;
  }
  try {
    const data = await supabaseAuth('/auth/v1/signup', { email, password });
    if (data.access_token) {
      storeSession(data);
      $('auth-status').textContent = 'Conta criada e sessão iniciada.';
    } else {
      $('auth-status').textContent = 'Conta criada! Verifique seu e-mail para confirmar o cadastro e depois entre.';
    }
    await refreshUser();
    await loadCourses();
  } catch (err) {
    $('auth-status').textContent = err.message;
  }
});

$('btn-recover').addEventListener('click', async () => {
  const email = $('login-email').value.trim();
  if (!email) {
    $('auth-status').textContent = 'Digite seu e-mail no campo acima para receber o link de recuperação.';
    return;
  }
  try {
    await supabaseAuth('/auth/v1/recover', { email, options: { redirectTo: window.location.origin } });
    $('auth-status').textContent = 'Enviamos um link de recuperação de senha para o seu e-mail.';
  } catch (err) {
    $('auth-status').textContent = err.message;
  }
});

$('btn-logout').addEventListener('click', async () => {
  try {
    if (accessToken && supabaseConfig.authEnabled) {
      await supabaseAuth('/auth/v1/logout', null, { Authorization: `Bearer ${accessToken}` });
    }
  } catch {
    // logout local prossegue mesmo se o servidor já tiver invalidado a sessão
  }
  clearSession();
  currentUser = null;
  progressByLesson = new Map();
  $('lesson-video').pause();
  $('player-section').classList.add('hidden');
  $('course-detail').classList.add('hidden');
  await refreshUser();
  await loadCourses();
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

$('btn-back').addEventListener('click', () => $('course-detail').classList.add('hidden'));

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
  if (Math.abs(videoEl.currentTime - lastSavedPosition) >= 10) {
    saveProgress(videoEl.currentTime, false);
  }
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
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': file.type || 'application/octet-stream',
      },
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
  // Retorno de links de e-mail (recuperação/confirmação): token no fragmento
  if (window.location.hash.includes('access_token=')) {
    const params = new URLSearchParams(window.location.hash.slice(1));
    storeSession({
      access_token: params.get('access_token'),
      refresh_token: params.get('refresh_token'),
      expires_at: params.get('expires_at'),
    });
    history.replaceState(null, '', window.location.pathname);
    $('auth-status').textContent = 'Sessão restaurada pelo link do e-mail. Defina sua nova senha se solicitado.';
  }
  await refreshUser();
  await loadCourses();
}

init();
