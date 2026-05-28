/* ==========================================================================
   TASK TRACKER - CLIENT CORE ENGINE (JS)
   ========================================================================== */

// ----------------------------------------------------
// STATE CONFIGURATION
// ----------------------------------------------------
let state = {
  token: localStorage.getItem('ag_token') || null,
  currentUser: null,
  tasks: [],
  users: [],
  activeTab: 'dashboard',
  kanbanFilters: {
    priority: 'all',
    assignee: 'all',
    tag: 'all'
  },
  globalSearchQuery: '',
  socket: null,
  tempSubtasks: [] // Holds checklist subtasks during creation/edit sessions in Modal
};

// SVG circular gauge configurations
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * 70; // r=70 -> 439.8

// ----------------------------------------------------
// DOM ROOT NODES
// ----------------------------------------------------
const DOM = {
  authOverlay: document.getElementById('auth-overlay'),
  loginForm: document.getElementById('login-form'),
  signupForm: document.getElementById('signup-form'),
  toSignupLink: document.getElementById('to-signup'),
  toLoginLink: document.getElementById('to-login'),
  
  appShell: document.getElementById('app-shell'),
  userAvatar: document.getElementById('user-avatar'),
  userDisplayName: document.getElementById('user-displayname'),
  userRole: document.getElementById('user-role'),
  themeToggle: document.getElementById('theme-toggle'),
  btnLogout: document.getElementById('btn-logout'),
  
  navLinks: document.querySelectorAll('.nav-link'),
  viewPanels: document.querySelectorAll('.view-panel'),
  currentPageTitle: document.getElementById('current-page-title'),
  currentPageSubtitle: document.getElementById('current-page-subtitle'),
  
  globalSearch: document.getElementById('global-search'),
  btnCreateTaskTrigger: document.getElementById('btn-create-task-trigger'),
  wsIndicator: document.getElementById('ws-indicator'),
  wsStatusText: document.getElementById('ws-status-text'),
  toastContainer: document.getElementById('toast-container'),
  
  // Dashboard Nodes
  statTotalTasks: document.getElementById('stat-total-tasks'),
  statProgressTasks: document.getElementById('stat-progress-tasks'),
  statReviewTasks: document.getElementById('stat-review-tasks'),
  statCompletedTasks: document.getElementById('stat-completed-tasks'),
  urgentTasksCount: document.getElementById('urgent-tasks-count'),
  urgentTasksList: document.getElementById('urgent-tasks-list'),
  activityStream: document.getElementById('activity-stream'),
  
  // Kanban Nodes
  kanbanFilterPriority: document.getElementById('kanban-filter-priority'),
  kanbanFilterAssignee: document.getElementById('kanban-filter-assignee'),
  kanbanFilterTag: document.getElementById('kanban-filter-tag'),
  btnClearKanbanFilters: document.getElementById('btn-clear-kanban-filters'),
  kanbanColumns: {
    todo: document.getElementById('cards-todo'),
    'in-progress': document.getElementById('cards-in-progress'),
    'in-review': document.getElementById('cards-in-review'),
    completed: document.getElementById('cards-completed')
  },
  counts: {
    todo: document.getElementById('count-todo'),
    'in-progress': document.getElementById('count-in-progress'),
    'in-review': document.getElementById('count-in-review'),
    completed: document.getElementById('count-completed')
  },
  
  // Grid Nodes
  taskTableBody: document.getElementById('task-table-body'),
  
  // Analytics Nodes
  progressGaugeRing: document.getElementById('progress-gauge-ring'),
  gaugePercent: document.getElementById('gauge-percent'),
  barHigh: document.getElementById('bar-high'),
  barHighVal: document.getElementById('bar-high-val'),
  barMedium: document.getElementById('bar-medium'),
  barMediumVal: document.getElementById('bar-medium-val'),
  barLow: document.getElementById('bar-low'),
  barLowVal: document.getElementById('bar-low-val'),
  
  // Chat Nodes
  chatMessagesBox: document.getElementById('chat-messages-box'),
  chatMessageForm: document.getElementById('chat-message-form'),
  chatInput: document.getElementById('chat-input'),
  onlineUsersCount: document.getElementById('online-users-count'),
  chatBadge: document.getElementById('chat-badge'),
  
  // Modal Nodes
  taskModal: document.getElementById('task-modal'),
  taskForm: document.getElementById('task-form'),
  modalTitleText: document.getElementById('modal-title-text'),
  taskModalId: document.getElementById('task-modal-id'),
  taskTitle: document.getElementById('task-title'),
  taskStatus: document.getElementById('task-status'),
  taskPriority: document.getElementById('task-priority'),
  taskDueDate: document.getElementById('task-duedate'),
  taskAssignee: document.getElementById('task-assignee'),
  taskDescription: document.getElementById('task-description'),
  taskTags: document.getElementById('task-tags'),
  modalSubtasksList: document.getElementById('modal-subtasks-list'),
  newSubtaskInput: document.getElementById('new-subtask-input'),
  btnAddSubtask: document.getElementById('btn-add-subtask'),
  subtaskProgressSection: document.getElementById('subtask-progress-section'),
  subtaskProgressFill: document.getElementById('subtask-progress-fill'),
  subtaskProgressLabel: document.getElementById('subtask-progress-label'),
  taskActivitySection: document.getElementById('task-activity-section'),
  taskHistoryList: document.getElementById('task-history-list'),
  btnDeleteTask: document.getElementById('btn-delete-task'),
  btnCancelTaskModal: document.getElementById('btn-cancel-task-modal'),
  btnCloseTaskModal: document.getElementById('btn-close-task-modal')
};

// ----------------------------------------------------
// SYSTEM INITIALIZATION
// ----------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  // Bind Theme settings
  const cachedTheme = localStorage.getItem('ag_theme') || 'dark';
  if (cachedTheme === 'light') {
    document.body.classList.remove('dark-theme');
    document.body.classList.add('light-theme');
    DOM.themeToggle.innerHTML = '<i class="fa-solid fa-moon"></i>';
  } else {
    document.body.classList.add('dark-theme');
    document.body.classList.remove('light-theme');
    DOM.themeToggle.innerHTML = '<i class="fa-solid fa-sun"></i>';
  }

  // Trigger Session Check if token available
  if (state.token) {
    verifySession();
  } else {
    toggleAuthScreen(true);
  }

  setupEventListeners();
  setupDragAndDrop();
});

// Switch screens between Auth and main app
function toggleAuthScreen(showAuth) {
  if (showAuth) {
    DOM.authOverlay.classList.add('active');
    DOM.appShell.style.display = 'none';
  } else {
    DOM.authOverlay.classList.remove('active');
    DOM.appShell.style.display = 'flex';
  }
}

// ----------------------------------------------------
// API REQUESTS INTERFACE
// ----------------------------------------------------
async function apiCall(endpoint, method = 'GET', body = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.token) {
    headers['Authorization'] = `Bearer ${state.token}`;
  }

  const options = { method, headers };
  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(endpoint, options);
  const json = await response.json();

  if (!response.ok) {
    throw new Error(json.error || 'Server error occurred');
  }
  return json;
}

// Check if client JWT is valid
async function verifySession() {
  try {
    const session = await apiCall('/api/auth/session');
    state.currentUser = session.user;
    
    // Complete bootstrap
    toggleAuthScreen(false);
    showToast("System Booted", `Authenticated as ${state.currentUser.displayName}`, "success");
    
    // Render profile details
    renderProfileHeader();
    
    // Fetch initial datasets
    await fetchWorkspaceData();
    
    // Setup Websockets
    connectWebSockets();
  } catch (err) {
    state.token = null;
    localStorage.removeItem('ag_token');
    toggleAuthScreen(true);
  }
}

// Load tasks & team members lists
async function fetchWorkspaceData() {
  try {
    const [tasksList, usersList] = await Promise.all([
      apiCall('/api/tasks'),
      apiCall('/api/users')
    ]);

    state.tasks = tasksList;
    state.users = usersList;

    // Populate dropdowns & components
    populateFilterDropdowns();
    renderAllViews();
  } catch (err) {
    showToast("Workspace Failure", "Error fetching data from API.", "danger");
  }
}

// Render profile values in sidebar
function renderProfileHeader() {
  DOM.userDisplayName.textContent = state.currentUser.displayName;
  DOM.userRole.textContent = state.currentUser.role;
  
  // Styling avatar initials
  DOM.userAvatar.className = `avatar avatar-md ${state.currentUser.avatar || 'avatar-indigo'}`;
  DOM.userAvatar.textContent = state.currentUser.displayName.charAt(0).toUpperCase();
}

// ----------------------------------------------------
// WEBSOCKET COMMUNICATION
// ----------------------------------------------------
function connectWebSockets() {
  // Build websocket connection URL
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.host;
  const socketUrl = `${protocol}//${host}`;

  try {
    state.socket = new WebSocket(socketUrl);

    state.socket.onopen = () => {
      // Register token to establish identity
      state.socket.send(JSON.stringify({
        type: 'REGISTER',
        token: state.token
      }));

      DOM.wsIndicator.className = "status-indicator online";
      DOM.wsStatusText.textContent = "Connected Live";
    };

    state.socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      handleSocketMessage(message);
    };

    state.socket.onclose = () => {
      DOM.wsIndicator.className = "status-indicator";
      DOM.wsStatusText.textContent = "Offline Reconnecting";
      
      // Auto-reconnect in 5s
      setTimeout(connectWebSockets, 5000);
    };
  } catch (err) {
    // Graceful error handle
  }
}

// Real-time synchronization event routers
function handleSocketMessage(msg) {
  switch (msg.type) {
    case 'TASK_CREATED':
      state.tasks.push(msg.task);
      renderAllViews();
      
      // Add custom stream activity
      appendActivityStreamItem(msg.activity);
      showToast("New Task", `Task "${msg.task.title}" created.`, "info");
      break;

    case 'TASK_UPDATED':
      const uIndex = state.tasks.findIndex(t => t.id === msg.task.id);
      if (uIndex !== -1) {
        state.tasks[uIndex] = msg.task;
        renderAllViews();
        
        // Push recent activities
        if (msg.task.activity && msg.task.activity.length > 0) {
          const lastActivity = msg.task.activity[msg.task.activity.length - 1];
          appendActivityStreamItem(lastActivity);
        }
      }
      break;

    case 'TASK_DELETED':
      state.tasks = state.tasks.filter(t => t.id !== msg.taskId);
      renderAllViews();
      showToast("Task Deleted", msg.message, "warning");
      break;

    case 'NEW_CHAT_MESSAGE':
      appendChatMessage(msg);
      // increment chat tab count badge if user isn't currently viewing chat
      if (state.activeTab !== 'chat') {
        const badge = DOM.chatBadge;
        badge.style.display = 'inline-flex';
        badge.textContent = parseInt(badge.textContent || 0) + 1;
      }
      break;
  }
}

// Send chat message bubble via WS
function sendChatMessage(text) {
  if (state.socket && state.socket.readyState === WebSocket.OPEN) {
    state.socket.send(JSON.stringify({
      type: 'CHAT_MESSAGE',
      user: state.currentUser,
      text: text
    }));
  }
}

// ----------------------------------------------------
// UI RENDERING CONTROLLER
// ----------------------------------------------------
function renderAllViews() {
  renderDashboard();
  renderKanbanBoard();
  renderListView();
  renderAnalytics();
}

// A. DASHBOARD PANEL
function renderDashboard() {
  // Counters computation
  const total = state.tasks.length;
  const todo = state.tasks.filter(t => t.status === 'todo').length;
  const progress = state.tasks.filter(t => t.status === 'in-progress').length;
  const review = state.tasks.filter(t => t.status === 'in-review').length;
  const completed = state.tasks.filter(t => t.status === 'completed').length;

  DOM.statTotalTasks.textContent = total;
  DOM.statProgressTasks.textContent = progress;
  DOM.statReviewTasks.textContent = review;
  DOM.statCompletedTasks.textContent = completed;

  // Urgent High-Priority tasks
  const urgents = state.tasks.filter(t => t.priority === 'high' && t.status !== 'completed');
  DOM.urgentTasksCount.textContent = urgents.length;

  if (urgents.length === 0) {
    DOM.urgentTasksList.innerHTML = `
      <div class="empty-state">
        <i class="fa-solid fa-circle-check text-emerald"></i>
        <p>No urgent action items. Workspace clean!</p>
      </div>
    `;
  } else {
    // Sort by due date
    const sortedUrgents = urgents.sort((a,b) => new Date(a.dueDate) - new Date(b.dueDate));
    DOM.urgentTasksList.innerHTML = sortedUrgents.map(task => {
      const assignee = state.users.find(u => u.id === task.assigneeId);
      const isOverdue = new Date(task.dueDate) < new Date() && task.status !== 'completed';
      
      return `
        <div class="urgent-task-item" onclick="openEditTaskModal('${task.id}')">
          <div class="urgent-task-details">
            <span class="urgent-task-title">${escapeHTML(task.title)}</span>
            <div class="urgent-task-meta">
              <span class="${isOverdue ? 'text-rose' : ''}"><i class="fa-solid fa-calendar-days"></i> Due: ${task.dueDate}</span>
              <span><i class="fa-solid fa-list-check"></i> Checklist: ${task.subtasks.filter(s => s.completed).length}/${task.subtasks.length}</span>
            </div>
          </div>
          <div class="urgent-task-actions">
            <span class="status-pill ${task.status}">${task.status.replace('-', ' ')}</span>
            <span class="avatar avatar-sm ${assignee ? assignee.avatar : 'avatar-indigo'}">
              ${assignee ? assignee.displayName.charAt(0).toUpperCase() : 'U'}
            </span>
          </div>
        </div>
      `;
    }).join('');
  }

  // Activity stream logic: Collect and sort all activities across all tasks
  let allActivities = [];
  state.tasks.forEach(task => {
    if (task.activity) {
      task.activity.forEach(act => {
        allActivities.push({
          ...act,
          taskTitle: task.title,
          taskId: task.id
        });
      });
    }
  });

  // Sort activities newest first
  allActivities.sort((a, b) => new Date(b.time) - new Date(a.time));

  DOM.activityStream.innerHTML = allActivities.slice(0, 15).map(act => {
    return `
      <div class="activity-item">
        <span class="avatar avatar-sm avatar-indigo">${act.user.charAt(0).toUpperCase()}</span>
        <div class="activity-content">
          <div class="activity-desc">
            <span class="activity-user">${escapeHTML(act.user)}</span>
            ${escapeHTML(act.action)} 
            <a href="#" onclick="event.preventDefault(); openEditTaskModal('${act.taskId}')" style="color: #6366f1; text-decoration: none; font-weight: 500;">
              "${escapeHTML(act.taskTitle)}"
            </a>
          </div>
          <span class="activity-time">${formatTimeAgo(act.time)}</span>
        </div>
      </div>
    `;
  }).join('');
}

// B. KANBAN BOARD VIEW
function renderKanbanBoard() {
  const filtered = filterTasks(state.tasks, state.kanbanFilters);

  // Clear columns
  Object.keys(DOM.kanbanColumns).forEach(status => {
    DOM.kanbanColumns[status].innerHTML = '';
    DOM.counts[status].textContent = '0';
  });

  filtered.forEach(task => {
    const card = createTaskCard(task);
    if (DOM.kanbanColumns[task.status]) {
      DOM.kanbanColumns[task.status].appendChild(card);
    }
  });

  // Update counts
  Object.keys(DOM.counts).forEach(status => {
    const list = DOM.kanbanColumns[status];
    DOM.counts[status].textContent = list ? list.children.length : 0;
  });
}

// Create draggable card component
function createTaskCard(task) {
  const assignee = state.users.find(u => u.id === task.assigneeId);
  const doneSub = task.subtasks.filter(s => s.completed).length;
  const totalSub = task.subtasks.length;
  const pct = totalSub > 0 ? Math.round((doneSub / totalSub) * 100) : 0;

  const card = document.createElement('div');
  card.className = `task-card`;
  card.setAttribute('draggable', 'true');
  card.dataset.id = task.id;

  // Render priority badges, tags, and progress
  card.innerHTML = `
    <div class="task-card-header">
      <span class="priority-tag ${task.priority}">${task.priority}</span>
      <span class="avatar avatar-sm ${assignee ? assignee.avatar : 'avatar-indigo'}">
        ${assignee ? assignee.displayName.charAt(0).toUpperCase() : 'U'}
      </span>
    </div>
    <div class="task-card-body">
      <h4>${escapeHTML(task.title)}</h4>
      <p>${escapeHTML(task.description || "No description provided.")}</p>
      
      ${task.tags.length > 0 ? `
        <div class="task-tags-row">
          ${task.tags.map(t => `<span class="task-tag">${escapeHTML(t)}</span>`).join('')}
        </div>
      ` : ''}

      ${totalSub > 0 ? `
        <div class="task-progress-small">
          <div class="progress-mini-bar">
            <div class="progress-mini-fill" style="width: ${pct}%"></div>
          </div>
          <span class="progress-mini-text">${doneSub}/${totalSub} Checklist</span>
        </div>
      ` : ''}
    </div>
    <div class="task-card-footer">
      <span class="task-due-badge"><i class="fa-solid fa-calendar-days"></i> ${task.dueDate}</span>
      <button class="profile-action-btn" onclick="openEditTaskModal('${task.id}')" title="Task Details">
        <i class="fa-solid fa-ellipsis"></i>
      </button>
    </div>
  `;

  // Standard Drag Handlers
  card.addEventListener('dragstart', (e) => {
    card.classList.add('dragging');
    e.dataTransfer.setData('text/plain', task.id);
  });

  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
  });

  return card;
}

// C. DENSE LIST VIEW
function renderListView() {
  const filtered = filterTasks(state.tasks, state.kanbanFilters);

  if (filtered.length === 0) {
    DOM.taskTableBody.innerHTML = `
      <tr>
        <td colspan="7" class="empty-state" style="text-align: center; padding: 48px;">
          <i class="fa-solid fa-folder-open"></i>
          <p>No tasks matching the specified criteria.</p>
        </td>
      </tr>
    `;
    return;
  }

  DOM.taskTableBody.innerHTML = filtered.map(task => {
    const assignee = state.users.find(u => u.id === task.assigneeId);
    const doneSub = task.subtasks.filter(s => s.completed).length;
    const totalSub = task.subtasks.length;
    const pct = totalSub > 0 ? Math.round((doneSub / totalSub) * 100) : 0;

    return `
      <tr onclick="openEditTaskModal('${task.id}')">
        <td>
          <div class="table-title">${escapeHTML(task.title)}</div>
          <div class="table-tags">
            ${task.tags.map(t => `<span class="task-tag">${escapeHTML(t)}</span>`).join('')}
          </div>
        </td>
        <td><span class="status-pill ${task.status}">${task.status.replace('-', ' ')}</span></td>
        <td><span class="priority-tag ${task.priority}">${task.priority}</span></td>
        <td><i class="fa-solid fa-calendar-days text-muted"></i> ${task.dueDate}</td>
        <td>
          <span class="avatar avatar-sm ${assignee ? assignee.avatar : 'avatar-indigo'}" style="margin-right: 8px;">
            ${assignee ? assignee.displayName.charAt(0).toUpperCase() : 'U'}
          </span>
          ${assignee ? escapeHTML(assignee.displayName) : 'Unassigned'}
        </td>
        <td>
          <div class="task-progress-small" style="margin: 0; width: 140px;">
            <div class="progress-mini-bar">
              <div class="progress-mini-fill" style="width: ${pct}%"></div>
            </div>
            <span class="progress-mini-text">${pct}%</span>
          </div>
        </td>
        <td>
          <div class="table-actions">
            <button class="profile-action-btn" title="Edit"><i class="fa-solid fa-pen-to-square"></i></button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// D. SVG ANALYTICS VIEW
function renderAnalytics() {
  const total = state.tasks.length;
  const completed = state.tasks.filter(t => t.status === 'completed').length;
  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

  // 1. Completion Gauge Circular Dial Animation
  DOM.gaugePercent.textContent = `${percentage}%`;
  const offset = GAUGE_CIRCUMFERENCE - (percentage / 100) * GAUGE_CIRCUMFERENCE;
  DOM.progressGaugeRing.style.strokeDashoffset = offset;

  // 2. Volume by Priority Tier Bar Chart Animation
  const highCount = state.tasks.filter(t => t.priority === 'high').length;
  const mediumCount = state.tasks.filter(t => t.priority === 'medium').length;
  const lowCount = state.tasks.filter(t => t.priority === 'low').length;

  DOM.barHighVal.textContent = highCount;
  DOM.barMediumVal.textContent = mediumCount;
  DOM.barLowVal.textContent = lowCount;

  // Scale heights to fits nicely inside SVG grid (max height ~160px for max count)
  const maxCount = Math.max(highCount, mediumCount, lowCount, 1);
  const scale = 150 / maxCount;

  const hHeight = highCount * scale;
  const mHeight = mediumCount * scale;
  const lHeight = lowCount * scale;

  animateSVGBar(DOM.barHigh, DOM.barHighVal, hHeight);
  animateSVGBar(DOM.barMedium, DOM.barMediumVal, mHeight);
  animateSVGBar(DOM.barLow, DOM.barLowVal, lHeight);
}

function animateSVGBar(barEl, textEl, targetHeight) {
  // Animate SVG rectangle attributes smoothly
  barEl.setAttribute('height', targetHeight);
  barEl.setAttribute('y', 200 - targetHeight);
  textEl.setAttribute('y', 190 - targetHeight);
}

// ----------------------------------------------------
// CHAT FUNCTIONALITY
// ----------------------------------------------------
function appendChatMessage(msg) {
  const isOutgoing = msg.user.id === state.currentUser.id;
  const chatBubble = document.createElement('div');
  chatBubble.className = `chat-bubble-wrapper ${isOutgoing ? 'outgoing' : ''}`;
  
  const initial = msg.user.displayName.charAt(0).toUpperCase();

  const isAI = msg.user.id === 'ai_bot';
  const textContent = isAI ? msg.text : escapeHTML(msg.text);

  chatBubble.innerHTML = `
    <span class="avatar avatar-sm ${msg.user.avatar || 'avatar-indigo'}">${initial}</span>
    <div class="chat-bubble">
      <div class="chat-meta">
        <span class="chat-sender">${escapeHTML(msg.user.displayName)}</span>
        <span class="chat-sender-role">${escapeHTML(msg.user.role || 'Member')}</span>
        <span class="chat-time">${new Date(msg.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <div class="chat-text">${textContent}</div>
    </div>
  `;

  // Remove welcome card if it exists
  const welcome = DOM.chatMessagesBox.querySelector('.chat-welcome-notice');
  if (welcome) welcome.remove();

  DOM.chatMessagesBox.appendChild(chatBubble);
  DOM.chatMessagesBox.scrollTop = DOM.chatMessagesBox.scrollHeight;
}

function appendActivityStreamItem(act) {
  if (!act) return;
  
  const div = document.createElement('div');
  div.className = 'activity-item';
  div.innerHTML = `
    <span class="avatar avatar-sm avatar-indigo">${act.user.charAt(0).toUpperCase()}</span>
    <div class="activity-content">
      <div class="activity-desc">
        <span class="activity-user">${escapeHTML(act.user)}</span>
        ${escapeHTML(act.action)}
      </div>
      <span class="activity-time">${formatTimeAgo(act.time)}</span>
    </div>
  `;

  const stream = DOM.activityStream;
  stream.insertBefore(div, stream.firstChild);

  // cap stream history
  if (stream.children.length > 20) {
    stream.lastElementChild.remove();
  }
}

// ----------------------------------------------------
// TASK MANIPULATION MODALS
// ----------------------------------------------------
function openCreateTaskModal() {
  DOM.modalTitleText.innerHTML = '<i class="fa-solid fa-square-plus text-indigo"></i> Create Workspace Task';
  DOM.taskModalId.value = '';
  DOM.taskForm.reset();
  
  // Set default due date to tomorrow
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  DOM.taskDueDate.value = tomorrow.toISOString().split('T')[0];

  state.tempSubtasks = [];
  renderModalSubtasks();
  
  DOM.subtaskProgressSection.style.display = 'none';
  DOM.taskActivitySection.style.display = 'none';
  DOM.btnDeleteTask.style.display = 'none';

  DOM.taskModal.classList.add('active');
}

async function openEditTaskModal(taskId) {
  try {
    const task = await apiCall(`/api/tasks/${taskId}`);
    
    DOM.modalTitleText.innerHTML = `<i class="fa-solid fa-pen-to-square text-indigo"></i> Edit: ${escapeHTML(task.title)}`;
    DOM.taskModalId.value = task.id;
    DOM.taskTitle.value = task.title;
    DOM.taskStatus.value = task.status;
    DOM.taskPriority.value = task.priority;
    DOM.taskDueDate.value = task.dueDate;
    DOM.taskAssignee.value = task.assigneeId || '';
    DOM.taskDescription.value = task.description || '';
    DOM.taskTags.value = task.tags.join(', ');

    state.tempSubtasks = [...task.subtasks];
    renderModalSubtasks();
    renderModalSubtaskProgress();

    // Render activity history logs specific to this task
    DOM.taskActivitySection.style.display = 'block';
    DOM.taskHistoryList.innerHTML = task.activity.slice().reverse().map(act => `
      <div class="task-history-item">
        <div class="task-history-text">
          <span>${escapeHTML(act.user)}</span> ${escapeHTML(act.action)}
        </div>
        <span class="task-history-date">${formatTimeAgo(act.time)}</span>
      </div>
    `).join('');

    DOM.btnDeleteTask.style.display = 'block';
    DOM.taskModal.classList.add('active');
  } catch (err) {
    showToast("Task Detail Failure", "Could not fetch detailed task information.", "danger");
  }
}

function renderModalSubtasks() {
  if (state.tempSubtasks.length === 0) {
    DOM.modalSubtasksList.innerHTML = `<p class="empty-state" style="padding: 10px 0;"><i class="fa-solid fa-clipboard-list"></i> No checklist items yet.</p>`;
    return;
  }

  DOM.modalSubtasksList.innerHTML = state.tempSubtasks.map((sub, idx) => `
    <div class="subtask-item">
      <label class="subtask-checkbox-label">
        <input type="checkbox" ${sub.completed ? 'checked' : ''} onchange="toggleSubtaskStatus(${idx}, this.checked)">
        <span>${escapeHTML(sub.title)}</span>
      </label>
      <button type="button" class="btn-delete-subtask" onclick="deleteSubtaskItem(${idx})" title="Delete subtask">
        <i class="fa-solid fa-trash-can"></i>
      </button>
    </div>
  `).join('');
}

function renderModalSubtaskProgress() {
  const total = state.tempSubtasks.length;
  if (total === 0) {
    DOM.subtaskProgressSection.style.display = 'none';
    return;
  }

  const completed = state.tempSubtasks.filter(s => s.completed).length;
  const pct = Math.round((completed / total) * 100);

  DOM.subtaskProgressSection.style.display = 'flex';
  DOM.subtaskProgressFill.style.width = `${pct}%`;
  DOM.subtaskProgressLabel.textContent = `${completed}/${total} (${pct}%)`;
}

function toggleSubtaskStatus(idx, completed) {
  state.tempSubtasks[idx].completed = completed;
  renderModalSubtaskProgress();

  // If editing an existing task, save change immediately to keep workspace updated
  const taskId = DOM.taskModalId.value;
  if (taskId) {
    const subtask = state.tempSubtasks[idx];
    apiCall(`/api/tasks/${taskId}`, 'PUT', {
      subtasks: state.tempSubtasks,
      subtaskStatusUpdate: `${completed ? 'checked' : 'unchecked'} subtask "${subtask.title}"`
    }).catch(() => {
      showToast("Sync Error", "Failed to sync subtask state to API.", "danger");
    });
  }
}

function deleteSubtaskItem(idx) {
  state.tempSubtasks.splice(idx, 1);
  renderModalSubtasks();
  renderModalSubtaskProgress();

  // If editing existing task, save immediately
  const taskId = DOM.taskModalId.value;
  if (taskId) {
    apiCall(`/api/tasks/${taskId}`, 'PUT', {
      subtasks: state.tempSubtasks
    }).catch(() => {
      showToast("Sync Error", "Failed to delete subtask on server.", "danger");
    });
  }
}

function addSubtaskItem() {
  const val = DOM.newSubtaskInput.value.trim();
  if (!val) return;

  const item = {
    id: 's_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 4),
    title: val,
    completed: false
  };

  state.tempSubtasks.push(item);
  DOM.newSubtaskInput.value = '';
  
  renderModalSubtasks();
  renderModalSubtaskProgress();

  // If editing existing task, save immediately
  const taskId = DOM.taskModalId.value;
  if (taskId) {
    apiCall(`/api/tasks/${taskId}`, 'PUT', {
      subtasks: state.tempSubtasks
    }).catch(() => {
      showToast("Sync Error", "Failed to append subtask to server.", "danger");
    });
  }
}

// ----------------------------------------------------
// EVENT BINDINGS & DRAG STATE
// ----------------------------------------------------
function setupEventListeners() {
  // Auth Form Toggles
  DOM.toSignupLink.addEventListener('click', (e) => {
    e.preventDefault();
    DOM.loginForm.classList.remove('active');
    DOM.signupForm.classList.add('active');
  });

  DOM.toLoginLink.addEventListener('click', (e) => {
    e.preventDefault();
    DOM.signupForm.classList.remove('active');
    DOM.loginForm.classList.add('active');
  });

  // Complete Login
  DOM.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('login-username').value;
    const password = document.getElementById('login-password').value;

    try {
      const data = await apiCall('/api/auth/login', 'POST', { username, password });
      state.token = data.token;
      state.currentUser = data.user;
      localStorage.setItem('ag_token', data.token);
      
      toggleAuthScreen(false);
      renderProfileHeader();
      await fetchWorkspaceData();
      connectWebSockets();
    } catch (err) {
      showToast("Login Failed", err.message, "danger");
    }
  });

  // Pre-populated Quick Login handles
  document.querySelectorAll('.demo-user-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const username = btn.dataset.user;
      document.getElementById('login-username').value = username;
      document.getElementById('login-password').value = 'password';
      DOM.loginForm.dispatchEvent(new Event('submit'));
    });
  });

  // Complete Registration
  DOM.signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('signup-username').value;
    const password = document.getElementById('signup-password').value;
    const displayName = document.getElementById('signup-displayname').value;
    const role = document.getElementById('signup-role').value;
    const avatar = document.querySelector('input[name="signup-avatar"]:checked').value;

    try {
      const data = await apiCall('/api/auth/register', 'POST', {
        username, password, displayName, role, avatar
      });
      state.token = data.token;
      state.currentUser = data.user;
      localStorage.setItem('ag_token', data.token);

      toggleAuthScreen(false);
      renderProfileHeader();
      await fetchWorkspaceData();
      connectWebSockets();
    } catch (err) {
      showToast("Signup Failed", err.message, "danger");
    }
  });

  // Theme Toggler
  DOM.themeToggle.addEventListener('click', () => {
    const isDark = document.body.classList.contains('dark-theme');
    if (isDark) {
      document.body.classList.remove('dark-theme');
      document.body.classList.add('light-theme');
      DOM.themeToggle.innerHTML = '<i class="fa-solid fa-moon"></i>';
      localStorage.setItem('ag_theme', 'light');
    } else {
      document.body.classList.remove('light-theme');
      document.body.classList.add('dark-theme');
      DOM.themeToggle.innerHTML = '<i class="fa-solid fa-sun"></i>';
      localStorage.setItem('ag_theme', 'dark');
    }
  });

  // Complete Logout
  DOM.btnLogout.addEventListener('click', () => {
    state.token = null;
    state.currentUser = null;
    localStorage.removeItem('ag_token');
    
    if (state.socket) {
      state.socket.close();
    }

    toggleAuthScreen(true);
    DOM.loginForm.reset();
    DOM.signupForm.reset();
  });

  // Routing sidebar switching
  DOM.navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const target = link.dataset.target;
      
      DOM.navLinks.forEach(ln => ln.classList.remove('active'));
      link.classList.add('active');

      DOM.viewPanels.forEach(panel => {
        panel.classList.remove('active');
        if (panel.id === `view-${target}`) {
          panel.classList.add('active');
        }
      });

      state.activeTab = target;
      
      // Update top-bar text based on active tab
      DOM.currentPageTitle.textContent = link.querySelector('span').textContent;
      if (target === 'dashboard') {
        DOM.currentPageSubtitle.textContent = "Real-time task synchronization center";
      } else if (target === 'kanban') {
        DOM.currentPageSubtitle.textContent = "Drag and drop tasks between lanes";
      } else if (target === 'list') {
        DOM.currentPageSubtitle.textContent = "Filterable project data table";
      } else if (target === 'analytics') {
        DOM.currentPageSubtitle.textContent = "Live progress charts and metrics";
      } else if (target === 'chat') {
        DOM.currentPageSubtitle.textContent = "Immediate team communication stream";
        DOM.chatBadge.style.display = 'none';
        DOM.chatBadge.textContent = '0';
        // Auto scroll chat box
        setTimeout(() => {
          DOM.chatMessagesBox.scrollTop = DOM.chatMessagesBox.scrollHeight;
        }, 100);
      }

      // Re-trigger layout paints
      renderAllViews();
    });
  });

  // Search filter
  DOM.globalSearch.addEventListener('input', (e) => {
    state.globalSearchQuery = e.target.value.toLowerCase().trim();
    renderAllViews();
  });

  // Filter toolbar triggers
  const filterTriggers = [DOM.kanbanFilterPriority, DOM.kanbanFilterAssignee, DOM.kanbanFilterTag];
  filterTriggers.forEach(el => {
    el.addEventListener('change', () => {
      state.kanbanFilters.priority = DOM.kanbanFilterPriority.value;
      state.kanbanFilters.assignee = DOM.kanbanFilterAssignee.value;
      state.kanbanFilters.tag = DOM.kanbanFilterTag.value;
      
      // Check if any filter active to show Clear button
      if (state.kanbanFilters.priority !== 'all' || state.kanbanFilters.assignee !== 'all' || state.kanbanFilters.tag !== 'all') {
        DOM.btnClearKanbanFilters.style.display = 'inline-flex';
      } else {
        DOM.btnClearKanbanFilters.style.display = 'none';
      }

      renderAllViews();
    });
  });

  DOM.btnClearKanbanFilters.addEventListener('click', () => {
    DOM.kanbanFilterPriority.value = 'all';
    DOM.kanbanFilterAssignee.value = 'all';
    DOM.kanbanFilterTag.value = 'all';
    state.kanbanFilters = { priority: 'all', assignee: 'all', tag: 'all' };
    DOM.btnClearKanbanFilters.style.display = 'none';
    renderAllViews();
  });

  // Modal Open / Cancel Handlers
  DOM.btnCreateTaskTrigger.addEventListener('click', openCreateTaskModal);
  DOM.btnCancelTaskModal.addEventListener('click', () => DOM.taskModal.classList.remove('active'));
  DOM.btnCloseTaskModal.addEventListener('click', () => DOM.taskModal.classList.remove('active'));
  
  // Subtasks dynamic append triggers
  DOM.btnAddSubtask.addEventListener('click', addSubtaskItem);
  DOM.newSubtaskInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addSubtaskItem();
    }
  });

  // Task Form Submit (Save Task)
  DOM.taskForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const title = DOM.taskTitle.value.trim();
    const status = DOM.taskStatus.value;
    const priority = DOM.taskPriority.value;
    const dueDate = DOM.taskDueDate.value;
    const assigneeId = DOM.taskAssignee.value || null;
    const description = DOM.taskDescription.value.trim();
    
    // Parse tag items
    const tags = DOM.taskTags.value
      .split(',')
      .map(t => t.trim().toLowerCase())
      .filter(t => t.length > 0);

    const taskData = {
      title,
      status,
      priority,
      dueDate,
      assigneeId,
      description,
      tags,
      subtasks: state.tempSubtasks
    };

    const taskId = DOM.taskModalId.value;

    try {
      if (taskId) {
        // Edit flow
        await apiCall(`/api/tasks/${taskId}`, 'PUT', taskData);
        showToast("Task Saved", "Task modifications successfully recorded.", "success");
      } else {
        // Create flow
        await apiCall('/api/tasks', 'POST', taskData);
        showToast("Task Created", "A new collaborative task was appended.", "success");
      }

      DOM.taskModal.classList.remove('active');
      await fetchWorkspaceData();
    } catch (err) {
      showToast("Workspace Error", "Failed to update project tasks.", "danger");
    }
  });

  // Task Form Delete Handler
  DOM.btnDeleteTask.addEventListener('click', async () => {
    const taskId = DOM.taskModalId.value;
    if (!taskId) return;

    if (confirm("Are you sure you want to permanently delete this task?")) {
      try {
        await apiCall(`/api/tasks/${taskId}`, 'DELETE');
        DOM.taskModal.classList.remove('active');
        await fetchWorkspaceData();
      } catch (err) {
        showToast("Deletion Error", "Could not complete deletion on server.", "danger");
      }
    }
  });

  // Chat message send handler
  DOM.chatMessageForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = DOM.chatInput.value.trim();
    if (!val) return;

    sendChatMessage(val);
    DOM.chatInput.value = '';
  });
}

// ----------------------------------------------------
// KANBAN COLUMN DRAG & DROP
// ----------------------------------------------------
function setupDragAndDrop() {
  const columns = document.querySelectorAll('.kanban-cards-wrapper');

  columns.forEach(col => {
    col.addEventListener('dragover', (e) => {
      e.preventDefault();
      col.classList.add('dragover');
    });

    col.addEventListener('dragleave', () => {
      col.classList.remove('dragover');
    });

    col.addEventListener('drop', async (e) => {
      e.preventDefault();
      col.classList.remove('dragover');

      const taskId = e.dataTransfer.getData('text/plain');
      const newStatus = col.parentElement.dataset.status;

      if (!taskId || !newStatus) return;

      // Optimistically update frontend UI to keep drag transitions super fluid
      const taskIndex = state.tasks.findIndex(t => t.id === taskId);
      if (taskIndex !== -1) {
        const originalStatus = state.tasks[taskIndex].status;
        if (originalStatus === newStatus) return; // Dropped in same column

        state.tasks[taskIndex].status = newStatus;
        renderAllViews();

        try {
          // Finalize status state API transition
          await apiCall(`/api/tasks/${taskId}`, 'PUT', { status: newStatus });
          showToast("Sync Successful", `Moved to ${newStatus.toUpperCase()}`, "success");
        } catch (err) {
          // Revert optimistic state upon failure
          state.tasks[taskIndex].status = originalStatus;
          renderAllViews();
          showToast("Sync Failure", "Failed to migrate task status.", "danger");
        }
      }
    });
  });
}

// ----------------------------------------------------
// FILTER HELPERS
// ----------------------------------------------------
function filterTasks(tasksList, filters) {
  return tasksList.filter(task => {
    // 1. Priority filter
    if (filters.priority !== 'all' && task.priority !== filters.priority) return false;
    
    // 2. Assignee filter
    if (filters.assignee !== 'all') {
      if (filters.assignee === 'unassigned' && task.assigneeId !== null) return false;
      if (filters.assignee !== 'unassigned' && task.assigneeId !== filters.assignee) return false;
    }

    // 3. Tag filter
    if (filters.tag !== 'all' && !task.tags.includes(filters.tag)) return false;

    // 4. Global Search box filter (title, desc, tags)
    if (state.globalSearchQuery) {
      const matchTitle = task.title.toLowerCase().includes(state.globalSearchQuery);
      const matchDesc = task.description && task.description.toLowerCase().includes(state.globalSearchQuery);
      const matchTags = task.tags.some(t => t.toLowerCase().includes(state.globalSearchQuery));
      if (!matchTitle && !matchDesc && !matchTags) return false;
    }

    return true;
  });
}

function populateFilterDropdowns() {
  // Populate Assignees Filter
  DOM.kanbanFilterAssignee.innerHTML = '<option value="all">Everyone</option><option value="unassigned">Unassigned</option>' + 
    state.users.map(u => `<option value="${u.id}">${escapeHTML(u.displayName)}</option>`).join('');

  // Populate Assignee Select in Task Modal
  DOM.taskAssignee.innerHTML = '<option value="">Unassigned</option>' +
    state.users.map(u => `<option value="${u.id}">${escapeHTML(u.displayName)} (${escapeHTML(u.role)})</option>`).join('');

  // Gather unique tags across all tasks
  const uniqueTags = new Set();
  state.tasks.forEach(t => t.tags.forEach(tag => uniqueTags.add(tag)));

  DOM.kanbanFilterTag.innerHTML = '<option value="all">All Tags</option>' + 
    Array.from(uniqueTags).map(tag => `<option value="${tag}">${escapeHTML(tag)}</option>`).join('');
}

// ----------------------------------------------------
// NOTIFICATION SYSTEM
// ----------------------------------------------------
function showToast(title, message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  let icon = 'fa-circle-info';
  if (type === 'success') icon = 'fa-circle-check';
  if (type === 'warning') icon = 'fa-circle-exclamation';
  if (type === 'danger') icon = 'fa-circle-xmark';

  toast.innerHTML = `
    <i class="fa-solid ${icon} toast-icon"></i>
    <div class="toast-body">
      <span class="toast-title">${escapeHTML(title)}</span>
      <span class="toast-message">${escapeHTML(message)}</span>
    </div>
  `;

  DOM.toastContainer.appendChild(toast);

  // Auto-remove after 4 seconds
  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => {
      toast.remove();
    });
  }, 4000);
}

// ----------------------------------------------------
// TEXT FORMATTERS & UTILS
// ----------------------------------------------------
function escapeHTML(str) {
  if (!str) return '';
  return str.replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

function formatTimeAgo(dateString) {
  const now = new Date();
  const date = new Date(dateString);
  const diffMs = now - date;
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);

  if (diffSec < 60) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
