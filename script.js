/**
 * ============================================================
 * My To-Do List — Production-Ready Vanilla JS
 * ============================================================
 * Features: Goal CRUD, task management, completion tracking,
 * localStorage persistence, edit tasks, filter tasks,
 * toast notifications, and efficient DOM rendering.
 * ============================================================
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'my_todo_list_goals';
  const DAY_KEY = 'my_todo_list_last_day';

  // ===== Storage Availability Check =====

  function isStorageAvailable() {
    try {
      const testKey = '__storage_test__';
      localStorage.setItem(testKey, 'test');
      const result = localStorage.getItem(testKey);
      localStorage.removeItem(testKey);
      return result === 'test';
    } catch (e) {
      return false;
    }
  }

  const storageAvailable = isStorageAvailable();

  // Show warning if storage is not available
  if (!storageAvailable) {
    const banner = document.createElement('div');
    banner.style.cssText =
      'position:fixed;top:0;left:0;right:0;z-index:99999;background:#ff4444;color:#fff;' +
      'text-align:center;padding:12px 16px;font-family:Inter,sans-serif;font-size:14px;font-weight:600;';
    banner.textContent =
      '⚠️ Storage is not available! Your goals will NOT be saved. Please open this page via a local server (e.g. Live Server) instead of double-clicking the file.';
    document.body.prepend(banner);
  }

  // ===== State (Single Source of Truth) =====

  let goals = loadTodos();
  let tempTasks = [];
  let selectedType = 'today';
  let activeGoalId = null;
  let activeFilter = 'all';
  let editingTaskIndex = null;

  // ===== DOM References =====

  const $ = (s) => document.querySelector(s);
  const landingView = $('#landingView');
  const detailView = $('#detailView');
  const todayGoals = $('#todayGoals');
  const longtermGoals = $('#longtermGoals');
  const todayEmpty = $('#todayEmpty');
  const longtermEmpty = $('#longtermEmpty');
  const todayCount = $('#todayCount');
  const longtermCount = $('#longtermCount');
  const statTotal = $('#statTotal');
  const statCompleted = $('#statCompleted');
  const statProgress = $('#statProgress');
  const modalOverlay = $('#modalOverlay');
  const taskInput = $('#taskInput');
  const addTaskBtn = $('#addTaskBtn');
  const taskListPreview = $('#taskListPreview');
  const goalNameInput = $('#goalNameInput');
  const typeToday = $('#typeToday');
  const typeLongterm = $('#typeLongterm');
  const createGoalBtn = $('#createGoalBtn');
  const detailGoalName = $('#detailGoalName');
  const detailBadge = $('#detailBadge');
  const detailPercent = $('#detailPercent');
  const detailInfo = $('#detailInfo');
  const detailProgressFill = $('#detailProgressFill');
  const detailTaskList = $('#detailTaskList');
  const detailTaskInput = $('#detailTaskInput');
  const detailAddTaskBtn = $('#detailAddTaskBtn');
  const editModalOverlay = $('#editModalOverlay');
  const editTaskInput = $('#editTaskInput');
  const editSaveBtn = $('#editSaveBtn');
  const editCancelBtn = $('#editCancelBtn');
  const toastContainer = $('#toastContainer');

  // ===== Helpers =====

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function esc(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  function pct(goal) {
    if (!goal.tasks.length) return 0;
    return Math.round(goal.tasks.filter(t => t.done).length / goal.tasks.length * 100);
  }

  // ===== Toast Notifications =====

  function showToast(message, type = 'info', action) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const msg = document.createElement('span');
    msg.textContent = message;
    toast.appendChild(msg);

    const dismiss = () => {
      if (toast.classList.contains('out')) return;
      toast.classList.add('out');
      setTimeout(() => toast.remove(), 300);
    };

    if (action) {
      const btn = document.createElement('button');
      btn.className = 'toast-action';
      btn.textContent = action.label;
      btn.addEventListener('click', () => { action.onClick(); dismiss(); });
      toast.appendChild(btn);
    }

    toastContainer.appendChild(toast);
    setTimeout(dismiss, action ? 6000 : 2500);
  }

  // ===== Undo (snapshot of all goals before a destructive change) =====

  function snapshot() {
    return JSON.stringify(goals);
  }

  function undoAction(snap) {
    return {
      label: 'Undo',
      onClick: () => {
        goals = JSON.parse(snap);
        saveTodos();
        refreshView();
        showToast('Restored', 'success');
      },
    };
  }

  // Re-render whatever screen is currently open
  function refreshView() {
    const goal = activeGoalId && goals.find(g => g.id === activeGoalId);
    if (goal) renderDetail(goal);
    else if (activeGoalId) closeDetail();
    else renderTodos();
  }

  // ===== localStorage: loadTodos / saveTodos =====

  function loadTodos() {
    if (!storageAvailable) return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        console.warn('[To-Do] Corrupted data detected, resetting.');
        localStorage.removeItem(STORAGE_KEY);
        return [];
      }
      // Validate each goal object has required fields
      return parsed.filter(g =>
        g && typeof g === 'object' && g.id && g.name && Array.isArray(g.tasks)
      );
    } catch (e) {
      console.error('[To-Do] Failed to parse localStorage data:', e);
      localStorage.removeItem(STORAGE_KEY);
      return [];
    }
  }

  function saveTodos() {
    if (!storageAvailable) return;
    try {
      const data = JSON.stringify(goals);
      localStorage.setItem(STORAGE_KEY, data);

      // Verify the save actually worked
      const verify = localStorage.getItem(STORAGE_KEY);
      if (verify !== data) {
        console.error('[To-Do] Save verification FAILED — data mismatch!');
      }
    } catch (e) {
      console.error('[To-Do] Failed to save goals:', e);
      showToast('Could not save! Storage may be blocked.', 'error');
    }
  }

  // Auto-save before page unload (closing/navigating away)
  window.addEventListener('beforeunload', function () {
    saveTodos();
  });

  // Periodic auto-save every 30 seconds as a safety net
  setInterval(function () {
    if (goals.length > 0) {
      saveTodos();
    }
  }, 30000);

  // ===== Stats =====

  function updateStats() {
    const total = goals.length;
    const done = goals.filter(g => pct(g) === 100).length;
    const avg = total ? Math.round(goals.reduce((a, g) => a + pct(g), 0) / total) : 0;
    statTotal.textContent = total;
    statCompleted.textContent = done;
    statProgress.textContent = avg + '%';
  }

  // ===== Render Landing (renderTodos for landing) =====

  function renderTodos() {
    // Finished goals (100%) sink to the bottom; order is otherwise kept
    const byDone = (a, b) => (pct(a) === 100) - (pct(b) === 100);
    const tList = goals.filter(g => g.type === 'today').sort(byDone);
    const lList = goals.filter(g => g.type === 'longterm').sort(byDone);

    todayGoals.querySelectorAll('.goal-card').forEach(c => c.remove());
    longtermGoals.querySelectorAll('.goal-card').forEach(c => c.remove());

    todayCount.textContent = tList.length;
    longtermCount.textContent = lList.length;

    if (tList.length) {
      todayEmpty.style.display = 'none';
      tList.forEach((g, i) => todayGoals.appendChild(makeCard(g, i)));
    } else {
      todayEmpty.style.display = '';
    }

    if (lList.length) {
      longtermEmpty.style.display = 'none';
      lList.forEach((g, i) => longtermGoals.appendChild(makeCard(g, i)));
    } else {
      longtermEmpty.style.display = '';
    }

    updateStats();
  }

  function makeCard(goal, idx) {
    const p = pct(goal);
    const total = goal.tasks.length;
    const done = goal.tasks.filter(t => t.done).length;

    const card = document.createElement('div');
    card.className = 'goal-card';
    card.style.animationDelay = (idx * 0.06) + 's';

    card.innerHTML = `
      <div class="card-row-1">
        <span class="card-name">${esc(goal.name)}</span>
        <span class="badge ${goal.type}">${goal.type === 'today' ? '☀️ Today' : '🎯 Long Term'}</span>
        <button class="btn-delete" title="Delete goal">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
        </button>
      </div>
      <div class="card-row-2">
        <span>${done} / ${total} tasks</span>
        <span class="card-pct">${p}%</span>
      </div>
      <div class="bar-track">
        <div class="bar-fill${p === 100 ? ' complete' : ''}" style="width:${p}%"></div>
      </div>
    `;

    card.addEventListener('click', (e) => {
      if (e.target.closest('.btn-delete')) return;
      openDetail(goal.id);
    });

    card.querySelector('.btn-delete').addEventListener('click', (e) => {
      e.stopPropagation();
      deleteTodo(goal.id);
    });

    return card;
  }

  // ===== addTodo / deleteTodo =====

  function addTodo(name, type, tasks) {
    const trimmed = name.trim();
    if (!trimmed || !tasks.length) return;
    goals.push({
      id: uid(),
      name: trimmed,
      type: type,
      tasks: tasks.map(t => ({ text: t, done: false })),
    });
    saveTodos();
    renderTodos();
    showToast('Goal created!', 'success');
  }

  function deleteTodo(goalId) {
    const snap = snapshot();
    goals = goals.filter(g => g.id !== goalId);
    saveTodos();
    renderTodos();
    showToast('Goal deleted', 'info', undoAction(snap));
  }

  // ===== toggleComplete =====

  function toggleComplete(goal, taskIndex) {
    goal.tasks[taskIndex].done = !goal.tasks[taskIndex].done;
    saveTodos();
    renderDetail(goal);
  }

  // ===== Edit Task =====

  function openEditModal(goal, taskIndex) {
    editingTaskIndex = taskIndex;
    editTaskInput.value = goal.tasks[taskIndex].text;
    editModalOverlay.classList.add('active');
    setTimeout(() => editTaskInput.focus(), 200);
  }

  function closeEditModal() {
    editModalOverlay.classList.remove('active');
    editingTaskIndex = null;
  }

  function saveEditedTask() {
    const goal = goals.find(g => g.id === activeGoalId);
    if (!goal || editingTaskIndex === null) return;
    const newText = editTaskInput.value.trim();
    if (!newText) {
      showToast('Task cannot be empty', 'error');
      return;
    }
    goal.tasks[editingTaskIndex].text = newText;
    saveTodos();
    closeEditModal();
    renderDetail(goal);
    showToast('Task updated', 'success');
  }

  // ===== Delete Task =====

  function deleteTask(goal, taskIndex) {
    const snap = snapshot();
    goal.tasks.splice(taskIndex, 1);
    saveTodos();
    renderDetail(goal);
    showToast('Task removed', 'info', undoAction(snap));
  }

  // ===== Add Task to existing goal =====

  function addTaskToGoal(goal, text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    goal.tasks.push({ text: trimmed, done: false });
    saveTodos();
    renderDetail(goal);
    showToast('Task added', 'success');
  }

  // ===== Detail View =====

  function openDetail(id) {
    const goal = goals.find(g => g.id === id);
    if (!goal) return;
    activeGoalId = id;
    activeFilter = 'all';
    setActiveFilterBtn('all');
    landingView.classList.add('hidden');
    detailView.classList.add('active');
    renderDetail(goal);
  }

  function renderDetail(goal) {
    const p = pct(goal);
    const total = goal.tasks.length;
    const done = goal.tasks.filter(t => t.done).length;

    detailGoalName.textContent = goal.name;
    detailBadge.className = 'badge ' + goal.type;
    detailBadge.textContent = goal.type === 'today' ? '☀️ Today' : '🎯 Long Term';
    detailPercent.textContent = p + '%';
    detailInfo.textContent = `${done} / ${total} tasks completed`;
    detailProgressFill.style.width = p + '%';
    detailProgressFill.className = 'bar-fill' + (p === 100 ? ' complete' : '');

    // Apply filter
    // Pending tasks first, completed at the bottom (stable order otherwise)
    let filteredTasks = goal.tasks
      .map((t, i) => ({ ...t, originalIndex: i }))
      .sort((a, b) => a.done - b.done);
    if (activeFilter === 'completed') {
      filteredTasks = filteredTasks.filter(t => t.done);
    } else if (activeFilter === 'pending') {
      filteredTasks = filteredTasks.filter(t => !t.done);
    }

    detailTaskList.innerHTML = '';

    if (filteredTasks.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'task-item';
      emptyLi.style.justifyContent = 'center';
      emptyLi.style.cursor = 'default';
      emptyLi.style.color = 'var(--text-3)';
      emptyLi.style.fontWeight = '500';
      emptyLi.style.fontSize = '0.85rem';
      const filterLabel = activeFilter === 'completed' ? 'completed' : activeFilter === 'pending' ? 'pending' : '';
      emptyLi.textContent = filterLabel ? `No ${filterLabel} tasks` : 'No tasks yet — add one above';
      detailTaskList.appendChild(emptyLi);
      return;
    }

    filteredTasks.forEach((task, i) => {
      const li = document.createElement('li');
      li.className = 'task-item' + (task.done ? ' completed' : '');
      li.style.animationDelay = (i * 0.04) + 's';
      li.innerHTML = `
        <span class="task-check">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
        </span>
        <span class="task-text">${esc(task.text)}</span>
        <span class="task-actions">
          <button class="btn-task-action edit" title="Edit task">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button class="btn-task-action delete" title="Delete task">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          </button>
        </span>
      `;

      // Toggle complete on checkbox/text click
      li.addEventListener('click', (e) => {
        if (e.target.closest('.btn-task-action')) return;
        toggleComplete(goal, task.originalIndex);
      });

      // Edit button
      li.querySelector('.btn-task-action.edit').addEventListener('click', (e) => {
        e.stopPropagation();
        openEditModal(goal, task.originalIndex);
      });

      // Delete button
      li.querySelector('.btn-task-action.delete').addEventListener('click', (e) => {
        e.stopPropagation();
        deleteTask(goal, task.originalIndex);
      });

      detailTaskList.appendChild(li);
    });
  }

  function closeDetail() {
    activeGoalId = null;
    detailView.classList.remove('active');
    landingView.classList.remove('hidden');
    renderTodos();
  }

  // ===== Filter =====

  function setActiveFilterBtn(filter) {
    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.filter === filter);
    });
  }

  function handleFilterClick(e) {
    const btn = e.target.closest('.filter-btn');
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    setActiveFilterBtn(activeFilter);
    const goal = goals.find(g => g.id === activeGoalId);
    if (goal) renderDetail(goal);
  }

  // ===== Modal (Create Goal) =====

  function openModal() {
    tempTasks = [];
    selectedType = 'today';
    taskInput.value = '';
    goalNameInput.value = '';
    taskListPreview.innerHTML = '';
    typeToday.classList.add('active');
    typeLongterm.classList.remove('active');
    updateCreateBtn();
    modalOverlay.classList.add('active');
    setTimeout(() => goalNameInput.focus(), 300);
  }

  function closeModal() {
    modalOverlay.classList.remove('active');
  }

  function addTempTask() {
    const text = taskInput.value.trim();
    if (!text) return;
    tempTasks.push(text);
    taskInput.value = '';
    taskInput.focus();
    renderPreview();
    updateCreateBtn();
  }

  function removeTempTask(i) {
    tempTasks.splice(i, 1);
    renderPreview();
    updateCreateBtn();
  }

  function renderPreview() {
    taskListPreview.innerHTML = '';
    tempTasks.forEach((t, i) => {
      const li = document.createElement('li');
      li.innerHTML = `
        <span class="task-num">${i + 1}</span>
        <span class="task-label">${esc(t)}</span>
        <button class="btn-remove" title="Remove">✕</button>
      `;
      li.querySelector('.btn-remove').addEventListener('click', () => removeTempTask(i));
      taskListPreview.appendChild(li);
    });
  }

  function updateCreateBtn() {
    createGoalBtn.disabled = !(goalNameInput.value.trim() && tempTasks.length);
  }

  function createGoal() {
    const name = goalNameInput.value.trim();
    if (!name || !tempTasks.length) return;
    addTodo(name, selectedType, tempTasks);
    closeModal();
  }

  // ===== Event Listeners =====

  // Open create modal
  $('#openCreatorBtn').addEventListener('click', openModal);

  // Close modal on backdrop click
  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) closeModal();
  });

  // Add task in modal
  addTaskBtn.addEventListener('click', addTempTask);
  taskInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addTempTask(); }
  });

  // Goal name input
  goalNameInput.addEventListener('input', updateCreateBtn);

  // Type toggle
  typeToday.addEventListener('click', () => {
    selectedType = 'today';
    typeToday.classList.add('active');
    typeLongterm.classList.remove('active');
  });

  typeLongterm.addEventListener('click', () => {
    selectedType = 'longterm';
    typeLongterm.classList.add('active');
    typeToday.classList.remove('active');
  });

  // Create goal
  createGoalBtn.addEventListener('click', createGoal);

  // Back button
  $('#backBtn').addEventListener('click', closeDetail);

  // Filter bar (event delegation)
  $('#filterBar').addEventListener('click', handleFilterClick);

  // Add task in detail view
  detailAddTaskBtn.addEventListener('click', () => {
    const goal = goals.find(g => g.id === activeGoalId);
    if (!goal) return;
    addTaskToGoal(goal, detailTaskInput.value);
    detailTaskInput.value = '';
    detailTaskInput.focus();
  });

  detailTaskInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const goal = goals.find(g => g.id === activeGoalId);
      if (!goal) return;
      addTaskToGoal(goal, detailTaskInput.value);
      detailTaskInput.value = '';
      detailTaskInput.focus();
    }
  });

  // Edit modal
  editSaveBtn.addEventListener('click', saveEditedTask);
  editCancelBtn.addEventListener('click', closeEditModal);
  editTaskInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); saveEditedTask(); }
  });
  editModalOverlay.addEventListener('click', (e) => {
    if (e.target === editModalOverlay) closeEditModal();
  });

  // Escape key handlers
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (editModalOverlay.classList.contains('active')) {
        closeEditModal();
      } else if (modalOverlay.classList.contains('active')) {
        closeModal();
      }
    }
  });

  // ===== Daily reset: untick "Today" goals when a new day starts =====

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function checkNewDay() {
    if (!storageAvailable) return;
    const today = todayStr();
    const last = localStorage.getItem(DAY_KEY);
    if (last === today) return;
    localStorage.setItem(DAY_KEY, today);
    if (!last) return; // first run: just remember the date

    let changed = false;
    goals.forEach(g => {
      if (g.type !== 'today') return;
      g.tasks.forEach(t => { if (t.done) { t.done = false; changed = true; } });
    });
    if (changed) {
      saveTodos();
      refreshView();
      showToast('New day — Today goals reset ☀️', 'success');
    }
  }

  // Catch the day change even if the tab stays open overnight
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkNewDay();
  });
  setInterval(checkNewDay, 60000);

  // ===== Backup: export / import =====

  function exportBackup() {
    const data = JSON.stringify({ app: 'my-todo-list', version: 1, exportedAt: new Date().toISOString(), goals }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `todo-backup-${todayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast('Backup downloaded', 'success');
  }

  function importBackup(file) {
    const reader = new FileReader();
    reader.onload = () => {
      let incoming;
      try {
        const parsed = JSON.parse(reader.result);
        incoming = Array.isArray(parsed) ? parsed : parsed.goals;
        if (!Array.isArray(incoming)) throw new Error('no goals');
        incoming = incoming.filter(g =>
          g && typeof g === 'object' && g.id && g.name && Array.isArray(g.tasks)
        ).map(g => ({
          id: String(g.id),
          name: String(g.name),
          type: g.type === 'longterm' ? 'longterm' : 'today',
          tasks: g.tasks
            .filter(t => t && typeof t.text === 'string')
            .map(t => ({ text: t.text, done: !!t.done })),
        }));
      } catch (e) {
        showToast('That file is not a valid backup', 'error');
        return;
      }
      if (!confirm(`Replace your current ${goals.length} goal(s) with ${incoming.length} goal(s) from the backup?`)) return;
      const snap = snapshot();
      goals = incoming;
      saveTodos();
      refreshView();
      showToast('Backup restored', 'success', undoAction(snap));
    };
    reader.readAsText(file);
  }

  const importFileInput = $('#importFileInput');
  $('#exportBtn').addEventListener('click', exportBackup);
  $('#importBtn').addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', () => {
    if (importFileInput.files[0]) importBackup(importFileInput.files[0]);
    importFileInput.value = '';
  });

  // ===== Init =====
  checkNewDay();
  renderTodos();

})();
