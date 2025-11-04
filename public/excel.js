// Excel Collaborative Editor
let ROWS = 50;
let COLS = 26;
let cells = {};
let selectedCell = null;
let selectedCells = [];
let isSelecting = false;
let selectionStart = null;
let clipboard = null;
let undoStack = [];
let redoStack = [];
let userCursors = new Map();
let socket = null;
let currentUser = null;
let currentGroup = null;
let isResizing = false;
let resizeTarget = null;
let startX = 0;
let startY = 0;
let startWidth = 0;
let startHeight = 0;
let mergedCells = new Map();
let sheets = new Map();
let currentSheetId = 1;
let sheetCounter = 1;
let rowHeights = {};
let colWidths = {};

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    currentUser = JSON.parse(localStorage.getItem('user') || 'null');
    currentGroup = JSON.parse(localStorage.getItem('currentGroup') || 'null');
    
    if (!currentUser || !currentGroup) {
        window.location.href = '/';
        return;
    }
    
    initSocket();
    initSheets();
    createSheet();
    attachEventListeners();
    initCursorTracking();
    
    // Join Excel when page loads
    if (socket && socket.connected) {
        socket.emit('excel:join', { userId: currentUser.id, userName: currentUser.name, color: currentUser.color });
    }
    
    // Leave on page unload
    window.addEventListener('beforeunload', () => {
        if (socket) socket.emit('excel:leave');
    });
    
    // Listen for visibility changes from parent
    window.addEventListener('message', (e) => {
        if (e.data && e.data.type === 'excel-visible') {
            if (socket) socket.emit('excel:join', { userId: currentUser.id, userName: currentUser.name, color: currentUser.color });
        } else if (e.data && e.data.type === 'excel-hidden') {
            if (socket) socket.emit('excel:leave');
        }
    });
});

// Cursor tracking for parent window
let lastCursorEmit = 0;
const cursorThrottle = 50;

function initCursorTracking() {
    document.addEventListener('mousemove', (e) => {
        const now = Date.now();
        if (now - lastCursorEmit > cursorThrottle && window.parent && window.parent !== window) {
            try {
                window.parent.postMessage({
                    type: 'excel-cursor',
                    x: e.clientX + window.frameElement.offsetLeft,
                    y: e.clientY + window.frameElement.offsetTop,
                    color: currentUser.color,
                    userName: currentUser.name
                }, '*');
            } catch (err) {
                console.error('Error sending cursor to parent:', err);
            }
            lastCursorEmit = now;
        }
    });
}

// Socket initialization
function initSocket() {
    socket = io();
    
    socket.on('connect', () => {
        socket.emit('user:set-group', currentGroup.id);
        socket.emit('excel:join', { userId: currentUser.id, userName: currentUser.name, color: currentUser.color });
    });
    
    // Register save listeners
    socket.on('excel:exists-result', (data) => {
        const name = document.getElementById('save-name').value.trim();
        console.log('📋 نتيجة التحقق:', data.exists ? 'موجود' : 'جديد');
        
        if (data.exists) {
            console.log('⚠️ المشروع موجود - طلب تأكيد');
            if (confirm(`المشروع "${name}" موجود بالفعل.\n\nهل تريد استبداله بالنسخة الحالية؟`)) {
                console.log('✅ تم التأكيد - تحديث المشروع');
                saveToServer(name, true);
            } else {
                console.log('❌ تم الإلغاء');
            }
        } else {
            console.log('➕ مشروع جديد - بدء الحفظ');
            saveToServer(name, false);
        }
    });
    
    socket.on('excel:save-success', () => {
        const name = document.getElementById('save-name').value.trim();
        const isUpdate = document.getElementById('save-name').dataset.isUpdate === 'true';
        console.log('✅ نجح الحفظ:', isUpdate ? 'تحديث' : 'جديد');
        
        closeModal('save-modal');
        document.getElementById('save-name').value = '';
        const message = isUpdate ? `✓ تم تحديث "${name}" بنجاح` : `✓ تم حفظ "${name}" بنجاح`;
        showSaveStatus(message, '#4caf50');
        setTimeout(() => showLastModified(), 3000);
    });
    
    socket.on('excel:save-error', (data) => {
        console.log('❌ فشل الحفظ:', data.message);
        alert(data.message || 'فشل الحفظ');
    });
    
    socket.on('excel:init', (data) => {
        cells = data.cells || {};
        // Parse format if it's a string
        Object.keys(cells).forEach(cellId => {
            if (cells[cellId].format && typeof cells[cellId].format === 'string') {
                try {
                    cells[cellId].format = JSON.parse(cells[cellId].format);
                } catch(e) {}
            }
        });
        rowHeights = data.rowHeights || {};
        colWidths = data.colWidths || {};
        COLS = data.colCount || 26;
        ROWS = data.rowCount || 50;
        
        if (data.lastModified) {
            const date = new Date(data.lastModified);
            const time = date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
            const dateStr = date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
            showSaveStatus(`آخر تعديل: ${time} - ${dateStr}`);
        }
        
        console.log(`📐 Init: ROWS=${ROWS}, COLS=${COLS}`);
        updateTableColumns();
        updateTableRows();
        applyDimensions();
        renderAllCells();
    });
    
    socket.on('excel:cell-update', (data) => {
        if (data.userId !== socket.id) {
            updateCellFromServer(data);
        }
    });
    
    socket.on('excel:user-cursor', (data) => {
        if (data.userId !== socket.id) {
            showUserCursor(data);
        }
    });
    
    socket.on('excel:users-count', (count) => {
        document.getElementById('excel-users').textContent = `المستخدمون: ${count}`;
    });
    
    socket.on('excel:format-update', (data) => {
        if (data.userId !== socket.id) {
            applyFormatFromServer(data);
        }
    });
    
    socket.on('excel:sheet-loaded', (data) => {
        cells = data.cells;
        if (data.colCount) COLS = data.colCount;
        
        // Load tabs if provided
        if (data.tabs && data.tabs.length > 0) {
            sheets.clear();
            const tabsContainer = document.getElementById('excel-tabs');
            tabsContainer.innerHTML = '';
            
            data.tabs.forEach((tab, index) => {
                sheets.set(tab.sheet_id, { id: tab.sheet_id, name: tab.name, cells: {}, color: tab.color, rowCount: tab.row_count || 50, colCount: tab.col_count || 26 });
                
                const tabEl = document.createElement('div');
                tabEl.className = index === 0 ? 'excel-tab active' : 'excel-tab';
                tabEl.dataset.sheetId = tab.sheet_id;
                tabEl.innerHTML = `<span class="tab-name">${tab.name}</span><button class="tab-menu-btn">⋮</button>`;
                
                // تطبيق اللون المحفوظ
                if (tab.color) {
                    if (index === 0) {
                        tabEl.style.borderBottomColor = tab.color;
                        tabEl.style.color = tab.color;
                    } else {
                        tabEl.style.background = tab.color + '20';
                    }
                }
                
                tabsContainer.appendChild(tabEl);
                
                if (tab.sheet_id > sheetCounter) sheetCounter = tab.sheet_id;
                if (index === 0 && tab.col_count) COLS = tab.col_count;
            });
            
            const addBtn = document.createElement('button');
            addBtn.className = 'excel-add-tab';
            addBtn.id = 'excel-add-tab';
            addBtn.title = 'إضافة تبويب جديد';
            addBtn.textContent = '+';
            addBtn.addEventListener('click', addNewSheet);
            tabsContainer.appendChild(addBtn);
            
            currentSheetId = data.tabs[0].sheet_id;
        }
        
        updateTableColumns();
        renderAllCells();
        closeModal('load-modal');
    });
    
    socket.on('excel:tabs-init', (tabs) => {
        if (tabs.length > 0) {
            sheets.clear();
            const tabsContainer = document.getElementById('excel-tabs');
            tabsContainer.innerHTML = '';
            
            tabs.forEach((tab, index) => {
                sheets.set(tab.sheet_id, { id: tab.sheet_id, name: tab.name, cells: {}, color: tab.color, rowCount: tab.row_count || 50, colCount: tab.col_count || 26 });
                
                const tabEl = document.createElement('div');
                tabEl.className = index === 0 ? 'excel-tab active' : 'excel-tab';
                tabEl.dataset.sheetId = tab.sheet_id;
                tabEl.innerHTML = `<span class="tab-name">${tab.name}</span><button class="tab-menu-btn">⋮</button>`;
                
                // تطبيق اللون المحفوظ
                if (tab.color) {
                    if (index === 0) {
                        tabEl.style.borderBottomColor = tab.color;
                        tabEl.style.color = tab.color;
                    } else {
                        tabEl.style.background = tab.color + '20';
                    }
                }
                
                tabsContainer.appendChild(tabEl);
                
                if (tab.sheet_id > sheetCounter) sheetCounter = tab.sheet_id;
                if (index === 0 && tab.col_count) COLS = tab.col_count;
            });
            
            const addBtn = document.createElement('button');
            addBtn.className = 'excel-add-tab';
            addBtn.id = 'excel-add-tab';
            addBtn.title = 'إضافة تبويب جديد';
            addBtn.textContent = '+';
            addBtn.addEventListener('click', addNewSheet);
            tabsContainer.appendChild(addBtn);
            
            currentSheetId = tabs[0].sheet_id;
            updateTableColumns();
        }
    });
    
    socket.on('excel:sheet-data-loaded', (data) => {
        console.log(`📥 Received data for sheet ${data.sheetId}, current sheet: ${currentSheetId}`);
        console.log(`📊 Cells count: ${Object.keys(data.cells || {}).length}, row_count: ${data.rowCount}, col_count: ${data.colCount}`);
        
        if (currentSheetId === data.sheetId) {
            cells = data.cells || {};
            // Parse format if it's a string
            Object.keys(cells).forEach(cellId => {
                if (cells[cellId].format && typeof cells[cellId].format === 'string') {
                    try {
                        cells[cellId].format = JSON.parse(cells[cellId].format);
                    } catch(e) {}
                }
            });
            rowHeights = data.rowHeights || {};
            colWidths = data.colWidths || {};
            COLS = data.colCount || 26;
            ROWS = data.rowCount || 50;
            mergedCells.clear();
            
            // Update sheet dimensions
            const sheet = sheets.get(data.sheetId);
            if (sheet) {
                sheet.rowCount = ROWS;
                sheet.colCount = COLS;
            }
            
            console.log(`🔢 BEFORE update - ROWS: ${ROWS}, COLS: ${COLS}`);
            updateTableColumns();
            updateTableRows();
            console.log(`✅ AFTER update - ROWS: ${ROWS}, COLS: ${COLS}`);
            
            console.log(`✅ Rendering ${Object.keys(cells).length} cells for sheet ${currentSheetId}`);
            
            // Clear all cells first
            document.querySelectorAll('.cell-content').forEach(content => {
                content.textContent = '';
                content.style.cssText = '';
            });
            document.querySelectorAll('td[data-cell-id]').forEach(cell => {
                cell.colSpan = 1;
                cell.rowSpan = 1;
                cell.style.display = '';
            });
            
            // Apply dimensions
            applyDimensions();
            
            // Render all cells with data
            Object.keys(cells).forEach(cellId => {
                const cellData = cells[cellId];
                const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
                if (cell && cellData) {
                    const content = cell.querySelector('.cell-content');
                    if (content) {
                        content.textContent = cellData.displayValue || cellData.value || '';
                        
                        // Apply formatting
                        if (cellData.format) {
                            Object.keys(cellData.format).forEach(prop => {
                                if (prop === 'verticalAlign') {
                                    const alignMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
                                    content.style.alignItems = alignMap[cellData.format[prop]] || 'center';
                                } else if (prop === 'textAlign') {
                                    const justifyMap = { right: 'flex-start', center: 'center', left: 'flex-end' };
                                    content.style.justifyContent = justifyMap[cellData.format[prop]] || 'flex-start';
                                } else if (prop.startsWith('border')) {
                                    // Apply border to cell, not content
                                    cell.style[prop] = cellData.format[prop];
                                } else {
                                    content.style[prop] = cellData.format[prop];
                                }
                            });
                        }
                        
                        // Apply merge info
                        if (cellData.mergeInfo && cellData.mergeInfo.colSpan) {
                            cell.colSpan = cellData.mergeInfo.colSpan;
                            cell.rowSpan = cellData.mergeInfo.rowSpan;
                            
                            // Hide merged cells
                            if (cellData.mergeInfo.mergedCells) {
                                cellData.mergeInfo.mergedCells.forEach((mergedId, index) => {
                                    if (index > 0) {
                                        const mergedCell = document.querySelector(`td[data-cell-id="${mergedId}"]`);
                                        if (mergedCell) {
                                            mergedCell.style.display = 'none';
                                            mergedCells.set(mergedId, cellId);
                                        }
                                    }
                                });
                            }
                        }
                    }
                }
            });
            
            console.log('✅ Sheet data loaded and rendered successfully');
        } else {
            console.log(`⚠️ Skipping render - data for sheet ${data.sheetId} but current is ${currentSheetId}`);
        }
    });
    
    socket.on('excel:dimensions-update', (data) => {
        if (data.userId !== socket.id && data.sheetId === currentSheetId) {
            rowHeights = data.rowHeights || {};
            colWidths = data.colWidths || {};
            applyDimensions();
        }
    });
    
    socket.on('excel:tab-deleted', (data) => {
        const sheetId = data.sheetId;
        sheets.delete(sheetId);
        
        const tab = document.querySelector(`.excel-tab[data-sheet-id="${sheetId}"]`);
        if (tab) tab.remove();
        
        // Clear cells if this is the current sheet
        if (currentSheetId === sheetId) {
            cells = {};
            rowHeights = {};
            colWidths = {};
            document.querySelectorAll('.cell-content').forEach(content => {
                content.textContent = '';
                content.style.cssText = '';
            });
            document.querySelectorAll('td[data-cell-id]').forEach(cell => {
                cell.colSpan = 1;
                cell.rowSpan = 1;
                cell.style.display = '';
            });
            document.querySelectorAll('td[data-col], th[data-col]').forEach(cell => {
                cell.style.minWidth = '';
                cell.style.width = '';
            });
            document.querySelectorAll('tbody tr').forEach(tr => {
                tr.querySelectorAll('td').forEach(cell => {
                    cell.style.height = '';
                });
            });
            mergedCells.clear();
            
            // Switch to first available sheet
            if (sheets.size > 0) {
                const firstSheet = sheets.keys().next().value;
                switchToSheet(firstSheet);
            }
        }
    });
}

// Create sheet
function createSheet() {
    const sheet = document.getElementById('excel-sheet');
    const table = document.createElement('table');
    table.className = 'excel-table';
    
    // Header row
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    headerRow.appendChild(document.createElement('th')); // Corner cell
    
    for (let col = 0; col < COLS; col++) {
        const th = document.createElement('th');
        th.textContent = getColumnName(col);
        th.dataset.col = col;
        headerRow.appendChild(th);
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);
    
    // Body rows
    const tbody = document.createElement('tbody');
    for (let row = 0; row < ROWS; row++) {
        const tr = document.createElement('tr');
        
        // Row header
        const rowHeader = document.createElement('td');
        rowHeader.textContent = row + 1;
        rowHeader.dataset.row = row;
        tr.appendChild(rowHeader);
        
        // Data cells
        for (let col = 0; col < COLS; col++) {
            const td = document.createElement('td');
            const cellId = getCellId(row, col);
            td.dataset.cellId = cellId;
            td.dataset.row = row;
            td.dataset.col = col;
            
            const content = document.createElement('div');
            content.className = 'cell-content';
            content.dataset.cellId = cellId;
            td.appendChild(content);
            
            tr.appendChild(td);
        }
        tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    sheet.appendChild(table);
}

// Get column name (A, B, C, ..., Z, AA, AB, ...)
function getColumnName(col) {
    let name = '';
    col++; // Convert 0-based to 1-based
    while (col > 0) {
        col--; // Adjust for 0-based modulo
        name = String.fromCharCode(65 + (col % 26)) + name;
        col = Math.floor(col / 26);
    }
    return name;
}

// Get cell ID
function getCellId(row, col) {
    return `${getColumnName(col)}${row + 1}`;
}

// Parse cell ID
function parseCellId(cellId) {
    const match = cellId.match(/^([A-Z]+)(\d+)$/);
    if (!match) return null;
    
    let col = 0;
    const letters = match[1];
    for (let i = 0; i < letters.length; i++) {
        col = col * 26 + (letters.charCodeAt(i) - 64);
    }
    col--; // Convert to 0-based
    
    const row = parseInt(match[2]) - 1;
    return { row, col };
}

// Attach event listeners
function attachEventListeners() {
    // Cell click
    document.getElementById('excel-sheet').addEventListener('mousedown', (e) => {
        // Ignore right click
        if (e.button === 2) return;
        
        // تحديد عمود كامل
        const colHeader = e.target.closest('th[data-col]');
        if (colHeader) {
            e.preventDefault();
            selectColumn(parseInt(colHeader.dataset.col));
            return;
        }
        
        // تحديد صف كامل
        const rowHeader = e.target.closest('td[data-row]:not([data-cell-id])');
        if (rowHeader) {
            e.preventDefault();
            selectRow(parseInt(rowHeader.dataset.row));
            return;
        }
        
        const cell = e.target.closest('td[data-cell-id]');
        if (cell && !e.target.classList.contains('cell-input')) {
            // Check if format painter is active
            if (copiedFormat) {
                e.preventDefault();
                applyFormatPainter(cell);
                return;
            }
            
            // Check if formula input is active and has formula
            const formulaInput = document.getElementById('formula-input');
            const isEditingFormula = formulaInput.value.startsWith('=');
            
            if (isEditingFormula) {
                e.preventDefault();
                addCellToFormula(cell.dataset.cellId);
                formulaInput.focus();
                return;
            }
            
            if (e.shiftKey && selectedCell) {
                selectRange(selectedCell, cell);
                e.preventDefault();
            } else if (e.ctrlKey || e.metaKey) {
                toggleCellSelection(cell);
                e.preventDefault();
            } else {
                clearSelection();
                selectCell(cell);
                isSelecting = true;
                // Add selecting class to table
                document.querySelector('.excel-table')?.classList.add('selecting');
            }
        }
    });
    
    document.getElementById('excel-sheet').addEventListener('mousemove', (e) => {
        if (isSelecting) {
            const cell = e.target.closest('td[data-cell-id]');
            if (cell && selectedCell) {
                selectRange(selectedCell, cell);
            }
        }
    });
    
    document.addEventListener('mouseup', () => {
        if (isResizing && resizeTarget && socket) {
            socket.emit('excel:save-dimensions', {
                sheetId: currentSheetId,
                rowHeights,
                colWidths
            });
            socket.emit('excel:dimensions-update', {
                sheetId: currentSheetId,
                rowHeights,
                colWidths,
                userId: socket.id
            });
            // Update selection overlay after resize
            updateSelectionOverlay();
        }
        isSelecting = false;
        isResizing = false;
        resizeTarget = null;
        document.body.style.cursor = '';
        // Remove selecting class from table
        document.querySelector('.excel-table')?.classList.remove('selecting');
    });
    
    // Column and Row resize
    document.getElementById('excel-sheet').addEventListener('mousedown', (e) => {
        const th = e.target.closest('th[data-col]');
        if (th && e.offsetX < 5) {
            isResizing = true;
            resizeTarget = { type: 'col', index: parseInt(th.dataset.col) };
            startX = e.pageX;
            startWidth = th.offsetWidth;
            e.preventDefault();
            return;
        }
        
        const td = e.target;
        if (td.tagName === 'TD' && td.hasAttribute('data-row') && e.offsetY > td.offsetHeight - 5) {
            const tr = td.closest('tr');
            isResizing = true;
            resizeTarget = { type: 'row', index: parseInt(td.dataset.row), element: tr };
            startY = e.pageY;
            startHeight = td.offsetHeight;
            document.body.style.cursor = 'ns-resize';
            e.preventDefault();
        }
    });
    
    document.addEventListener('mousemove', (e) => {
        if (isResizing && resizeTarget) {
            if (resizeTarget.type === 'col') {
                const diff = e.pageX - startX;
                const newWidth = Math.max(50, startWidth - diff);
                colWidths[resizeTarget.index] = newWidth;
                document.querySelectorAll(`td[data-col="${resizeTarget.index}"], th[data-col="${resizeTarget.index}"]`).forEach(cell => {
                    cell.style.minWidth = newWidth + 'px';
                    cell.style.width = newWidth + 'px';
                });
                if (selectedCells.length > 0) {
                    updateSelectionOverlay();
                }
            } else if (resizeTarget.type === 'row') {
                const diff = e.pageY - startY;
                const newHeight = Math.max(25, startHeight + diff);
                rowHeights[resizeTarget.index] = newHeight;
                if (resizeTarget.element) {
                    resizeTarget.element.querySelectorAll('td').forEach(cell => {
                        cell.style.height = newHeight + 'px';
                        cell.style.maxHeight = newHeight + 'px';
                        const content = cell.querySelector('.cell-content');
                        if (content) content.style.height = newHeight + 'px';
                        const input = cell.querySelector('.cell-input');
                        if (input) input.style.height = newHeight + 'px';
                    });
                }
                if (selectedCells.length > 0) {
                    updateSelectionOverlay();
                }
            }
        }
        
        // Change cursor only on headers
        if (!isResizing) {
            const th = e.target.closest('th[data-col]');
            if (th && e.offsetX < 5) {
                th.style.cursor = 'col-resize';
                return;
            } else if (th) {
                th.style.cursor = '';
            }
            
            const rowHeader = e.target.closest('td[data-row]:not([data-cell-id])');
            if (rowHeader && e.offsetY > rowHeader.offsetHeight - 5) {
                rowHeader.style.cursor = 'ns-resize';
                return;
            } else if (rowHeader) {
                rowHeader.style.cursor = '';
            }
        }
    });
    
    // Cell double click (edit)
    document.getElementById('excel-sheet').addEventListener('dblclick', (e) => {
        const cell = e.target.closest('td[data-cell-id]');
        if (cell) {
            e.preventDefault();
            e.stopPropagation();
            isSelecting = false;
            editCell(cell);
        }
    });
    
    // Prevent text selection
    document.getElementById('excel-sheet').addEventListener('selectstart', (e) => {
        if (e.target.closest('td[data-cell-id]') && !e.target.classList.contains('cell-input')) {
            e.preventDefault();
        }
    });
    
    // Context menu
    document.getElementById('excel-sheet').addEventListener('contextmenu', (e) => {
        e.preventDefault();
        
        // Check if column header
        const colHeader = e.target.closest('th[data-col]');
        if (colHeader) {
            const col = parseInt(colHeader.dataset.col);
            selectColumn(col);
            showColumnContextMenu(e.pageX, e.pageY, col);
            return;
        }
        
        // Check if row header
        const rowHeader = e.target.closest('td[data-row]:not([data-cell-id])');
        if (rowHeader) {
            const row = parseInt(rowHeader.dataset.row);
            selectRow(row);
            showRowContextMenu(e.pageX, e.pageY, row);
            return;
        }
        
        // Regular cell
        const cell = e.target.closest('td[data-cell-id]');
        if (cell) {
            const isSelected = cell.classList.contains('selected');
            if (!isSelected) {
                clearSelection();
                selectCell(cell);
            }
            showContextMenu(e.pageX, e.pageY);
        }
    });
    
    // Close context menu on click
    document.addEventListener('click', () => {
        const menu = document.getElementById('excel-context-menu');
        if (menu) menu.remove();
    });
    
    // Formula input
    const formulaInput = document.getElementById('formula-input');
    let formulaInputTimeout;
    
    formulaInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            clearTimeout(formulaInputTimeout);
            const value = formulaInput.value;
            if (selectedCell) {
                updateCell(selectedCell, value);
            } else {
                // Select A1 if no cell selected
                const firstCell = document.querySelector('td[data-cell-id="A1"]');
                if (firstCell) {
                    selectCell(firstCell);
                    updateCell(firstCell, value);
                }
                return;
            }
            
            const row = parseInt(selectedCell.dataset.row);
            const col = parseInt(selectedCell.dataset.col);
            if (row < ROWS - 1) {
                const nextCellId = getCellId(row + 1, col);
                const nextCell = document.querySelector(`td[data-cell-id="${nextCellId}"]`);
                if (nextCell) {
                    clearSelection();
                    selectCell(nextCell);
                    formulaInput.focus();
                }
            }
        } else if (e.key === 'Escape') {
            clearTimeout(formulaInputTimeout);
            const cellId = selectedCell?.dataset.cellId;
            const cellData = cells[cellId] || {};
            formulaInput.value = cellData.value || '';
            formulaInput.blur();
        } else if (e.key === 'Tab' && selectedCell) {
            e.preventDefault();
            clearTimeout(formulaInputTimeout);
            const value = formulaInput.value;
            if (value !== (cells[selectedCell.dataset.cellId]?.value || '')) {
                updateCell(selectedCell, value);
            }
            
            const row = parseInt(selectedCell.dataset.row);
            const col = parseInt(selectedCell.dataset.col);
            if (col < COLS - 1) {
                const nextCellId = getCellId(row, col + 1);
                const nextCell = document.querySelector(`td[data-cell-id="${nextCellId}"]`);
                if (nextCell) {
                    clearSelection();
                    selectCell(nextCell);
                    formulaInput.focus();
                }
            }
        }
    });
    
    formulaInput.addEventListener('input', () => {
        if (selectedCell) {
            const content = selectedCell.querySelector('.cell-content');
            if (content && !content.querySelector('.cell-input')) {
                content.textContent = formulaInput.value;
            }
        }
        // Highlight referenced cells
        highlightReferencedCells(formulaInput.value);
        // Auto-save بعد نصف ثانية
        clearTimeout(formulaInputTimeout);
        formulaInputTimeout = setTimeout(() => {
            if (selectedCell && formulaInput.value !== (cells[selectedCell.dataset.cellId]?.value || '')) {
                updateCell(selectedCell, formulaInput.value);
            }
        }, 500);
    });
    
    formulaInput.addEventListener('blur', () => {
        clearTimeout(formulaInputTimeout);
        clearReferencedHighlights();
        if (selectedCell) {
            const value = formulaInput.value;
            const cellId = selectedCell.dataset.cellId;
            const oldValue = cells[cellId]?.value || '';
            if (value !== oldValue) {
                updateCell(selectedCell, value);
            }
        }
    });
    
    // Toolbar buttons
    const backBtn = document.getElementById('excel-back');
    const saveBtn = document.getElementById('excel-save');
    const loadBtn = document.getElementById('excel-load');
    const exportBtn = document.getElementById('excel-export');
    const addTabBtn = document.getElementById('excel-add-tab');
    const tabsContainer = document.getElementById('excel-tabs');
    const clearBtn = document.getElementById('excel-clear');
    
    if (backBtn) backBtn.addEventListener('click', () => {
        if (socket) socket.emit('excel:leave');
        window.parent.postMessage({ type: 'excel-back' }, '*');
    });
    if (saveBtn) saveBtn.addEventListener('click', saveSheet);
    if (loadBtn) loadBtn.addEventListener('click', showLoadModal);
    if (exportBtn) exportBtn.addEventListener('click', exportToCSV);
    if (addTabBtn) addTabBtn.addEventListener('click', addNewSheet);
    if (tabsContainer) {
        tabsContainer.addEventListener('click', handleTabClick);
        // إضافة معالج مباشر لأزرار القائمة
        tabsContainer.addEventListener('click', (e) => {
            if (e.target.classList.contains('tab-menu-btn')) {
                console.log('🔘 تم النقر على زر القائمة مباشرة');
                e.preventDefault();
                e.stopPropagation();
                const tab = e.target.closest('.excel-tab');
                if (tab) {
                    showTabContextMenu(e, tab);
                }
            }
        });
    }
    if (clearBtn) clearBtn.addEventListener('click', clearAllData);
    const undoBtn = document.getElementById('excel-undo');
    const redoBtn = document.getElementById('excel-redo');
    const boldBtn = document.getElementById('excel-bold');
    const italicBtn = document.getElementById('excel-italic');
    const alignBtns = document.querySelectorAll('.align-btn');
    const valignBtns = document.querySelectorAll('.valign-btn');
    const fontFamilySelect = document.getElementById('excel-font-family');
    const fontSizeSelect = document.getElementById('excel-font-size');
    const copyBtn = document.getElementById('excel-copy');
    const pasteBtn = document.getElementById('excel-paste');
    const cutBtn = document.getElementById('excel-cut');
    const findBtn = document.getElementById('excel-find');
    const replaceBtn = document.getElementById('excel-replace');
    const addRowBtn = document.getElementById('excel-add-row');
    const addColBtn = document.getElementById('excel-add-col');
    const mergeBtn = document.getElementById('excel-merge');
    
    if (undoBtn) undoBtn.addEventListener('click', undo);
    if (redoBtn) redoBtn.addEventListener('click', redo);
    if (boldBtn) boldBtn.addEventListener('click', () => toggleFormat('fontWeight', 'bold'));
    if (italicBtn) italicBtn.addEventListener('click', () => toggleFormat('fontStyle', 'italic'));
    
    // بالتة الألوان
    initColorPalettes();
    alignBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            alignBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            applyFormat('textAlign', btn.dataset.align);
        });
    });
    valignBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            valignBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            applyFormat('verticalAlign', btn.dataset.valign);
        });
    });
    if (fontFamilySelect) fontFamilySelect.addEventListener('change', (e) => applyFormatToSelected('fontFamily', e.target.value));
    if (fontSizeSelect) fontSizeSelect.addEventListener('change', (e) => applyFormatToSelected('fontSize', e.target.value + 'px'));
    if (copyBtn) copyBtn.addEventListener('click', copy);
    if (pasteBtn) pasteBtn.addEventListener('click', paste);
    if (cutBtn) cutBtn.addEventListener('click', cut);
    if (findBtn) findBtn.addEventListener('click', showFindModal);
    if (replaceBtn) replaceBtn.addEventListener('click', showFindModal);
    if (addRowBtn) addRowBtn.addEventListener('click', addRow);
    if (addColBtn) addColBtn.addEventListener('click', () => addMultipleColumns(1));
    
    // Add more rows functionality
    const addMoreRowsDiv = document.getElementById('add-more-rows');
    const rowsCountInput = document.getElementById('rows-count-input');
    if (addMoreRowsDiv && rowsCountInput) {
        addMoreRowsDiv.addEventListener('click', (e) => {
            if (e.target !== rowsCountInput) {
                const count = parseInt(rowsCountInput.value) || 10;
                addMultipleRows(count);
            }
        });
        
        rowsCountInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const count = parseInt(rowsCountInput.value) || 10;
                addMultipleRows(count);
            }
            e.stopPropagation();
        });
    }
    if (mergeBtn) mergeBtn.addEventListener('click', toggleMergeCells);
    
    const formatPainterBtn = document.getElementById('excel-format-painter');
    const bordersBtn = document.getElementById('excel-borders');
    const increaseDecimalBtn = document.getElementById('excel-increase-decimal');
    const decreaseDecimalBtn = document.getElementById('excel-decrease-decimal');
    const filterBtn = document.getElementById('excel-filter');
    
    if (formatPainterBtn) formatPainterBtn.addEventListener('click', copyFormat);
    if (bordersBtn) bordersBtn.addEventListener('click', showBordersMenu);
    if (increaseDecimalBtn) increaseDecimalBtn.addEventListener('click', increaseDecimal);
    if (decreaseDecimalBtn) decreaseDecimalBtn.addEventListener('click', decreaseDecimal);
    if (filterBtn) filterBtn.addEventListener('click', createFilter);
    
    if (tabsContainer) tabsContainer.addEventListener('dblclick', (e) => {
        const tabName = e.target.closest('.tab-name');
        if (tabName) {
            const tab = tabName.closest('.excel-tab');
            editTabName(tab);
        }
    });
    
    // Modal buttons
    document.addEventListener('click', (e) => {
        if (e.target.id === 'find-next') findNext();
        if (e.target.id === 'replace-one') replaceOne();
        if (e.target.id === 'replace-all') replaceAll();
        if (e.target.id === 'close-find') closeFindModal();
        if (e.target.id === 'confirm-save') confirmSave();
        if (e.target.id === 'cancel-save') closeModal('save-modal');
        if (e.target.id === 'close-load') closeModal('load-modal');
    });
    
    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        const activeEl = document.activeElement;
        const isInInput = activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.classList.contains('cell-input');
        const isModalOpen = document.querySelector('.excel-modal.show');
        
        // Debug arrow keys

        
        if (isModalOpen) return;
        
        // Handle arrow keys BEFORE other Ctrl shortcuts
        if ((e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') && selectedCell && !isInInput) {

            e.preventDefault();
            
            if (e.key === 'ArrowUp') navigateCell('up', e.shiftKey, e.ctrlKey || e.metaKey);
            else if (e.key === 'ArrowDown') navigateCell('down', e.shiftKey, e.ctrlKey || e.metaKey);
            else if (e.key === 'ArrowLeft') navigateCell('left', e.shiftKey, e.ctrlKey || e.metaKey);
            else if (e.key === 'ArrowRight') navigateCell('right', e.shiftKey, e.ctrlKey || e.metaKey);
        } else if (e.ctrlKey || e.metaKey) {
            if (e.code === 'KeyC' || e.key === 'c' || e.key === 'C') {
                if (!isInInput && selectedCells.length > 0) {
                    e.preventDefault();
                    copy();
                }
            } else if (e.code === 'KeyV' || e.key === 'v' || e.key === 'V') {
                if (!isInInput && selectedCell) {
                    e.preventDefault();
                    paste();
                }
            } else if (e.code === 'KeyX' || e.key === 'x' || e.key === 'X') {
                if (!isInInput && selectedCells.length > 0) {
                    e.preventDefault();
                    cut();
                }
            } else if (e.code === 'KeyZ' || e.key === 'z' || e.key === 'Z') {
                if (!isInInput) {
                    e.preventDefault();
                    undo();
                }
            } else if (e.code === 'KeyY' || e.key === 'y' || e.key === 'Y') {
                if (!isInInput) {
                    e.preventDefault();
                    redo();
                }
            } else if (e.code === 'KeyF' || e.key === 'f' || e.key === 'F') {
                if (!isInInput) {
                    e.preventDefault();
                    showFindModal();
                }
            } else if (e.code === 'KeyS' || e.key === 's' || e.key === 'S') {
                e.preventDefault();
                saveSheet();
            }
        } else if (e.key === 'Delete' && selectedCells.length > 0 && !isInInput) {
            e.preventDefault();
            selectedCells.forEach(cell => {
                updateCell(cell, '');
            });
        } else if (e.key === 'Tab' && selectedCell && !document.activeElement.classList.contains('cell-input') && document.activeElement.id !== 'formula-input') {
            e.preventDefault();
            const row = parseInt(selectedCell.dataset.row);
            const col = parseInt(selectedCell.dataset.col);
            if (col < COLS - 1) {
                const nextCellId = getCellId(row, col + 1);
                const nextCell = document.querySelector(`td[data-cell-id="${nextCellId}"]`);
                if (nextCell) {
                    clearSelection();
                    selectCell(nextCell);
                }
            }
        } else if (e.key === 'F2' && selectedCell) {
            e.preventDefault();
            editCell(selectedCell);
        } else if (selectedCell && !isInInput && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            const formulaInput = document.getElementById('formula-input');
            formulaInput.value = e.key;
            formulaInput.focus();
        }
    });
}

// Clear selection
function clearSelection() {
    selectedCells.forEach(c => c.classList.remove('selected'));
    selectedCells = [];
    if (selectedCell) {
        selectedCell.classList.remove('selected');
    }
    removeFillHandle();
    removeSelectionOverlay();
    clearReferencedHighlights();
}

// Highlight referenced cells in formula
function highlightReferencedCells(formula) {
    clearReferencedHighlights();
    if (!formula || !formula.startsWith('=')) return;
    
    // Extract cell references (A1, B2, etc.) and ranges (A1:A10)
    const rangePattern = /([A-Z]+\d+):([A-Z]+\d+)/g;
    const cellPattern = /([A-Z]+\d+)/g;
    
    const colors = ['rgba(78, 205, 196, 0.3)', 'rgba(102, 126, 234, 0.3)', 'rgba(255, 107, 107, 0.3)', 'rgba(255, 159, 64, 0.3)'];
    let colorIndex = 0;
    
    // Highlight ranges
    let match;
    const processedCells = new Set();
    
    while ((match = rangePattern.exec(formula)) !== null) {
        const startCell = match[1];
        const endCell = match[2];
        const color = colors[colorIndex % colors.length];
        colorIndex++;
        
        const startPos = parseCellId(startCell);
        const endPos = parseCellId(endCell);
        
        if (startPos && endPos) {
            for (let row = startPos.row; row <= endPos.row; row++) {
                for (let col = startPos.col; col <= endPos.col; col++) {
                    const cellId = getCellId(row, col);
                    const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
                    if (cell) {
                        cell.classList.add('formula-referenced');
                        cell.style.backgroundColor = color;
                        cell.style.border = `2px solid ${color.replace('0.3', '0.8')}`;
                        processedCells.add(cellId);
                    }
                }
            }
        }
    }
    
    // Highlight individual cells not in ranges
    const allCells = formula.match(cellPattern) || [];
    allCells.forEach(cellId => {
        if (!processedCells.has(cellId)) {
            const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
            if (cell) {
                const color = colors[colorIndex % colors.length];
                colorIndex++;
                cell.classList.add('formula-referenced');
                cell.style.backgroundColor = color;
                cell.style.border = `2px solid ${color.replace('0.3', '0.8')}`;
            }
        }
    });
}

// Clear referenced cell highlights
function clearReferencedHighlights() {
    document.querySelectorAll('.formula-referenced').forEach(cell => {
        cell.classList.remove('formula-referenced');
        cell.style.backgroundColor = '';
        cell.style.border = '';
    });
}

// Add cell to formula by clicking
function addCellToFormula(cellId) {
    const formulaInput = document.getElementById('formula-input');
    let currentValue = formulaInput.value.trim();
    
    // Check if last character is an operator or opening bracket
    const lastChar = currentValue.slice(-1);
    const canAddCell = lastChar === '=' || lastChar === '(' || lastChar === ',' || lastChar === '+' || lastChar === '-' || lastChar === '*' || lastChar === '/' || lastChar === ':';
    
    if (canAddCell) {
        formulaInput.value = currentValue + cellId;
        highlightReferencedCells(formulaInput.value);
    }
}

// Update selection overlay
function updateSelectionOverlay() {

    removeSelectionOverlay();
    
    if (selectedCells.length === 0) return;
    
    const firstCell = selectedCells[0];
    const table = firstCell.closest('table');
    const tableRect = table.getBoundingClientRect();
    
    // Find min/max positions relative to table
    let minTop = Infinity, minLeft = Infinity, maxBottom = -Infinity, maxRight = -Infinity;
    
    selectedCells.forEach(cell => {
        // Skip hidden merged cells
        if (cell.style.display === 'none') return;
        
        const rect = cell.getBoundingClientRect();
        
        // Skip if rect has no size (hidden)
        if (rect.width === 0 || rect.height === 0) return;
        
        const top = rect.top - tableRect.top;
        const left = rect.left - tableRect.left;
        const bottom = rect.bottom - tableRect.top;
        const right = rect.right - tableRect.left;
        

        
        minTop = Math.min(minTop, top);
        minLeft = Math.min(minLeft, left);
        maxBottom = Math.max(maxBottom, bottom);
        maxRight = Math.max(maxRight, right);
    });
    
    // If no visible cells, return
    if (minTop === Infinity) return;
    
    const overlay = document.createElement('div');
    overlay.className = 'selection-overlay';
    overlay.id = 'selection-overlay';
    
    overlay.style.top = minTop + 'px';
    overlay.style.left = minLeft + 'px';
    overlay.style.width = (maxRight - minLeft) + 'px';
    overlay.style.height = (maxBottom - minTop) + 'px';
    

    
    // Add fill handle
    const fillHandle = document.createElement('div');
    fillHandle.className = 'fill-handle';
    fillHandle.id = 'fill-handle';
    overlay.appendChild(fillHandle);
    
    // Attach fill handle events
    attachFillHandleEvents(fillHandle);
    
    table.style.position = 'relative';
    table.appendChild(overlay);
}

// Remove selection overlay
function removeSelectionOverlay() {
    const overlay = document.getElementById('selection-overlay');
    if (overlay) overlay.remove();
    const preview = document.getElementById('fill-preview');
    if (preview) preview.remove();
}

// Fill handle functionality
let isFilling = false;
let fillStartCells = [];

function attachFillHandleEvents(handle) {
    handle.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        isFilling = true;
        fillStartCells = [...selectedCells];
        document.body.style.cursor = 'crosshair';
    });
}

document.addEventListener('mousemove', (e) => {
    if (!isFilling) return;
    
    const cell = e.target.closest('td[data-cell-id]');
    if (!cell || fillStartCells.length === 0) return;
    
    showFillPreview(fillStartCells, cell);
});

document.addEventListener('mouseup', (e) => {
    if (!isFilling) return;
    
    isFilling = false;
    document.body.style.cursor = '';
    
    const cell = e.target.closest('td[data-cell-id]');
    if (cell && fillStartCells.length > 0) {
        showFillMenu(fillStartCells, cell, e.pageX, e.pageY);
    }
});

function showFillPreview(startCells, endCell) {
    const preview = document.getElementById('fill-preview') || document.createElement('div');
    preview.className = 'fill-preview';
    preview.id = 'fill-preview';
    
    const firstCell = startCells[0];
    const table = firstCell.closest('table');
    const tableRect = table.getBoundingClientRect();
    
    const startRow = parseInt(firstCell.dataset.row);
    const startCol = parseInt(firstCell.dataset.col);
    const endRow = parseInt(endCell.dataset.row);
    const endCol = parseInt(endCell.dataset.col);
    
    if (endRow === startRow && endCol === startCol) return;
    
    // Calculate all cells in range
    const minRow = Math.min(startRow, endRow);
    const maxRow = Math.max(startRow, endRow);
    const minCol = Math.min(startCol, endCol);
    const maxCol = Math.max(startCol, endCol);
    
    let minTop = Infinity, minLeft = Infinity, maxBottom = -Infinity, maxRight = -Infinity;
    
    for (let row = minRow; row <= maxRow; row++) {
        for (let col = minCol; col <= maxCol; col++) {
            const cell = document.querySelector(`td[data-cell-id="${getCellId(row, col)}"]`);
            if (cell && cell.style.display !== 'none') {
                const rect = cell.getBoundingClientRect();
                const top = rect.top - tableRect.top;
                const left = rect.left - tableRect.left;
                const bottom = rect.bottom - tableRect.top;
                const right = rect.right - tableRect.left;
                
                minTop = Math.min(minTop, top);
                minLeft = Math.min(minLeft, left);
                maxBottom = Math.max(maxBottom, bottom);
                maxRight = Math.max(maxRight, right);
            }
        }
    }
    
    preview.style.top = minTop + 'px';
    preview.style.left = minLeft + 'px';
    preview.style.width = (maxRight - minLeft) + 'px';
    preview.style.height = (maxBottom - minTop) + 'px';
    
    table.style.position = 'relative';
    if (!preview.parentElement) {
        table.appendChild(preview);
    }
}

function showFillMenu(startCells, endCell, x, y) {
    // Check if same cell
    if (startCells.length === 1 && startCells[0] === endCell) return;
    
    const menu = document.createElement('div');
    menu.className = 'excel-context-menu';
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
    
    menu.innerHTML = `
        <button onclick="fillCells('copy')"><i class="fas fa-copy"></i> نسخ الخلايا</button>
        <button onclick="fillCells('series')"><i class="fas fa-sort-numeric-down"></i> تعبئة تسلسل</button>
        <button onclick="fillCells('format')"><i class="fas fa-palette"></i> تعبئة التنسيق فقط</button>
    `;
    
    document.body.appendChild(menu);
    
    window.fillData = { startCells, endCell };
    
    setTimeout(() => {
        document.addEventListener('click', () => menu.remove(), { once: true });
    }, 0);
}

window.fillCells = function(type) {
    if (!window.fillData) return;
    
    // Remove preview after selection
    const preview = document.getElementById('fill-preview');
    if (preview) preview.remove();
    
    const { startCells, endCell } = window.fillData;
    const startRow = parseInt(startCells[0].dataset.row);
    const startCol = parseInt(startCells[0].dataset.col);
    const lastStartRow = parseInt(startCells[startCells.length - 1].dataset.row);
    const lastStartCol = parseInt(startCells[startCells.length - 1].dataset.col);
    const endRow = parseInt(endCell.dataset.row);
    const endCol = parseInt(endCell.dataset.col);
    

    
    if (type === 'copy') {
        // Copy values
        const sourceValue = cells[getCellId(startRow, startCol)]?.value || '';
        
        // Fill only beyond the original selection
        if (endRow > lastStartRow) {
            for (let row = lastStartRow + 1; row <= endRow; row++) {
                for (let col = startCol; col <= endCol; col++) {
                    const targetCellId = getCellId(row, col);
                    const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
                    if (targetCell) updateCell(targetCell, sourceValue);
                }
            }
        }
        if (endCol > lastStartCol) {
            for (let col = lastStartCol + 1; col <= endCol; col++) {
                for (let row = startRow; row <= endRow; row++) {
                    const targetCellId = getCellId(row, col);
                    const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
                    if (targetCell) updateCell(targetCell, sourceValue);
                }
            }
        }
    } else if (type === 'series') {
        // Fill series with smart pattern detection
        const sourceValue = cells[getCellId(startRow, startCol)]?.value || '';
        
        // Check if value ends with a number (smart pattern)
        const match = sourceValue.match(/^(.*?)(\d+)$/);
        

        
        if (match) {
            // Smart pattern: text + number
            const prefix = match[1];
            const startNum = parseInt(match[2]);

            
            // Fill down
            if (endRow > startRow) {
                let counter = 1;
                for (let row = startRow + 1; row <= endRow; row++) {
                    const targetCellId = getCellId(row, startCol);
                    const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
                    if (targetCell) {
                        const newValue = prefix + (startNum + counter);
                        console.log('Filling', targetCellId, 'with', newValue);
                        updateCell(targetCell, newValue);
                        counter++;
                    }
                }
            }
            
            // Fill right
            if (endCol > startCol) {
                let counter = 1;
                for (let col = startCol + 1; col <= endCol; col++) {
                    const targetCellId = getCellId(startRow, col);
                    const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
                    if (targetCell) {
                        const newValue = prefix + (startNum + counter);
                        console.log('Filling', targetCellId, 'with', newValue);
                        updateCell(targetCell, newValue);
                        counter++;
                    }
                }
            }
        } else {
            // No pattern - just copy (or pure number)
            const pureNumber = parseFloat(sourceValue);
            if (!isNaN(pureNumber) && sourceValue === pureNumber.toString()) {
                // Pure number - increment

                
                if (endRow > startRow) {
                    let counter = 1;
                    for (let row = startRow + 1; row <= endRow; row++) {
                        const targetCellId = getCellId(row, startCol);
                        const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
                        if (targetCell) updateCell(targetCell, (pureNumber + counter).toString());
                        counter++;
                    }
                }
                
                if (endCol > startCol) {
                    let counter = 1;
                    for (let col = startCol + 1; col <= endCol; col++) {
                        const targetCellId = getCellId(startRow, col);
                        const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
                        if (targetCell) updateCell(targetCell, (pureNumber + counter).toString());
                        counter++;
                    }
                }
            } else {
                // No pattern - just copy

            
                if (endRow > startRow) {
                    for (let row = startRow + 1; row <= endRow; row++) {
                        const targetCellId = getCellId(row, startCol);
                        const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
                        if (targetCell) updateCell(targetCell, sourceValue);
                    }
                }
                
                if (endCol > startCol) {
                    for (let col = startCol + 1; col <= endCol; col++) {
                        const targetCellId = getCellId(startRow, col);
                        const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
                        if (targetCell) updateCell(targetCell, sourceValue);
                    }
                }
            }
        }
    } else if (type === 'format') {
        // Copy format only
        const sourceFormat = cells[getCellId(startRow, startCol)]?.format || {};
        
        // Fill only beyond the original selection
        if (endRow > lastStartRow) {
            for (let row = lastStartRow + 1; row <= endRow; row++) {
                for (let col = startCol; col <= endCol; col++) {
                    const targetCellId = getCellId(row, col);
                    if (!cells[targetCellId]) {
                        cells[targetCellId] = { value: '', displayValue: '', format: {}, mergeInfo: {} };
                    }
                    cells[targetCellId].format = { ...sourceFormat };
                    
                    const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
                    if (targetCell) {
                        const content = targetCell.querySelector('.cell-content');
                        Object.keys(sourceFormat).forEach(prop => {
                            if (prop === 'verticalAlign') {
                                const alignMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
                                content.style.alignItems = alignMap[sourceFormat[prop]] || 'center';
                            } else if (prop === 'textAlign') {
                                const justifyMap = { right: 'flex-start', center: 'center', left: 'flex-end' };
                                content.style.justifyContent = justifyMap[sourceFormat[prop]] || 'flex-start';
                            } else {
                                content.style[prop] = sourceFormat[prop];
                            }
                        });
                    }
                }
            }
        }
        
        if (endCol > lastStartCol) {
            for (let col = lastStartCol + 1; col <= endCol; col++) {
                for (let row = startRow; row <= endRow; row++) {
                
                    const targetCellId = getCellId(row, col);
                    if (!cells[targetCellId]) {
                        cells[targetCellId] = { value: '', displayValue: '', format: {}, mergeInfo: {} };
                    }
                    cells[targetCellId].format = { ...sourceFormat };
                    
                    const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
                    if (targetCell) {
                        const content = targetCell.querySelector('.cell-content');
                        Object.keys(sourceFormat).forEach(prop => {
                            if (prop === 'verticalAlign') {
                                const alignMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
                                content.style.alignItems = alignMap[sourceFormat[prop]] || 'center';
                            } else if (prop === 'textAlign') {
                                const justifyMap = { right: 'flex-start', center: 'center', left: 'flex-end' };
                                content.style.justifyContent = justifyMap[sourceFormat[prop]] || 'flex-start';
                            } else {
                                content.style[prop] = sourceFormat[prop];
                            }
                        });
                    }
                }
            }
        }
    }
    
    window.fillData = null;
}

// Toggle cell selection
function toggleCellSelection(cell) {
    if (selectedCells.includes(cell)) {
        cell.classList.remove('selected');
        selectedCells = selectedCells.filter(c => c !== cell);
    } else {
        cell.classList.add('selected');
        selectedCells.push(cell);
    }
}

// Select column
function selectColumn(col) {
    clearSelection();
    for (let row = 0; row < ROWS; row++) {
        const cellId = getCellId(row, col);
        const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
        if (cell) {
            cell.classList.add('selected');
            selectedCells.push(cell);
        }
    }
    if (selectedCells.length > 0) {
        selectedCell = selectedCells[0];
        document.getElementById('cell-ref').textContent = getColumnName(col);
        document.getElementById('formula-input').value = '';
        updateSelectionOverlay();
    }
}

// Select row
function selectRow(row) {
    clearSelection();
    for (let col = 0; col < COLS; col++) {
        const cellId = getCellId(row, col);
        const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
        if (cell) {
            cell.classList.add('selected');
            selectedCells.push(cell);
        }
    }
    if (selectedCells.length > 0) {
        selectedCell = selectedCells[0];
        document.getElementById('cell-ref').textContent = (row + 1).toString();
        document.getElementById('formula-input').value = '';
        updateSelectionOverlay();
    }
}

// Save current cell helper
function saveCurrentCell() {
    if (selectedCell && selectedCell.dataset.cellId) {
        const formulaInput = document.getElementById('formula-input');
        if (!formulaInput) return;
        
        const cellId = selectedCell.dataset.cellId;
        const oldValue = cells[cellId]?.value || '';
        const newValue = formulaInput.value;
        
        // لا تحفظ إذا كان formula-input فارغاً والخلية لها قيمة (تجنب الحذف الخاطئ)
        if (newValue === '' && oldValue !== '') {
            return;
        }
        
        // فقط احفظ إذا كان هناك تغيير حقيقي
        if (newValue !== oldValue) {
            updateCell(selectedCell, newValue);
        }
    }
}

// Select range
function selectRange(startCell, endCell) {
    clearSelection();
    
    const startRow = parseInt(startCell.dataset.row);
    const startCol = parseInt(startCell.dataset.col);
    const endRow = parseInt(endCell.dataset.row);
    const endCol = parseInt(endCell.dataset.col);
    
    const minRow = Math.min(startRow, endRow);
    const maxRow = Math.max(startRow, endRow);
    const minCol = Math.min(startCol, endCol);
    const maxCol = Math.max(startCol, endCol);
    
    for (let row = minRow; row <= maxRow; row++) {
        for (let col = minCol; col <= maxCol; col++) {
            const cellId = getCellId(row, col);
            const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
            if (cell) {
                cell.classList.add('selected');
                selectedCells.push(cell);
            }
        }
    }
    
    selectedCell = startCell;
    updateMergeButton();
    addFillHandle();
}

// Navigate cell (Excel-like behavior)
function navigateCell(direction, shift, ctrl) {
    if (!selectedCell) {
        console.log('❌ No cell selected');
        return;
    }
    
    const row = parseInt(selectedCell.dataset.row);
    const col = parseInt(selectedCell.dataset.col);
    let targetRow = row;
    let targetCol = col;
    
    console.log(`🎯 Navigate: direction=${direction}, shift=${shift}, ctrl=${ctrl}, from=${getCellId(row, col)}`);
    
    // Initialize selectionStart if shift is pressed
    if (shift && !selectionStart) {
        selectionStart = selectedCell;
        console.log('📍 Selection start:', getCellId(row, col));
    }
    
    // Simple arrow: move one cell
    if (!ctrl && !shift) {
        if (direction === 'up') targetRow = Math.max(0, row - 1);
        else if (direction === 'down') targetRow = Math.min(ROWS - 1, row + 1);
        else if (direction === 'left') targetCol = Math.min(COLS - 1, col + 1); // RTL
        else if (direction === 'right') targetCol = Math.max(0, col - 1); // RTL
    }
    // Ctrl + Arrow: smart jump
    else if (ctrl && !shift) {
        const currentCellId = getCellId(row, col);
        const hasData = cells[currentCellId]?.value;
        
        if (direction === 'up') {
            if (hasData) {
                // Jump to last cell with data before empty
                for (let r = row - 1; r >= 0; r--) {
                    if (!cells[getCellId(r, col)]?.value) {
                        targetRow = r + 1;
                        break;
                    }
                    if (r === 0) targetRow = 0;
                }
            } else {
                // Jump to first cell with data
                let found = false;
                for (let r = row - 1; r >= 0; r--) {
                    if (cells[getCellId(r, col)]?.value) {
                        targetRow = r;
                        found = true;
                        break;
                    }
                }
                if (!found) targetRow = 0;
            }
        } else if (direction === 'down') {
            if (hasData) {
                for (let r = row + 1; r < ROWS; r++) {
                    if (!cells[getCellId(r, col)]?.value) {
                        targetRow = r - 1;
                        break;
                    }
                    if (r === ROWS - 1) targetRow = ROWS - 1;
                }
            } else {
                let found = false;
                for (let r = row + 1; r < ROWS; r++) {
                    if (cells[getCellId(r, col)]?.value) {
                        targetRow = r;
                        found = true;
                        break;
                    }
                }
                if (!found) targetRow = ROWS - 1;
            }
        } else if (direction === 'left') { // RTL: left = forward
            if (hasData) {
                for (let c = col + 1; c < COLS; c++) {
                    if (!cells[getCellId(row, c)]?.value) {
                        targetCol = c - 1;
                        break;
                    }
                    if (c === COLS - 1) targetCol = COLS - 1;
                }
            } else {
                let found = false;
                for (let c = col + 1; c < COLS; c++) {
                    if (cells[getCellId(row, c)]?.value) {
                        targetCol = c;
                        found = true;
                        break;
                    }
                }
                if (!found) targetCol = COLS - 1;
            }
        } else if (direction === 'right') { // RTL: right = backward
            if (hasData) {
                for (let c = col - 1; c >= 0; c--) {
                    if (!cells[getCellId(row, c)]?.value) {
                        targetCol = c + 1;
                        break;
                    }
                    if (c === 0) targetCol = 0;
                }
            } else {
                let found = false;
                for (let c = col - 1; c >= 0; c--) {
                    if (cells[getCellId(row, c)]?.value) {
                        targetCol = c;
                        found = true;
                        break;
                    }
                }
                if (!found) targetCol = 0;
            }
        }
    }
    // Shift + Arrow: select range
    else if (shift && !ctrl) {
        if (direction === 'up') targetRow = Math.max(0, row - 1);
        else if (direction === 'down') targetRow = Math.min(ROWS - 1, row + 1);
        else if (direction === 'left') targetCol = Math.min(COLS - 1, col + 1);
        else if (direction === 'right') targetCol = Math.max(0, col - 1);
    }
    // Ctrl + Shift + Arrow: smart jump with selection
    else if (ctrl && shift) {
        const currentCellId = getCellId(row, col);
        const hasData = cells[currentCellId]?.value;
        
        if (direction === 'up') {
            if (hasData) {
                for (let r = row - 1; r >= 0; r--) {
                    if (!cells[getCellId(r, col)]?.value) {
                        targetRow = r + 1;
                        break;
                    }
                    if (r === 0) targetRow = 0;
                }
            } else {
                let found = false;
                for (let r = row - 1; r >= 0; r--) {
                    if (cells[getCellId(r, col)]?.value) {
                        targetRow = r;
                        found = true;
                        break;
                    }
                }
                if (!found) targetRow = 0;
            }
        } else if (direction === 'down') {
            if (hasData) {
                for (let r = row + 1; r < ROWS; r++) {
                    if (!cells[getCellId(r, col)]?.value) {
                        targetRow = r - 1;
                        break;
                    }
                    if (r === ROWS - 1) targetRow = ROWS - 1;
                }
            } else {
                let found = false;
                for (let r = row + 1; r < ROWS; r++) {
                    if (cells[getCellId(r, col)]?.value) {
                        targetRow = r;
                        found = true;
                        break;
                    }
                }
                if (!found) targetRow = ROWS - 1;
            }
        } else if (direction === 'left') {
            if (hasData) {
                for (let c = col + 1; c < COLS; c++) {
                    if (!cells[getCellId(row, c)]?.value) {
                        targetCol = c - 1;
                        break;
                    }
                    if (c === COLS - 1) targetCol = COLS - 1;
                }
            } else {
                let found = false;
                for (let c = col + 1; c < COLS; c++) {
                    if (cells[getCellId(row, c)]?.value) {
                        targetCol = c;
                        found = true;
                        break;
                    }
                }
                if (!found) targetCol = COLS - 1;
            }
        } else if (direction === 'right') {
            if (hasData) {
                for (let c = col - 1; c >= 0; c--) {
                    if (!cells[getCellId(row, c)]?.value) {
                        targetCol = c + 1;
                        break;
                    }
                    if (c === 0) targetCol = 0;
                }
            } else {
                let found = false;
                for (let c = col - 1; c >= 0; c--) {
                    if (cells[getCellId(row, c)]?.value) {
                        targetCol = c;
                        found = true;
                        break;
                    }
                }
                if (!found) targetCol = 0;
            }
        }
    }
    
    // Move to target cell
    const targetCellId = getCellId(targetRow, targetCol);
    const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
    
    console.log(`➡️ Target: ${targetCellId} (row=${targetRow}, col=${targetCol})`);
    
    if (targetCell) {
        if (shift) {
            // Select range from start to target
            console.log(`📦 Selecting range from ${selectionStart.dataset.cellId} to ${targetCellId}`);
            selectRange(selectionStart, targetCell);
            selectedCell = targetCell;
            // Update cell ref and formula bar
            document.getElementById('cell-ref').textContent = targetCellId;
            const cellData = cells[targetCellId] || {};
            document.getElementById('formula-input').value = cellData.value || '';
        } else {
            // Clear selection and select new cell
            console.log(`✅ Moving to ${targetCellId}`);
            selectionStart = null;
            clearSelection();
            selectCell(targetCell);
        }
        targetCell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else {
        console.log('❌ Target cell not found');
    }
}

// Select cell
function selectCell(cell) {
    // حفظ الخلية السابقة
    saveCurrentCell();
    
    // Remove active-cell from all cells
    document.querySelectorAll('.active-cell').forEach(c => c.classList.remove('active-cell'));
    
    selectedCell = cell;
    selectionStart = cell;
    cell.classList.add('selected', 'active-cell');
    selectedCells = [cell];
    
    const cellId = cell.dataset.cellId;
    document.getElementById('cell-ref').textContent = cellId;
    
    const cellData = cells[cellId] || {};
    const formulaInput = document.getElementById('formula-input');
    formulaInput.value = cellData.value || '';
    
    // Highlight referenced cells if formula
    if (cellData.value && cellData.value.startsWith('=')) {
        highlightReferencedCells(cellData.value);
    }
    
    // Focus on mobile to show keyboard
    if ('ontouchstart' in window) {
        formulaInput.focus();
    }
    
    // Update alignment buttons state
    updateAlignmentButtons(cellData.format);
    
    // Update merge button
    updateMergeButton();
    
    // Emit cursor position
    if (socket) {
        socket.emit('excel:cursor', {
            cellId,
            userId: socket.id,
            userName: currentUser.name,
            color: currentUser.color
        });
    }
    
    updateCellInfo(cellData);
    addFillHandle();
}

// Add fill handle
function addFillHandle() {
    removeFillHandle();
    if (!selectedCell) return;
    
    const handle = document.createElement('div');
    handle.className = 'fill-handle';
    handle.id = 'fill-handle';
    
    selectedCell.style.position = 'relative';
    selectedCell.appendChild(handle);
    
    attachFillHandleEvents(handle);
}

// Remove fill handle
function removeFillHandle() {
    const handle = document.getElementById('fill-handle');
    if (handle) handle.remove();
}

// Edit cell
function editCell(cell) {
    if (!cell) return;
    
    const content = cell.querySelector('.cell-content');
    if (!content) return;
    
    // Check if already editing
    if (content.querySelector('.cell-input')) return;
    
    const cellId = cell.dataset.cellId;
    const cellData = cells[cellId] || {};
    
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'cell-input';
    input.value = cellData.value || '';
    input.style.textAlign = content.style.textAlign || 'right';
    
    const oldContent = content.innerHTML;
    content.innerHTML = '';
    content.appendChild(input);
    
    setTimeout(() => {
        input.focus();
        input.select();
    }, 0);
    
    const finishEdit = () => {
        if (document.contains(input)) {
            const value = input.value;
            updateCell(cell, value);
        }
    };
    
    input.addEventListener('blur', finishEdit);
    
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            const value = input.value;
            updateCell(cell, value);
            
            const row = parseInt(cell.dataset.row);
            const col = parseInt(cell.dataset.col);
            if (row < ROWS - 1) {
                const nextCellId = getCellId(row + 1, col);
                const nextCell = document.querySelector(`td[data-cell-id="${nextCellId}"]`);
                if (nextCell) {
                    clearSelection();
                    selectCell(nextCell);
                    setTimeout(() => editCell(nextCell), 0);
                }
            }
        } else if (e.key === 'Tab') {
            e.preventDefault();
            const value = input.value;
            updateCell(cell, value);
            
            const row = parseInt(cell.dataset.row);
            const col = parseInt(cell.dataset.col);
            if (col < COLS - 1) {
                const nextCellId = getCellId(row, col + 1);
                const nextCell = document.querySelector(`td[data-cell-id="${nextCellId}"]`);
                if (nextCell) {
                    clearSelection();
                    selectCell(nextCell);
                    setTimeout(() => editCell(nextCell), 0);
                }
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            content.innerHTML = oldContent;
        }
        e.stopPropagation();
    });
}

// Update cell
function updateCell(cell, value) {
    const cellId = cell.dataset.cellId;
    const oldValue = cells[cellId]?.value || '';
    

    
    // Add to undo stack
    undoStack.push({ cellId, oldValue, newValue: value });
    redoStack = [];
    
    // Calculate value
    const displayValue = calculateValue(value);
    
    // If empty, delete from cells
    if (!value || value.trim() === '') {
        delete cells[cellId];
    } else {
        // Update local data
        cells[cellId] = {
            value,
            displayValue,
            format: cells[cellId]?.format || {},
            mergeInfo: cells[cellId]?.mergeInfo || {}
        };
    }
    
    // Update UI
    const content = cell.querySelector('.cell-content');
    content.textContent = displayValue;
    if (value.startsWith('=')) {
        content.classList.add('formula');
    } else {
        content.classList.remove('formula');
    }
    
    // Apply existing format
    if (cells[cellId]?.format) {
        Object.assign(content.style, cells[cellId].format);
    }
    
    // Update formula bar only if this is the selected cell
    if (selectedCell && selectedCell.dataset.cellId === cellId) {
        document.getElementById('formula-input').value = value;
    }
    
    // Emit to server
    if (socket) {

        socket.emit('excel:update-cell', {
            cellId,
            value,
            displayValue,
            sheetId: currentSheetId,
            userId: socket.id
        });
    }
    
    showLastModified();
    
    // Recalculate dependent cells
    recalculateDependentCells(cellId);
}

// Calculate value (formulas)
function calculateValue(value) {
    if (!value || !value.startsWith('=')) {
        return value;
    }
    
    // Don't calculate incomplete formulas with functions
    if (value.match(/[A-Z]+\(/)) {
        if (!value.includes(')') || value.endsWith('(')) {
            return value;
        }
    }
    
    try {
        const formula = value.substring(1).toUpperCase();
        
        // SUM function
        if (formula.startsWith('SUM(')) {
            const range = formula.match(/SUM\(([A-Z]+\d+):([A-Z]+\d+)\)/);
            if (range) {
                return calculateSum(range[1], range[2]);
            }
        }
        
        // AVERAGE function
        if (formula.startsWith('AVERAGE(') || formula.startsWith('AVG(')) {
            const range = formula.match(/(?:AVERAGE|AVG)\(([A-Z]+\d+):([A-Z]+\d+)\)/);
            if (range) {
                return calculateAverage(range[1], range[2]);
            }
        }
        
        // COUNT function
        if (formula.startsWith('COUNT(')) {
            const range = formula.match(/COUNT\(([A-Z]+\d+):([A-Z]+\d+)\)/);
            if (range) {
                return calculateCount(range[1], range[2]);
            }
        }
        
        // MAX function
        if (formula.startsWith('MAX(')) {
            const range = formula.match(/MAX\(([A-Z]+\d+):([A-Z]+\d+)\)/);
            if (range) {
                return calculateMax(range[1], range[2]);
            }
        }
        
        // MIN function
        if (formula.startsWith('MIN(')) {
            const range = formula.match(/MIN\(([A-Z]+\d+):([A-Z]+\d+)\)/);
            if (range) {
                return calculateMin(range[1], range[2]);
            }
        }
        
        // TODAY function
        if (formula === 'TODAY()') {
            const today = new Date();
            return today.toLocaleDateString('ar-EG');
        }
        
        // NOW function
        if (formula === 'NOW()') {
            const now = new Date();
            return now.toLocaleString('ar-EG');
        }
        
        // Simple arithmetic with cell references
        let expression = formula;
        const cellRefs = formula.match(/[A-Z]+\d+/g);
        if (cellRefs) {
            cellRefs.forEach(ref => {
                const cellValue = cells[ref]?.displayValue || cells[ref]?.value || '0';
                expression = expression.replace(new RegExp(ref, 'g'), cellValue);
            });
        }
        
        // Evaluate expression
        const result = Function('"use strict"; return (' + expression + ')')();
        return isNaN(result) ? '#ERROR' : result;
        
    } catch (e) {
        return '#ERROR';
    }
}

// Calculate SUM
function calculateSum(start, end) {
    const values = getRangeValues(start, end);
    return values.reduce((sum, val) => sum + (parseFloat(val) || 0), 0);
}

// Calculate AVERAGE
function calculateAverage(start, end) {
    const values = getRangeValues(start, end);
    const sum = values.reduce((sum, val) => sum + (parseFloat(val) || 0), 0);
    return values.length > 0 ? sum / values.length : 0;
}

// Calculate COUNT
function calculateCount(start, end) {
    const values = getRangeValues(start, end);
    return values.filter(val => val !== '').length;
}

// Calculate MAX
function calculateMax(start, end) {
    const values = getRangeValues(start, end).map(v => parseFloat(v) || 0);
    return values.length > 0 ? Math.max(...values) : 0;
}

// Calculate MIN
function calculateMin(start, end) {
    const values = getRangeValues(start, end).map(v => parseFloat(v) || 0);
    return values.length > 0 ? Math.min(...values) : 0;
}

// Get range values
function getRangeValues(start, end) {
    const startPos = parseCellId(start);
    const endPos = parseCellId(end);
    
    if (!startPos || !endPos) return [];
    
    const values = [];
    for (let row = startPos.row; row <= endPos.row; row++) {
        for (let col = startPos.col; col <= endPos.col; col++) {
            const cellId = getCellId(row, col);
            const value = cells[cellId]?.displayValue || cells[cellId]?.value || '';
            values.push(value);
        }
    }
    return values;
}

// Recalculate dependent cells
function recalculateDependentCells(changedCellId) {
    Object.keys(cells).forEach(cellId => {
        const cellData = cells[cellId];
        if (cellData.value && cellData.value.startsWith('=') && cellData.value.includes(changedCellId)) {
            const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
            if (cell) {
                const newDisplayValue = calculateValue(cellData.value);
                cells[cellId].displayValue = newDisplayValue;
                const content = cell.querySelector('.cell-content');
                content.textContent = newDisplayValue;
            }
        }
    });
}

// Apply format
function applyFormat(property, value) {
    if (!selectedCell) return;
    
    const cellId = selectedCell.dataset.cellId;
    if (!cells[cellId]) {
        cells[cellId] = { value: '', displayValue: '', format: {}, mergeInfo: {} };
    }
    
    cells[cellId].format = cells[cellId].format || {};
    cells[cellId].format[property] = value;
    
    const content = selectedCell.querySelector('.cell-content');
    if (property === 'verticalAlign') {
        const alignMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
        content.style.alignItems = alignMap[value] || 'center';
    } else if (property === 'textAlign') {
        const justifyMap = { right: 'flex-start', center: 'center', left: 'flex-end' };
        content.style.justifyContent = justifyMap[value] || 'flex-start';
    } else {
        content.style[property] = value;
    }
    
    // Emit to server with merge info
    if (socket) {
        socket.emit('excel:format', {
            cellId,
            format: cells[cellId].format,
            mergeInfo: cells[cellId].mergeInfo || {},
            sheetId: currentSheetId,
            userId: socket.id
        });
    }
}

// Toggle format
function toggleFormat(property, value) {
    if (!selectedCell) return;
    
    const content = selectedCell.querySelector('.cell-content');
    const currentValue = content.style[property];
    const newValue = currentValue === value ? 'normal' : value;
    
    applyFormat(property, newValue);
}

// Copy
function copy() {
    if (!selectedCells || selectedCells.length === 0) return;
    
    // Clear previous borders and classes
    document.querySelectorAll('td[data-cell-id]').forEach(cell => {
        if (cell.style.border && cell.style.border.includes('dashed')) cell.style.border = '';
        cell.classList.remove('copied', 'cut');
    });
    
    clipboard = {
        cells: selectedCells.map(cell => ({
            cellId: cell.dataset.cellId,
            data: JSON.parse(JSON.stringify(cells[cell.dataset.cellId] || {})),
            colSpan: cell.colSpan || 1,
            rowSpan: cell.rowSpan || 1
        })),
        isMultiple: selectedCells.length > 1,
        isCut: false
    };
    
    // Copy to system clipboard
    const textData = selectedCells.map(cell => {
        const cellId = cell.dataset.cellId;
        return cells[cellId]?.displayValue || cells[cellId]?.value || '';
    }).join('\t');
    
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(textData).catch(() => {});
    }
    
    // Show copy animation and dashed border
    clipboard.cells.forEach(item => {
        const cell = document.querySelector(`td[data-cell-id="${item.cellId}"]`);
        if (cell) {
            cell.classList.add('copied');
            cell.style.border = '3px dashed #4ecdc4';
            cell.style.boxShadow = '0 0 15px rgba(78, 205, 196, 0.4)';
        }
    });
}

// Paste
function paste() {
    if (!selectedCell) return;
    
    if (clipboard && clipboard.cells && clipboard.cells.length > 0) {
        const startRow = parseInt(selectedCell.dataset.row);
        const startCol = parseInt(selectedCell.dataset.col);
        const firstSource = parseCellId(clipboard.cells[0].cellId);
        
        clipboard.cells.forEach((item) => {
            const sourcePos = parseCellId(item.cellId);
            const offsetRow = sourcePos.row - firstSource.row;
            const offsetCol = sourcePos.col - firstSource.col;
            const targetRow = startRow + offsetRow;
            const targetCol = startCol + offsetCol;
            
            if (targetRow >= ROWS || targetCol >= COLS) return;
            
            const targetCellId = getCellId(targetRow, targetCol);
            const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
            if (!targetCell) return;
            
            cells[targetCellId] = JSON.parse(JSON.stringify(item.data));
            const content = targetCell.querySelector('.cell-content');
            content.textContent = cells[targetCellId].displayValue || cells[targetCellId].value || '';
            
            if (cells[targetCellId].format) {
                Object.keys(cells[targetCellId].format).forEach(prop => {
                    if (prop === 'verticalAlign') {
                        const alignMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
                        content.style.alignItems = alignMap[cells[targetCellId].format[prop]] || 'center';
                    } else if (prop === 'textAlign') {
                        const justifyMap = { right: 'flex-start', center: 'center', left: 'flex-end' };
                        content.style.justifyContent = justifyMap[cells[targetCellId].format[prop]] || 'flex-start';
                    } else {
                        content.style[prop] = cells[targetCellId].format[prop];
                    }
                });
            }
            
            if (socket) {
                socket.emit('excel:update-cell', {
                    cellId: targetCellId,
                    value: cells[targetCellId].value,
                    displayValue: cells[targetCellId].displayValue,
                    sheetId: currentSheetId,
                    userId: socket.id
                });
                
                socket.emit('excel:format', {
                    cellId: targetCellId,
                    format: cells[targetCellId].format,
                    sheetId: currentSheetId,
                    userId: socket.id
                });
            }
        });
        
        // Add paste animation
        clipboard.cells.forEach((item) => {
            const sourcePos = parseCellId(item.cellId);
            const offsetRow = sourcePos.row - firstSource.row;
            const offsetCol = sourcePos.col - firstSource.col;
            const targetRow = startRow + offsetRow;
            const targetCol = startCol + offsetCol;
            const targetCellId = getCellId(targetRow, targetCol);
            const targetCell = document.querySelector(`td[data-cell-id="${targetCellId}"]`);
            if (targetCell) {
                targetCell.classList.add('pasting');
                setTimeout(() => targetCell.classList.remove('pasting'), 500);
            }
        });
        
        // Remove borders and clear clipboard if cut
        if (clipboard.isCut) {
            clipboard.cells.forEach((item) => {
                const sourceCell = document.querySelector(`td[data-cell-id="${item.cellId}"]`);
                if (sourceCell) {
                    sourceCell.style.border = '';
                    sourceCell.style.boxShadow = '';
                    sourceCell.classList.remove('cut');
                    updateCell(sourceCell, '');
                }
            });
            clipboard = null;
        } else {
            // Remove dashed borders after paste
            clipboard.cells.forEach((item) => {
                const sourceCell = document.querySelector(`td[data-cell-id="${item.cellId}"]`);
                if (sourceCell) {
                    sourceCell.style.border = '';
                    sourceCell.style.boxShadow = '';
                    sourceCell.classList.remove('copied');
                }
            });
        }
        return;
    }
    
    if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(text => {
            if (text && selectedCell) {
                updateCell(selectedCell, text);
            }
        }).catch(() => {});
    }
}

// Cut
function cut() {
    if (selectedCells.length === 0) return;
    
    copy();
    if (clipboard) {
        clipboard.isCut = true;
        // Add cut styling
        clipboard.cells.forEach(item => {
            const cell = document.querySelector(`td[data-cell-id="${item.cellId}"]`);
            if (cell) {
                cell.classList.remove('copied');
                cell.classList.add('cut');
                cell.style.border = '3px dashed #ff9800';
                cell.style.boxShadow = '0 0 15px rgba(255, 152, 0, 0.4)';
            }
        });
    }
}

// Undo
function undo() {
    if (undoStack.length === 0) return;
    
    const action = undoStack.pop();
    redoStack.push(action);
    
    const cell = document.querySelector(`td[data-cell-id="${action.cellId}"]`);
    if (cell) {
        updateCell(cell, action.oldValue);
    }
}

// Redo
function redo() {
    if (redoStack.length === 0) return;
    
    const action = redoStack.pop();
    undoStack.push(action);
    
    const cell = document.querySelector(`td[data-cell-id="${action.cellId}"]`);
    if (cell) {
        updateCell(cell, action.newValue);
    }
}

// Find/Replace
let findResults = [];
let currentFindIndex = -1;

function showFindModal() {
    document.getElementById('find-modal').classList.add('show');
    document.getElementById('find-text').focus();
}

function closeFindModal() {
    document.getElementById('find-modal').classList.remove('show');
    clearHighlights();
}

window.findNext = function() {
    const searchText = document.getElementById('find-text').value.toLowerCase();
    if (!searchText) return;
    
    clearHighlights();
    findResults = [];
    
    Object.keys(cells).forEach(cellId => {
        const cellData = cells[cellId];
        const value = (cellData.displayValue || cellData.value || '').toLowerCase();
        if (value.includes(searchText)) {
            findResults.push(cellId);
        }
    });
    
    if (findResults.length > 0) {
        currentFindIndex = (currentFindIndex + 1) % findResults.length;
        highlightCell(findResults[currentFindIndex]);
    }
}

window.replaceOne = function() {
    if (currentFindIndex === -1 || findResults.length === 0) return;
    
    const cellId = findResults[currentFindIndex];
    const replaceText = document.getElementById('replace-text').value;
    const searchText = document.getElementById('find-text').value;
    
    const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
    if (cell) {
        const oldValue = cells[cellId]?.value || '';
        const newValue = oldValue.replace(new RegExp(searchText, 'gi'), replaceText);
        updateCell(cell, newValue);
    }
    
    findNext();
}

window.replaceAll = function() {
    const searchText = document.getElementById('find-text').value;
    const replaceText = document.getElementById('replace-text').value;
    
    if (!searchText) return;
    
    Object.keys(cells).forEach(cellId => {
        const cellData = cells[cellId];
        if ((cellData.value || '').toLowerCase().includes(searchText.toLowerCase())) {
            const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
            if (cell) {
                const newValue = cellData.value.replace(new RegExp(searchText, 'gi'), replaceText);
                updateCell(cell, newValue);
            }
        }
    });
    
    closeFindModal();
}

function highlightCell(cellId) {
    const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
    if (cell) {
        cell.classList.add('highlight-cell');
        cell.scrollIntoView({ behavior: 'smooth', block: 'center' });
        selectCell(cell);
    }
}

function clearHighlights() {
    document.querySelectorAll('.highlight-cell').forEach(cell => {
        cell.classList.remove('highlight-cell');
    });
}

// Add row
function addRow() {
    addMultipleRows(1);
}

// Add multiple rows
function addMultipleRows(count) {
    if (!count || count < 1) return;
    
    const oldRows = ROWS;
    ROWS += count;
    
    console.log(`➕ إضافة ${count} صف - من ${oldRows} إلى ${ROWS}`);
    
    // Update current sheet dimensions
    const currentSheet = sheets.get(currentSheetId);
    if (currentSheet) {
        currentSheet.rowCount = ROWS;
    }
    
    // Add rows to table
    for (let i = oldRows; i < ROWS; i++) {
        addRowToTable(i);
    }
    
    // Update row numbers
    updateTableRows();
    
    // Save to server
    if (socket) {
        socket.emit('excel:rebuild-cells', {
            sheetId: currentSheetId,
            cells: cells,
            rowCount: ROWS,
            colCount: COLS
        });
    }
    
    // Show notification
    showSaveStatus(`✓ تمت إضافة ${count} صف`, '#4caf50');
    setTimeout(() => showLastModified(), 2000);
}

// Add column
function addColumn() {
    addMultipleColumns(1);
}

// Add multiple columns
function addMultipleColumns(count) {
    if (typeof count !== 'number') count = 1;
    const oldCols = COLS;
    COLS += count;
    
    console.log(`➕ إضافة ${count} عمود - من ${oldCols} إلى ${COLS}`);
    
    // Update current sheet dimensions
    const currentSheet = sheets.get(currentSheetId);
    if (currentSheet) {
        currentSheet.colCount = COLS;
    }
    
    // Add columns to table
    for (let i = oldCols; i < COLS; i++) {
        addColumnToTable(i);
    }
    
    // Update column headers
    updateTableColumns();
    
    // Save to server
    if (socket) {
        socket.emit('excel:rebuild-cells', {
            sheetId: currentSheetId,
            cells: cells,
            rowCount: ROWS,
            colCount: COLS
        });
    }
    
    // Show notification
    showSaveStatus(`✓ تمت إضافة ${count} عمود`, '#4caf50');
    setTimeout(() => showLastModified(), 2000);
}

// Toggle merge/unmerge
function toggleMergeCells() {
    if (!selectedCell) return;
    
    const cellId = selectedCell.dataset.cellId;
    const isMerged = cells[cellId]?.mergeInfo?.colSpan > 1 || cells[cellId]?.mergeInfo?.rowSpan > 1;
    
    if (isMerged) {
        unmergeCells();
    } else {
        mergeCells();
    }
}

// Update merge button text
function updateMergeButton() {
    const mergeBtn = document.getElementById('excel-merge');
    if (!mergeBtn || !selectedCell) return;
    
    const cellId = selectedCell.dataset.cellId;
    const isMerged = cells[cellId]?.mergeInfo?.colSpan > 1 || cells[cellId]?.mergeInfo?.rowSpan > 1;
    
    if (isMerged) {
        mergeBtn.innerHTML = '<i class="fas fa-object-ungroup"></i>';
        mergeBtn.title = 'فك الدمج';
    } else {
        mergeBtn.innerHTML = '<i class="fas fa-object-group"></i>';
        mergeBtn.title = 'دمج الخلايا';
    }
}

// Merge cells
function mergeCells() {
    if (selectedCells.length < 2) {
        alert('يجب تحديد خليتين على الأقل');
        return;
    }
    
    const firstCell = selectedCells[0];
    const firstCellId = firstCell.dataset.cellId;
    
    // Combine values
    let combinedValue = '';
    selectedCells.forEach(cell => {
        const cellId = cell.dataset.cellId;
        const value = cells[cellId]?.value || '';
        if (value) combinedValue += value + ' ';
    });
    
    // Hide other cells
    selectedCells.forEach((cell, index) => {
        if (index > 0) {
            cell.style.display = 'none';
            mergedCells.set(cell.dataset.cellId, firstCellId);
        }
    });
    
    // Calculate colspan and rowspan
    const rows = new Set(selectedCells.map(c => parseInt(c.dataset.row)));
    const cols = new Set(selectedCells.map(c => parseInt(c.dataset.col)));
    
    firstCell.colSpan = cols.size;
    firstCell.rowSpan = rows.size;
    
    // Save merge info
    if (!cells[firstCellId]) {
        cells[firstCellId] = { value: '', displayValue: '', format: {} };
    }
    cells[firstCellId].mergeInfo = {
        colSpan: cols.size,
        rowSpan: rows.size,
        mergedCells: selectedCells.map(c => c.dataset.cellId)
    };
    
    // Update value (keep existing if no combined value)
    const finalValue = combinedValue.trim() || cells[firstCellId].value || '';
    cells[firstCellId].value = finalValue;
    cells[firstCellId].displayValue = finalValue;
    
    const content = firstCell.querySelector('.cell-content');
    content.textContent = finalValue;
    
    // Save to server with merge info
    if (socket) {
        socket.emit('excel:update-cell', {
            cellId: firstCellId,
            value: finalValue,
            displayValue: finalValue,
            sheetId: currentSheetId,
            mergeInfo: cells[firstCellId].mergeInfo,
            userId: socket.id
        });
    }
    
    updateMergeButton();
}

// Unmerge cells
function unmergeCells() {
    if (!selectedCell) return;
    
    const cellId = selectedCell.dataset.cellId;
    
    // Reset colspan and rowspan
    selectedCell.colSpan = 1;
    selectedCell.rowSpan = 1;
    
    // Clear merge info
    if (cells[cellId]) {
        cells[cellId].mergeInfo = {};
    }
    
    // Show hidden cells
    mergedCells.forEach((mainCellId, hiddenCellId) => {
        if (mainCellId === cellId) {
            const hiddenCell = document.querySelector(`td[data-cell-id="${hiddenCellId}"]`);
            if (hiddenCell) {
                hiddenCell.style.display = '';
            }
            mergedCells.delete(hiddenCellId);
        }
    });
    
    // Save to server
    if (socket) {
        socket.emit('excel:update-cell', {
            cellId,
            value: cells[cellId]?.value || '',
            displayValue: cells[cellId]?.displayValue || '',
            userId: socket.id
        });
    }
}

// Apply format to all selected cells
function applyFormatToSelected(property, value) {
    if (selectedCells.length === 0) return;
    
    selectedCells.forEach(cell => {
        const cellId = cell.dataset.cellId;
        if (!cells[cellId]) {
            cells[cellId] = { value: '', displayValue: '', format: {}, mergeInfo: {} };
        }
        cells[cellId].format = cells[cellId].format || {};
        cells[cellId].format[property] = value;
        
        const content = cell.querySelector('.cell-content');
        if (property === 'verticalAlign') {
            const alignMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
            content.style.alignItems = alignMap[value] || 'center';
        } else if (property === 'textAlign') {
            const justifyMap = { right: 'flex-start', center: 'center', left: 'flex-end' };
            content.style.justifyContent = justifyMap[value] || 'flex-start';
        } else if (content) {
            content.style[property] = value;
        }
        
        // Emit to server with merge info
        if (socket) {
            socket.emit('excel:format', {
                cellId,
                format: cells[cellId].format,
                mergeInfo: cells[cellId].mergeInfo || {},
                sheetId: currentSheetId,
                userId: socket.id
            });
        }
    });
    
    // Update alignment buttons state
    if (selectedCell) {
        updateAlignmentButtons(cells[selectedCell.dataset.cellId]?.format || {});
    }
}

// Save sheet
function saveSheet() {
    document.getElementById('save-modal').classList.add('show');
    document.getElementById('save-name').focus();
    
    if (socket) {
        socket.emit('excel:load-sheets');
        socket.once('excel:sheets-list', (sheets) => {
            const container = document.getElementById('existing-projects');
            if (sheets.length > 0) {
                container.innerHTML = '<p style="font-size: 12px; color: #999; margin-bottom: 8px;">المشاريع الموجودة (اضعط للاختيار):</p>';
                sheets.forEach(sheet => {
                    const item = document.createElement('div');
                    item.style.cssText = 'padding: 8px; margin: 4px 0; background: #f8f9fa; border-radius: 6px; cursor: pointer; font-size: 13px;';
                    item.textContent = sheet.name;
                    item.onclick = () => {
                        document.getElementById('save-name').value = sheet.name;
                    };
                    container.appendChild(item);
                });
            } else {
                container.innerHTML = '';
            }
        });
    }
}

function confirmSave() {
    const nameInput = document.getElementById('save-name');
    if (!nameInput) return;
    
    const name = nameInput.value.trim();
    console.log('💾 بدء عملية الحفظ:', name);
    
    if (!name) {
        console.log('❌ اسم المشروع فارغ');
        alert('يرجى إدخال اسم المشروع');
        return;
    }
    
    if (!socket) {
        console.log('❌ Socket غير متصل');
        return;
    }
    
    console.log('🔍 التحقق من وجود المشروع...', socket.connected ? '(connected)' : '(disconnected)');
    socket.emit('excel:check-exists', { name });
}

function saveToServer(name, isUpdate) {
    if (socket) {
        console.log('📤 إرسال للسيرفر:', name, isUpdate ? '(تحديث)' : '(جديد)');
        document.getElementById('save-name').dataset.isUpdate = isUpdate;
        socket.emit('excel:save-sheet', { name });
    }
}

function showSaveStatus(message, color = 'rgba(255,255,255,0.7)') {
    const status = document.getElementById('save-status');
    if (status) {
        status.textContent = message;
        status.style.color = color;
    }
}

function showLastModified() {
    const now = new Date();
    const time = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    const date = now.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
    showSaveStatus(`آخر تعديل: ${time} - ${date}`);
    
    if (socket) {
        socket.emit('excel:update-timestamp', { 
            sheetId: currentSheetId,
            timestamp: now.toISOString()
        });
    }
}

// Load sheet
function showLoadModal() {
    if (socket) {
        socket.emit('excel:load-sheets');
        socket.once('excel:sheets-list', (sheets) => {
            const list = document.getElementById('saved-sheets-list');
            list.innerHTML = '';
            
            if (sheets.length === 0) {
                list.innerHTML = '<p style="text-align: center; color: #666; padding: 20px;">لا توجد مشاريع محفوظة</p>';
            } else {
                sheets.forEach(sheet => {
                    const item = document.createElement('div');
                    item.className = 'sheet-item';
                    item.innerHTML = `
                        <div class="sheet-info">
                            <div class="sheet-name">${sheet.name}</div>
                            <div class="sheet-date">${new Date(sheet.created_at).toLocaleString('ar')}</div>
                        </div>
                        <div class="sheet-actions">
                            <button class="sheet-load-btn" onclick="loadSheet('${sheet.id}')">تحميل</button>
                            <button class="sheet-delete-btn" onclick="deleteSheet('${sheet.id}')">حذف</button>
                        </div>
                    `;
                    list.appendChild(item);
                });
            }
            
            document.getElementById('load-modal').classList.add('show');
        });
    }
}

window.loadSheet = function(sheetId) {
    if (socket) {
        socket.emit('excel:load-sheet', sheetId);
        socket.once('excel:load-error', (data) => {
            alert(data.message || 'فشل التحميل');
        });
    }
};

window.deleteSheet = function(sheetId) {
    if (confirm('هل تريد حذف هذا المشروع؟')) {
        if (socket) {
            socket.emit('excel:delete-sheet', sheetId);
            socket.once('excel:delete-success', () => {
                showLoadModal();
            });
        }
    }
};

// Export to CSV
function exportToCSV() {
    let csv = '';
    
    for (let row = 0; row < ROWS; row++) {
        const rowData = [];
        for (let col = 0; col < COLS; col++) {
            const cellId = getCellId(row, col);
            const value = cells[cellId]?.displayValue || cells[cellId]?.value || '';
            rowData.push(`"${value}"`);
        }
        csv += rowData.join(',') + '\n';
    }
    
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `excel-${Date.now()}.csv`;
    link.click();
}

// Render all cells
function renderAllCells() {
    Object.keys(cells).forEach(cellId => {
        const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
        if (cell) {
            const content = cell.querySelector('.cell-content');
            const cellData = cells[cellId];
            content.textContent = cellData.displayValue || cellData.value || '';
            
            if (cellData.value && cellData.value.startsWith('=')) {
                content.classList.add('formula');
            }
            
            if (cellData.format) {
                Object.keys(cellData.format).forEach(prop => {
                    if (prop === 'verticalAlign') {
                        const alignMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
                        content.style.alignItems = alignMap[cellData.format[prop]] || 'center';
                    } else if (prop === 'textAlign') {
                        const justifyMap = { right: 'flex-start', center: 'center', left: 'flex-end' };
                        content.style.justifyContent = justifyMap[cellData.format[prop]] || 'flex-start';
                    } else if (prop.startsWith('border')) {
                        // Apply border to cell, not content
                        cell.style[prop] = cellData.format[prop];
                    } else {
                        content.style[prop] = cellData.format[prop];
                    }
                });
            }
            
            // Apply merge info
            if (cellData.mergeInfo && cellData.mergeInfo.colSpan) {
                cell.colSpan = cellData.mergeInfo.colSpan;
                cell.rowSpan = cellData.mergeInfo.rowSpan;
                
                // Hide merged cells
                if (cellData.mergeInfo.mergedCells) {
                    cellData.mergeInfo.mergedCells.forEach((mergedId, index) => {
                        if (index > 0) {
                            const mergedCell = document.querySelector(`td[data-cell-id="${mergedId}"]`);
                            if (mergedCell) {
                                mergedCell.style.display = 'none';
                                mergedCells.set(mergedId, cellId);
                            }
                        }
                    });
                }
            }
        }
    });
}

// Update cell from server
function updateCellFromServer(data) {
    cells[data.cellId] = {
        value: data.value,
        displayValue: data.displayValue,
        format: cells[data.cellId]?.format || {}
    };
    
    const cell = document.querySelector(`td[data-cell-id="${data.cellId}"]`);
    if (cell) {
        const content = cell.querySelector('.cell-content');
        content.textContent = data.displayValue;
        
        if (data.value.startsWith('=')) {
            content.classList.add('formula');
        } else {
            content.classList.remove('formula');
        }
    }
}

// Apply format from server
function applyFormatFromServer(data) {
    if (!cells[data.cellId]) {
        cells[data.cellId] = { value: '', displayValue: '', format: {} };
    }
    
    cells[data.cellId].format = data.format;
    
    const cell = document.querySelector(`td[data-cell-id="${data.cellId}"]`);
    if (cell) {
        const content = cell.querySelector('.cell-content');
        Object.keys(data.format).forEach(prop => {
            if (prop === 'verticalAlign') {
                const alignMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
                content.style.alignItems = alignMap[data.format[prop]] || 'center';
            } else if (prop === 'textAlign') {
                const justifyMap = { right: 'flex-start', center: 'center', left: 'flex-end' };
                content.style.justifyContent = justifyMap[data.format[prop]] || 'flex-start';
            } else {
                content.style[prop] = data.format[prop];
            }
        });
    }
}

// Show user cursor
function showUserCursor(data) {
    // Remove old cursor
    const oldCursor = document.getElementById(`cursor-${data.userId}`);
    if (oldCursor) oldCursor.remove();
    
    const cell = document.querySelector(`td[data-cell-id="${data.cellId}"]`);
    if (!cell) return;
    
    const cursor = document.createElement('div');
    cursor.id = `cursor-${data.userId}`;
    cursor.className = 'user-cursor';
    cursor.style.borderColor = data.color;
    
    const label = document.createElement('div');
    label.className = 'user-cursor-label';
    label.textContent = data.userName;
    label.style.backgroundColor = data.color;
    cursor.appendChild(label);
    
    cell.appendChild(cursor);
    
    userCursors.set(data.userId, { cellId: data.cellId, color: data.color });
    
    setTimeout(() => cursor.remove(), 5000);
}

// Update cell info
function updateCellInfo(cellData) {
    const info = document.getElementById('excel-cell-info');
    if (cellData.value) {
        info.textContent = `القيمة: ${cellData.displayValue || cellData.value}`;
    } else {
        info.textContent = '';
    }
}

// Update alignment buttons state
function updateAlignmentButtons(format) {
    const alignBtns = document.querySelectorAll('.align-btn');
    const valignBtns = document.querySelectorAll('.valign-btn');
    
    // Reset all buttons
    alignBtns.forEach(btn => btn.classList.remove('active'));
    valignBtns.forEach(btn => btn.classList.remove('active'));
    
    // Set active based on format
    const textAlign = format?.textAlign || 'right';
    const verticalAlign = format?.verticalAlign || 'middle';
    
    alignBtns.forEach(btn => {
        if (btn.dataset.align === textAlign) {
            btn.classList.add('active');
        }
    });
    
    valignBtns.forEach(btn => {
        if (btn.dataset.valign === verticalAlign) {
            btn.classList.add('active');
        }
    });
}

// Close modal
function closeModal(modalId) {
    document.getElementById(modalId).classList.remove('show');
}

// Color palettes
function initColorPalettes() {
    const colors = [
        '#000000', '#434343', '#666666', '#999999', '#b7b7b7', '#cccccc', '#d9d9d9', '#ffffff',
        '#ff0000', '#ff9900', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#9900ff', '#ff00ff',
        '#f4cccc', '#fce5cd', '#fff2cc', '#d9ead3', '#d0e0e3', '#cfe2f3', '#d9d2e9', '#ead1dc',
        '#ea9999', '#f9cb9c', '#ffe599', '#b6d7a8', '#a2c4c9', '#9fc5e8', '#b4a7d6', '#d5a6bd',
        '#e06666', '#f6b26b', '#ffd966', '#93c47d', '#76a5af', '#6fa8dc', '#8e7cc3', '#c27ba0',
        '#cc0000', '#e69138', '#f1c232', '#6aa84f', '#45818e', '#3d85c6', '#674ea7', '#a64d79',
        '#990000', '#b45f06', '#bf9000', '#38761d', '#134f5c', '#0b5394', '#351c75', '#741b47',
        '#660000', '#783f04', '#7f6000', '#274e13', '#0c343d', '#073763', '#20124d', '#4c1130'
    ];
    
    const textPalette = document.getElementById('text-color-palette');
    const bgPalette = document.getElementById('bg-color-palette');
    
    colors.forEach(color => {
        const textOption = document.createElement('div');
        textOption.className = 'color-option';
        textOption.style.background = color;
        textOption.onclick = () => {
            applyFormatToSelected('color', color);
            document.getElementById('text-color-indicator').style.background = color;
            textPalette.classList.add('hidden');
        };
        textPalette.appendChild(textOption);
        
        const bgOption = document.createElement('div');
        bgOption.className = 'color-option';
        bgOption.style.background = color;
        bgOption.onclick = () => {
            applyFormatToSelected('backgroundColor', color);
            document.getElementById('bg-color-indicator').style.background = color;
            bgPalette.classList.add('hidden');
        };
        bgPalette.appendChild(bgOption);
    });
    
    document.getElementById('text-color-btn').onclick = (e) => {
        e.stopPropagation();
        textPalette.classList.toggle('hidden');
        bgPalette.classList.add('hidden');
    };
    
    document.getElementById('bg-color-btn').onclick = (e) => {
        e.stopPropagation();
        bgPalette.classList.toggle('hidden');
        textPalette.classList.add('hidden');
    };
    
    document.addEventListener('click', () => {
        textPalette.classList.add('hidden');
        bgPalette.classList.add('hidden');
    });
}



// Initialize sheets
function initSheets() {
    sheets.set(1, { id: 1, name: 'Sheet1', cells: {}, color: null, rowCount: 50, colCount: 26 });
}

// Add new sheet
function addNewSheet() {
    sheetCounter++;
    const newSheetId = sheetCounter;
    const newName = `Sheet${sheetCounter}`;
    sheets.set(newSheetId, { id: newSheetId, name: newName, cells: {}, color: null, rowCount: 50, colCount: 26 });
    
    const addButton = document.getElementById('excel-add-tab');
    const newTab = document.createElement('div');
    newTab.className = 'excel-tab';
    newTab.dataset.sheetId = newSheetId;
    newTab.innerHTML = `<span class="tab-name">${newName}</span><button class="tab-menu-btn">⋮</button>`;
    addButton.parentElement.insertBefore(newTab, addButton);
    
    if (socket) {
        socket.emit('excel:save-tab', { sheetId: newSheetId, name: newName, color: null, position: sheets.size - 1 });
    }
    
    switchToSheet(newSheetId);
}

// Handle tab click
function handleTabClick(e) {
    const tab = e.target.closest('.excel-tab');
    if (!tab) return;
    
    // التحقق من النقر على زر القائمة (النقاط الثلاث)
    if (e.target.classList.contains('tab-menu-btn')) {
        e.preventDefault();
        e.stopPropagation();
        console.log('🔘 تم النقر على زر القائمة');
        showTabContextMenu(e, tab);
        return; // منع تنفيذ باقي الكود
    } 
    
    // التحقق من النقر على حقل الإدخال
    if (e.target.tagName === 'INPUT') {
        e.stopPropagation();
        return;
    } 
    
    // النقر العادي على التبويب
    const sheetId = parseInt(tab.dataset.sheetId);
    switchToSheet(sheetId);
}

// Switch to sheet
function switchToSheet(sheetId) {
    console.log(`🔄 Switching to sheet ${sheetId}, current COLS: ${COLS}`);
    
    // Save current sheet dimensions
    const currentSheet = sheets.get(currentSheetId);
    if (currentSheet) {
        currentSheet.rowCount = ROWS;
        currentSheet.colCount = COLS;
    }
    
    currentSheetId = sheetId;
    
    // Clear current view
    cells = {};
    rowHeights = {};
    colWidths = {};
    mergedCells.clear();
    document.querySelectorAll('.cell-content').forEach(content => {
        content.textContent = '';
        content.style.cssText = '';
    });
    document.querySelectorAll('td[data-cell-id]').forEach(cell => {
        cell.colSpan = 1;
        cell.rowSpan = 1;
        cell.style.display = '';
    });
    
    document.querySelectorAll('td[data-col], th[data-col]').forEach(cell => {
        cell.style.minWidth = '';
        cell.style.width = '';
    });
    document.querySelectorAll('tbody tr').forEach(tr => {
        tr.querySelectorAll('td').forEach(cell => {
            cell.style.height = '';
        });
    });
    
    // Restore sheet dimensions
    const targetSheet = sheets.get(sheetId);
    if (targetSheet) {
        ROWS = targetSheet.rowCount || 50;
        COLS = targetSheet.colCount || 26;
        console.log(`📊 Restored dimensions: ROWS=${ROWS}, COLS=${COLS}`);
    }
    
    if (socket) {
        socket.emit('excel:load-sheet-data', { sheetId });
    }
    
    document.querySelectorAll('.excel-tab').forEach(tab => {
        const isActive = parseInt(tab.dataset.sheetId) === sheetId;
        tab.classList.toggle('active', isActive);
        
        const tabSheet = sheets.get(parseInt(tab.dataset.sheetId));
        if (tabSheet && tabSheet.color) {
            if (isActive) {
                tab.style.borderBottomColor = tabSheet.color;
                tab.style.color = tabSheet.color;
                tab.style.background = 'white';
            } else {
                tab.style.background = tabSheet.color + '20';
                tab.style.borderBottomColor = '';
                tab.style.color = '#666';
            }
        }
    });
}

// Apply dimensions
function applyDimensions() {
    // Reset all dimensions first
    document.querySelectorAll('td[data-col], th[data-col]').forEach(cell => {
        cell.style.minWidth = '';
        cell.style.width = '';
    });
    document.querySelectorAll('tbody tr').forEach(tr => {
        tr.querySelectorAll('td').forEach(cell => {
            cell.style.height = '';
        });
    });
    
    // Apply saved dimensions
    Object.keys(colWidths).forEach(col => {
        const width = colWidths[col];
        document.querySelectorAll(`td[data-col="${col}"], th[data-col="${col}"]`).forEach(cell => {
            cell.style.minWidth = width + 'px';
            cell.style.width = width + 'px';
        });
    });
    
    Object.keys(rowHeights).forEach(row => {
        const height = rowHeights[row];
        const tr = document.querySelector(`tbody tr:nth-child(${parseInt(row) + 1})`);
        if (tr) {
            tr.querySelectorAll('td').forEach(cell => {
                cell.style.height = height + 'px';
            });
        }
    });
}

// Show tab context menu
function showTabContextMenu(e, tab) {
    console.log('📝 إظهار قائمة التبويب');
    e.preventDefault();
    e.stopPropagation();
    
    // Remove existing menu
    document.querySelectorAll('.tab-context-menu').forEach(m => m.remove());
    
    const menu = document.createElement('div');
    menu.className = 'tab-context-menu';
    
    // تحديد الموقع بشكل أفضل
    const rect = e.target.getBoundingClientRect();
    const menuWidth = 150;
    
    // حساب الموقع الأفضل
    let left = rect.left;
    let top = rect.bottom + 5;
    
    // التحقق من عدم خروج القائمة من الشاشة
    if (left + menuWidth > window.innerWidth) {
        left = rect.right - menuWidth;
    }
    
    if (top + 120 > window.innerHeight) {
        top = rect.top - 120;
    }
    
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    
    console.log(`📍 موقع القائمة: left=${left}, top=${top}`);
    
    menu.innerHTML = `
        <button onclick="renameSheet(${tab.dataset.sheetId})"><i class="fas fa-edit"></i> إعادة تسمية</button>
        <button onclick="changeSheetColor(${tab.dataset.sheetId})"><i class="fas fa-palette"></i> تغيير اللون</button>
        <button onclick="deleteSheet(${tab.dataset.sheetId})"><i class="fas fa-trash"></i> حذف</button>
    `;
    
    document.body.appendChild(menu);
    console.log('✅ تم إضافة القائمة إلى الصفحة');
    
    // Close on click outside
    setTimeout(() => {
        document.addEventListener('click', (clickEvent) => {
            if (!menu.contains(clickEvent.target)) {
                console.log('🚫 إغلاق القائمة');
                menu.remove();
            }
        }, { once: true });
    }, 100);
}

// Rename sheet
window.renameSheet = function(sheetId) {
    // إغلاق قائمة التبويب أولاً
    document.querySelectorAll('.tab-context-menu').forEach(m => m.remove());
    const tab = document.querySelector(`.excel-tab[data-sheet-id="${sheetId}"]`);
    if (tab) editTabName(tab);
};

// Edit tab name inline
function editTabName(tab) {
    const tabName = tab.querySelector('.tab-name');
    const sheetId = parseInt(tab.dataset.sheetId);
    const sheet = sheets.get(sheetId);
    const currentName = sheet.name;
    
    const input = document.createElement('input');
    input.type = 'text';
    input.value = currentName;
    input.style.cssText = 'width: 80px; padding: 2px 5px; border: 1px solid #667eea; border-radius: 3px; font-size: 13px; font-family: Cairo, sans-serif;';
    
    tabName.textContent = '';
    tabName.appendChild(input);
    input.focus();
    input.select();
    
    const finishEdit = () => {
        const newName = input.value.trim();
        if (newName && newName !== currentName) {
            sheet.name = newName;
            tabName.textContent = newName;
            
            if (socket) {
                const position = Array.from(sheets.keys()).indexOf(sheetId);
                socket.emit('excel:save-tab', { sheetId, name: newName, color: sheet.color, position });
            }
        } else {
            tabName.textContent = currentName;
        }
    };
    
    input.addEventListener('blur', finishEdit);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            input.blur();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            tabName.textContent = currentName;
        }
        e.stopPropagation();
    });
}

// Change sheet color
window.changeSheetColor = function(sheetId) {
    // إغلاق قائمة التبويب أولاً
    document.querySelectorAll('.tab-context-menu').forEach(m => m.remove());
    
    const tab = document.querySelector(`.excel-tab[data-sheet-id="${sheetId}"]`);
    const rect = tab.getBoundingClientRect();
    
    const colorPicker = document.createElement('div');
    colorPicker.className = 'tab-color-picker';
    colorPicker.style.cssText = `
        position: fixed;
        left: ${rect.left}px;
        top: ${rect.top - 80}px;
        background: white;
        border: 1px solid #ddd;
        border-radius: 8px;
        padding: 8px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        z-index: 10000;
        display: grid;
        grid-template-columns: repeat(4, 30px);
        gap: 4px;
    `;
    
    const colors = ['#a8b5ff', '#b89dd9', '#f5c7ff', '#ff9db4', '#8fd4ff', '#8bffb8', '#ffb3d1', '#fff78a'];
    
    colors.forEach(color => {
        const colorDiv = document.createElement('div');
        colorDiv.style.cssText = `
            width: 30px;
            height: 30px;
            background: ${color};
            border-radius: 6px;
            cursor: pointer;
            border: 2px solid #ddd;
        `;
        colorDiv.onclick = () => {
            applyTabColor(sheetId, color);
            colorPicker.remove();
        };
        colorPicker.appendChild(colorDiv);
    });
    
    document.body.appendChild(colorPicker);
    
    // إغلاق عند النقر خارجاً
    setTimeout(() => {
        document.addEventListener('click', () => colorPicker.remove(), { once: true });
    }, 100);
};

function applyTabColor(sheetId, color) {
    const sheet = sheets.get(parseInt(sheetId));
    if (sheet) sheet.color = color;
    
    const tab = document.querySelector(`.excel-tab[data-sheet-id="${sheetId}"]`);
    if (tab) {
        if (tab.classList.contains('active')) {
            tab.style.borderBottomColor = color;
            tab.style.color = color;
        } else {
            tab.style.background = color + '20';
            tab.style.borderBottomColor = '';
        }
    }
    
    if (socket && sheet) {
        socket.emit('excel:save-tab', { 
            sheetId: parseInt(sheetId), 
            name: sheet.name, 
            color: color, 
            position: Array.from(sheets.keys()).indexOf(parseInt(sheetId))
        });
    }
}

function showColorPicker(sheetId) {
    const modal = document.createElement('div');
    modal.className = 'excel-modal show';
    modal.innerHTML = `
        <div class="modal-content">
            <h3>🎨 اختيار لون التبويب</h3>
            <div class="color-grid" style="display: grid; grid-template-columns: repeat(6, 40px); gap: 8px; margin: 20px 0; justify-content: center;">
                <div class="color-pick" style="width: 40px; height: 40px; background: #667eea; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#667eea')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #764ba2; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#764ba2')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #f093fb; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#f093fb')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #f5576c; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#f5576c')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #4facfe; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#4facfe')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #43e97b; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#43e97b')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #fa709a; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#fa709a')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #fee140; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#fee140')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #a8edea; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#a8edea')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #d299c2; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#d299c2')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #89f7fe; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#89f7fe')"></div>
                <div class="color-pick" style="width: 40px; height: 40px; background: #ff9a9e; border-radius: 8px; cursor: pointer; border: 2px solid #ddd;" onclick="selectColor('${sheetId}', '#ff9a9e')"></div>
            </div>
            <div class="modal-buttons">
                <button onclick="closeColorPicker()">إلغاء</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

window.selectColor = function(sheetId, color) {
    // إغلاق القائمة فوراً
    const modal = document.querySelector('.excel-modal');
    if (modal) modal.remove();
    
    // تطبيق اللون
    const sheet = sheets.get(parseInt(sheetId));
    if (sheet) {
        sheet.color = color;
    }
    
    const tab = document.querySelector(`.excel-tab[data-sheet-id="${sheetId}"]`);
    if (tab) {
        tab.style.borderBottomColor = color;
        tab.style.borderBottomWidth = '3px';
        if (tab.classList.contains('active')) {
            tab.style.background = `linear-gradient(135deg, ${color} 0%, ${color}dd 100%)`;
        } else {
            tab.style.background = color + '20';
        }
    }
    
    // حفظ في قاعدة البيانات
    if (socket && sheet) {
        socket.emit('excel:save-tab', { 
            sheetId: parseInt(sheetId), 
            name: sheet.name, 
            color: color, 
            position: Array.from(sheets.keys()).indexOf(parseInt(sheetId))
        });
    }
}

function applySheetColor(sheetId, color) {
    const sheet = sheets.get(sheetId);
    if (sheet) {
        sheet.color = color;
    }
    
    const tab = document.querySelector(`.excel-tab[data-sheet-id="${sheetId}"]`);
    if (tab) {
        tab.style.borderBottomColor = color;
        tab.style.borderBottomWidth = '3px';
        if (tab.classList.contains('active')) {
            tab.style.background = `linear-gradient(135deg, ${color} 0%, ${color}dd 100%)`;
        } else {
            tab.style.background = color + '20';
        }
    }
    
    // حفظ في الخادم
    if (socket && sheet) {
        const position = Array.from(sheets.keys()).indexOf(sheetId);
        socket.emit('excel:save-tab', { sheetId, name: sheet.name, color, position });
    }
}

window.closeColorPicker = function() {
    const modal = document.querySelector('.excel-modal');
    if (modal) modal.remove();
};

// حذف الدالة القديمة
function applySheetColor() {
    // تم استبدالها بـ selectColor
}

// Show context menu
function showContextMenu(x, y) {
    const existingMenu = document.getElementById('excel-context-menu');
    if (existingMenu) existingMenu.remove();
    
    const menu = document.createElement('div');
    menu.id = 'excel-context-menu';
    menu.className = 'excel-context-menu';
    
    // تحديد الموقع بناءً على المساحة المتاحة
    const menuWidth = 180; // عرض القائمة التقريبي
    const spaceOnRight = window.innerWidth - x;
    
    if (spaceOnRight < menuWidth) {
        // إذا لم يكن هناك مساحة كافية على اليمين، اعرضها على اليسار
        menu.style.right = (window.innerWidth - x) + 'px';
    } else {
        menu.style.left = x + 'px';
    }
    menu.style.top = y + 'px';
    
    const pasteDisabled = !clipboard || !clipboard.cells || clipboard.cells.length === 0;
    
    menu.innerHTML = `
        <button onclick="cut()"><i class="fas fa-cut"></i> قص (Ctrl+X)</button>
        <button onclick="copy()"><i class="fas fa-copy"></i> نسخ (Ctrl+C)</button>
        <button onclick="paste()" ${pasteDisabled ? 'disabled style="opacity: 0.5; cursor: not-allowed;"' : ''}><i class="fas fa-paste"></i> لصق (Ctrl+V)</button>
        <hr style="margin: 5px 0; border: none; border-top: 1px solid #e0e0e0;">
        <button onclick="deleteSelectedCells()"><i class="fas fa-trash"></i> حذف</button>
        <button onclick="mergeCells()"><i class="fas fa-object-group"></i> دمج الخلايا</button>
        <button onclick="unmergeCells()"><i class="fas fa-object-ungroup"></i> فك الدمج</button>
    `;
    
    document.body.appendChild(menu);
}

// Show column context menu
function showColumnContextMenu(x, y, col) {
    const existingMenu = document.getElementById('excel-context-menu');
    if (existingMenu) existingMenu.remove();
    
    const menu = document.createElement('div');
    menu.id = 'excel-context-menu';
    menu.className = 'excel-context-menu';
    
    // تحديد الموقع بناءً على المساحة المتاحة
    const menuWidth = 180; // عرض القائمة التقريبي
    const spaceOnRight = window.innerWidth - x;
    
    if (spaceOnRight < menuWidth) {
        // إذا لم يكن هناك مساحة كافية على اليمين، اعرضها على اليسار
        menu.style.right = (window.innerWidth - x) + 'px';
    } else {
        menu.style.left = x + 'px';
    }
    menu.style.top = y + 'px';
    
    const pasteDisabled = !clipboard || !clipboard.cells || clipboard.cells.length === 0;
    
    menu.innerHTML = `
        <button onclick="cut()"><i class="fas fa-cut"></i> قص</button>
        <button onclick="copy()"><i class="fas fa-copy"></i> نسخ</button>
        <button onclick="paste()" ${pasteDisabled ? 'disabled style="opacity: 0.5; cursor: not-allowed;"' : ''}><i class="fas fa-paste"></i> لصق</button>
        <hr style="margin: 5px 0; border: none; border-top: 1px solid #e0e0e0;">
        <button onclick="insertColumnRight(${col})"><i class="fas fa-plus"></i> إضافة عمود يمين</button>
        <button onclick="clearColumn(${col})"><i class="fas fa-eraser"></i> إزالة محتوى العمود</button>
        <button onclick="deleteColumn(${col})"><i class="fas fa-trash"></i> إزالة العمود</button>
    `;
    
    document.body.appendChild(menu);
}

// Show row context menu
function showRowContextMenu(x, y, row) {
    const existingMenu = document.getElementById('excel-context-menu');
    if (existingMenu) existingMenu.remove();
    
    const menu = document.createElement('div');
    menu.id = 'excel-context-menu';
    menu.className = 'excel-context-menu';
    
    // تحديد الموقع بناءً على المساحة المتاحة
    const menuWidth = 180; // عرض القائمة التقريبي
    const spaceOnRight = window.innerWidth - x;
    
    if (spaceOnRight < menuWidth) {
        // إذا لم يكن هناك مساحة كافية على اليمين، اعرضها على اليسار
        menu.style.right = (window.innerWidth - x) + 'px';
    } else {
        menu.style.left = x + 'px';
    }
    menu.style.top = y + 'px';
    
    const pasteDisabled = !clipboard || !clipboard.cells || clipboard.cells.length === 0;
    
    menu.innerHTML = `
        <button onclick="cut()"><i class="fas fa-cut"></i> قص</button>
        <button onclick="copy()"><i class="fas fa-copy"></i> نسخ</button>
        <button onclick="paste()" ${pasteDisabled ? 'disabled style="opacity: 0.5; cursor: not-allowed;"' : ''}><i class="fas fa-paste"></i> لصق</button>
        <hr style="margin: 5px 0; border: none; border-top: 1px solid #e0e0e0;">
        <button onclick="insertRowBelow(${row})"><i class="fas fa-plus"></i> إضافة صف أسفل</button>
        <button onclick="clearRow(${row})"><i class="fas fa-eraser"></i> إزالة محتوى الصف</button>
        <button onclick="deleteRow(${row})"><i class="fas fa-trash"></i> إزالة الصف</button>
    `;
    
    document.body.appendChild(menu);
}

// Insert column right
function insertColumnRight(col) {
    const newCells = {};
    Object.keys(cells).forEach(cellId => {
        const pos = parseCellId(cellId);
        if (pos && pos.col > col) {
            newCells[getCellId(pos.row, pos.col + 1)] = cells[cellId];
        } else if (pos) {
            newCells[cellId] = cells[cellId];
        }
    });
    cells = newCells;
    
    COLS++;
    updateTableColumns();
    renderAllCells();
    
    if (socket) {
        socket.emit('excel:rebuild-cells', {
            sheetId: currentSheetId,
            cells: cells,
            colCount: COLS
        });
    }
}

// Clear column
function clearColumn(col) {
    for (let row = 0; row < ROWS; row++) {
        const cellId = getCellId(row, col);
        const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
        if (cell) updateCell(cell, '');
    }
}

// Insert row below
function insertRowBelow(row) {
    const newCells = {};
    Object.keys(cells).forEach(cellId => {
        const pos = parseCellId(cellId);
        if (pos && pos.row <= row) {
            newCells[cellId] = cells[cellId];
        } else if (pos && pos.row > row) {
            newCells[getCellId(pos.row + 1, pos.col)] = cells[cellId];
        }
    });
    cells = newCells;
    
    ROWS++;
    
    document.querySelectorAll('.cell-content').forEach(content => {
        content.textContent = '';
        content.style.cssText = '';
    });
    
    addRowToTable(ROWS - 1);
    updateTableRows();
    renderAllCells();
    
    if (socket) {
        socket.emit('excel:rebuild-cells', {
            sheetId: currentSheetId,
            cells: cells,
            rowCount: ROWS,
            colCount: COLS
        });
    }
}

// Clear row
function clearRow(row) {
    for (let col = 0; col < COLS; col++) {
        const cellId = getCellId(row, col);
        const cell = document.querySelector(`td[data-cell-id="${cellId}"]`);
        if (cell) updateCell(cell, '');
    }
}

// Delete column
function deleteColumn(col) {
    if (COLS <= 1) return alert('لا يمكن حذف آخر عمود');
    
    console.log(`🗑️ ${currentUser?.name || 'مستخدم'} يحذف العمود: ${getColumnName(col)} (${col})`);
    
    const newCells = {};
    Object.keys(cells).forEach(cellId => {
        const pos = parseCellId(cellId);
        if (pos && pos.col < col) {
            newCells[cellId] = cells[cellId];
        } else if (pos && pos.col > col) {
            newCells[getCellId(pos.row, pos.col - 1)] = cells[cellId];
        }
        // pos.col === col will be deleted (not added to newCells)
    });
    cells = newCells;
    
    COLS--;
    
    // Clear all cells first
    document.querySelectorAll('.cell-content').forEach(content => {
        content.textContent = '';
        content.style.cssText = '';
    });
    
    updateTableColumns();
    renderAllCells();
    
    if (socket) {
        socket.emit('excel:rebuild-cells', {
            sheetId: currentSheetId,
            cells: cells,
            colCount: COLS
        });
    }
}

// Delete row
function deleteRow(row) {
    if (ROWS <= 1) return alert('لا يمكن حذف آخر صف');
    
    console.log(`🗑️ ${currentUser?.name || 'مستخدم'} يحذف الصف: ${row + 1}`);
    
    const newCells = {};
    Object.keys(cells).forEach(cellId => {
        const pos = parseCellId(cellId);
        if (pos && pos.row < row) {
            newCells[cellId] = cells[cellId];
        } else if (pos && pos.row > row) {
            newCells[getCellId(pos.row - 1, pos.col)] = cells[cellId];
        }
        // pos.row === row will be deleted (not added to newCells)
    });
    cells = newCells;
    
    ROWS--;
    
    // Clear all cells first
    document.querySelectorAll('.cell-content').forEach(content => {
        content.textContent = '';
        content.style.cssText = '';
    });
    
    const tbody = document.querySelector('.excel-table tbody');
    tbody.querySelector(`tr:nth-child(${ROWS + 1})`)?.remove();
    updateTableRows();
    renderAllCells();
    
    if (socket) {
        socket.emit('excel:rebuild-cells', {
            sheetId: currentSheetId,
            cells: cells,
            rowCount: ROWS,
            colCount: COLS
        });
    }
}

// Delete selected cells
function deleteSelectedCells() {
    if (selectedCells.length > 0) {
        selectedCells.forEach(cell => {
            updateCell(cell, '');
        });
    }
}

// Add row to table
function addRowToTable(rowIndex) {
    const tbody = document.querySelector('.excel-table tbody');
    const tr = document.createElement('tr');
    
    const rowHeader = document.createElement('td');
    rowHeader.textContent = rowIndex + 1;
    rowHeader.dataset.row = rowIndex;
    tr.appendChild(rowHeader);
    
    for (let col = 0; col < COLS; col++) {
        const td = document.createElement('td');
        const cellId = getCellId(rowIndex, col);
        td.dataset.cellId = cellId;
        td.dataset.row = rowIndex;
        td.dataset.col = col;
        
        const content = document.createElement('div');
        content.className = 'cell-content';
        content.dataset.cellId = cellId;
        td.appendChild(content);
        
        tr.appendChild(td);
    }
    tbody.appendChild(tr);
}

// Update table rows
function updateTableRows() {
    const tbody = document.querySelector('.excel-table tbody');
    const currentRows = tbody.querySelectorAll('tr').length;
    
    if (currentRows > ROWS) {
        for (let i = currentRows - 1; i >= ROWS; i--) {
            tbody.querySelector(`tr:nth-child(${i + 1})`)?.remove();
        }
    }
    
    if (currentRows < ROWS) {
        for (let i = currentRows; i < ROWS; i++) {
            addRowToTable(i);
        }
    }
    
    tbody.querySelectorAll('tr').forEach((tr, rowIndex) => {
        const rowHeader = tr.querySelector('td[data-row]:not([data-cell-id])');
        if (rowHeader) {
            rowHeader.textContent = rowIndex + 1;
            rowHeader.dataset.row = rowIndex;
        }
        
        tr.querySelectorAll('td[data-cell-id]').forEach((td, colIndex) => {
            const newCellId = getCellId(rowIndex, colIndex);
            td.dataset.cellId = newCellId;
            td.dataset.row = rowIndex;
            td.dataset.col = colIndex;
            const content = td.querySelector('.cell-content');
            if (content) content.dataset.cellId = newCellId;
        });
    });
}

// Add column to table
function addColumnToTable(colIndex) {
    const colName = getColumnName(colIndex);
    
    // Add header
    const thead = document.querySelector('.excel-table thead tr');
    const th = document.createElement('th');
    th.textContent = colName;
    th.dataset.col = colIndex;
    thead.appendChild(th);
    
    // Add cells to all rows
    const tbody = document.querySelector('.excel-table tbody');
    const rows = tbody.querySelectorAll('tr');
    rows.forEach((tr, rowIndex) => {
        const td = document.createElement('td');
        const cellId = getCellId(rowIndex, colIndex);
        td.dataset.cellId = cellId;
        td.dataset.row = rowIndex;
        td.dataset.col = colIndex;
        
        const content = document.createElement('div');
        content.className = 'cell-content';
        content.dataset.cellId = cellId;
        td.appendChild(content);
        
        tr.appendChild(td);
    });
}

// Update table columns
function updateTableColumns() {
    const thead = document.querySelector('.excel-table thead tr');
    const tbody = document.querySelector('.excel-table tbody');
    
    const currentCols = thead.querySelectorAll('th[data-col]').length;
    console.log(`🔄 updateTableColumns: current=${currentCols}, target=${COLS}`);
    
    // Remove extra columns
    if (currentCols > COLS) {
        for (let i = currentCols - 1; i >= COLS; i--) {
            thead.querySelector(`th[data-col="${i}"]`)?.remove();
            tbody.querySelectorAll(`td[data-col="${i}"]`).forEach(td => td.remove());
        }
    }
    
    // Add missing columns
    if (currentCols < COLS) {
        for (let i = currentCols; i < COLS; i++) {
            addColumnToTable(i);
        }
    }
    
    // Update headers
    thead.querySelectorAll('th[data-col]').forEach((th, index) => {
        th.textContent = getColumnName(index);
        th.dataset.col = index;
    });
    
    // Update cell IDs
    tbody.querySelectorAll('tr').forEach((tr, rowIndex) => {
        tr.querySelectorAll('td[data-cell-id]').forEach((td, colIndex) => {
            const newCellId = getCellId(rowIndex, colIndex);
            td.dataset.cellId = newCellId;
            td.dataset.col = colIndex;
            const content = td.querySelector('.cell-content');
            if (content) content.dataset.cellId = newCellId;
        });
    });
}

// Delete sheet
window.deleteSheet = function(sheetId) {
    // إغلاق قائمة التبويب أولاً
    document.querySelectorAll('.tab-context-menu').forEach(m => m.remove());
    showDeleteConfirmModal(sheetId);
};

function showDeleteConfirmModal(sheetId) {
    const modal = document.createElement('div');
    modal.className = 'excel-modal show';
    modal.innerHTML = `
        <div class="modal-content">
            <h3>🗑️ تأكيد الحذف</h3>
            <p style="margin-bottom: 20px; color: #666;">هل تريد حذف هذا التبويب وجميع محتوياته؟</p>
            <div class="modal-buttons">
                <button class="delete-btn" onclick="confirmDeleteSheet(${sheetId}); this.closest('.excel-modal').remove();">🗑️ حذف</button>
                <button onclick="this.closest('.excel-modal').remove();">إلغاء</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

window.confirmDeleteSheet = function(sheetId) {
    // إغلاق القائمة فوراً
    const modal = document.querySelector('.excel-modal');
    if (modal) modal.remove();
    
    // Delete from server
    if (socket) {
        socket.emit('excel:delete-tab', { sheetId });
    }
    
    // Delete from local storage
    sheets.delete(sheetId);
    
    // Remove tab from UI
    const tab = document.querySelector(`.excel-tab[data-sheet-id="${sheetId}"]`);
    if (tab) tab.remove();
    
    // Clear cells if this is the current sheet
    if (currentSheetId === sheetId) {
        cells = {};
        document.querySelectorAll('.cell-content').forEach(content => {
            content.textContent = '';
            content.style.cssText = '';
        });
        document.querySelectorAll('td[data-cell-id]').forEach(cell => {
            cell.colSpan = 1;
            cell.rowSpan = 1;
            cell.style.display = '';
        });
        mergedCells.clear();
    }
    
    // Create new sheet if no sheets left
    if (sheets.size === 0) {
        sheetCounter++;
        const newSheetId = sheetCounter;
        sheets.set(newSheetId, { id: newSheetId, name: `Sheet${sheetCounter}`, cells: {}, color: null });
        
        const tabsContainer = document.getElementById('excel-tabs');
        const newTab = document.createElement('div');
        newTab.className = 'excel-tab active';
        newTab.dataset.sheetId = newSheetId;
        newTab.innerHTML = `<span class="tab-name">Sheet${sheetCounter}</span><button class="tab-menu-btn">⋮</button>`;
        tabsContainer.insertBefore(newTab, document.getElementById('excel-add-tab'));
        
        currentSheetId = newSheetId;
        cells = {};
    } else if (currentSheetId === sheetId) {
        // Switch to first available sheet
        const firstSheet = sheets.keys().next().value;
        switchToSheet(firstSheet);
    }
};

window.closeDeleteModal = function() {
    const modal = document.querySelector('.excel-modal');
    if (modal) modal.remove();
};

// Format painter
let copiedFormat = null;
function copyFormat() {
    if (!selectedCell) return;
    const cellId = selectedCell.dataset.cellId;
    copiedFormat = JSON.parse(JSON.stringify(cells[cellId]?.format || {}));
    showSaveStatus('✓ تم نسخ التنسيق - اضغط على الخلية المستهدفة', '#4caf50');
    document.getElementById('excel-format-painter').style.background = '#4caf50';
}

// Apply copied format on cell click
function applyFormatPainter(cell) {
    if (!copiedFormat) return;
    const cellId = cell.dataset.cellId;
    if (!cells[cellId]) cells[cellId] = { value: '', displayValue: '', format: {}, mergeInfo: {} };
    cells[cellId].format = JSON.parse(JSON.stringify(copiedFormat));
    
    const content = cell.querySelector('.cell-content');
    Object.keys(copiedFormat).forEach(prop => {
        if (prop === 'verticalAlign') {
            const alignMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
            content.style.alignItems = alignMap[copiedFormat[prop]] || 'center';
        } else if (prop === 'textAlign') {
            const justifyMap = { right: 'flex-start', center: 'center', left: 'flex-end' };
            content.style.justifyContent = justifyMap[copiedFormat[prop]] || 'flex-start';
        } else {
            content.style[prop] = copiedFormat[prop];
        }
    });
    
    if (socket) {
        socket.emit('excel:format', {
            cellId,
            format: cells[cellId].format,
            mergeInfo: cells[cellId].mergeInfo || {},
            sheetId: currentSheetId,
            userId: socket.id
        });
    }
    
    copiedFormat = null;
    document.getElementById('excel-format-painter').style.background = '';
    showSaveStatus('✓ تم تطبيق التنسيق', '#4caf50');
    setTimeout(() => showLastModified(), 2000);
}

// Borders menu
let borderColor = '#000000';
let borderWidth = '2';

function showBordersMenu() {
    if (!selectedCells.length) return;
    const menu = document.createElement('div');
    menu.className = 'excel-context-menu';
    menu.style.left = '50%';
    menu.style.top = '150px';
    menu.style.transform = 'translateX(-50%)';
    menu.style.minWidth = '220px';
    menu.style.maxHeight = '400px';
    menu.style.overflowY = 'auto';
    menu.innerHTML = `
        <div style="padding:12px; background:#f8f9fa; border-bottom:2px solid #ddd; font-weight:bold; text-align:center;">
            حدود الخلية
        </div>
        <div style="padding:10px; border-bottom:1px solid #eee;">
            <label style="font-size:13px; font-weight:600; display:block; margin-bottom:5px;">🎨 اللون:</label>
            <input type="color" id="border-color-picker" value="${borderColor}" style="width:100%; height:35px; border:1px solid #ddd; border-radius:4px; cursor:pointer;">
        </div>
        <div style="padding:10px; border-bottom:1px solid #eee;">
            <label style="font-size:13px; font-weight:600; display:block; margin-bottom:5px;">📏 السماكة:</label>
            <select id="border-width-select" style="width:100%; padding:8px; border:1px solid #ddd; border-radius:4px; font-size:13px; cursor:pointer;">
                <option value="1" ${borderWidth==='1'?'selected':''}>1px - رفيع</option>
                <option value="2" ${borderWidth==='2'?'selected':''}>2px - متوسط</option>
                <option value="3" ${borderWidth==='3'?'selected':''}>3px - سميك</option>
                <option value="4" ${borderWidth==='4'?'selected':''}>4px - سميك جدا</option>
            </select>
        </div>
        <div style="padding:5px;">
            <button onclick="applyBorderAndClose('all')" style="width:100%; margin:3px 0;"><i class="fas fa-border-all"></i> جميع الحدود</button>
            <button onclick="applyBorderAndClose('outer')" style="width:100%; margin:3px 0;"><i class="fas fa-border-style"></i> الحدود الخارجية</button>
            <button onclick="applyBorderAndClose('top')" style="width:100%; margin:3px 0;"><i class="fas fa-minus"></i> الحد العلوي</button>
            <button onclick="applyBorderAndClose('bottom')" style="width:100%; margin:3px 0;"><i class="fas fa-minus"></i> الحد السفلي</button>
            <button onclick="applyBorderAndClose('left')" style="width:100%; margin:3px 0;"><i class="fas fa-grip-lines-vertical"></i> الحد الأيسر</button>
            <button onclick="applyBorderAndClose('right')" style="width:100%; margin:3px 0;"><i class="fas fa-grip-lines-vertical"></i> الحد الأيمن</button>
            <button onclick="applyBorderAndClose('none')" style="width:100%; margin:3px 0; background:#ff6b6b;"><i class="fas fa-border-none"></i> بدون حدود</button>
        </div>
    `;
    document.body.appendChild(menu);
    window.currentBorderMenu = menu;
    
    // Update border settings on change
    document.getElementById('border-color-picker').addEventListener('change', (e) => {
        e.stopPropagation();
        borderColor = e.target.value;
    });
    document.getElementById('border-width-select').addEventListener('change', (e) => {
        e.stopPropagation();
        borderWidth = e.target.value;
    });
    
    setTimeout(() => {
        document.addEventListener('click', (e) => {
            if (!menu.contains(e.target)) menu.remove();
        }, { once: true });
    }, 100);
}

window.applyBorderAndClose = function(type) {
    applyBorder(type);
    if (window.currentBorderMenu) {
        window.currentBorderMenu.remove();
        window.currentBorderMenu = null;
    }
};

function applyBorder(type) {
    const borderStyle = `${borderWidth}px solid ${borderColor}`;
    
    selectedCells.forEach(cell => {
        const cellId = cell.dataset.cellId;
        if (!cells[cellId]) cells[cellId] = { value: '', displayValue: '', format: {}, mergeInfo: {} };
        if (!cells[cellId].format) cells[cellId].format = {};
        
        if (type === 'all') {
            cell.style.border = borderStyle;
            cells[cellId].format.border = borderStyle;
        } else if (type === 'outer') {
            cell.style.border = borderStyle;
            cells[cellId].format.border = borderStyle;
        } else if (type === 'top') {
            cell.style.borderTop = borderStyle;
            cells[cellId].format.borderTop = borderStyle;
        } else if (type === 'bottom') {
            cell.style.borderBottom = borderStyle;
            cells[cellId].format.borderBottom = borderStyle;
        } else if (type === 'left') {
            cell.style.borderLeft = borderStyle;
            cells[cellId].format.borderLeft = borderStyle;
        } else if (type === 'right') {
            cell.style.borderRight = borderStyle;
            cells[cellId].format.borderRight = borderStyle;
        } else if (type === 'none') {
            cell.style.border = 'none';
            delete cells[cellId].format.border;
            delete cells[cellId].format.borderTop;
            delete cells[cellId].format.borderBottom;
            delete cells[cellId].format.borderLeft;
            delete cells[cellId].format.borderRight;
        }
        
        // Save to server
        if (socket) {
            socket.emit('excel:format', {
                cellId,
                format: cells[cellId].format,
                mergeInfo: cells[cellId].mergeInfo || {},
                sheetId: currentSheetId,
                userId: socket.id
            });
        }
    });
    
    showSaveStatus('✓ تم تطبيق الحدود', '#4caf50');
    setTimeout(() => showLastModified(), 2000);
};

// Decimal places
function increaseDecimal() {
    if (!selectedCell) return;
    const cellId = selectedCell.dataset.cellId;
    const value = parseFloat(cells[cellId]?.value || 0);
    if (isNaN(value)) return;
    
    const currentDecimals = (cells[cellId]?.value?.split('.')[1] || '').length;
    const newValue = value.toFixed(currentDecimals + 1);
    updateCell(selectedCell, newValue);
}

function decreaseDecimal() {
    if (!selectedCell) return;
    const cellId = selectedCell.dataset.cellId;
    const value = parseFloat(cells[cellId]?.value || 0);
    if (isNaN(value)) return;
    
    const currentDecimals = Math.max(0, (cells[cellId]?.value?.split('.')[1] || '').length - 1);
    const newValue = value.toFixed(currentDecimals);
    updateCell(selectedCell, newValue);
}

// Filter
let filterActive = false;
function createFilter() {
    if (!selectedCell) return;
    filterActive = !filterActive;
    const btn = document.getElementById('excel-filter');
    
    if (filterActive) {
        btn.style.background = '#4caf50';
        showSaveStatus('✓ تم تفعيل الفلتر - انقر على رأس العمود للفلترة', '#4caf50');
        addFilterIcons();
    } else {
        btn.style.background = '';
        removeFilterIcons();
        showLastModified();
    }
}

function addFilterIcons() {
    document.querySelectorAll('th[data-col]').forEach(th => {
        if (!th.querySelector('.filter-icon')) {
            const icon = document.createElement('span');
            icon.className = 'filter-icon';
            icon.innerHTML = ' ▼';
            icon.style.cursor = 'pointer';
            icon.onclick = (e) => {
                e.stopPropagation();
                showFilterMenu(parseInt(th.dataset.col));
            };
            th.appendChild(icon);
        }
    });
}

function removeFilterIcons() {
    document.querySelectorAll('.filter-icon').forEach(icon => icon.remove());
}

function showFilterMenu(col) {
    const values = new Set();
    for (let row = 0; row < ROWS; row++) {
        const cellId = getCellId(row, col);
        const value = cells[cellId]?.displayValue || cells[cellId]?.value || '';
        if (value) values.add(value);
    }
    
    const menu = document.createElement('div');
    menu.className = 'excel-context-menu';
    menu.style.left = '50%';
    menu.style.top = '150px';
    menu.style.maxHeight = '300px';
    menu.style.overflowY = 'auto';
    menu.innerHTML = '<div style="padding:8px; font-weight:bold;">فلترة حسب:</div>';
    
    values.forEach(value => {
        const btn = document.createElement('button');
        btn.textContent = value;
        btn.onclick = () => {
            filterColumn(col, value);
            menu.remove();
        };
        menu.appendChild(btn);
    });
    
    const clearBtn = document.createElement('button');
    clearBtn.innerHTML = '<i class="fas fa-times"></i> إلغاء الفلتر';
    clearBtn.onclick = () => {
        clearFilter();
        menu.remove();
    };
    menu.appendChild(clearBtn);
    
    document.body.appendChild(menu);
    setTimeout(() => {
        document.addEventListener('click', () => menu.remove(), { once: true });
    }, 0);
}

function filterColumn(col, value) {
    document.querySelectorAll('tbody tr').forEach(tr => {
        const cell = tr.querySelector(`td[data-col="${col}"]`);
        const cellValue = cells[cell?.dataset.cellId]?.displayValue || cells[cell?.dataset.cellId]?.value || '';
        tr.style.display = cellValue === value ? '' : 'none';
    });
}

function clearFilter() {
    document.querySelectorAll('tbody tr').forEach(tr => {
        tr.style.display = '';
    });
}
