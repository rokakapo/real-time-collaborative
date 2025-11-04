if (typeof socket === 'undefined') {
    console.error('Socket.io غير متاح! تأكد من تحميل script.js قبل drawing.js');
}

const canvas = document.getElementById('drawingCanvas');
const ctx = canvas.getContext('2d');
const colorPicker = document.getElementById('colorPicker');
const brushSize = document.getElementById('brushSize');
const clearCanvasBtn = document.getElementById('clearCanvas');
const undoBtn = document.getElementById('undoBtn');
const exportBtn = document.getElementById('exportCanvas');
const importBtn = document.getElementById('importImage');
const importInput = document.getElementById('importInput');
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

let isDrawing = false;
let lastX = 0, lastY = 0;
let startX = 0, startY = 0;
let currentTool = 'pen';
let snapshot = null;
let shiftPressed = false;
let undoStack = [];
let currentDrawing = [];
let importedImage = null;
let imageVisible = true;

function resizeCanvas() {
    canvas.width = 1200;
    canvas.height = 675;
}

function initCanvas() {
    setTimeout(() => {
        resizeCanvas();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        socket.emit('get:drawing:history');
    }, 100);
}

function getScaledCoords(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clientX = e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
    const clientY = e.clientY || (e.touches && e.touches[0] ? e.touches[0].clientY : 0);
    return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
    };
}

function drawLine(x0, y0, x1, y1, color, size) {
    ctx.save();
    ctx.strokeStyle = color || '#000000';
    ctx.lineWidth = size || 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
}

function drawShape(type, x0, y0, x1, y1, color, size) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    if (type === 'line') {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
    } else if (type === 'rect') {
        ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    } else if (type === 'circle') {
        const w = x1 - x0;
        const h = y1 - y0;
        const centerX = x0 + w / 2;
        const centerY = y0 + h / 2;
        ctx.beginPath();
        ctx.ellipse(centerX, centerY, Math.abs(w) / 2, Math.abs(h) / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
    } else if (type === 'arrow') {
        const angle = Math.atan2(y1 - y0, x1 - x0);
        const headLen = 15 + size;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - headLen * Math.cos(angle - Math.PI / 6), y1 - headLen * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x1 - headLen * Math.cos(angle + Math.PI / 6), y1 - headLen * Math.sin(angle + Math.PI / 6));
        ctx.lineTo(x1, y1);
        ctx.fill();
    }
    
    ctx.restore();
}

function startDrawing(e) {
    isDrawing = true;
    const pos = getScaledCoords(e);
    [lastX, lastY] = [pos.x, pos.y];
    [startX, startY] = [pos.x, pos.y];
    snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
    currentDrawing = [];
    
    socket.emit('drawing:start', {
        userId: socket.id,
        x: lastX,
        y: lastY,
        color: colorPicker.value,
        size: parseInt(brushSize.value),
        tool: currentTool
    });
}

function draw(e) {
    if (!isDrawing) return;
    
    const pos = getScaledCoords(e);
    let x = pos.x, y = pos.y;
    const color = colorPicker.value;
    const size = parseInt(brushSize.value);
    
    if (currentTool === 'pen' || currentTool === 'curve') {
        drawLine(lastX, lastY, x, y, color, size);
        currentDrawing.push({
            x0: lastX, y0: lastY,
            x1: x, y1: y,
            color, size, tool: currentTool
        });
        socket.emit('drawing:draw', {
            userId: socket.id,
            x0: lastX, y0: lastY,
            x1: x, y1: y,
            color, size, tool: currentTool
        });
        [lastX, lastY] = [x, y];
    } else if (currentTool === 'eraser') {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        drawLine(lastX, lastY, x, y, color, size * 2);
        ctx.restore();
        currentDrawing.push({
            x0: lastX, y0: lastY,
            x1: x, y1: y,
            size: size * 2,
            tool: 'eraser'
        });
        socket.emit('drawing:draw', {
            userId: socket.id,
            x0: lastX, y0: lastY,
            x1: x, y1: y,
            size: size * 2,
            tool: 'eraser'
        });
        [lastX, lastY] = [x, y];
    } else {
        if (shiftPressed && (currentTool === 'rect' || currentTool === 'circle')) {
            const dx = Math.abs(x - startX);
            const dy = Math.abs(y - startY);
            const maxDim = Math.max(dx, dy);
            x = startX + (x > startX ? maxDim : -maxDim);
            y = startY + (y > startY ? maxDim : -maxDim);
        }
        ctx.putImageData(snapshot, 0, 0);
        if (currentTool === 'line') {
            drawShape('line', startX, startY, x, y, color, size);
        } else if (currentTool === 'rect') {
            drawShape('rect', startX, startY, x, y, color, size);
        } else if (currentTool === 'circle') {
            drawShape('circle', startX, startY, x, y, color, size);
        } else if (currentTool === 'arrow') {
            drawShape('arrow', startX, startY, x, y, color, size);
        }
    }
}

function endDrawing(e) {
    if (!isDrawing) return;
    isDrawing = false;
    
    if (currentTool === 'line' || currentTool === 'rect' || currentTool === 'circle' || currentTool === 'arrow') {
        let pos = getScaledCoords(e);
        let x = pos.x, y = pos.y;
        if (shiftPressed && (currentTool === 'rect' || currentTool === 'circle')) {
            const dx = Math.abs(x - startX);
            const dy = Math.abs(y - startY);
            const maxDim = Math.max(dx, dy);
            x = startX + (x > startX ? maxDim : -maxDim);
            y = startY + (y > startY ? maxDim : -maxDim);
        }
        socket.emit('drawing:shape', {
            userId: socket.id,
            tool: currentTool,
            x0: startX, y0: startY,
            x1: x, y1: y,
            color: colorPicker.value,
            size: parseInt(brushSize.value)
        });
    } else if (currentDrawing.length > 0) {
        socket.emit('drawing:complete', {
            userId: socket.id,
            drawing: currentDrawing
        });
    }
    
    currentDrawing = [];
    socket.emit('drawing:end');
}

function undo() {
    socket.emit('drawing:undo');
}

function clearCanvas() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    importedImage = null;
    document.getElementById('toggleImage').style.display = 'none';
    socket.emit('drawing:clear');
}

socket.on('drawing:start', (data) => {
    if (!data || data.userId === socket.id) return;
    if (window.notificationManager) {
        window.notificationManager.newDrawing(data.userName || `مستخدم ${data.userId.substring(0, 6)}`);
    }
});

socket.on('drawing:draw', (data) => {
    if (!data || data.userId === socket.id) return;
    
    if (data.tool === 'eraser') {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        drawLine(data.x0, data.y0, data.x1, data.y1, '#000000', data.size);
        ctx.restore();
    } else {
        drawLine(data.x0, data.y0, data.x1, data.y1, data.color || '#000000', data.size || 5);
    }
});

socket.on('drawing:shape', (data) => {
    if (!data || data.userId === socket.id) return;
    drawShape(data.tool, data.x0, data.y0, data.x1, data.y1, data.color, data.size);
});

socket.on('drawing:clear', (data) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    importedImage = null;
    document.getElementById('toggleImage').style.display = 'none';
    if (window.notificationManager && data.userName) {
        window.notificationManager.canvasCleared(data.userName);
    }
});

socket.on('drawing:undone', () => {

    socket.emit('get:drawing:history');
});

socket.on('drawing:history', (history) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    if (history && history.length > 0) {
        let imageItem = null;
        const otherItems = [];
        
        history.forEach(item => {
            if (item.type === 'image') {
                imageItem = item;
            } else {
                otherItems.push(item);
            }
        });
        
        const drawOtherItems = () => {
            otherItems.forEach(item => {
                if (item.type === 'draw') {
                    if (item.data.tool === 'eraser') {
                        ctx.save();
                        ctx.globalCompositeOperation = 'destination-out';
                        drawLine(item.data.x0, item.data.y0, item.data.x1, item.data.y1, '#000000', item.data.size);
                        ctx.restore();
                    } else {
                        drawLine(item.data.x0, item.data.y0, item.data.x1, item.data.y1, item.data.color, item.data.size);
                    }
                } else if (item.type === 'shape') {
                    drawShape(item.data.tool, item.data.x0, item.data.y0, item.data.x1, item.data.y1, item.data.color, item.data.size);
                } else if (item.type === 'complete') {
                    item.data.drawing.forEach(line => {
                        if (line.tool === 'eraser') {
                            ctx.save();
                            ctx.globalCompositeOperation = 'destination-out';
                            drawLine(line.x0, line.y0, line.x1, line.y1, '#000000', line.size);
                            ctx.restore();
                        } else {
                            drawLine(line.x0, line.y0, line.x1, line.y1, line.color, line.size);
                        }
                    });
                }
            });
        };
        
        if (imageItem) {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                importedImage = img;
                if (imageVisible) {
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                }
                const toggleBtn = document.getElementById('toggleImage');
                toggleBtn.style.display = 'inline-block';
                toggleBtn.innerHTML = imageVisible ? '<i class="fas fa-eye"></i>' : '<i class="fas fa-eye-slash"></i>';
                toggleBtn.title = imageVisible ? 'إخفاء الصورة' : 'إظهار الصورة';
                drawOtherItems();
            };
            img.src = imageItem.data.imageUrl || imageItem.data.imageData;
        } else {
            drawOtherItems();
        }
    }
});

function switchTab(e) {
    if (!e.target || !e.target.dataset) return;
    const tabId = e.target.dataset.tab;
    
    tabBtns.forEach(btn => btn.classList.remove('active'));
    tabContents.forEach(content => content.classList.remove('active'));
    
    e.target.classList.add('active');
    document.getElementById(`${tabId}-tab`).classList.add('active');
    
    if (tabId === 'drawing') {
        setTimeout(() => {
            resizeCanvas();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            socket.emit('get:drawing:history');
        }, 100);
    } else if (tabId === 'chat') {
        setTimeout(() => {
            const chatMessages = document.getElementById('chatMessages');
            if (chatMessages) chatMessages.scrollTop = chatMessages.scrollHeight;
        }, 100);
    }
    
    setTimeout(() => {
        if (window.updateAllCursorsWithNames) window.updateAllCursorsWithNames();
    }, 200);
}

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.dataset.tool;
    });
});

canvas.addEventListener('mousedown', startDrawing);
canvas.addEventListener('mousemove', draw);
canvas.addEventListener('mouseup', endDrawing);
canvas.addEventListener('mouseout', endDrawing);

// Touch support for mobile
function getTouchPos(e) {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0] || e.changedTouches[0];
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
        clientX: rect.left + (touch.clientX - rect.left),
        clientY: rect.top + (touch.clientY - rect.top)
    };
}

canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const touch = getTouchPos(e);
    startDrawing(touch);
}, { passive: false });

canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    const touch = getTouchPos(e);
    draw(touch);
}, { passive: false });

canvas.addEventListener('touchend', (e) => {
    e.preventDefault();
    const touch = e.changedTouches[0] ? getTouchPos(e) : { clientX: lastX, clientY: lastY };
    endDrawing(touch);
}, { passive: false });
function exportCanvas() {
    const link = document.createElement('a');
    link.download = `رسمة-${new Date().getTime()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
}

function importImage() {
    importInput.click();
}

function redrawCanvas() {
    socket.emit('get:drawing:history');
}

window.toggleImage = function() {
    imageVisible = !imageVisible;
    const toggleBtn = document.getElementById('toggleImage');
    if (toggleBtn) {
        toggleBtn.innerHTML = imageVisible ? '<i class="fas fa-eye"></i>' : '<i class="fas fa-eye-slash"></i>';
        toggleBtn.title = imageVisible ? 'إخفاء الصورة' : 'إظهار الصورة';
    }
    redrawCanvas();
};

importInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = async (event) => {
        const img = new Image();
        img.onload = async () => {
            const tempCanvas = document.createElement('canvas');
            const tempCtx = tempCanvas.getContext('2d');
            
            let width = img.width;
            let height = img.height;
            const maxSize = 1200;
            
            if (width > maxSize || height > maxSize) {
                if (width > height) {
                    height = (height / width) * maxSize;
                    width = maxSize;
                } else {
                    width = (width / height) * maxSize;
                    height = maxSize;
                }
            }
            
            tempCanvas.width = width;
            tempCanvas.height = height;
            tempCtx.drawImage(img, 0, 0, width, height);
            
            tempCanvas.toBlob(async (blob) => {
                const formData = new FormData();
                formData.append('file', blob, `drawing-${Date.now()}.jpg`);
                
                try {
                    const response = await fetch('/api/upload-drawing', {
                        method: 'POST',
                        body: formData
                    });
                    
                    const data = await response.json();
                    
                    if (data.url) {
                        importedImage = img;
                        imageVisible = true;
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        socket.emit('drawing:import-image', { imageUrl: data.url });
                        const toggleBtn = document.getElementById('toggleImage');
                        toggleBtn.style.display = 'inline-block';
                        toggleBtn.innerHTML = '<i class="fas fa-eye"></i>';
                        toggleBtn.title = 'إخفاء الصورة';
                    }
                } catch (error) {
                    console.error('فشل رفع الصورة:', error);
                }
            }, 'image/jpeg', 0.7);
        };
        img.src = event.target.result;
    };
    reader.readAsDataURL(file);
    importInput.value = '';
});

socket.on('drawing:import-image', (data) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
        importedImage = img;
        imageVisible = true;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const toggleBtn = document.getElementById('toggleImage');
        toggleBtn.style.display = 'inline-block';
        toggleBtn.innerHTML = '<i class="fas fa-eye"></i>';
        toggleBtn.title = 'إخفاء الصورة';
    };
    img.src = data.imageUrl || data.imageData;
});

clearCanvasBtn.addEventListener('click', clearCanvas);
undoBtn.addEventListener('click', undo);
exportBtn.addEventListener('click', exportCanvas);
importBtn.addEventListener('click', importImage);
document.getElementById('toggleImage')?.addEventListener('click', window.toggleImage);
tabBtns.forEach(btn => btn.addEventListener('click', switchTab));

initCanvas();

window.addEventListener('resize', function() {
    const activeTab = document.querySelector('.tab-btn.active');
    if (activeTab && activeTab.dataset && activeTab.dataset.tab === 'drawing') {
        resizeCanvas();
        setTimeout(() => socket.emit('get:drawing:history'), 100);
    }
});

window.addEventListener('keydown', (e) => {
    if (e.key === 'Shift') shiftPressed = true;
});

window.addEventListener('keyup', (e) => {
    if (e.key === 'Shift') shiftPressed = false;
});

window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'z') {
        e.preventDefault();
        undo();
    }
});
