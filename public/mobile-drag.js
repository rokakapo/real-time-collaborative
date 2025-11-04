// Mobile Drag and Drop Support
let touchDraggedElement = null;
let touchStartX = 0;
let touchStartY = 0;
let isDragging = false;
let longPressTimer = null;
let currentHoverColumn = null;

document.addEventListener('touchstart', (e) => {
    const target = e.target.closest('.todo-item');
    if (!target || !target.hasAttribute('draggable')) return;
    if (e.target.closest('button') || e.target.closest('input')) return;
    
    touchDraggedElement = target;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    isDragging = false;
    
    longPressTimer = setTimeout(() => {
        if (touchDraggedElement) {
            isDragging = true;
            touchDraggedElement.style.opacity = '0.7';
            touchDraggedElement.style.transform = 'scale(1.05) rotate(2deg)';
            touchDraggedElement.style.zIndex = '1000';
            if (navigator.vibrate) navigator.vibrate(50);
        }
    }, 300);
});

document.addEventListener('touchmove', (e) => {
    if (!touchDraggedElement) return;
    
    const touch = e.touches[0];
    const deltaX = Math.abs(touch.clientX - touchStartX);
    const deltaY = Math.abs(touch.clientY - touchStartY);
    
    if ((deltaX > 10 || deltaY > 10) && !isDragging) {
        clearTimeout(longPressTimer);
        touchDraggedElement = null;
        return;
    }
    
    if (isDragging) {
        e.preventDefault();
        const targetColumn = document.elementFromPoint(touch.clientX, touch.clientY)?.closest('.kanban-column');
        
        if (targetColumn !== currentHoverColumn) {
            if (currentHoverColumn) {
                currentHoverColumn.classList.remove('drag-over');
            }
            if (targetColumn) {
                targetColumn.classList.add('drag-over');
            }
            currentHoverColumn = targetColumn;
        }
    }
}, { passive: false });

document.addEventListener('touchend', (e) => {
    clearTimeout(longPressTimer);
    
    if (currentHoverColumn) {
        currentHoverColumn.classList.remove('drag-over');
        currentHoverColumn = null;
    }
    
    if (!touchDraggedElement) return;
    
    if (isDragging) {
        const touch = e.changedTouches[0];
        const targetColumn = document.elementFromPoint(touch.clientX, touch.clientY)?.closest('.kanban-column');
        
        if (targetColumn) {
            const newStatus = targetColumn.getAttribute('data-status');
            const todoId = touchDraggedElement.getAttribute('data-id');
            const todo = allTodos?.find(t => t.id === todoId);
            
            if (todo && (todo.status || 'pending') !== newStatus) {
                socket.emit('todo:change-status', { id: todoId, status: newStatus });
                todo.status = newStatus;
                if (typeof renderAllTodos === 'function') renderAllTodos();
            }
        }
    }
    
    if (touchDraggedElement) {
        touchDraggedElement.style.opacity = '1';
        touchDraggedElement.style.transform = '';
        touchDraggedElement.style.zIndex = '';
    }
    
    touchDraggedElement = null;
    isDragging = false;
});

document.addEventListener('touchcancel', () => {
    clearTimeout(longPressTimer);
    if (currentHoverColumn) {
        currentHoverColumn.classList.remove('drag-over');
        currentHoverColumn = null;
    }
    if (touchDraggedElement) {
        touchDraggedElement.style.opacity = '1';
        touchDraggedElement.style.transform = '';
        touchDraggedElement.style.zIndex = '';
    }
    touchDraggedElement = null;
    isDragging = false;
});
