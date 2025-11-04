// استخدام متغير socket المعرف مسبقًا في index.html
const todoInput = document.getElementById('todoInput');
const addBtn = document.getElementById('addBtn');
const todoList = document.getElementById('todoList');
const cursorsContainer = document.getElementById('cursors');

let userColor = null;
window.connectedUsers = window.connectedUsers || new Map();

// Initialize
socket.on('connect', () => {
    // سيتم تعيين اللون من userManager بعد تسجيل الدخول
    if (!userColor) {
        userColor = generateRandomColor();
    }

});

// Todo operations
addBtn.addEventListener('click', addTodo);
todoInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addTodo();
});

// Typing indicator for todo input
let todoTypingTimeout;
todoInput.addEventListener('input', () => {
    clearTimeout(todoTypingTimeout);
    socket.emit('todo:typing:start', { text: todoInput.value });
    todoTypingTimeout = setTimeout(() => {
        socket.emit('todo:typing:stop');
    }, 1000);
});

todoInput.addEventListener('blur', () => {
    clearTimeout(todoTypingTimeout);
    socket.emit('todo:typing:stop');
});

function addTodo() {
    const text = todoInput.value.trim();
    if (text) {
        socket.emit('todo:add', text);
        todoInput.value = '';
    }
}

function deleteTodo(id) {
    if (confirm('هل أنت متأكد من حذف هذه المهمة؟')) {
        socket.emit('todo:delete', id);
    }
}

// Socket events for todos
let allTodos = [];

socket.on('todos:init', (todos) => {
    allTodos = todos;
    renderAllTodos();
});

socket.on('todo:added', (todo) => {
    allTodos.push(todo);
    renderAllTodos();
    
    if (window.notificationManager) {
        window.notificationManager.newTodo(todo.text);
    }
});

socket.on('todo:deleted', (id) => {
    allTodos = allTodos.filter(t => t.id !== id);
    renderAllTodos();
});

socket.on('todo:status-changed', (data) => {

    const todo = allTodos.find(t => t.id === data.id);
    if (todo) {
        todo.status = data.status;

        renderAllTodos();
    } else {

    }
});

socket.on('todo:updated', (data) => {

    const todo = allTodos.find(t => t.id === data.id);
    if (todo) {
        todo.text = data.text;
        todo.updatedBy = data.updatedBy;
        todo.updatedAt = data.updatedAt;
        renderAllTodos();

    }
});

socket.on('subtask:added', (data) => {
    const todo = allTodos.find(t => t.id === data.todoId);
    if (todo) {
        if (!todo.subtasks) todo.subtasks = [];
        todo.subtasks.push(data.subtask);
        renderAllTodos();
    }
});

socket.on('subtask:toggled', (data) => {
    const todo = allTodos.find(t => t.id === data.todoId);
    if (todo && todo.subtasks) {
        const subtask = todo.subtasks.find(st => st.id === data.subtaskId);
        if (subtask) {
            subtask.completed = data.completed;
            renderAllTodos();
        }
    }
});

socket.on('subtask:deleted', (data) => {
    const todo = allTodos.find(t => t.id === data.todoId);
    if (todo && todo.subtasks) {
        todo.subtasks = todo.subtasks.filter(st => st.id !== data.subtaskId);
        renderAllTodos();
    }
});

// Todo typing indicator
const todoTypingUsers = new Map();

socket.on('todo:typing:start', (data) => {
    todoTypingUsers.set(data.userName, data.text);
    updateTodoTypingIndicator();
});

socket.on('todo:typing:stop', (data) => {
    todoTypingUsers.delete(data.userName);
    updateTodoTypingIndicator();
});

function updateTodoTypingIndicator() {
    const indicator = document.getElementById('todo-typing-indicator');
    if (!indicator) return;
    
    if (todoTypingUsers.size === 0) {
        indicator.textContent = '';
        indicator.style.display = 'none';
    } else {
        const entries = Array.from(todoTypingUsers.entries());
        if (entries.length === 1) {
            const [name, text] = entries[0];
            const preview = text.length > 30 ? text.substring(0, 30) + '...' : text;
            indicator.textContent = `${name} يكتب: "${preview}"`;
        } else {
            const names = entries.map(([name]) => name).join('، ');
            indicator.textContent = `${names} يكتبون...`;
        }
        indicator.style.display = 'block';
    }
}

function renderAllTodos() {
    const currentView = todoListElement.className.split(' ')[1]?.replace('view-', '') || 'list';
    
    if (currentView === 'kanban') {
        renderKanban();
    } else {
        todoList.innerHTML = '';
        allTodos.forEach(todo => renderTodo(todo));
    }
}

function renderTodo(todo) {
    const todoElement = document.createElement('div');
    todoElement.className = 'todo-item';
    todoElement.setAttribute('data-id', todo.id);
    todoElement.setAttribute('draggable', 'true');
    
    const statusLabels = {
        'pending': '⏳ قيد الانتظار',
        'in-progress': '🚀 قيد التنفيذ',
        'completed': '✅ مكتمل'
    };
    
    const statusArabic = {
        'pending': 'قيد الانتظار',
        'in-progress': 'قيد التنفيذ',
        'completed': 'مكتمل'
    };
    
    const status = todo.status || 'pending';
    todoElement.setAttribute('data-status', statusArabic[status]);
    const createdDate = todo.createdAt ? new Date(todo.createdAt).toLocaleDateString('ar-EG', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }) : '';
    
    let userInfo = '';
    if (todo.updatedBy && todo.updatedAt) {
        const updatedDate = new Date(todo.updatedAt).toLocaleDateString('ar-EG', { 
            month: 'short', 
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        userInfo = `<span class="todo-user">✏️ عُدل بواسطة ${escapeHtml(todo.updatedBy)} - ${updatedDate}</span>`;
    } else if (todo.createdBy) {
        userInfo = `<span class="todo-user">👤 ${escapeHtml(todo.createdBy)}</span>`;
    }
    
    const subtasksHtml = (todo.subtasks || []).map(st => `
        <div class="subtask-item ${st.completed ? 'completed' : ''}">
            <input type="checkbox" ${st.completed ? 'checked' : ''} onchange="toggleSubtask('${st.id}', this.checked)" onmousedown="event.stopPropagation()">
            <span>${escapeHtml(st.text)}</span>
            <button class="subtask-delete" onclick="deleteSubtask('${st.id}')" onmousedown="event.stopPropagation()">×</button>
        </div>
    `).join('');
    
    const subtasksSection = subtasksHtml ? `
        <div class="subtasks-list">
            ${subtasksHtml}
            <div class="subtask-input-container" id="subtask-input-${todo.id}" style="display:none">
                <input type="text" class="subtask-input" placeholder="اكتب النقطة الفرعية..." onkeypress="if(event.key==='Enter') saveSubtask('${todo.id}')">
                <button onclick="saveSubtask('${todo.id}')">✓</button>
                <button onclick="cancelSubtask('${todo.id}')">✕</button>
            </div>
            <button class="add-subtask-inline" onclick="showSubtaskInput('${todo.id}')">+ إضافة نقطة فرعية</button>
        </div>
    ` : '';
    
    todoElement.innerHTML = `
        <div class="todo-main-section">
            <div class="todo-header">
                <span class="todo-text">${escapeHtml(todo.text)}</span>
                <div class="todo-header-actions">
                    <button class="edit-btn" onclick="editTodo('${todo.id}')">تعديل</button>
                    <button class="delete-btn" onclick="deleteTodo('${todo.id}')">حذف</button>
                </div>
            </div>
            <div class="todo-meta">
                <span class="todo-status-badge">${statusLabels[status]}</span>
                ${createdDate ? `<span class="todo-date">📅 ${createdDate}</span>` : ''}
                ${userInfo}
            </div>
        </div>
        ${subtasksSection}
    `;
    todoElement.style.borderColor = todo.color || '#667eea';
    
    todoElement.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('todoId', todo.id);
        e.target.style.opacity = '0.5';
    });
    
    todoElement.addEventListener('dragend', (e) => {
        e.target.style.opacity = '1';
    });
    
    todoList.appendChild(todoElement);
}

function editTodo(id) {
    const todo = allTodos.find(t => t.id === id);
    if (!todo) {

        return;
    }
    
    const newText = prompt('تعديل المهمة:', todo.text);

    
    if (newText && newText.trim() && newText.trim() !== todo.text) {



        
        todo.text = newText.trim();
        renderAllTodos();
        
        const updateData = { id: id, text: newText.trim() };

        socket.emit('todo:update', updateData);

    } else {

    }
}

let draggedTodoId = null;

function renderKanban() {
    const statuses = {
        'pending': 'قيد الانتظار',
        'in-progress': 'قيد التنفيذ',
        'completed': 'مكتمل'
    };
    
    todoList.innerHTML = '';
    
    Object.keys(statuses).forEach(status => {
        const column = document.createElement('div');
        column.className = 'kanban-column';
        column.setAttribute('data-status', status);
        
        const todos = allTodos.filter(t => (t.status || 'pending') === status);
        
        const header = document.createElement('div');
        header.className = 'kanban-header';
        
        const statusIcons = {
            'pending': '<i class="fas fa-clock"></i>',
            'in-progress': '<i class="fas fa-rocket"></i>',
            'completed': '<i class="fas fa-check-circle"></i>'
        };
        
        header.innerHTML = `
            <span>${statusIcons[status]} ${statuses[status]}</span>
            <span class="kanban-count">${todos.length}</span>
        `;
        column.appendChild(header);
        
        todos.forEach(todo => {
            const item = document.createElement('div');
            item.className = 'todo-item';
            item.setAttribute('data-id', todo.id);
            item.setAttribute('data-status', statuses[status]);
            item.setAttribute('draggable', 'true');
            
            const contentDiv = document.createElement('div');
            contentDiv.className = 'todo-content';
            
            const textSpan = document.createElement('span');
            textSpan.className = 'todo-text';
            textSpan.textContent = todo.text;
            
            const metaDiv = document.createElement('div');
            metaDiv.className = 'todo-meta-kanban';
            
            const createdDate = todo.createdAt ? new Date(todo.createdAt).toLocaleDateString('ar-EG', { 
                month: 'short', 
                day: 'numeric'
            }) : '';
            
            if (createdDate) {
                const dateSpan = document.createElement('span');
                dateSpan.className = 'todo-date';
                dateSpan.textContent = `📅 ${createdDate}`;
                metaDiv.appendChild(dateSpan);
            }
            
            if (todo.updatedBy) {
                const userSpan = document.createElement('span');
                userSpan.className = 'todo-user';
                userSpan.textContent = `✏️ ${todo.updatedBy}`;
                metaDiv.appendChild(userSpan);
            } else if (todo.createdBy) {
                const userSpan = document.createElement('span');
                userSpan.className = 'todo-user';
                userSpan.textContent = `👤 ${todo.createdBy}`;
                metaDiv.appendChild(userSpan);
            }
            
            contentDiv.appendChild(textSpan);
            if (metaDiv.children.length > 0) contentDiv.appendChild(metaDiv);
            
            const actionsDiv = document.createElement('div');
            actionsDiv.className = 'todo-actions';
            
            const editBtn = document.createElement('button');
            editBtn.className = 'edit-btn';
            editBtn.textContent = 'تعديل';
            editBtn.onclick = (e) => {
                e.stopPropagation();
                editTodo(todo.id);
            };
            
            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'delete-btn';
            deleteBtn.textContent = 'حذف';
            deleteBtn.onclick = (e) => {
                e.stopPropagation();
                deleteTodo(todo.id);
            };
            
            actionsDiv.appendChild(editBtn);
            actionsDiv.appendChild(deleteBtn);
            
            item.appendChild(contentDiv);
            item.appendChild(actionsDiv);
            
            item.ondragstart = (e) => {
                draggedTodoId = todo.id;
                e.target.style.opacity = '0.5';
            };
            
            item.ondragend = (e) => {
                e.target.style.opacity = '1';
                draggedTodoId = null;
            };
            
            column.appendChild(item);
        });
        
        column.ondragover = (e) => {
            e.preventDefault();
            column.classList.add('drag-over');
        };
        
        column.ondragleave = () => {
            column.classList.remove('drag-over');
        };
        
        column.ondrop = (e) => {
            e.preventDefault();
            column.classList.remove('drag-over');
            
            if (draggedTodoId) {
                const newStatus = column.getAttribute('data-status');
                const todo = allTodos.find(t => t.id === draggedTodoId);
                
                if (todo) {
                    const currentStatus = todo.status || 'pending';

                    
                    if (currentStatus !== newStatus) {

                        socket.emit('todo:change-status', { id: draggedTodoId, status: newStatus });
                        
                        // Update locally immediately
                        todo.status = newStatus;
                        renderAllTodos();
                    }
                }
            }
        };
        
        todoList.appendChild(column);
    });
}

// تتبع حركة الماوس
let lastEmit = 0;
let throttleDelay = 50; // تقليل التأخير لجعل المؤشر أكثر سلاسة

// تتبع التبويب النشط
window.currentTab = 'cards';

// معالجة حركة الماوس
document.addEventListener('mousemove', (e) => {
    const now = Date.now();
    
    // إرسال بيانات المؤشر بمعدل محدود
    if (now - lastEmit > throttleDelay) {
        socket.emit('cursor:move', {
            x: e.clientX,
            y: e.clientY,
            color: userColor,
            currentTab: window.currentTab || 'cards',
            isSharing: window.isSharing || false
        });
        lastEmit = now;
    }
});

// استقبال مؤشر Excel من iframe
window.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'excel-cursor') {
        socket.emit('cursor:move', {
            x: event.data.x,
            y: event.data.y,
            color: event.data.color,
            currentTab: 'excel',
            isSharing: false
        });
    } else if (event.data && event.data.type === 'excel-back') {
        showCardsGrid();
    }
});

// Socket events for cursors
socket.on('cursors:init', (cursors) => {
    cursors.forEach(renderCursor);
    
    // تحديث الأسماء بعد تحميل المؤشرات
    setTimeout(() => {
        if (window.updateAllCursorsWithNames) {
            window.updateAllCursorsWithNames();
        }
    }, 500);
});

socket.on('cursor:moved', (cursor) => {
    // التحقق من صحة بيانات المؤشر قبل عرضه
    if (cursor && typeof cursor.x === 'number' && typeof cursor.y === 'number') {
        renderCursor(cursor);
    }
});

socket.on('cursor:removed', (userId) => {
    const cursor = document.getElementById(`cursor-${userId}`);
    if (cursor) cursor.remove();
});

// Air Hockey events
socket.on('airhockey:joined', (data) => {

    if (data.userId !== socket.id) {

        const availableSide = data.side === 'top' ? 'bottom' : 'top';
        const sideText = availableSide === 'top' ? 'أحمر (أعلى)' : 'أزرق (أسفل)';
        
        if (window.showConfirm) {
            window.showConfirm('لاعب انضم للعبة Air Hockey. هل تريد الانضمام كـ ' + sideText + '؟', () => {
                socket.emit('airhockey:join', availableSide);
                const gamesTab = document.querySelector('[data-feature="games"]');
                if (gamesTab) gamesTab.click();
                setTimeout(() => {
                    const airHockeyBtn = document.querySelector('[data-game="airhockey"]');
                    if (airHockeyBtn) airHockeyBtn.click();
                }, 100);
            }, 'fa-hockey-puck');
        }
    }
});

window.hiddenCursors = window.hiddenCursors || new Set();
window.hideAllCursors = window.hideAllCursors || false;
const hiddenCursors = window.hiddenCursors;
let hideAllCursors = window.hideAllCursors;

// تحميل إعدادات المؤشرات من Supabase
async function loadCursorSettings() {
    const user = JSON.parse(localStorage.getItem('user'));
    if (!user) return;
    
    const response = await fetch(`/api/cursor-settings/${user.id}`);
    if (response.ok) {
        const data = await response.json();
        if (data.settings) {
            window.hiddenCursors = new Set(data.settings.hidden_cursors || []);
            window.hideAllCursors = data.settings.hide_all || false;
        }
    }
}

// حفظ إعدادات المؤشرات في Supabase
async function saveCursorSettings() {
    const user = JSON.parse(localStorage.getItem('user'));
    if (!user) return;
    
    await fetch('/api/cursor-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            userId: user.id,
            hiddenCursors: [...window.hiddenCursors],
            hideAll: window.hideAllCursors
        })
    });
}

loadCursorSettings();

function renderCursor(cursor) {
    if (!cursor || typeof cursor.x !== 'number' || typeof cursor.y !== 'number') {
        return;
    }
    
    let cursorElement = document.getElementById(`cursor-${cursor.userId}`);
    if (!cursorElement) {
        cursorElement = document.createElement('div');
        cursorElement.id = `cursor-${cursor.userId}`;
        cursorElement.className = 'cursor';
        
        const nameTag = document.createElement('span');
        nameTag.className = 'cursor-name';
        
        const menuBtn = document.createElement('button');
        menuBtn.className = 'cursor-menu-btn';
        menuBtn.innerHTML = '▼';
        menuBtn.onclick = (e) => {
            e.stopPropagation();
            toggleCursorMenu(cursor.userId);
        };
        
        nameTag.appendChild(menuBtn);
        cursorElement.appendChild(nameTag);
        
        const menu = document.createElement('div');
        menu.className = 'cursor-menu hidden';
        menu.id = `cursor-menu-${cursor.userId}`;
        
        menu.innerHTML = `
            <div class="cursor-menu-item" onclick="toggleCursorVisibility('${cursor.userId}')"><span id="toggle-${cursor.userId}">إخفاء</span></div>
            <div class="cursor-menu-item" onclick="toggleAllCursors()">
                <span id="toggle-all">${window.hideAllCursors ? 'إظهار الكل' : 'إخفاء الكل'}</span>
            </div>
        `;
        cursorElement.appendChild(menu);
        
        if (!cursorsContainer) {
            console.error('cursorsContainer not found');
            return;
        }
        cursorsContainer.appendChild(cursorElement);
    }
    
    const toggle = document.getElementById(`toggle-${cursor.userId}`);
    if (toggle) {
        const isHidden = window.hiddenCursors.has(cursor.userId);
        let btnText;
        if (window.hideAllCursors) {
            btnText = isHidden ? 'إخفاء' : 'إظهار';
        } else {
            btnText = isHidden ? 'إظهار' : 'إخفاء';
        }
        toggle.textContent = btnText;
    }
    
    const nameTag = cursorElement.querySelector('.cursor-name');
    if (nameTag) {
        let displayName = cursor.userName || `مستخدم ${cursor.userId.substring(0, 4)}`;
        const tabNames = {
            'cards': 'القائمة الرئيسية',
            'todos': 'قائمة المهام',
            'drawing': 'لوحة الرسم',
            'whiteboard': 'السبورة التفاعلية',
            'chat': 'الدردشة',
            'games': 'الألعاب',
            'screenshare': 'مشاركة الشاشة'
        };
        const tabName = cursor.currentTab ? tabNames[cursor.currentTab] || '' : '';
        
        if (displayName.length > 10) displayName = displayName.substring(0, 10) + '...';
        
        const menuBtn = nameTag.querySelector('.cursor-menu-btn');
        let displayText = tabName ? `${displayName} - ${tabName}` : displayName;
        
        // إضافة أيقونة مشاركة الشاشة إذا كان المستخدم يشارك
        if (cursor.isSharing) {
            displayText += ' 🖥️';
            nameTag.classList.add('sharing');
        } else {
            nameTag.classList.remove('sharing');
        }
        
        nameTag.childNodes[0].textContent = displayText + ' ';
        nameTag.style.color = cursor.color;
    }
    
    // تحديث الموقع دائماً
    cursorElement.style.left = `${cursor.x}px`;
    cursorElement.style.top = `${cursor.y}px`;
    cursorElement.style.color = cursor.color;
    
    // إظهار/إخفاء بناءً على الإعدادات فقط (وليس التبويب)
    const shouldShow = window.hideAllCursors ? window.hiddenCursors.has(cursor.userId) : !window.hiddenCursors.has(cursor.userId);
    cursorElement.style.display = shouldShow ? 'flex' : 'none';
}

function toggleCursorMenu(userId) {
    const menu = document.getElementById(`cursor-menu-${userId}`);
    document.querySelectorAll('.cursor-menu').forEach(m => {
        if (m.id !== `cursor-menu-${userId}`) m.classList.add('hidden');
    });
    menu.classList.toggle('hidden');
}

function toggleCursorVisibility(userId) {
    if (window.hiddenCursors.has(userId)) {
        window.hiddenCursors.delete(userId);
    } else {
        window.hiddenCursors.add(userId);
    }
    
    const cursor = document.getElementById(`cursor-${userId}`);
    if (cursor) {
        const shouldShow = window.hideAllCursors ? window.hiddenCursors.has(userId) : !window.hiddenCursors.has(userId);
        cursor.style.display = shouldShow ? 'flex' : 'none';
    }
    
    updateToggleButtons(userId);
    saveCursorSettings();
    const menu = document.getElementById(`cursor-menu-${userId}`);
    if (menu) menu.classList.add('hidden');
}

function toggleAllCursors() {
    window.hideAllCursors = !window.hideAllCursors;
    hideAllCursors = window.hideAllCursors;
    window.hiddenCursors.clear();
    
    saveCursorSettings();
    
    document.querySelectorAll('.cursor').forEach(c => {
        c.style.display = hideAllCursors ? 'none' : 'flex';
    });
    
    document.querySelectorAll('#toggle-all').forEach(el => {
        el.textContent = hideAllCursors ? 'إظهار الكل' : 'إخفاء الكل';
    });
    
    document.querySelectorAll('.cursor-menu-item span[id^="toggle-"]').forEach(span => {
        if (span.id !== 'toggle-all' && span.id !== 'toggle-all-text') {
            span.textContent = hideAllCursors ? 'إظهار' : 'إخفاء';
        }
    });
    
    document.querySelectorAll('.cursor-menu').forEach(m => m.classList.add('hidden'));
    
    if (window.updateUsersList) window.updateUsersList();
}

document.addEventListener('click', () => {
    document.querySelectorAll('.cursor-menu').forEach(m => m.classList.add('hidden'));
});

function updateToggleButtons(userId) {
    const isHidden = window.hiddenCursors.has(userId);
    
    let btnText;
    if (window.hideAllCursors) {
        btnText = isHidden ? 'إخفاء' : 'إظهار';
    } else {
        btnText = isHidden ? 'إظهار' : 'إخفاء';
    }
    
    const toggle = document.getElementById(`toggle-${userId}`);
    if (toggle) toggle.textContent = btnText;
    
    const userToggle = document.getElementById(`user-toggle-${userId}`);
    if (userToggle) userToggle.textContent = btnText;
}

window.toggleCursorVisibility = toggleCursorVisibility;
window.toggleAllCursors = toggleAllCursors;
window.updateToggleButtons = updateToggleButtons;

function addSubtask(todoId) {
    showSubtaskInput(todoId);
}

function showSubtaskInput(todoId) {
    const container = document.getElementById(`subtask-input-${todoId}`);
    if (container) {
        container.style.display = 'flex';
        container.querySelector('input').focus();
    }
}

function saveSubtask(todoId) {
    const container = document.getElementById(`subtask-input-${todoId}`);
    const input = container?.querySelector('input');
    const text = input?.value.trim();
    if (text) {
        socket.emit('subtask:add', { todoId, text });
        input.value = '';
        container.style.display = 'none';
    }
}

function cancelSubtask(todoId) {
    const container = document.getElementById(`subtask-input-${todoId}`);
    if (container) {
        container.querySelector('input').value = '';
        container.style.display = 'none';
    }
}

function toggleSubtask(subtaskId, completed) {
    socket.emit('subtask:toggle', { subtaskId, completed });
}

function deleteSubtask(subtaskId) {
    if (confirm('حذف النقطة الفرعية؟')) {
        socket.emit('subtask:delete', { subtaskId });
    }
}

window.addSubtask = addSubtask;
window.showSubtaskInput = showSubtaskInput;
window.saveSubtask = saveSubtask;
window.cancelSubtask = cancelSubtask;
window.toggleSubtask = toggleSubtask;
window.deleteSubtask = deleteSubtask;

// نسخ تلقائي عند التحديد
let copyToast = null;
document.addEventListener('mouseup', (e) => {
    const selection = window.getSelection();
    const text = selection.toString().trim();
    if (text && text.length > 0) {
        navigator.clipboard.writeText(text).then(() => {
            if (copyToast) copyToast.remove();
            copyToast = document.createElement('div');
            copyToast.textContent = '✓ تم النسخ';
            copyToast.style.cssText = `position:fixed;left:${e.pageX}px;top:${e.pageY-30}px;background:#4caf50;color:white;padding:5px 12px;border-radius:6px;font-size:12px;z-index:10000;pointer-events:none;opacity:1;transition:opacity 0.3s`;
            document.body.appendChild(copyToast);
            setTimeout(() => { if(copyToast) copyToast.style.opacity = '0'; }, 700);
            setTimeout(() => copyToast?.remove(), 1000);
        }).catch(() => {});
    }
});

// Utility functions
function generateRandomColor() {
    const colors = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', '#feca57', '#ff9ff3', '#54a0ff'];
    return colors[Math.floor(Math.random() * colors.length)];
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// تحديث جميع المؤشرات بالأسماء الجديدة
function updateAllCursorsWithNames() {
    if (!window.userManager || !window.userManager.connectedUsers) {
        return;
    }
    
    // تحديث جميع المؤشرات الموجودة
    document.querySelectorAll('.cursor').forEach(cursorElement => {
        const userId = cursorElement.id.replace('cursor-', '');
        const user = window.userManager.connectedUsers.get(userId);
        const nameTag = cursorElement.querySelector('.cursor-name');
        
        if (nameTag && user) {
            let displayName = user.name || `مستخدم ${userId.substring(0, 4)}`;
            if (displayName.length > 12) {
                displayName = displayName.substring(0, 12) + '...';
            }
            nameTag.textContent = displayName;
            nameTag.style.color = user.color || cursorElement.style.color;
            cursorElement.style.color = user.color || cursorElement.style.color;
        }
    });
}

function getHueFromColor(color) {
    // تحويل اللون إلى قيمة hue بشكل ديناميكي إذا لم يكن موجودًا في الخريطة
    const colorMap = {
        '#ff6b6b': 0,
        '#4ecdc4': 180,
        '#45b7d1': 200,
        '#96ceb4': 120,
        '#feca57': 45,
        '#ff9ff3': 300,
        '#54a0ff': 220
    };
    
    if (colorMap[color]) {
        return colorMap[color];
    }
    
    // تحويل اللون إلى قيمة hue بشكل ديناميكي
    try {
        // إزالة الـ # من بداية اللون
        const hex = color.replace('#', '');
        
        // تحويل الـ hex إلى RGB
        const r = parseInt(hex.substring(0, 2), 16) / 255;
        const g = parseInt(hex.substring(2, 4), 16) / 255;
        const b = parseInt(hex.substring(4, 6), 16) / 255;
        
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        let h = 0;
        
        if (max === min) {
            h = 0; // اللون رمادي
        } else if (max === r) {
            h = 60 * ((g - b) / (max - min)) + (g < b ? 360 : 0);
        } else if (max === g) {
            h = 60 * ((b - r) / (max - min)) + 120;
        } else {
            h = 60 * ((r - g) / (max - min)) + 240;
        }
        
        return h;
    } catch (e) {
        console.error('خطأ في تحويل اللون:', e);
        return 0;
    }
}

// تصدير الدالة للاستخدام من ملفات أخرى
window.updateAllCursorsWithNames = updateAllCursorsWithNames;

// تبديل أنماط العرض
const viewButtons = document.querySelectorAll('.view-btn');
const todoListElement = document.getElementById('todoList');

viewButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        const view = btn.dataset.view;
        
        viewButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        todoListElement.className = `todo-list view-${view}`;
        
        localStorage.setItem('todoView', view);
        renderAllTodos();
    });
});

const savedView = localStorage.getItem('todoView') || 'list';
const savedViewBtn = document.querySelector(`[data-view="${savedView}"]`);
if (savedViewBtn) {
    savedViewBtn.click();
}

// تحديث المؤشرات عند تحميل الصفحة
document.addEventListener('DOMContentLoaded', () => {
    // تحديث المؤشرات كل 5 ثوان للتأكد من صحة الأسماء (تقليل الاستهلاك)
    setInterval(() => {
        if (window.userManager && window.userManager.isLoggedIn) {
            updateAllCursorsWithNames();
        }
    }, 5000);
});
