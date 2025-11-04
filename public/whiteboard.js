// Whiteboard Interactive System
class Whiteboard {
    constructor() {
        this.container = document.getElementById('whiteboardContainer');
        this.canvas = document.getElementById('whiteboardCanvas');
        this.currentTool = 'select';
        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;
        this.isPanning = false;
        this.elements = new Map();
        this.selectedElement = null;
        this.draggedElement = null;
        this.dragOffset = { x: 0, y: 0 };
        this.arrowStart = null;
        this.isPanningCanvas = false;
        this.panStartX = 0;
        this.panStartY = 0;
        this.scrollStartX = 0;
        this.scrollStartY = 0;
        this.colors = ['#FFE066', '#FF6B9D', '#C44569', '#A8E6CF', '#FFD93D', '#6BCF7F', '#95E1D3'];
        
        this.init();
    }
    
    init() {

        this.setupEventListeners();
        this.loadElements();
        // Set default tool to select
        setTimeout(() => {
            const selectBtn = document.querySelector('.wb-tool-btn[data-tool="select"]');
            if (selectBtn) {
                selectBtn.classList.add('active');

            } else {

            }
        }, 100);

    }
    
    setupEventListeners() {
        // Tool buttons
        document.querySelectorAll('.wb-tool-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                
                const newTool = btn.dataset.tool;

                
                document.querySelectorAll('.wb-tool-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.currentTool = newTool;
                this.selectedElement = null;
                this.updateSelection();
                this.arrowStart = null;
                this.removeTempArrow();
                
                if (this.currentTool === 'arrow') {
                    this.showConnectionPoints();
                } else {
                    this.hideConnectionPoints();
                }
            });
        });
        
        // Canvas events
        this.canvas.addEventListener('mousedown', this.handleMouseDown.bind(this));
        this.canvas.addEventListener('mousemove', this.handleMouseMove.bind(this));
        this.canvas.addEventListener('mouseup', this.handleMouseUp.bind(this));
        this.container.addEventListener('mousedown', this.handleContainerMouseDown.bind(this));
        this.container.addEventListener('mousemove', this.handleContainerMouseMove.bind(this));
        this.container.addEventListener('mouseup', this.handleContainerMouseUp.bind(this));
        this.container.addEventListener('mouseleave', this.handleContainerMouseUp.bind(this));
        
        // Touch events for mobile
        this.canvas.addEventListener('touchstart', this.handleTouchStart.bind(this), { passive: false });
        this.canvas.addEventListener('touchmove', this.handleTouchMove.bind(this), { passive: false });
        this.canvas.addEventListener('touchend', this.handleTouchEnd.bind(this), { passive: false });
        this.container.addEventListener('touchstart', this.handleContainerTouchStart.bind(this), { passive: false });
        this.container.addEventListener('touchmove', this.handleContainerTouchMove.bind(this), { passive: false });
        this.container.addEventListener('touchend', this.handleContainerTouchEnd.bind(this), { passive: false });
        
        // Zoom controls
        document.getElementById('zoomIn').addEventListener('click', () => this.setZoom(this.zoom + 0.1));
        document.getElementById('zoomOut').addEventListener('click', () => this.setZoom(this.zoom - 0.1));
        document.getElementById('zoomReset').addEventListener('click', () => this.setZoom(1));
        
        // Template buttons
        document.getElementById('saveTemplate')?.addEventListener('click', () => {
            this.saveAsTemplate();
        });
        
        document.getElementById('loadTemplate')?.addEventListener('click', () => {
            this.showTemplates();
        });
        
        // Clear button
        document.getElementById('clearWhiteboard').addEventListener('click', () => {
            if (confirm('هل تريد مسح السبورة؟')) {
                this.clearAndSync();
            }
        });
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedElement) {
                const activeElement = document.activeElement;
                if (activeElement && (activeElement.classList.contains('sticky-note') || activeElement.classList.contains('text-box')) && activeElement.contentEditable === 'true') {
                    return;
                }
                e.preventDefault();
                this.deleteElement(this.selectedElement);
            }
        });
        
        // Socket events
        socket.on('whiteboard:element:add', (data) => {
            if (data.userId !== socket.id) {
                this.addElementFromData(data.element);
                
                // If it's an arrow, render it after a delay
                if (data.element.type === 'arrow') {
                    setTimeout(() => {
                        this.renderArrow(data.element);
                    }, 100);
                }
            }
        });
        
        socket.on('whiteboard:element:update', (data) => {
            if (data.userId !== socket.id) {
                this.updateElementFromData(data.element);
            }
        });
        
        socket.on('whiteboard:element:delete', (data) => {
            if (data.userId !== socket.id) {
                this.removeElementById(data.elementId);
            }
        });
        
        socket.on('whiteboard:clear', () => {
            this.elements.clear();
            this.canvas.innerHTML = '';
        });
        
        socket.on('whiteboard:init', (elements) => {
            this.elements.clear();
            this.canvas.innerHTML = '';
            elements.forEach(el => this.addElementFromData(el));
            
            // Render arrows after all elements are loaded
            setTimeout(() => {
                elements.forEach(el => {
                    if (el.type === 'arrow') {
                        this.renderArrow(el);
                    }
                });
            }, 100);
        });
    }
    
    handleMouseDown(e) {
        // Check if clicking on connection point
        if (e.target.classList.contains('connection-point')) {
            e.stopPropagation();
            const pointId = e.target.id;
            const parts = pointId.split('-');
            const elementId = parts.slice(1, -1).join('-');
            const pointIndex = parts[parts.length - 1];
            
            if (!this.arrowStart) {
                this.arrowStart = { elementId, pointIndex };
                const element = this.elements.get(elementId);
                if (element) {
                    const point = this.getPointPosition(element, parseInt(pointIndex));
                    this.tempArrowLine = { fromId: elementId, x: point.x, y: point.y };
                }
            } else if (this.arrowStart.elementId !== elementId) {
                this.createArrow(this.arrowStart.elementId, elementId);
                this.arrowStart = null;
                this.removeTempArrow();
            } else {
                this.arrowStart = null;
                this.removeTempArrow();
            }
            return;
        }
        
        // Check if clicking on existing element
        if (e.target.classList.contains('sticky-note') || e.target.classList.contains('text-box')) {
            const rect = this.canvas.getBoundingClientRect();
            const x = (e.clientX - rect.left - this.panX) / this.zoom;
            const y = (e.clientY - rect.top - this.panY) / this.zoom;
            const element = this.getElementAt(x, y);
            
            if (element) {
                this.selectedElement = element.id;
                this.draggedElement = element;
                this.dragOffset = { x: x - element.x, y: y - element.y };
                this.updateSelection();
                
                // Enable editing immediately
                e.target.contentEditable = true;
                if (e.target.innerText === 'ملاحظة جديدة...') {
                    e.target.innerText = '';
                }
                e.target.focus();
            }
            return;
        }
        
        const rect = this.canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left - this.panX) / this.zoom;
        const y = (e.clientY - rect.top - this.panY) / this.zoom;
        

        
        if (this.currentTool === 'sticky') {
            this.createStickyNote(x, y);
        } else if (this.currentTool === 'text') {
            this.createTextBox(x, y);
        } else if (this.currentTool === 'select') {
            this.selectedElement = null;
            this.updateSelection();
        }
    }
    
    handleMouseMove(e) {
        const rect = this.canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left - this.panX) / this.zoom;
        const y = (e.clientY - rect.top - this.panY) / this.zoom;
        
        if (this.draggedElement) {
            this.draggedElement.x = x - this.dragOffset.x;
            this.draggedElement.y = y - this.dragOffset.y;
            this.updateElementPosition(this.draggedElement);
            this.emitElementUpdate(this.draggedElement);
        } else if (this.tempArrowLine) {
            this.drawTempArrow(x, y);
        }
    }
    
    handleMouseUp(e) {
        this.draggedElement = null;
    }
    
    handleTouchStart(e) {
        if (e.target.classList.contains('connection-point') || 
            e.target.classList.contains('sticky-note') || 
            e.target.classList.contains('text-box')) {
            const touch = e.touches[0];
            const mouseEvent = { clientX: touch.clientX, clientY: touch.clientY, target: e.target };
            this.handleMouseDown(mouseEvent);
        } else {
            e.preventDefault();
            const touch = e.touches[0];
            const rect = this.canvas.getBoundingClientRect();
            const x = (touch.clientX - rect.left - this.panX) / this.zoom;
            const y = (touch.clientY - rect.top - this.panY) / this.zoom;
            
            if (this.currentTool === 'sticky') {
                this.createStickyNote(x, y);
            } else if (this.currentTool === 'text') {
                this.createTextBox(x, y);
            } else {
                const mouseEvent = { clientX: touch.clientX, clientY: touch.clientY, target: e.target };
                this.handleMouseDown(mouseEvent);
            }
        }
    }
    
    handleTouchMove(e) {
        if (this.draggedElement) {
            e.preventDefault();
            const touch = e.touches[0];
            const mouseEvent = { clientX: touch.clientX, clientY: touch.clientY };
            this.handleMouseMove(mouseEvent);
        }
    }
    
    handleTouchEnd(e) {
        this.handleMouseUp(e);
    }
    
    handleContainerTouchStart(e) {
        const touch = e.touches[0];
        const mouseEvent = { clientX: touch.clientX, clientY: touch.clientY, target: e.target, preventDefault: () => e.preventDefault() };
        this.handleContainerMouseDown(mouseEvent);
    }
    
    handleContainerTouchMove(e) {
        if (this.isPanningCanvas) {
            e.preventDefault();
            const touch = e.touches[0];
            const mouseEvent = { clientX: touch.clientX, clientY: touch.clientY, preventDefault: () => e.preventDefault() };
            this.handleContainerMouseMove(mouseEvent);
        }
    }
    
    handleContainerTouchEnd(e) {
        this.handleContainerMouseUp(e);
    }
    
    handleContainerMouseDown(e) {
        if (e.target === this.container || e.target === this.canvas) {
            const element = this.getElementAt(
                (e.clientX - this.canvas.getBoundingClientRect().left - this.panX) / this.zoom,
                (e.clientY - this.canvas.getBoundingClientRect().top - this.panY) / this.zoom
            );
            
            if (!element && !e.target.classList.contains('connection-point')) {
                this.isPanningCanvas = true;
                this.panStartX = e.clientX;
                this.panStartY = e.clientY;
                this.scrollStartX = this.container.scrollLeft;
                this.scrollStartY = this.container.scrollTop;
                this.container.style.cursor = 'grabbing';
                e.preventDefault();
            }
        }
    }
    
    handleContainerMouseMove(e) {
        if (this.isPanningCanvas) {
            const dx = e.clientX - this.panStartX;
            const dy = e.clientY - this.panStartY;
            
            this.container.scrollLeft = this.scrollStartX - dx;
            this.container.scrollTop = this.scrollStartY - dy;
            e.preventDefault();
        }
    }
    
    handleContainerMouseUp(e) {
        if (this.isPanningCanvas) {
            this.isPanningCanvas = false;
            this.container.style.cursor = '';
        }
    }
    
    getElementAt(x, y) {
        for (let [id, element] of this.elements) {
            if (element.type === 'sticky' || element.type === 'text') {
                const div = document.getElementById(element.id);
                const width = div ? div.offsetWidth : (element.width || 150);
                const height = div ? div.offsetHeight : (element.height || 40);
                
                if (x >= element.x && x <= element.x + width &&
                    y >= element.y && y <= element.y + height) {
                    return element;
                }
            }
        }
        return null;
    }
    
    createStickyNote(x, y) {
        const id = this.generateId();
        const color = this.colors[Math.floor(Math.random() * this.colors.length)];
        const element = {
            id,
            type: 'sticky',
            x,
            y,
            width: 200,
            height: 200,
            color,
            text: 'ملاحظة جديدة...',
            userId: socket.id
        };
        
        this.addElement(element);
        this.emitElementAdd(element);
    }
    
    createTextBox(x, y) {
        const id = this.generateId();
        const element = {
            id,
            type: 'text',
            x,
            y,
            text: 'نص...',
            fontSize: 16,
            userId: socket.id
        };
        
        this.addElement(element);
        this.emitElementAdd(element);
    }
    
    createArrow(fromId, toId) {
        const id = this.generateId();
        const element = {
            id,
            type: 'arrow',
            fromId,
            toId,
            userId: socket.id
        };
        
        this.addElement(element);
        this.emitElementAdd(element);
    }
    
    addElement(element) {
        this.elements.set(element.id, element);
        this.renderElement(element);
    }
    
    addElementFromData(element) {
        this.elements.set(element.id, element);
        if (element.type === 'arrow') {
            // Don't render arrow immediately, wait for elements to be in DOM
            return;
        }
        this.renderElement(element);
    }
    
    renderElement(element) {
        if (element.type === 'sticky') {
            this.renderStickyNote(element);
        } else if (element.type === 'text') {
            this.renderTextBox(element);
        } else if (element.type === 'arrow') {
            this.renderArrow(element);
        }
    }
    
    renderStickyNote(element) {
        let div = document.getElementById(element.id);
        if (!div) {
            div = document.createElement('div');
            div.id = element.id;
            div.className = 'sticky-note';
            div.contentEditable = false;
            div.addEventListener('input', (e) => {
                element.text = e.target.innerText;
                this.emitElementUpdate(element);
            });
            div.addEventListener('click', (e) => {
                e.stopPropagation();
                div.contentEditable = true;
                if (div.innerText === 'ملاحظة جديدة...') {
                    div.innerText = '';
                }
                div.focus();
            });
            div.addEventListener('blur', () => {
                div.contentEditable = false;
            });
            this.canvas.appendChild(div);
        }
        
        div.style.left = element.x + 'px';
        div.style.top = element.y + 'px';
        div.style.width = element.width + 'px';
        div.style.height = element.height + 'px';
        div.style.backgroundColor = element.color;
        div.innerText = element.text;
    }
    
    renderTextBox(element) {
        let div = document.getElementById(element.id);
        if (!div) {
            div = document.createElement('div');
            div.id = element.id;
            div.className = 'text-box';
            div.contentEditable = false;
            div.addEventListener('input', (e) => {
                element.text = e.target.innerText;
                this.emitElementUpdate(element);
            });
            div.addEventListener('click', (e) => {
                e.stopPropagation();
                div.contentEditable = true;
                div.focus();
            });
            div.addEventListener('blur', () => {
                div.contentEditable = false;
                const el = this.elements.get(element.id);
                if (el && div.offsetWidth && div.offsetHeight) {
                    el.width = div.offsetWidth;
                    el.height = div.offsetHeight;
                }
            });
            this.canvas.appendChild(div);
        }
        
        div.style.left = element.x + 'px';
        div.style.top = element.y + 'px';
        div.style.fontSize = (element.fontSize || 16) + 'px';
        div.innerText = element.text;
        div.style.width = 'auto';
        div.style.height = 'auto';
        
        // Update element dimensions after render
        setTimeout(() => {
            if (div.offsetWidth && div.offsetHeight) {
                element.width = div.offsetWidth;
                element.height = div.offsetHeight;
            }
        }, 0);
    }
    
    renderArrow(element) {
        const fromEl = this.elements.get(element.fromId);
        const toEl = this.elements.get(element.toId);
        
        if (!fromEl || !toEl) return;
        
        let svg = document.getElementById(element.id);
        const isNew = !svg;
        if (isNew) {
            svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.id = element.id;
            svg.setAttribute('class', 'arrow-line');
            svg.style.position = 'absolute';
            svg.style.cursor = 'pointer';
            svg.style.zIndex = '10';
            this.canvas.appendChild(svg);
        }
        
        if (isNew) {
            svg.addEventListener('click', (e) => {
                e.stopPropagation();
                this.selectArrow(element.id);
            });
        }
        
        const from = this.getConnectionPoint(fromEl, toEl);
        const to = this.getConnectionPoint(toEl, fromEl);
        const x1 = from.x;
        const y1 = from.y;
        const x2 = to.x;
        const y2 = to.y;
        
        const minX = Math.min(x1, x2);
        const minY = Math.min(y1, y2);
        const maxX = Math.max(x1, x2);
        const maxY = Math.max(y1, y2);
        
        svg.style.left = minX + 'px';
        svg.style.top = minY + 'px';
        svg.style.width = (maxX - minX + 20) + 'px';
        svg.style.height = (maxY - minY + 20) + 'px';
        
        const localX1 = x1 - minX;
        const localY1 = y1 - minY;
        const localX2 = x2 - minX;
        const localY2 = y2 - minY;
        
        const isSelected = this.selectedElement === element.id;
        const isDarkTheme = !document.body.hasAttribute('data-theme') || document.body.getAttribute('data-theme') !== 'light';
        const strokeColor = isSelected ? '#667eea' : (isDarkTheme ? 'rgba(255, 255, 255, 0.7)' : '#333');
        const strokeWidth = isSelected ? '3' : '2';
        
        svg.innerHTML = `
            <defs>
                <marker id="arrowhead-${element.id}" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto">
                    <polygon points="0 0, 10 3, 0 6" fill="${strokeColor}" />
                </marker>
            </defs>
            <line x1="${localX1}" y1="${localY1}" x2="${localX2}" y2="${localY2}" 
                  stroke="transparent" stroke-width="15" style="pointer-events: stroke;" />
            <line x1="${localX1}" y1="${localY1}" x2="${localX2}" y2="${localY2}" 
                  stroke="${strokeColor}" stroke-width="${strokeWidth}" marker-end="url(#arrowhead-${element.id})" style="pointer-events: none;" />
        `;
    }
    
    updateElementPosition(element) {
        const div = document.getElementById(element.id);
        if (div) {
            div.style.left = element.x + 'px';
            div.style.top = element.y + 'px';
        }
        
        // Update delete button position
        const deleteBtn = document.getElementById('wb-delete-' + element.id);
        if (deleteBtn) {
            deleteBtn.style.top = (element.y - 15) + 'px';
            deleteBtn.style.left = (element.x - 15) + 'px';
        }
        
        // Update connected arrows
        this.elements.forEach(el => {
            if (el.type === 'arrow' && (el.fromId === element.id || el.toId === element.id)) {
                this.renderArrow(el);
            }
        });
        
        // Update connection points if arrow tool is active
        if (this.currentTool === 'arrow') {
            this.showConnectionPoints();
        }
    }
    
    updateElementFromData(element) {
        const existing = this.elements.get(element.id);
        if (existing) {
            Object.assign(existing, element);
            
            if (element.type === 'sticky' || element.type === 'text') {
                const div = document.getElementById(element.id);
                if (div) {
                    div.style.left = element.x + 'px';
                    div.style.top = element.y + 'px';
                    if (element.text !== undefined) {
                        div.innerText = element.text;
                    }
                }
                
                // Update connected arrows
                this.elements.forEach(el => {
                    if (el.type === 'arrow' && (el.fromId === element.id || el.toId === element.id)) {
                        this.renderArrow(el);
                    }
                });
            }
        }
    }
    
    updateSelection() {
        document.querySelectorAll('.sticky-note, .text-box').forEach(el => {
            el.classList.remove('selected');
            const deleteBtn = el.querySelector('.wb-delete-btn');
            if (deleteBtn) deleteBtn.remove();
        });
        
        if (this.selectedElement) {
            const el = document.getElementById(this.selectedElement);
            if (el) {
                el.classList.add('selected');
                
                // Add delete button outside element
                if (!document.getElementById('wb-delete-' + this.selectedElement)) {
                    const deleteBtn = document.createElement('button');
                    deleteBtn.id = 'wb-delete-' + this.selectedElement;
                    deleteBtn.className = 'wb-delete-btn';
                    deleteBtn.innerHTML = '<i class="fas fa-trash"></i>';
                    deleteBtn.style.cssText = 'position:absolute;top:' + (el.offsetTop - 15) + 'px;left:' + (el.offsetLeft - 15) + 'px;background:#ff6b6b;color:white;border:none;border-radius:50%;width:35px;height:35px;cursor:pointer;z-index:1000;font-size:14px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.3);';
                    const elementId = this.selectedElement;
                    deleteBtn.addEventListener('mousedown', (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                    });
                    deleteBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        this.deleteElement(elementId);
                    });
                    deleteBtn.addEventListener('touchend', (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        this.deleteElement(elementId);
                    });
                    this.canvas.appendChild(deleteBtn);
                }
            }
        }
    }
    
    deleteElement(elementId) {
        this.removeElementById(elementId);
        socket.emit('whiteboard:element:delete', { elementId, userId: socket.id });
    }
    
    removeElementById(elementId) {
        const element = this.elements.get(elementId);
        if (element) {
            // Remove connected arrows
            this.elements.forEach((el, id) => {
                if (el.type === 'arrow' && (el.fromId === elementId || el.toId === elementId)) {
                    const arrowEl = document.getElementById(id);
                    if (arrowEl) arrowEl.remove();
                    this.elements.delete(id);
                }
            });
            
            const div = document.getElementById(elementId);
            if (div) div.remove();
            
            const deleteBtn = document.getElementById('wb-delete-' + elementId);
            if (deleteBtn) deleteBtn.remove();
            
            this.elements.delete(elementId);
        }
    }
    
    setZoom(newZoom) {
        this.zoom = Math.max(0.5, Math.min(2, newZoom));
        this.canvas.style.transform = `scale(${this.zoom}) translate(${this.panX}px, ${this.panY}px)`;
        document.getElementById('zoomLevel').textContent = Math.round(this.zoom * 100) + '%';
    }
    
    saveAsTemplate() {
        const name = prompt('اسم النموذج:');
        if (!name) return;
        
        const elements = [];
        this.elements.forEach(el => elements.push(el));
        
        const user = JSON.parse(localStorage.getItem('user'));
        socket.emit('whiteboard:save-template', { name, elements, userId: user?.id });
        
        socket.once('whiteboard:template-saved', (result) => {
            if (result.success) {
                alert('تم حفظ النموذج!');
            } else {
                alert('خطأ في حفظ النموذج');
            }
        });
    }
    
    showTemplates() {
        const modal = document.getElementById('templates-modal');
        const list = document.getElementById('templates-list');
        
        list.innerHTML = '<div style="text-align:center;padding:20px;color:#999;">جاري التحميل...</div>';
        modal.classList.add('show');
        
        socket.emit('whiteboard:get-templates');
        
        socket.once('whiteboard:templates-list', (templates) => {
            if (templates.length === 0) {
                list.innerHTML = '<div style="text-align:center;padding:20px;color:#999;">لا توجد نماذج محفوظة</div>';
            } else {
                list.innerHTML = templates.map(t => `
                    <div class="template-item">
                        <div class="template-info">
                            <div class="template-name">${t.name}</div>
                            <div class="template-date">${new Date(t.created_at).toLocaleDateString('ar-EG')}</div>
                        </div>
                        <div class="template-actions">
                            <button onclick="whiteboardInstance.loadTemplate(${t.id})" class="template-load-btn">تحميل</button>
                            <button onclick="whiteboardInstance.deleteTemplate(${t.id})" class="template-delete-btn">حذف</button>
                        </div>
                    </div>
                `).join('');
            }
        });
    }
    
    loadTemplate(id) {
        if (!confirm('هل تريد تحميل هذا النموذج؟ سيتم مسح المحتوى الحالي.')) return;
        
        socket.emit('whiteboard:get-templates');
        
        socket.once('whiteboard:templates-list', (templates) => {
            const template = templates.find(t => t.id === id);
            
            if (template) {
                this.clearAndSync();
                
                setTimeout(() => {
                    const elements = JSON.parse(template.elements);
                    
                    // Add non-arrow elements first
                    elements.forEach(el => {
                        if (el.type !== 'arrow') {
                            this.addElement(el);
                            this.emitElementAdd(el);
                        }
                    });
                    
                    // Add arrows after a delay
                    setTimeout(() => {
                        elements.forEach(el => {
                            if (el.type === 'arrow') {
                                this.addElement(el);
                                this.emitElementAdd(el);
                                this.renderArrow(el);
                            }
                        });
                    }, 100);
                }, 300);
                
                document.getElementById('templates-modal').classList.remove('show');
            }
        });
    }
    
    deleteTemplate(id) {
        if (confirm('هل تريد حذف هذا النموذج؟')) {
            socket.emit('whiteboard:delete-template', id);
            setTimeout(() => this.showTemplates(), 300);
        }
    }
    
    applyTemplate(templateName) {
        if (templateName === 'mindmap') {
            this.createMindMap();
        } else if (templateName === 'flowchart') {
            this.createFlowchart();
        } else if (templateName === 'kanban') {
            this.createKanban();
        }
    }
    
    createMindMap() {
        const center = { x: 400, y: 300 };
        const centerNote = {
            id: this.generateId(),
            type: 'sticky',
            x: center.x - 100,
            y: center.y - 100,
            width: 200,
            height: 200,
            color: '#FFE066',
            text: 'الفكرة الرئيسية',
            userId: socket.id
        };
        this.addElement(centerNote);
        this.emitElementAdd(centerNote);
        
        const angles = [0, 60, 120, 180, 240, 300];
        angles.forEach((angle, i) => {
            const rad = angle * Math.PI / 180;
            const x = center.x + Math.cos(rad) * 300 - 100;
            const y = center.y + Math.sin(rad) * 300 - 100;
            
            const note = {
                id: this.generateId(),
                type: 'sticky',
                x,
                y,
                width: 200,
                height: 200,
                color: this.colors[i % this.colors.length],
                text: `فكرة ${i + 1}`,
                userId: socket.id
            };
            this.addElement(note);
            this.emitElementAdd(note);
            
            const arrow = {
                id: this.generateId(),
                type: 'arrow',
                fromId: centerNote.id,
                toId: note.id,
                userId: socket.id
            };
            this.addElement(arrow);
            this.emitElementAdd(arrow);
        });
    }
    
    createFlowchart() {
        const steps = ['البداية', 'الخطوة 1', 'الخطوة 2', 'النهاية'];
        let y = 100;
        let prevId = null;
        
        steps.forEach((text, i) => {
            const note = {
                id: this.generateId(),
                type: 'sticky',
                x: 350,
                y,
                width: 200,
                height: 150,
                color: this.colors[i % this.colors.length],
                text,
                userId: socket.id
            };
            this.addElement(note);
            this.emitElementAdd(note);
            
            if (prevId) {
                const arrow = {
                    id: this.generateId(),
                    type: 'arrow',
                    fromId: prevId,
                    toId: note.id,
                    userId: socket.id
                };
                this.addElement(arrow);
                this.emitElementAdd(arrow);
            }
            
            prevId = note.id;
            y += 200;
        });
    }
    
    createKanban() {
        const columns = ['قيد الانتظار', 'قيد التنفيذ', 'مكتمل'];
        columns.forEach((text, i) => {
            const note = {
                id: this.generateId(),
                type: 'sticky',
                x: 100 + i * 300,
                y: 100,
                width: 250,
                height: 400,
                color: this.colors[i],
                text,
                userId: socket.id
            };
            this.addElement(note);
            this.emitElementAdd(note);
        });
    }
    
    clearAll() {
        this.elements.clear();
        this.canvas.innerHTML = '';
    }
    
    clearAndSync() {
        this.clearAll();
        socket.emit('whiteboard:clear', { userId: socket.id });
    }
    
    loadElements() {

        setTimeout(() => {

            socket.emit('whiteboard:get:elements');
        }, 500);
    }
    
    emitElementAdd(element) {
        socket.emit('whiteboard:element:add', { element, userId: socket.id });
    }
    
    emitElementUpdate(element) {
        socket.emit('whiteboard:element:update', { element, userId: socket.id });
    }
    
    generateId() {
        return 'wb-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
    }
    
    switchToSelectTool() {
        this.currentTool = 'select';
        document.querySelectorAll('.wb-tool-btn').forEach(b => b.classList.remove('active'));
        document.querySelector('[data-tool="select"]').classList.add('active');
        this.hideConnectionPoints();
    }
    
    switchToArrowTool() {
        document.querySelectorAll('.wb-tool-btn').forEach(b => b.classList.remove('active'));
        document.querySelector('[data-tool="arrow"]').classList.add('active');
        this.showConnectionPoints();
    }
    
    getConnectionPoint(fromEl, toEl) {
        const fromDiv = document.getElementById(fromEl.id);
        const fromWidth = fromDiv ? fromDiv.offsetWidth : (fromEl.width || 150);
        const fromHeight = fromDiv ? fromDiv.offsetHeight : (fromEl.height || 40);
        
        const toDiv = document.getElementById(toEl.id);
        const toWidth = toDiv ? toDiv.offsetWidth : (toEl.width || 150);
        const toHeight = toDiv ? toDiv.offsetHeight : (toEl.height || 40);
        
        const fromCenterX = fromEl.x + fromWidth / 2;
        const fromCenterY = fromEl.y + fromHeight / 2;
        const toCenterX = toEl.x + toWidth / 2;
        const toCenterY = toEl.y + toHeight / 2;
        
        const dx = toCenterX - fromCenterX;
        const dy = toCenterY - fromCenterY;
        
        const angle = Math.atan2(dy, dx);
        const absAngle = Math.abs(angle);
        
        let x, y;
        
        if (absAngle < Math.PI / 4) {
            x = fromEl.x + fromWidth;
            y = fromCenterY;
        } else if (absAngle > 3 * Math.PI / 4) {
            x = fromEl.x;
            y = fromCenterY;
        } else if (angle > 0) {
            x = fromCenterX;
            y = fromEl.y + fromHeight;
        } else {
            x = fromCenterX;
            y = fromEl.y;
        }
        
        return { x, y };
    }
    
    showConnectionPoints() {
        this.hideConnectionPoints();
        this.elements.forEach((element) => {
            if (element.type === 'sticky' || element.type === 'text') {
                const div = document.getElementById(element.id);
                if (!div) return;
                
                const width = div.offsetWidth;
                const height = div.offsetHeight;
                
                const points = [
                    { x: element.x + width / 2, y: element.y },
                    { x: element.x + width, y: element.y + height / 2 },
                    { x: element.x + width / 2, y: element.y + height },
                    { x: element.x, y: element.y + height / 2 }
                ];
                
                points.forEach((point, i) => {
                    const id = `cp-${element.id}-${i}`;
                    let dot = document.getElementById(id);
                    if (!dot) {
                        dot = document.createElement('div');
                        dot.id = id;
                        dot.className = 'connection-point';
                        dot.setAttribute('data-element-id', element.id);
                        this.canvas.appendChild(dot);
                    }
                    dot.style.left = point.x + 'px';
                    dot.style.top = point.y + 'px';
                });
            }
        });
    }
    
    hideConnectionPoints() {
        document.querySelectorAll('.connection-point').forEach(el => el.remove());
    }
    
    drawTempArrow(x, y) {
        if (!this.tempArrowLine) return;
        
        let svg = document.getElementById('temp-arrow');
        if (!svg) {
            svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.id = 'temp-arrow';
            svg.style.position = 'absolute';
            svg.style.pointerEvents = 'none';
            svg.style.zIndex = '1000';
            svg.style.left = '0';
            svg.style.top = '0';
            svg.style.width = '100%';
            svg.style.height = '100%';
            this.canvas.appendChild(svg);
        }
        
        svg.innerHTML = `
            <defs>
                <marker id="temp-arrowhead" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto">
                    <polygon points="0 0, 10 3, 0 6" fill="#667eea" />
                </marker>
            </defs>
            <line x1="${this.tempArrowLine.x}" y1="${this.tempArrowLine.y}" x2="${x}" y2="${y}" 
                  stroke="#667eea" stroke-width="2" stroke-dasharray="5,5" marker-end="url(#temp-arrowhead)" />
        `;
    }
    
    removeTempArrow() {
        const svg = document.getElementById('temp-arrow');
        if (svg) svg.remove();
        this.tempArrowLine = null;
    }
    
    getPointPosition(element, pointIndex) {
        if (!element) return { x: 0, y: 0 };
        
        const div = document.getElementById(element.id);
        const width = div ? div.offsetWidth : (element.width || 150);
        const height = div ? div.offsetHeight : (element.height || 40);
        
        const points = [
            { x: element.x + width / 2, y: element.y },
            { x: element.x + width, y: element.y + height / 2 },
            { x: element.x + width / 2, y: element.y + height },
            { x: element.x, y: element.y + height / 2 }
        ];
        
        return points[pointIndex] || { x: element.x + width / 2, y: element.y + height / 2 };
    }
    
    selectArrow(arrowId) {
        this.selectedElement = arrowId;
        this.updateSelection();
        
        // Re-render all arrows to update selection
        this.elements.forEach(el => {
            if (el.type === 'arrow') {
                this.renderArrow(el);
            }
        });
    }
}

// Initialize whiteboard
let whiteboardInstance = null;

// Initialize immediately when script loads
setTimeout(() => {
    if (!whiteboardInstance) {

        whiteboardInstance = new Whiteboard();
    }
}, 1000);
