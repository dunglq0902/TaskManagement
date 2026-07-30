/**
 * TaskFlow Pro - Single Page Application Client
 * Modern JavaScript ES Module pattern with async/await and automatic token refresh
 */

class ApiClient {
  constructor() {
    this.baseUrl = '';
  }

  getTokens() {
    return {
      accessToken: localStorage.getItem('taskflow_access_token'),
      refreshToken: localStorage.getItem('taskflow_refresh_token'),
    };
  }

  setTokens(accessToken, refreshToken) {
    if (accessToken) localStorage.setItem('taskflow_access_token', accessToken);
    if (refreshToken) localStorage.setItem('taskflow_refresh_token', refreshToken);
  }

  clearTokens() {
    localStorage.removeItem('taskflow_access_token');
    localStorage.removeItem('taskflow_refresh_token');
    localStorage.removeItem('taskflow_user');
  }

  async request(endpoint, options = {}) {
    const { accessToken, refreshToken } = this.getTokens();

    const headers = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    if (accessToken) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    }

    let response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers,
    });

    // Handle 401 Unauthorized - Attempt Refresh Token Rotation
    if (response.status === 401 && refreshToken && endpoint !== '/auth/refresh' && endpoint !== '/auth/login') {
      console.log('🔄 Access token expired. Attempting refresh token rotation...');
      const refreshed = await this.refreshAccessToken(refreshToken);
      
      if (refreshed) {
        // Retry original request with new access token
        const newTokens = this.getTokens();
        headers['Authorization'] = `Bearer ${newTokens.accessToken}`;
        response = await fetch(`${this.baseUrl}${endpoint}`, {
          ...options,
          headers,
        });
      } else {
        // Refresh failed, logout user
        this.clearTokens();
        window.location.reload();
        throw new Error('Session expired. Please log in again.');
      }
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const msg = data.error?.message || `Request failed with status ${response.status}`;
      const err = new Error(msg);
      err.status = response.status;
      err.details = data.error?.details;
      throw err;
    }

    return data;
  }

  async refreshAccessToken(refreshToken) {
    try {
      const res = await fetch(`${this.baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data.success && data.data?.accessToken) {
        this.setTokens(data.data.accessToken, data.data.refreshToken);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  get(endpoint) { return this.request(endpoint, { method: 'GET' }); }
  post(endpoint, body) { return this.request(endpoint, { method: 'POST', body: JSON.stringify(body) }); }
  put(endpoint, body) { return this.request(endpoint, { method: 'PUT', body: JSON.stringify(body) }); }
  delete(endpoint) { return this.request(endpoint, { method: 'DELETE' }); }
}

const api = new ApiClient();

// ==========================================================================
// Application State & Controller
// ==========================================================================

const state = {
  user: JSON.parse(localStorage.getItem('taskflow_user') || 'null'),
  tasks: [],
  currentPage: 1,
  limit: 20,
  totalPages: 1,
  totalCount: 0,
  statusFilter: '',
  priorityFilter: '',
  searchQuery: '',
  editingTaskId: null,
};

// Toast Notifications
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  const icon = type === 'success' ? 'fa-circle-check' : type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-info';
  toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${escapeHtml(message)}</span>`;
  
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(50px)';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m]));
}

// ==========================================================================
// Theme Controller
// ==========================================================================

function initTheme() {
  const savedTheme = localStorage.getItem('taskflow_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);
  updateThemeIcon(savedTheme);

  document.getElementById('themeToggleBtn').addEventListener('click', () => {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('taskflow_theme', newTheme);
    updateThemeIcon(newTheme);
  });
}

function updateThemeIcon(theme) {
  const icon = document.getElementById('themeIcon');
  icon.className = theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
}

// ==========================================================================
// Auth Controller
// ==========================================================================

function initAuth() {
  const tabLoginBtn = document.getElementById('tabLoginBtn');
  const tabRegisterBtn = document.getElementById('tabRegisterBtn');
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const logoutBtn = document.getElementById('logoutBtn');

  // Tab switching
  tabLoginBtn.addEventListener('click', () => {
    tabLoginBtn.classList.add('active');
    tabRegisterBtn.classList.remove('active');
    loginForm.classList.remove('hidden');
    registerForm.classList.add('hidden');
  });

  tabRegisterBtn.addEventListener('click', () => {
    tabRegisterBtn.classList.add('active');
    tabLoginBtn.classList.remove('active');
    registerForm.classList.remove('hidden');
    loginForm.classList.add('hidden');
  });

  // Login Submit
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;

    try {
      const res = await api.post('/auth/login', { email, password });
      api.setTokens(res.data.accessToken, res.data.refreshToken);
      state.user = res.data.user;
      localStorage.setItem('taskflow_user', JSON.stringify(state.user));
      
      showToast(`Welcome back, ${state.user.name || state.user.email}!`, 'success');
      renderAppState();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Register Submit
  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('regName').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const password = document.getElementById('regPassword').value;

    try {
      const res = await api.post('/auth/register', { name, email, password });
      api.setTokens(res.data.accessToken, res.data.refreshToken);
      state.user = res.data.user;
      localStorage.setItem('taskflow_user', JSON.stringify(state.user));

      showToast('Account created successfully!', 'success');
      renderAppState();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Logout
  logoutBtn.addEventListener('click', async () => {
    try {
      await api.post('/auth/logout', {});
    } catch (err) {
      console.warn('Logout API warning:', err);
    }
    api.clearTokens();
    state.user = null;
    state.tasks = [];
    showToast('Logged out successfully', 'info');
    renderAppState();
  });
}

// ==========================================================================
// Tasks & Dashboard Controller
// ==========================================================================

async function fetchTasks() {
  if (!state.user) return;

  try {
    let query = `?page=${state.currentPage}&limit=${state.limit}`;
    if (state.statusFilter) query += `&status=${state.statusFilter}`;
    if (state.priorityFilter) query += `&priority=${state.priorityFilter}`;

    const res = await api.get(`/tasks${query}`);
    state.tasks = res.data || [];
    state.totalCount = res.meta?.totalCount || 0;
    state.totalPages = res.meta?.totalPages || 1;

    renderTasksBoard();
    renderPagination();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderAppState() {
  const authSection = document.getElementById('authSection');
  const dashboardSection = document.getElementById('dashboardSection');
  const userProfileBadge = document.getElementById('userProfileBadge');

  if (state.user) {
    authSection.classList.add('hidden');
    dashboardSection.classList.remove('hidden');
    userProfileBadge.classList.remove('hidden');

    document.getElementById('userName').textContent = state.user.name || state.user.email.split('@')[0];
    document.getElementById('userRole').textContent = state.user.role || 'USER';
    document.getElementById('userAvatar').textContent = (state.user.name || state.user.email)[0].toUpperCase();

    fetchTasks();
  } else {
    authSection.classList.remove('hidden');
    dashboardSection.classList.add('hidden');
    userProfileBadge.classList.add('hidden');
  }
}

function renderTasksBoard() {
  const listTodo = document.getElementById('listTodo');
  const listDoing = document.getElementById('listDoing');
  const listDone = document.getElementById('listDone');

  listTodo.innerHTML = '';
  listDoing.innerHTML = '';
  listDone.innerHTML = '';

  let countTodo = 0, countDoing = 0, countDone = 0;

  // Client-side search filter
  const filteredTasks = state.tasks.filter((t) => {
    if (!state.searchQuery) return true;
    return (t.title && t.title.toLowerCase().includes(state.searchQuery.toLowerCase())) ||
           (t.description && t.description.toLowerCase().includes(state.searchQuery.toLowerCase()));
  });

  filteredTasks.forEach((task) => {
    const card = createTaskCard(task);
    if (task.status === 'TODO') {
      listTodo.appendChild(card);
      countTodo++;
    } else if (task.status === 'DOING') {
      listDoing.appendChild(card);
      countDoing++;
    } else if (task.status === 'DONE') {
      listDone.appendChild(card);
      countDone++;
    }
  });

  document.getElementById('countTodo').textContent = countTodo;
  document.getElementById('countDoing').textContent = countDoing;
  document.getElementById('countDone').textContent = countDone;

  // Stat overview counters
  document.getElementById('statTotal').textContent = state.totalCount;
  document.getElementById('statTodo').textContent = countTodo;
  document.getElementById('statDoing').textContent = countDoing;
  document.getElementById('statDone').textContent = countDone;

  // Empty state place-holders if column is empty
  if (countTodo === 0) listTodo.innerHTML = '<div class="text-dim text-center py-4 font-sm">No to-do tasks</div>';
  if (countDoing === 0) listDoing.innerHTML = '<div class="text-dim text-center py-4 font-sm">No tasks in progress</div>';
  if (countDone === 0) listDone.innerHTML = '<div class="text-dim text-center py-4 font-sm">No completed tasks</div>';
}

function createTaskCard(task) {
  const card = document.createElement('div');
  card.className = 'task-card';
  card.dataset.id = task.id;
  card.setAttribute('draggable', 'true');

  const priorityLabels = { 1: 'P1 - Low', 2: 'P2 - Normal', 3: 'P3 - Medium', 4: 'P4 - High', 5: 'P5 - Urgent' };
  const priorityClass = `p-${task.priority || 1}`;

  const formattedDate = task.dueDate
    ? new Date(task.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;

  // Next status action logic
  const nextStatus = task.status === 'TODO' ? 'DOING' : task.status === 'DOING' ? 'DONE' : 'TODO';
  const nextStatusIcon = task.status === 'TODO' ? 'fa-play' : task.status === 'DOING' ? 'fa-check' : 'fa-rotate-left';
  const nextStatusTitle = task.status === 'TODO' ? 'Move to In Progress' : task.status === 'DOING' ? 'Mark Completed' : 'Reset to To Do';

  card.innerHTML = `
    <div class="task-card-header">
      <h4 class="task-title">${escapeHtml(task.title)}</h4>
      <span class="priority-badge ${priorityClass}">${priorityLabels[task.priority] || 'P1'}</span>
    </div>
    ${task.description ? `<p class="task-desc">${escapeHtml(task.description)}</p>` : ''}
    <div class="task-footer">
      <div class="task-date" title="Due Date">
        ${formattedDate ? `<i class="fa-regular fa-clock"></i> ${formattedDate}` : '<i class="fa-regular fa-calendar"></i> No due date'}
      </div>
      <div class="task-actions">
        <button class="action-btn btn-move" title="${nextStatusTitle}" data-action="move" data-next="${nextStatus}">
          <i class="fa-solid ${nextStatusIcon}"></i>
        </button>
        <button class="action-btn btn-edit" title="Edit Task" data-action="edit">
          <i class="fa-solid fa-pen-to-square"></i>
        </button>
        <button class="action-btn btn-delete" title="Delete Task" data-action="delete">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      </div>
    </div>
  `;

  // HTML5 Drag and Drop Handlers
  card.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', task.id);
    e.dataTransfer.effectAllowed = 'move';
    card.classList.add('dragging');
  });

  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
  });

  // Attach card event listeners
  card.addEventListener('click', (e) => {
    const btn = e.target.closest('.action-btn');
    if (!btn) return;
    e.stopPropagation();

    const action = btn.dataset.action;
    if (action === 'move') {
      const newStatus = btn.dataset.next;
      updateTaskStatus(task.id, newStatus);
    } else if (action === 'edit') {
      openTaskModal(task);
    } else if (action === 'delete') {
      deleteTaskPrompt(task.id);
    }
  });

  return card;
}


async function updateTaskStatus(taskId, newStatus) {
  try {
    await api.put(`/tasks/${taskId}`, { status: newStatus });
    showToast(`Task status updated to ${newStatus}`, 'success');
    fetchTasks();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteTaskPrompt(taskId) {
  if (!confirm('Are you sure you want to delete this task?')) return;
  try {
    await api.delete(`/tasks/${taskId}`);
    showToast('Task deleted', 'info');
    fetchTasks();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderPagination() {
  document.getElementById('currentPageNum').textContent = state.currentPage;
  document.getElementById('totalPagesNum').textContent = state.totalPages;
  document.getElementById('totalItemsNum').textContent = state.totalCount;
  document.getElementById('pageIndicator').textContent = state.currentPage;

  document.getElementById('prevPageBtn').disabled = state.currentPage <= 1;
  document.getElementById('nextPageBtn').disabled = state.currentPage >= state.totalPages;
}

function initFiltersAndPagination() {
  const searchInput = document.getElementById('searchInput');
  const statusFilter = document.getElementById('statusFilter');
  const priorityFilter = document.getElementById('priorityFilter');
  const prevPageBtn = document.getElementById('prevPageBtn');
  const nextPageBtn = document.getElementById('nextPageBtn');

  searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderTasksBoard();
  });

  statusFilter.addEventListener('change', (e) => {
    state.statusFilter = e.target.value;
    state.currentPage = 1;
    fetchTasks();
  });

  priorityFilter.addEventListener('change', (e) => {
    state.priorityFilter = e.target.value;
    state.currentPage = 1;
    fetchTasks();
  });

  prevPageBtn.addEventListener('click', () => {
    if (state.currentPage > 1) {
      state.currentPage--;
      fetchTasks();
    }
  });

  nextPageBtn.addEventListener('click', () => {
    if (state.currentPage < state.totalPages) {
      state.currentPage++;
      fetchTasks();
    }
  });

  // Stat card quick filter click
  document.querySelectorAll('.stat-card').forEach((card) => {
    card.addEventListener('click', () => {
      const filterVal = card.dataset.filter;
      state.statusFilter = filterVal === 'ALL' ? '' : filterVal;
      statusFilter.value = state.statusFilter;
      state.currentPage = 1;
      fetchTasks();
    });
  });
}

// ==========================================================================
// Modal Controller
// ==========================================================================

function openTaskModal(task = null) {
  const modal = document.getElementById('taskModal');
  const modalTitle = document.getElementById('modalTitle');
  const taskIdInput = document.getElementById('taskId');
  const titleInput = document.getElementById('taskTitleInput');
  const descInput = document.getElementById('taskDescInput');
  const statusInput = document.getElementById('taskStatusInput');
  const priorityInput = document.getElementById('taskPriorityInput');
  const dueDateInput = document.getElementById('taskDueDateInput');
  const tabsContainer = document.getElementById('modalTabsContainer');

  if (task) {
    state.editingTaskId = task.id;
    modalTitle.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Edit Task';
    taskIdInput.value = task.id;
    titleInput.value = task.title || '';
    descInput.value = task.description || '';
    statusInput.value = task.status || 'TODO';
    priorityInput.value = task.priority || 1;
    dueDateInput.value = task.dueDate ? new Date(task.dueDate).toISOString().slice(0, 16) : '';
    
    // Hide tabs when editing
    if (tabsContainer) tabsContainer.classList.add('hidden');
    switchModalTab('single');
  } else {
    state.editingTaskId = null;
    modalTitle.innerHTML = '<i class="fa-solid fa-circle-plus"></i> Create New Task';
    document.getElementById('taskForm').reset();
    document.getElementById('bulkTaskForm').reset();
    taskIdInput.value = '';
    
    // Show tabs when creating new
    if (tabsContainer) tabsContainer.classList.remove('hidden');
    switchModalTab('single');
    updateBulkTaskCount();
  }

  modal.classList.remove('hidden');
}

function switchModalTab(tab) {
  const tabSingleBtn = document.getElementById('tabSingleBtn');
  const tabBulkBtn = document.getElementById('tabBulkBtn');
  const taskForm = document.getElementById('taskForm');
  const bulkTaskForm = document.getElementById('bulkTaskForm');
  const modalTitle = document.getElementById('modalTitle');

  if (tab === 'bulk') {
    tabBulkBtn.classList.add('active');
    tabSingleBtn.classList.remove('active');
    bulkTaskForm.classList.remove('hidden');
    taskForm.classList.add('hidden');
    modalTitle.innerHTML = '<i class="fa-solid fa-layer-group"></i> Tạo Công Việc Đồng Loạt';
  } else {
    tabSingleBtn.classList.add('active');
    tabBulkBtn.classList.remove('active');
    taskForm.classList.remove('hidden');
    bulkTaskForm.classList.add('hidden');
    if (!state.editingTaskId) {
      modalTitle.innerHTML = '<i class="fa-solid fa-circle-plus"></i> Create New Task';
    }
  }
}

function updateBulkTaskCount() {
  const text = document.getElementById('bulkTaskTextInput').value;
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
  const countText = document.getElementById('bulkTaskCountText');
  if (countText) {
    countText.textContent = `${lines.length} công việc được phát hiện`;
  }
}

function closeTaskModal() {
  document.getElementById('taskModal').classList.add('hidden');
  state.editingTaskId = null;
}

function initModal() {
  document.getElementById('openCreateModalBtn').addEventListener('click', () => openTaskModal());
  document.getElementById('closeModalBtn').addEventListener('click', closeTaskModal);
  document.getElementById('cancelModalBtn').addEventListener('click', closeTaskModal);
  document.getElementById('cancelBulkModalBtn').addEventListener('click', closeTaskModal);

  // Tab click listeners
  document.getElementById('tabSingleBtn').addEventListener('click', () => switchModalTab('single'));
  document.getElementById('tabBulkBtn').addEventListener('click', () => switchModalTab('bulk'));

  // Live text input count
  document.getElementById('bulkTaskTextInput').addEventListener('input', updateBulkTaskCount);

  // Backdrop click close
  document.getElementById('taskModal').addEventListener('click', (e) => {
    if (e.target.id === 'taskModal') closeTaskModal();
  });

  // Single Form Submit
  document.getElementById('taskForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const title = document.getElementById('taskTitleInput').value.trim();
    const description = document.getElementById('taskDescInput').value.trim();
    const status = document.getElementById('taskStatusInput').value;
    const priority = parseInt(document.getElementById('taskPriorityInput').value, 10);
    const dueDateVal = document.getElementById('taskDueDateInput').value;

    const payload = {
      title,
      description: description || undefined,
      status,
      priority,
      dueDate: dueDateVal ? new Date(dueDateVal).toISOString() : undefined,
    };

    try {
      if (state.editingTaskId) {
        await api.put(`/tasks/${state.editingTaskId}`, payload);
        showToast('Task updated successfully', 'success');
      } else {
        await api.post('/tasks', payload);
        showToast('New task created!', 'success');
      }
      closeTaskModal();
      fetchTasks();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Bulk Form Submit
  document.getElementById('bulkTaskForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const text = document.getElementById('bulkTaskTextInput').value;
    const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);

    if (lines.length === 0) {
      showToast('Vui lòng nhập ít nhất 1 dòng công việc', 'error');
      return;
    }

    const defaultStatus = document.getElementById('bulkTaskStatusInput').value;
    const defaultPriority = parseInt(document.getElementById('bulkTaskPriorityInput').value, 10);

    const tasksPayload = lines.map((line) => ({
      title: line,
      status: defaultStatus,
      priority: defaultPriority,
    }));

    try {
      const res = await api.post('/tasks/bulk', { tasks: tasksPayload });
      const createdCount = res.meta?.count || tasksPayload.length;
      showToast(`Đã tạo đồng loạt ${createdCount} công việc thành công!`, 'success');
      closeTaskModal();
      fetchTasks();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}


function initDragAndDrop() {
  const columns = document.querySelectorAll('.kanban-column');

  columns.forEach((column) => {
    column.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      column.classList.add('drag-over');
    });

    column.addEventListener('dragleave', (e) => {
      if (!column.contains(e.relatedTarget)) {
        column.classList.remove('drag-over');
      }
    });

    column.addEventListener('drop', (e) => {
      e.preventDefault();
      column.classList.remove('drag-over');

      const taskId = e.dataTransfer.getData('text/plain');
      const targetStatus = column.dataset.status;

      if (!taskId || !targetStatus) return;

      const task = state.tasks.find((t) => t.id === taskId);
      if (task && task.status !== targetStatus) {
        updateTaskStatus(taskId, targetStatus);
      }
    });
  });
}

// ==========================================================================
// Initialization
// ==========================================================================

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initAuth();
  initFiltersAndPagination();
  initModal();
  initDragAndDrop();

  renderAppState();
});

