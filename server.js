require('dotenv').config();
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const bcrypt = require('bcrypt');
const multer = require('multer');
const { LUDO_CONFIG, calculateNewPosition, isValidMove } = require('./public/ludo-paths.js');

// Multer configuration for file uploads
const storage = multer.memoryStorage();
const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

// Initialize Supabase
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

// In-memory storage for real-time data
const cursors = new Map();
const connectedUsers = new Map();
const userProfiles = new Map();
const typingUsers = new Map();
const userGroups = new Map(); // Track which group each user is in
const tictactoeGames = new Map(); // Track Tic-Tac-Toe games by group
const ludoGames = new Map(); // Track Ludo games by group
const airhockeyGames = new Map(); // Track Air Hockey games by group
const activeScreenShares = new Map(); // Track active screen shares
const excelSheets = new Map(); // Track Excel sheets by group

// Load todos from Supabase
async function loadTodos(groupId = null) {
  let query = supabase.from('todos').select('*').order('created_at', { ascending: true });
  
  if (groupId) {
    query = query.eq('group_id', groupId);
  } else {
    query = query.is('group_id', null);
  }
  
  const { data, error } = await query;
  
  if (error) return [];
  
  // Load subtasks for each todo
  const todos = data || [];
  for (const todo of todos) {
    const { data: subtasks } = await supabase
      .from('subtasks')
      .select('*')
      .eq('todo_id', todo.id)
      .order('created_at', { ascending: true });
    todo.subtasks = subtasks || [];
  }
  
  return todos;
}

// Load drawing history from Supabase
async function loadDrawingHistory(groupId = null) {
  let query = supabase.from('drawing_history').select('*').order('created_at', { ascending: true }).limit(1000);
  
  if (groupId) {
    query = query.eq('group_id', groupId);
  } else {
    query = query.is('group_id', null);
  }
  
  const { data, error } = await query;
  
  if (error) return [];
  return data || [];
}

// Load chat history from Supabase
async function loadChatHistory(groupId = null) {
  let query = supabase.from('chat_messages').select('*').order('created_at', { ascending: true }).limit(100);
  
  if (groupId) {
    query = query.eq('group_id', groupId);
  } else {
    query = query.is('group_id', null);
  }
  
  const { data, error } = await query;
  
  if (error) return [];
  
  // Load reply references
  const messages = data || [];
  for (const msg of messages) {
    if (msg.reply_to_id) {
      const { data: replyMsg } = await supabase
        .from('chat_messages')
        .select('id, user_name, text, file_url')
        .eq('id', msg.reply_to_id)
        .single();
      msg.replyTo = replyMsg;
    }
  }
  
  return messages;
}

// Load Excel cells from Supabase
async function loadExcelCells(groupId, sheetId = 1) {
  if (!groupId) return {};
  
  const { data, error } = await supabase
    .from('excel_cells')
    .select('*')
    .eq('group_id', groupId)
    .eq('sheet_id', sheetId);
  
  if (error) {
    console.error('❌ Error loading cells:', error);
    return {};
  }
  
  const cells = {};
  (data || []).forEach(cell => {
    cells[cell.cell_id] = {
      value: cell.value || '',
      displayValue: cell.display_value || '',
      format: cell.format || {},
      mergeInfo: cell.merge_info || {}
    };
  });
  
  return cells;
}

// Save Excel cell to Supabase
async function saveExcelCell(groupId, cellId, value, displayValue, format = {}, mergeInfo = {}, sheetId = 1) {
  if (!groupId) return;
  
  // احذف فقط إذا كانت فارغة تماماً (بدون قيمة، تنسيق، أو دمج)
  const hasFormat = format && Object.keys(format).length > 0;
  const hasMerge = mergeInfo && mergeInfo.colSpan;
  
  if (!value && !displayValue && !hasFormat && !hasMerge) {
    await supabase
      .from('excel_cells')
      .delete()
      .eq('cell_id', cellId)
      .eq('group_id', groupId)
      .eq('sheet_id', sheetId);
    return;
  }
  
  await supabase
    .from('excel_cells')
    .upsert({
      cell_id: cellId,
      value,
      display_value: displayValue,
      format,
      merge_info: mergeInfo,
      sheet_id: sheetId,
      group_id: groupId,
      updated_at: new Date().toISOString()
    }, {
      onConflict: 'cell_id,group_id,sheet_id'
    });
}

// Load sheet tabs from Supabase
async function loadSheetTabs(groupId) {
  if (!groupId) return [];
  
  const { data, error } = await supabase
    .from('excel_sheet_tabs')
    .select('*')
    .eq('group_id', groupId)
    .order('position', { ascending: true });
  
  if (error) return [];
  return data || [];
}

// Save sheet tab to Supabase
async function saveSheetTab(groupId, sheetId, name, color, position) {
  if (!groupId) return;
  
  await supabase
    .from('excel_sheet_tabs')
    .upsert({
      sheet_id: sheetId,
      name,
      color,
      position,
      row_heights: {},
      col_widths: {},
      col_count: 26,
      group_id: groupId,
      updated_at: new Date().toISOString()
    }, {
      onConflict: 'sheet_id,group_id'
    });
}

// Delete sheet tab from Supabase
async function deleteSheetTab(groupId, sheetId) {
  if (!groupId) return;
  
  await supabase
    .from('excel_sheet_tabs')
    .delete()
    .eq('sheet_id', sheetId)
    .eq('group_id', groupId);
  
  // Delete all cells for this sheet
  await supabase
    .from('excel_cells')
    .delete()
    .eq('sheet_id', sheetId)
    .eq('group_id', groupId);
}

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// File upload endpoint
app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const fileName = `${Date.now()}-${req.file.originalname}`;
    const filePath = `chat-files/${fileName}`;
    
    const { data, error } = await supabase.storage
      .from('chat-uploads')
      .upload(filePath, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false
      });
    
    if (error) {

      return res.status(500).json({ error: 'Upload failed' });
    }
    
    const { data: urlData } = supabase.storage
      .from('chat-uploads')
      .getPublicUrl(filePath);
    
    res.json({ url: urlData.publicUrl });
  } catch (error) {

    res.status(500).json({ error: 'Server error' });
  }
});

// Drawing image upload endpoint
app.post('/api/upload-drawing', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const fileName = `${Date.now()}-${req.file.originalname}`;
    const filePath = `drawing-files/${fileName}`;
    
    const { data, error } = await supabase.storage
      .from('chat-uploads')
      .upload(filePath, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false
      });
    
    if (error) {
      return res.status(500).json({ error: 'Upload failed' });
    }
    
    const { data: urlData } = supabase.storage
      .from('chat-uploads')
      .getPublicUrl(filePath);
    
    res.json({ url: urlData.publicUrl });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Generate random invite code
function generateInviteCode() {
  return Math.random().toString(36).substring(2, 10).toUpperCase();
}

// Auth endpoints
app.post('/api/signup', async (req, res) => {
  try {
    const { email, password, name } = req.body;
    
    if (!email || !password || !name) {
      return res.status(400).json({ error: 'جميع الحقول مطلوبة' });
    }
    
    const hashedPassword = await bcrypt.hash(password, 10);
    const color = getRandomColor();
    
    const { data, error } = await supabase
      .from('users')
      .insert([{ email, password: hashedPassword, name, color }])
      .select();
    
    if (error) {
      if (error.code === '23505') {
        return res.status(400).json({ error: 'البريد الإلكتروني مستخدم بالفعل' });
      }
      return res.status(500).json({ error: 'خطأ في التسجيل' });
    }
    
    res.json({ user: { id: data[0].id, email: data[0].email, name: data[0].name, color: data[0].color } });
  } catch (error) {

    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ error: 'البريد الإلكتروني وكلمة المرور مطلوبان' });
    }
    
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', email)
      .single();
    
    if (error || !data) {
      return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
    }
    
    const validPassword = await bcrypt.compare(password, data.password);
    if (!validPassword) {
      return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
    }
    
    res.json({ user: { id: data.id, email: data.email, name: data.name, color: data.color } });
  } catch (error) {

    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

// Group endpoints
app.post('/api/groups', async (req, res) => {
  try {
    const { name, userId } = req.body;
    
    if (!name || !userId) {
      return res.status(400).json({ error: 'الاسم ومعرف المستخدم مطلوبان' });
    }
    
    const inviteCode = generateInviteCode();
    
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .insert([{ name, invite_code: inviteCode, admin_id: userId }])
      .select()
      .single();
    
    if (groupError) {

      return res.status(500).json({ error: 'خطأ في إنشاء المجموعة: ' + groupError.message });
    }
    
    // Add admin as member
    const { error: memberError } = await supabase
      .from('group_members')
      .insert([{ group_id: group.id, user_id: userId }]);
    
    if (memberError) {

    }
    
    res.json({ group });
  } catch (error) {

    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

app.get('/api/groups/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    
    const { data, error } = await supabase
      .from('group_members')
      .select('group_id, groups(id, name, invite_code, admin_id, created_at)')
      .eq('user_id', userId);
    
    if (error) {
      return res.status(500).json({ error: 'خطأ في جلب المجموعات' });
    }
    
    const groups = await Promise.all(data.map(async (item) => {
      const { data: members, error: membersError } = await supabase
        .from('group_members')
        .select('user_id', { count: 'exact' })
        .eq('group_id', item.groups.id);
      
      return {
        ...item.groups,
        members_count: members ? members.length : 0
      };
    }));
    
    res.json({ groups });
  } catch (error) {

    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

app.post('/api/groups/join', async (req, res) => {
  try {
    const { inviteCode, userId } = req.body;
    
    if (!inviteCode || !userId) {
      return res.status(400).json({ error: 'كود الدعوة ومعرف المستخدم مطلوبان' });
    }
    
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('*')
      .eq('invite_code', inviteCode)
      .single();
    
    if (groupError || !group) {
      return res.status(404).json({ error: 'كود الدعوة غير صحيح' });
    }
    
    const { error: memberError } = await supabase
      .from('group_members')
      .insert([{ group_id: group.id, user_id: userId }]);
    
    if (memberError) {
      if (memberError.code === '23505') {
        return res.status(400).json({ error: 'أنت عضو بالفعل في هذه المجموعة' });
      }
      return res.status(500).json({ error: 'خطأ في الانضمام للمجموعة' });
    }
    
    res.json({ group });
  } catch (error) {

    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

app.get('/api/groups/:groupId/members', async (req, res) => {
  try {
    const { groupId } = req.params;
    
    const { data, error } = await supabase
      .from('group_members')
      .select('user_id, users(id, name, email, color)')
      .eq('group_id', groupId);
    
    if (error) {
      return res.status(500).json({ error: 'خطأ في جلب الأعضاء' });
    }
    
    const members = data.map(item => item.users);
    res.json({ members });
  } catch (error) {

    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

// Cursor settings endpoints
app.get('/api/cursor-settings/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    
    const { data, error } = await supabase
      .from('cursor_settings')
      .select('*')
      .eq('user_id', userId)
      .single();
    
    if (error && error.code !== 'PGRST116') {
      return res.status(500).json({ error: 'خطأ في جلب الإعدادات' });
    }
    
    res.json({ settings: data });
  } catch (error) {

    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

app.post('/api/cursor-settings', async (req, res) => {
  try {
    const { userId, hiddenCursors, hideAll } = req.body;
    
    if (!userId) {
      return res.status(400).json({ error: 'معرف المستخدم مطلوب' });
    }
    
    const { error } = await supabase
      .from('cursor_settings')
      .upsert({
        user_id: userId,
        hidden_cursors: hiddenCursors || [],
        hide_all: hideAll || false,
        updated_at: new Date().toISOString()
      });
    
    if (error) {
      return res.status(500).json({ error: 'خطأ في حفظ الإعدادات' });
    }
    
    res.json({ success: true });
  } catch (error) {

    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

// Socket.io connection handling
io.on('connection', async (socket) => {

  
  // إضافة المستخدم إلى قائمة المتصلين
  connectedUsers.set(socket.id, {
    id: socket.id,
    connectedAt: new Date()
  });
  
  // Wait for group info
  socket.on('user:set-group', async (groupId) => {
    userGroups.set(socket.id, groupId);
    socket.join(groupId); // Join socket.io room

    
    // Send group-specific data
    const todos = await loadTodos(groupId);
    socket.emit('todos:init', todos.map(t => ({
      id: t.id,
      text: t.text,
      status: t.status || 'pending',
      createdBy: t.created_by,
      createdAt: t.created_at,
      updatedBy: t.updated_by,
      updatedAt: t.updated_at,
      subtasks: t.subtasks || []
    })));
    
    const drawingHistory = await loadDrawingHistory(groupId);
    socket.emit('drawing:history', drawingHistory.map(d => ({
      type: d.type,
      data: d.data
    })));
    
    const chatHistory = await loadChatHistory(groupId);
    const mappedHistory = chatHistory.map(m => ({
      id: m.id,
      userId: m.user_id,
      userName: m.user_name,
      userColor: m.user_color,
      text: m.text,
      replyTo: m.replyTo,
      fileUrl: m.file_url,
      fileName: m.file_name,
      fileType: m.file_type,
      fileSize: m.file_size,
      voiceUrl: m.voice_url,
      isPinned: m.is_pinned,
      pinnedAt: m.pinned_at,
      pinnedBy: m.pinned_by,
      timestamp: m.created_at
    }));

    socket.emit('chat:history', mappedHistory);
    
    // إرسال المؤشرات الحالية للمستخدمين في نفس المجموعة
    setTimeout(() => {
      const groupCursors = [];
      cursors.forEach((cursor, userId) => {
        if (userGroups.get(userId) === groupId && userId !== socket.id) {
          groupCursors.push(cursor);
        }
      });
      socket.emit('cursors:init', groupCursors);
    }, 100);
  });
  

  
  // إرسال عدد المستخدمين المتصلين
  io.emit('chat:users:count', connectedUsers.size);
  
  // إشعار المستخدمين الآخرين بانضمام مستخدم جديد (سيتم إرساله بعد تسجيل الدخول)
  // socket.broadcast.emit('chat:user:joined', {
  //   userId: socket.id,
  //   onlineCount: connectedUsers.size
  // });
  
  // Handle request for drawing history
  socket.on('get:drawing:history', async () => {
    const groupId = userGroups.get(socket.id);

    const drawingHistory = await loadDrawingHistory(groupId);
    socket.emit('drawing:history', drawingHistory.map(d => ({
      type: d.type,
      data: d.data
    })));
  });
  
  // Handle user login
  socket.on('user:login', (userData) => {
    if (!userData || !userData.name || typeof userData.name !== 'string') {
      return;
    }
    

    
    const groupId = userData.groupId;
    
    // حذف المؤشرات القديمة لنفس المستخدم في نفس المجموعة
    const oldIds = [];
    userProfiles.forEach((profile, oldId) => {
      if (oldId !== socket.id && profile.name === userData.name && userGroups.get(oldId) === groupId) {
        oldIds.push(oldId);
      }
    });
    
    const isReconnect = oldIds.length > 0;
    
    oldIds.forEach(oldId => {
      cursors.delete(oldId);
      userProfiles.delete(oldId);
      userGroups.delete(oldId);
      connectedUsers.delete(oldId);
      io.sockets.sockets.forEach((s) => {
        s.emit('cursor:removed', oldId);
      });
    });
    
    // حفظ بيانات المستخدم
    userProfiles.set(socket.id, {
      id: socket.id,
      name: userData.name.trim().substring(0, 20),
      color: userData.color || getRandomColor(),
      joinedAt: new Date().toISOString()
    });
    
    // حفظ المجموعة
    if (userData.groupId) {
      userGroups.set(socket.id, userData.groupId);
    }
    
    // إرسال قائمة المستخدمين في نفس المجموعة
    const groupUsers = [];
    userProfiles.forEach((profile, id) => {
      if (userGroups.get(id) === groupId) {
        groupUsers.push(profile);
      }
    });
    socket.emit('users:list', groupUsers);
    
    // إشعار المستخدمين في نفس المجموعة (فقط إذا لم يكن إعادة اتصال)
    if (!isReconnect) {
      io.sockets.sockets.forEach((s) => {
        if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
          s.emit('user:joined', {
            user: userProfiles.get(socket.id),
            onlineCount: groupUsers.length
          });
          s.emit('users:list', groupUsers);
        }
      });
    }
  });
  
  // Handle user logout
  socket.on('user:logout', () => {

    userProfiles.delete(socket.id);
  });
  
  // Handle todo operations
  socket.on('todo:add', async (text) => {
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    const userName = userProfile ? userProfile.name : 'مستخدم';
    
    const todo = {
      id: uuidv4(),
      text: text.trim(),
      status: 'pending',
      created_by: userName,
      group_id: groupId,
      created_at: new Date().toISOString()
    };
    
    const { error } = await supabase
      .from('todos')
      .insert([todo]);
    
    if (error) {

      return;
    }
    
    // Send only to users in same group
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('todo:added', {
          id: todo.id,
          text: todo.text,
          status: todo.status,
          createdBy: todo.created_by,
          createdAt: todo.created_at,
          subtasks: []
        });
      }
    });
  });
  
  socket.on('subtask:add', async (data) => {
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    const userName = userProfile ? userProfile.name : 'مستخدم';
    
    const subtask = {
      id: uuidv4(),
      todo_id: data.todoId,
      text: data.text.trim(),
      completed: false,
      created_by: userName,
      created_at: new Date().toISOString()
    };
    
    const { error } = await supabase.from('subtasks').insert([subtask]);
    
    if (error) {

      return;
    }
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('subtask:added', { todoId: data.todoId, subtask });
      }
    });
  });
  
  socket.on('subtask:toggle', async (data) => {
    const groupId = userGroups.get(socket.id);
    
    const { data: subtask, error } = await supabase
      .from('subtasks')
      .update({ completed: data.completed })
      .eq('id', data.subtaskId)
      .select('todo_id')
      .single();
    
    if (error) {

      return;
    }
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('subtask:toggled', { 
          todoId: subtask.todo_id, 
          subtaskId: data.subtaskId, 
          completed: data.completed 
        });
      }
    });
  });
  
  socket.on('subtask:delete', async (data) => {
    const groupId = userGroups.get(socket.id);
    
    const { data: subtask, error: selectError } = await supabase
      .from('subtasks')
      .select('todo_id')
      .eq('id', data.subtaskId)
      .single();
    
    if (selectError) {

      return;
    }
    
    const { error } = await supabase
      .from('subtasks')
      .delete()
      .eq('id', data.subtaskId);
    
    if (error) {

      return;
    }
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('subtask:deleted', { 
          todoId: subtask.todo_id, 
          subtaskId: data.subtaskId 
        });
      }
    });
  });
  
  socket.on('todo:delete', async (id) => {
    const groupId = userGroups.get(socket.id);
    const { error } = await supabase
      .from('todos')
      .delete()
      .eq('id', id);
    
    if (error) {

      return;
    }
    
    // Send only to users in same group
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('todo:deleted', id);
      }
    });
  });
  
  socket.on('todo:update', async (data) => {



    
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    const userName = userProfile ? userProfile.name : 'مستخدم';

    
    const { data: result, error } = await supabase
      .from('todos')
      .update({ 
        text: data.text,
        updated_by: userName,
        updated_at: new Date().toISOString()
      })
      .eq('id', data.id)
      .select();
    
    if (error) {

      return;
    }
    

    
    // Send only to users in same group
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('todo:updated', { 
          id: data.id, 
          text: data.text,
          updatedBy: userName,
          updatedAt: new Date().toISOString()
        });
      }
    });

  });
  
  socket.on('todo:change-status', async (data) => {
    const groupId = userGroups.get(socket.id);
    const { error } = await supabase
      .from('todos')
      .update({ status: data.status })
      .eq('id', data.id);
    
    if (error) {

      return;
    }
    
    // Send only to users in same group
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('todo:status-changed', { id: data.id, status: data.status });
      }
    });
  });
  
  // Handle cursor movement
  socket.on('cursor:move', (data) => {
    if (!data || typeof data.x !== 'number' || typeof data.y !== 'number') {
      return;
    }
    
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    
    const cursor = {
      userId: socket.id,
      userName: userProfile ? userProfile.name : `مستخدم ${socket.id.substring(0, 6)}`,
      x: Math.round(data.x),
      y: Math.round(data.y),
      color: userProfile ? userProfile.color : (data.color || getRandomColor()),
      currentTab: data.currentTab || 'todos',
      isSharing: data.isSharing || false
    };
    
    cursors.set(socket.id, cursor);
    
    // Send only to users in same group
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('cursor:moved', cursor);
      }
    });
  });
  
  // Handle drawing operations
  socket.on('drawing:start', async (data) => {
    if (!data || typeof data.x !== 'number' || typeof data.y !== 'number') {
      return;
    }
    
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    
    data.userId = socket.id;
    data.userName = userProfile ? userProfile.name : `مستخدم ${socket.id.substring(0, 6)}`;
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('drawing:start', data);
      }
    });
  });
  
  socket.on('drawing:draw', async (data) => {
    if (!data || typeof data.x0 !== 'number' || typeof data.y0 !== 'number' || 
        typeof data.x1 !== 'number' || typeof data.y1 !== 'number') {
      return;
    }
    
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    
    data.userId = socket.id;
    data.userName = userProfile ? userProfile.name : `مستخدم ${socket.id.substring(0, 6)}`;
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('drawing:draw', data);
      }
    });
  });
  
  socket.on('drawing:shape', async (data) => {
    if (!data || typeof data.x0 !== 'number' || typeof data.y0 !== 'number' || 
        typeof data.x1 !== 'number' || typeof data.y1 !== 'number') {
      return;
    }
    
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    
    data.userId = socket.id;
    data.userName = userProfile ? userProfile.name : `مستخدم ${socket.id.substring(0, 6)}`;
    
    await supabase.from('drawing_history').insert([{
      type: 'shape',
      data: data,
      group_id: groupId,
      created_at: new Date().toISOString()
    }]);
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('drawing:shape', data);
      }
    });
  });
  
  socket.on('drawing:end', () => {
    const groupId = userGroups.get(socket.id);
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('drawing:end');
      }
    });
  });
  
  socket.on('drawing:complete', async (data) => {
    if (!data || !data.drawing || data.drawing.length === 0) return;
    
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    
    data.userId = socket.id;
    data.userName = userProfile ? userProfile.name : `مستخدم ${socket.id.substring(0, 6)}`;
    
    await supabase.from('drawing_history').insert([{
      type: 'complete',
      data: data,
      group_id: groupId,
      created_at: new Date().toISOString()
    }]);
  });
  
  socket.on('drawing:clear', async () => {
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    const userName = userProfile ? userProfile.name : 'مستخدم';
    
    await supabase.from('drawing_history').delete().eq('group_id', groupId);
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId && s.id !== socket.id) {
        s.emit('drawing:clear', { userName });
      }
    });
  });
  
  socket.on('drawing:import-image', async (data) => {
    const groupId = userGroups.get(socket.id);
    
    await supabase.from('drawing_history').insert([{
      type: 'image',
      data: { imageUrl: data.imageUrl },
      group_id: groupId,
      created_at: new Date().toISOString()
    }]);
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('drawing:import-image', data);
      }
    });
  });
  
  socket.on('drawing:undo', async () => {
    const groupId = userGroups.get(socket.id);

    
    let query = supabase.from('drawing_history').select('id').order('created_at', { ascending: false }).limit(1);
    if (groupId) query = query.eq('group_id', groupId);
    else query = query.is('group_id', null);
    
    const { data, error } = await query;
    if (error) {

      return;
    }
    
    if (data && data.length > 0) {
      const idsToDelete = [data[0].id];
      
      if (data[0].type === 'draw') {
        for (let i = 1; i < data.length; i++) {
          if (data[i].type === 'draw' && data[i].data.userId === data[0].data.userId) {
            idsToDelete.push(data[i].id);
          } else {
            break;
          }
        }
      }
      
      await supabase.from('drawing_history').delete().in('id', idsToDelete);
      io.sockets.sockets.forEach((s) => {
        if (userGroups.get(s.id) === groupId) {
          s.emit('drawing:undone');
        }
      });
    }
  });
  
  // Handle chat operations
  
  socket.on('chat:message', async (data) => {
    if (!data || (!data.text && !data.fileUrl && !data.voiceUrl)) {
      return;
    }
    
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    const message = {
      user_id: socket.id,
      user_name: userProfile ? userProfile.name : `مستخدم ${socket.id.substring(0, 6)}`,
      user_color: userProfile ? userProfile.color : getRandomColor(),
      text: data.text ? data.text.trim().substring(0, 500) : null,
      reply_to_id: data.replyToId || null,
      file_url: data.fileUrl || null,
      file_name: data.fileName || null,
      file_type: data.fileType || null,
      file_size: data.fileSize || null,
      voice_url: data.voiceUrl || null,
      group_id: groupId,
      created_at: data.timestamp || new Date().toISOString()
    };
    
    const { data: insertedData, error } = await supabase
      .from('chat_messages')
      .insert([message])
      .select();
    
    if (error) {

      return;
    }
    
    const savedMessage = insertedData[0];
    
    // Load reply reference if exists
    let replyTo = null;
    if (savedMessage.reply_to_id) {
      const { data: replyMsg } = await supabase
        .from('chat_messages')
        .select('id, user_name, text, file_url')
        .eq('id', savedMessage.reply_to_id)
        .single();
      replyTo = replyMsg;
    }
    
    const messageToSend = {
      id: savedMessage.id,
      userId: savedMessage.user_id,
      userName: savedMessage.user_name,
      userColor: savedMessage.user_color,
      text: savedMessage.text,
      replyTo,
      fileUrl: savedMessage.file_url,
      fileName: savedMessage.file_name,
      fileType: savedMessage.file_type,
      fileSize: savedMessage.file_size,
      voiceUrl: savedMessage.voice_url,
      timestamp: savedMessage.created_at
    };
    
    // Send to sender
    socket.emit('chat:message:sent', messageToSend);
    
    // Send to others
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('chat:message', messageToSend);
      }
    });
  });
  
  socket.on('chat:get:history', async () => {
    const groupId = userGroups.get(socket.id);

    const chatHistory = await loadChatHistory(groupId);
    const mappedHistory = chatHistory.map(m => {
      const msg = {
        id: m.id,
        userId: m.user_id,
        userName: m.user_name,
        userColor: m.user_color,
        text: m.text,
        replyTo: m.replyTo,
        fileUrl: m.file_url,
        fileName: m.file_name,
        fileType: m.file_type,
        fileSize: m.file_size,
        voiceUrl: m.voice_url,
        isPinned: m.is_pinned,
        pinnedAt: m.pinned_at,
        pinnedBy: m.pinned_by,
        timestamp: m.created_at
      };

      return msg;
    });
    socket.emit('chat:history', mappedHistory);
  });
  
  socket.on('chat:pin', async (data) => {
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    
    const { error } = await supabase
      .from('chat_messages')
      .update({
        is_pinned: true,
        pinned_at: new Date().toISOString(),
        pinned_by: userProfile ? userProfile.name : socket.id
      })
      .eq('id', data.messageId);
    
    if (error) {

      return;
    }
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('chat:pinned', {
          messageId: data.messageId,
          pinnedAt: new Date().toISOString(),
          pinnedBy: userProfile ? userProfile.name : socket.id
        });
      }
    });
  });
  
  socket.on('chat:unpin', async (data) => {
    const groupId = userGroups.get(socket.id);
    
    const { error } = await supabase
      .from('chat_messages')
      .update({
        is_pinned: false,
        pinned_at: null,
        pinned_by: null
      })
      .eq('id', data.messageId);
    
    if (error) {

      return;
    }
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('chat:unpinned', { messageId: data.messageId });
      }
    });
  });
  
  socket.on('chat:typing:start', (data) => {
    const groupId = userGroups.get(socket.id);
    typingUsers.set(socket.id, Date.now());
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('chat:typing:start', { userId: socket.id });
      }
    });
  });
  
  socket.on('chat:typing:stop', (data) => {
    const groupId = userGroups.get(socket.id);
    typingUsers.delete(socket.id);
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('chat:typing:stop', { userId: socket.id });
      }
    });
  });
  
  // Todo typing indicator
  socket.on('todo:typing:start', (data) => {
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    const userName = userProfile ? userProfile.name : 'مستخدم';
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('todo:typing:start', { userName, text: data?.text || '' });
      }
    });
  });
  
  socket.on('todo:typing:stop', () => {
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    const userName = userProfile ? userProfile.name : 'مستخدم';
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('todo:typing:stop', { userName });
      }
    });
  });

  // Whiteboard events
  socket.on('whiteboard:get:elements', async () => {
    const groupId = userGroups.get(socket.id);

    
    if (!groupId) {
      socket.emit('whiteboard:init', []);
      return;
    }
    
    const { data, error } = await supabase
      .from('whiteboard_elements')
      .select('*')
      .eq('group_id', groupId);
    
    if (error) {

      socket.emit('whiteboard:init', []);
    } else {

      socket.emit('whiteboard:init', data ? data.map(el => JSON.parse(el.element_data)) : []);
    }
  });
  
  socket.on('whiteboard:element:add', async (data) => {
    const groupId = userGroups.get(socket.id);
    
    const { error } = await supabase.from('whiteboard_elements').insert([{
      element_id: data.element.id,
      element_data: JSON.stringify(data.element),
      group_id: groupId
    }]);
    
    if (error) {

    }
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('whiteboard:element:add', data);
      }
    });
  });
  
  socket.on('whiteboard:element:update', async (data) => {
    const groupId = userGroups.get(socket.id);
    
    const { error } = await supabase.from('whiteboard_elements')
      .update({ 
        element_data: JSON.stringify(data.element),
        updated_at: new Date().toISOString()
      })
      .eq('element_id', data.element.id);
    
    if (error) {

    }
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('whiteboard:element:update', data);
      }
    });
  });
  
  socket.on('whiteboard:element:delete', async (data) => {
    const groupId = userGroups.get(socket.id);
    
    await supabase.from('whiteboard_elements')
      .delete()
      .eq('element_id', data.elementId);
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('whiteboard:element:delete', data);
      }
    });
  });
  
  socket.on('whiteboard:clear', async () => {
    const groupId = userGroups.get(socket.id);
    
    await supabase.from('whiteboard_elements')
      .delete()
      .eq('group_id', groupId);
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('whiteboard:clear');
      }
    });
  });
  
  socket.on('whiteboard:save-template', async (data) => {
    const groupId = userGroups.get(socket.id);
    
    const { error } = await supabase.from('whiteboard_templates').insert([{
      name: data.name,
      elements: JSON.stringify(data.elements),
      group_id: groupId,
      created_by: data.userId
    }]);
    
    if (error) {

      socket.emit('whiteboard:template-saved', { success: false });
    } else {
      socket.emit('whiteboard:template-saved', { success: true });
    }
  });
  
  socket.on('whiteboard:get-templates', async () => {
    const groupId = userGroups.get(socket.id);
    
    const { data, error } = await supabase
      .from('whiteboard_templates')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false });
    
    if (error) {

      socket.emit('whiteboard:templates-list', []);
    } else {
      socket.emit('whiteboard:templates-list', data || []);
    }
  });
  
  socket.on('whiteboard:delete-template', async (templateId) => {
    const { error } = await supabase
      .from('whiteboard_templates')
      .delete()
      .eq('id', templateId);
    
    if (error) {

    }
  });

  // Tic-Tac-Toe events
  socket.on('tictactoe:get-state', () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    if (!tictactoeGames.has(groupId)) {
      tictactoeGames.set(groupId, {
        board: Array(9).fill(null),
        currentPlayer: 'X',
        gameActive: false,
        players: { X: null, O: null },
        winner: null
      });
    }
    
    socket.emit('tictactoe:state', tictactoeGames.get(groupId));
  });
  
  socket.on('tictactoe:join', (symbol) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const game = tictactoeGames.get(groupId);
    if (!game || game.players[symbol]) return;
    
    game.players[symbol] = socket.id;
    game.gameActive = game.players.X && game.players.O;
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('tictactoe:player-joined', { symbol, userId: socket.id });
      }
    });
  });
  
  socket.on('tictactoe:move', (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const game = tictactoeGames.get(groupId);
    if (!game || !game.gameActive || game.board[data.index] || game.winner) return;
    
    const playerSymbol = Object.keys(game.players).find(key => game.players[key] === socket.id);
    if (playerSymbol !== game.currentPlayer) return;
    
    game.board[data.index] = data.player;
    
    const result = checkWinner(game.board);
    if (result) {
      game.winner = result.winner;
      game.gameActive = false;
      io.sockets.sockets.forEach((s) => {
        if (userGroups.get(s.id) === groupId) {
          s.emit('tictactoe:game-over', { winner: result.winner, winningLine: result.line });
        }
      });
    } else if (!game.board.includes(null)) {
      game.gameActive = false;
      io.sockets.sockets.forEach((s) => {
        if (userGroups.get(s.id) === groupId) {
          s.emit('tictactoe:game-over', { winner: null });
        }
      });
    }
    
    game.currentPlayer = game.currentPlayer === 'X' ? 'O' : 'X';
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('tictactoe:move', { index: data.index, player: data.player, nextPlayer: game.currentPlayer });
      }
    });
  });
  
  // Ludo events
  socket.on('ludo:get-state', () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    if (!ludoGames.has(groupId)) {
      ludoGames.set(groupId, {
        players: { red: null, blue: null, green: null, yellow: null },
        pieces: { red: [0, 0, 0, 0], blue: [0, 0, 0, 0], green: [0, 0, 0, 0], yellow: [0, 0, 0, 0] },
        currentTurn: 'red',
        diceValue: 0,
        gameActive: false,
        canMove: false,
        consecutiveSixes: 0
      });
    }
    
    const game = ludoGames.get(groupId);
    // Set turn to first active player
    if (game.gameActive && !game.players[game.currentTurn]) {
      const activePlayers = ['red', 'blue', 'green', 'yellow'].filter(c => game.players[c] !== null);
      if (activePlayers.length > 0) {
        game.currentTurn = activePlayers[0];
      }
    }
    
    socket.emit('ludo:state', game);
  });
  
  socket.on('ludo:join', (color) => {
    const groupId = userGroups.get(socket.id);

    
    if (!groupId) {

      return;
    }
    
    const game = ludoGames.get(groupId);
    if (!game) {

      return;
    }
    
    if (game.players[color]) {

      socket.emit('ludo:error', { message: `اللون ${color} محجوز بالفعل` });
      return;
    }
    
    // Check if player already has a color
    const existingColor = Object.keys(game.players).find(c => game.players[c] === socket.id);
    if (existingColor) {

      socket.emit('ludo:error', { message: 'لقد اخترت لوناً بالفعل' });
      return;
    }
    
    game.players[color] = socket.id;
    game.gameActive = Object.values(game.players).filter(p => p !== null).length >= 2;
    
    // Set turn to first active player if current turn is not active
    if (game.gameActive && !game.players[game.currentTurn]) {
      const activePlayers = ['red', 'blue', 'green', 'yellow'].filter(c => game.players[c] !== null);
      if (activePlayers.length > 0) {
        game.currentTurn = activePlayers[0];
      }
    }
    

    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('ludo:player-joined', { color, userId: socket.id });
        s.emit('ludo:state', game);
      }
    });
  });
  
  socket.on('ludo:roll-dice', () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const game = ludoGames.get(groupId);
    if (!game) return;
    
    if (!game.gameActive) {
      socket.emit('ludo:error', { message: 'اللعبة غير نشطة - يجب أن ينضم لاعبان على الأقل' });
      return;
    }
    
    if (game.canMove) return;
    
    const playerColor = Object.keys(game.players).find(key => game.players[key] === socket.id);
    if (!playerColor) {
      socket.emit('ludo:error', { message: 'يجب اختيار لون أولاً' });
      return;
    }
    
    if (playerColor !== game.currentTurn) return;
    
    const diceValue = Math.floor(Math.random() * 6) + 1;
    game.diceValue = diceValue;
    
    if (diceValue === 6) {
      game.consecutiveSixes = (game.consecutiveSixes || 0) + 1;
      if (game.consecutiveSixes >= 3) {
        game.consecutiveSixes = 0;
        game.currentTurn = getNextPlayer(game, playerColor);
        game.diceValue = 0;
        io.sockets.sockets.forEach((s) => {
          if (userGroups.get(s.id) === groupId) {
            s.emit('ludo:dice-rolled', { 
              value: diceValue, 
              canMove: false, 
              currentTurn: game.currentTurn, 
              message: 'ثلاث سداسيات! الدور التالي' 
            });
          }
        });
        return;
      }
    } else {
      game.consecutiveSixes = 0;
    }
    
    const canMove = game.pieces[playerColor].some((pos) => isValidMove(playerColor, pos, diceValue));
    game.canMove = canMove;
    
    if (!canMove) {
      game.currentTurn = getNextPlayer(game, playerColor);
      game.diceValue = 0;
      game.consecutiveSixes = 0;
    }
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('ludo:dice-rolled', { 
          value: diceValue, 
          canMove, 
          currentTurn: game.currentTurn, 
          keepTurn: diceValue === 6
        });
      }
    });
  });
  
  socket.on('ludo:move', (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const game = ludoGames.get(groupId);
    if (!game || !game.canMove) return;
    
    const { color, pieceIndex } = data;
    
    const playerColor = Object.keys(game.players).find(key => game.players[key] === socket.id);
    if (playerColor !== color) {

      socket.emit('ludo:error', { message: 'لا يمكنك تحريك قطع لاعب آخر' });
      return;
    }
    
    if (game.currentTurn !== color) {

      socket.emit('ludo:error', { message: 'ليس دورك' });
      return;
    }
    const currentPos = game.pieces[color][pieceIndex];
    

    
    if (!isValidMove(color, currentPos, game.diceValue)) {

      socket.emit('ludo:error', { message: 'حركة غير صالحة' });
      return;
    }
    
    let newPos;
    if (currentPos === 0) {
      newPos = LUDO_CONFIG.startPositions[color];
    } else {
      newPos = calculateNewPosition(color, currentPos, game.diceValue);
    }
    
    if (newPos <= 0) {
      socket.emit('ludo:error', { message: 'حركة غير صالحة' });
      return;
    }
    
    game.pieces[color][pieceIndex] = newPos;
    
    // Check captures
    if (newPos < 100 && !LUDO_CONFIG.safePositions.includes(newPos)) {
      ['red', 'blue', 'green', 'yellow'].forEach(opponentColor => {
        if (opponentColor !== color) {
          game.pieces[opponentColor].forEach((opponentPos, opponentIndex) => {
            if (opponentPos === newPos && opponentPos > 0 && opponentPos < 100) {
              game.pieces[opponentColor][opponentIndex] = 0;
            }
          });
        }
      });
    }
    
    game.canMove = false;
    
    // Check win
    const hasWon = game.pieces[color].every(pos => pos >= 100);
    if (hasWon) {
      const activePlayers = Object.values(game.players).filter(p => p !== null).length;
      if (activePlayers === 2) {
        game.gameActive = false;
      } else {
        game.players[color] = null;
      }
      io.sockets.sockets.forEach((s) => {
        if (userGroups.get(s.id) === groupId) {
          s.emit('ludo:game-won', { color, userId: socket.id });
        }
      });
      return;
    }
    
    const wasSix = game.diceValue === 6;
    const nextTurn = wasSix ? color : getNextPlayer(game, color);
    
    if (!wasSix) game.consecutiveSixes = 0;
    
    game.currentTurn = nextTurn;
    game.diceValue = 0;
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('ludo:piece-moved', { 
          color, 
          pieceIndex, 
          newPosition: newPos, 
          canMove: false, 
          nextTurn, 
          keepTurn: wasSix,
          shouldRollAgain: wasSix,
          allPieces: game.pieces
        });
      }
    });
  });
  
  socket.on('ludo:reset', () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const game = ludoGames.get(groupId);
    if (!game) return;
    
    Object.assign(game, {
      pieces: { red: [0, 0, 0, 0], blue: [0, 0, 0, 0], green: [0, 0, 0, 0], yellow: [0, 0, 0, 0] },
      currentTurn: 'red',
      diceValue: 0,
      canMove: false,
      consecutiveSixes: 0
    });
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('ludo:reset', game);
      }
    });
  });
  
  socket.on('tictactoe:reset', () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const game = tictactoeGames.get(groupId);
    if (!game) return;
    
    game.board = Array(9).fill(null);
    game.currentPlayer = 'X';
    game.winner = null;
    game.gameActive = game.players.X && game.players.O;
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('tictactoe:reset', game);
      }
    });
  });

  // Screen Share events
  socket.on('screenshare:start', async (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    // Check max sharers limit (3)
    const groupShares = Array.from(activeScreenShares.values()).filter(s => s.groupId === groupId);
    if (groupShares.length >= 3) {
      socket.emit('screenshare:limit-reached');
      return;
    }
    
    const userProfile = userProfiles.get(socket.id);
    const userName = userProfile ? userProfile.name : data.userName;
    
    // Save to Supabase
    const { data: session, error } = await supabase
      .from('screenshare_sessions')
      .insert([{
        user_id: socket.id,
        user_name: userName,
        group_id: groupId
      }])
      .select()
      .single();
    
    const shareData = {
      userId: socket.id,
      userName: userName,
      groupId: groupId,
      sessionId: session?.id,
      startTime: Date.now()
    };
    
    activeScreenShares.set(socket.id, shareData);
    
    // Auto-stop after 10 minutes
    setTimeout(() => {
      if (activeScreenShares.has(socket.id)) {
        socket.emit('screenshare:time-expired');
        handleScreenShareStop(socket.id, groupId);
      }
    }, 10 * 60 * 1000);
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('screenshare:started', {
          userId: socket.id,
          userName: userName
        });
      }
    });
  });
  
  socket.on('screenshare:request', async (data) => {
    const groupId = userGroups.get(socket.id);
    const targetSocket = io.sockets.sockets.get(data.to);
    if (targetSocket && userGroups.get(data.to) === groupId) {
      const userProfile = userProfiles.get(socket.id);
      const viewerName = data.viewerName || userProfile?.name || 'مستخدم';
      
      targetSocket.emit('screenshare:request', { 
        from: socket.id,
        viewerName: viewerName
      });
      
      // Log viewer
      const shareData = activeScreenShares.get(data.to);
      if (shareData?.sessionId && userProfile) {
        await supabase.from('screenshare_viewers').insert([{
          session_id: shareData.sessionId,
          viewer_id: socket.id,
          viewer_name: userProfile.name
        }]);
        
        // Update viewers count
        await supabase.rpc('increment_viewers', { session_id: shareData.sessionId });
      }
      
      // Track viewer in memory
      if (!shareData.viewers) shareData.viewers = new Set();
      shareData.viewers.add(viewerName);
      
      // Broadcast to all viewers of this share
      io.sockets.sockets.forEach((s) => {
        if (userGroups.get(s.id) === groupId) {
          s.emit('screenshare:viewer-joined', {
            sharerId: data.to,
            viewerName: viewerName
          });
        }
      });
    }
  });
  
  socket.on('screenshare:viewer-left', (data) => {
    const groupId = userGroups.get(socket.id);
    const shareData = activeScreenShares.get(data.sharerId);
    
    if (shareData && shareData.viewers) {
      shareData.viewers.delete(data.viewerName);
    }
    
    // Broadcast to all in group
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('screenshare:viewer-left', {
          sharerId: data.sharerId,
          viewerName: data.viewerName
        });
      }
    });
  });
  

  
  socket.on('screenshare:stop', async () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    await handleScreenShareStop(socket.id, groupId);
  });
  
  socket.on('screenshare:get-active', () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const groupShares = [];
    activeScreenShares.forEach((share, userId) => {
      if (share.groupId === groupId && userId !== socket.id) {
        groupShares.push(share);
      }
    });
    
    socket.emit('screenshare:active-list', groupShares);
  });
  
  socket.on('screenshare:offer', (data) => {
    const groupId = userGroups.get(socket.id);
    const targetSocket = io.sockets.sockets.get(data.to);
    if (targetSocket && userGroups.get(data.to) === groupId) {
      const userProfile = userProfiles.get(socket.id);
      targetSocket.emit('screenshare:offer', {
        from: socket.id,
        offer: data.offer,
        sharerName: userProfile?.name || 'مستخدم'
      });
    }
  });
  
  socket.on('screenshare:answer', (data) => {
    const groupId = userGroups.get(socket.id);
    const targetSocket = io.sockets.sockets.get(data.to);
    if (targetSocket && userGroups.get(data.to) === groupId) {
      targetSocket.emit('screenshare:answer', {
        from: socket.id,
        answer: data.answer
      });
    }
  });
  
  socket.on('screenshare:ice', (data) => {
    const groupId = userGroups.get(socket.id);
    const targetSocket = io.sockets.sockets.get(data.to);
    if (targetSocket && userGroups.get(data.to) === groupId) {
      targetSocket.emit('screenshare:ice', {
        from: socket.id,
        candidate: data.candidate
      });
    }
  });

  // Excel events
  socket.on('excel:join', async (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    if (!excelSheets.has(groupId)) {
      excelSheets.set(groupId, { cells: {}, users: new Set() });
    }
    
    const sheet = excelSheets.get(groupId);
    sheet.users.add(socket.id);
    
    // Load and send tabs
    const tabs = await loadSheetTabs(groupId);
    
    // If no tabs, create default one
    if (tabs.length === 0) {
      await saveSheetTab(groupId, 1, 'Sheet1', null, 0);
      tabs.push({ sheet_id: 1, name: 'Sheet1', color: null, position: 0, row_heights: {}, col_widths: {} });
    }
    
    socket.emit('excel:tabs-init', tabs);
    
    // Load first sheet data with dimensions
    const firstSheetId = tabs[0].sheet_id;
    const firstSheetCells = await loadExcelCells(groupId, firstSheetId);
    const firstSheetDimensions = tabs[0];
    
    socket.emit('excel:init', { 
      cells: firstSheetCells,
      rowHeights: firstSheetDimensions.row_heights || {},
      colWidths: firstSheetDimensions.col_widths || {},
      colCount: firstSheetDimensions.col_count || 26,
      rowCount: firstSheetDimensions.row_count || 50,
      lastModified: firstSheetDimensions.updated_at
    });
    
    // Notify all users in group about user count
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('excel:users-count', sheet.users.size);
      }
    });
  });
  
  socket.on('excel:leave', () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId || !excelSheets.has(groupId)) return;
    
    const sheet = excelSheets.get(groupId);
    sheet.users.delete(socket.id);
    
    // Notify remaining users
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('excel:users-count', sheet.users.size);
      }
    });
  });
  
  socket.on('excel:save-tab', async (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    await saveSheetTab(groupId, data.sheetId, data.name, data.color, data.position);
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('excel:tab-updated', data);
      }
    });
  });
  
  socket.on('excel:delete-tab', async (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    await deleteSheetTab(groupId, data.sheetId);
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('excel:tab-deleted', { sheetId: data.sheetId });
      }
    });
  });
  
  socket.on('excel:update-cell', async (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const sheet = excelSheets.get(groupId);
    if (!sheet) return;
    
    const sheetId = data.sheetId || 1;
    const cellKey = `${sheetId}_${data.cellId}`;
    
    sheet.cells[cellKey] = {
      value: data.value,
      displayValue: data.displayValue,
      format: sheet.cells[cellKey]?.format || {},
      mergeInfo: data.mergeInfo || sheet.cells[cellKey]?.mergeInfo || {},
      sheetId: sheetId
    };
    
    // Save to Supabase
    await saveExcelCell(groupId, data.cellId, data.value, data.displayValue, sheet.cells[cellKey].format, sheet.cells[cellKey].mergeInfo, sheetId);
    
    // Broadcast to others
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('excel:cell-update', data);
      }
    });
  });
  
  socket.on('excel:cursor', (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('excel:user-cursor', data);
      }
    });
  });
  
  socket.on('excel:format', async (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const sheet = excelSheets.get(groupId);
    if (!sheet) return;
    
    const sheetId = data.sheetId || 1;
    const cellKey = `${sheetId}_${data.cellId}`;
    
    if (!sheet.cells[cellKey]) {
      sheet.cells[cellKey] = { value: '', displayValue: '', sheetId };
    }
    sheet.cells[cellKey].format = data.format;
    sheet.cells[cellKey].mergeInfo = data.mergeInfo || sheet.cells[cellKey].mergeInfo || {};
    
    // Save to Supabase
    await saveExcelCell(
      groupId, 
      data.cellId, 
      sheet.cells[cellKey].value, 
      sheet.cells[cellKey].displayValue, 
      data.format,
      sheet.cells[cellKey].mergeInfo,
      sheetId
    );
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('excel:format-update', data);
      }
    });
  });
  
  socket.on('excel:save-sheet', async (data) => {
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    console.log('💾 Server: Save request for:', data.name, 'groupId:', groupId);
    
    if (!groupId) return;
    
    const sheet = excelSheets.get(groupId);
    if (!sheet) {
      console.log('❌ Server: No sheet data');
      return;
    }
    
    // Get all tabs
    const { data: tabs } = await supabase
      .from('excel_sheet_tabs')
      .select('*')
      .eq('group_id', groupId)
      .order('position', { ascending: true });
    
    console.log('📄 Server: Tabs count:', tabs?.length || 0);
    
    // Check if exists
    const { data: existing } = await supabase
      .from('excel_sheets')
      .select('id')
      .eq('group_id', groupId)
      .eq('name', data.name)
      .maybeSingle();
    
    let error;
    if (existing) {
      console.log('🔄 Server: Updating existing project:', data.name, 'id:', existing.id);
      const result = await supabase
        .from('excel_sheets')
        .update({
          cells: JSON.stringify(sheet.cells),
          tabs: JSON.stringify(tabs || []),
          updated_at: new Date().toISOString()
        })
        .eq('id', existing.id);
      error = result.error;
    } else {
      console.log('➕ Server: Creating new project:', data.name);
      const result = await supabase
        .from('excel_sheets')
        .insert([{
          name: data.name,
          cells: JSON.stringify(sheet.cells),
          tabs: JSON.stringify(tabs || []),
          group_id: groupId,
          created_by: userProfile?.id
        }]);
      error = result.error;
    }
    
    if (error) {
      console.log('❌ Server: Save failed:', error.message);
      socket.emit('excel:save-error', { message: 'فشل الحفظ' });
    } else {
      console.log('✅ Server: Save success - emitting to client');
      socket.emit('excel:save-success', { message: 'تم الحفظ بنجاح' });
    }
  });
  
  socket.on('excel:load-sheets', async () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const { data, error } = await supabase
      .from('excel_sheets')
      .select('id, name, created_at')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false });
    
    socket.emit('excel:sheets-list', data || []);
  });
  
  socket.on('excel:check-exists', async (data) => {
    const groupId = userGroups.get(socket.id);
    console.log('🔍 Server: Checking exists for:', data.name, 'groupId:', groupId);
    
    if (!groupId) {
      console.log('❌ Server: No groupId');
      return;
    }
    
    const { data: existing, error } = await supabase
      .from('excel_sheets')
      .select('id')
      .eq('group_id', groupId)
      .eq('name', data.name)
      .maybeSingle();
    
    console.log('📋 Server: Result -', existing ? 'exists' : 'new');
    socket.emit('excel:exists-result', { exists: !!existing });
  });
  
  socket.on('excel:load-sheet', async (sheetId) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const { data, error } = await supabase
      .from('excel_sheets')
      .select('*')
      .eq('id', sheetId)
      .eq('group_id', groupId)
      .single();
    
    if (error || !data) {
      socket.emit('excel:load-error', { message: 'فشل التحميل' });
      return;
    }
    
    // حذف جميع الخلايا القديمة من excel_cells
    await supabase
      .from('excel_cells')
      .delete()
      .eq('group_id', groupId);
    
    // Clear existing tabs
    await supabase
      .from('excel_sheet_tabs')
      .delete()
      .eq('group_id', groupId);
    
    // Restore tabs
    if (data.tabs && data.tabs.length > 0) {
      for (const tab of data.tabs) {
        await supabase
          .from('excel_sheet_tabs')
          .insert([{
            sheet_id: tab.sheet_id,
            name: tab.name,
            color: tab.color,
            position: tab.position,
            group_id: groupId
          }]);
      }
    }
    
    // حفظ الخلايا في excel_cells (فقط غير الفارغة)
    for (const [cellId, cellData] of Object.entries(data.cells)) {
      if (cellData.value || cellData.displayValue) {
        await saveExcelCell(groupId, cellId, cellData.value, cellData.displayValue, cellData.format, cellData.mergeInfo);
      }
    }
    
    // Broadcast to all users in group
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('excel:sheet-loaded', { cells: data.cells, tabs: data.tabs });
      }
    });
  });
  
  socket.on('excel:delete-sheet', async (sheetId) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    await supabase
      .from('excel_sheets')
      .delete()
      .eq('id', sheetId)
      .eq('group_id', groupId);
    
    socket.emit('excel:delete-success');
  });
  
  socket.on('excel:load-sheet-data', async (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const sheetCells = await loadExcelCells(groupId, data.sheetId);
    
    const { data: dimData } = await supabase
      .from('excel_sheet_tabs')
      .select('row_heights, col_widths, col_count, row_count')
      .eq('group_id', groupId)
      .eq('sheet_id', data.sheetId)
      .single();
    
    console.log(`📊 Loading sheet ${data.sheetId}: row_count=${dimData?.row_count}, col_count=${dimData?.col_count}`);
    
    socket.emit('excel:sheet-data-loaded', { 
      sheetId: data.sheetId, 
      cells: sheetCells,
      rowHeights: dimData?.row_heights || {},
      colWidths: dimData?.col_widths || {},
      colCount: dimData?.col_count || 26,
      rowCount: dimData?.row_count || 50
    });
  });
  
  socket.on('excel:save-dimensions', async (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    await supabase
      .from('excel_sheet_tabs')
      .update({
        row_heights: data.rowHeights,
        col_widths: data.colWidths
      })
      .eq('group_id', groupId)
      .eq('sheet_id', data.sheetId);
  });
  
  socket.on('excel:dimensions-update', (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('excel:dimensions-update', data);
      }
    });
  });
  
  socket.on('excel:update-timestamp', async (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    await supabase
      .from('excel_sheet_tabs')
      .update({ updated_at: data.timestamp })
      .eq('group_id', groupId)
      .eq('sheet_id', data.sheetId);
  });
  
  socket.on('excel:get-users-count', () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId || !excelSheets.has(groupId)) {
      socket.emit('excel:users-count', 0);
      return;
    }
    
    const sheet = excelSheets.get(groupId);
    socket.emit('excel:users-count', sheet.users.size);
  });
  
  socket.on('excel:rebuild-cells', async (data) => {
    const groupId = userGroups.get(socket.id);
    const userProfile = userProfiles.get(socket.id);
    const userName = userProfile ? userProfile.name : 'مستخدم';
    
    if (!groupId) return;
    
    const sheetId = data.sheetId || 1;
    
    console.log(`🔄 ${userName} يعيد بناء خلايا Excel للورقة: ${sheetId}, صفوف: ${data.rowCount}, أعمدة: ${data.colCount}`);
    
    const { error: deleteError } = await supabase
      .from('excel_cells')
      .delete()
      .eq('group_id', groupId)
      .eq('sheet_id', sheetId);
    
    if (deleteError) {
      console.log('❌ خطأ في حذف الخلايا القديمة:', deleteError.message);
      return;
    }
    
    console.log(`🗑️ تم حذف الخلايا القديمة للورقة: ${sheetId}`);
    
    const updateData = {};
    if (data.colCount) updateData.col_count = data.colCount;
    if (data.rowCount) updateData.row_count = data.rowCount;
    
    if (Object.keys(updateData).length > 0) {
      await supabase
        .from('excel_sheet_tabs')
        .update(updateData)
        .eq('group_id', groupId)
        .eq('sheet_id', sheetId);
      console.log(`📊 تم حفظ الأبعاد الجديدة:`, updateData);
    }
    
    for (const [cellId, cellData] of Object.entries(data.cells)) {
      if (cellData.value || cellData.displayValue) {
        await saveExcelCell(
          groupId,
          cellId,
          cellData.value,
          cellData.displayValue,
          cellData.format || {},
          cellData.mergeInfo || {},
          sheetId
        );
      }
    }
    
    console.log(`✅ تم حفظ الخلايا الجديدة بعد إعادة البناء للورقة: ${sheetId}`);
    
    io.sockets.sockets.forEach((s) => {
      if (s.id !== socket.id && userGroups.get(s.id) === groupId) {
        s.emit('excel:cells-rebuilt', { sheetId, cells: data.cells, rowCount: data.rowCount, colCount: data.colCount });
      }
    });
  });

  // Air Hockey events
  socket.on('airhockey:get-state', () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    if (!airhockeyGames.has(groupId)) {
      airhockeyGames.set(groupId, {
        puck: { x: 200, y: 300, vx: 0, vy: 0 },
        paddles: { top: { x: 200, y: 50 }, bottom: { x: 200, y: 550 } },
        score: { top: 0, bottom: 0 },
        players: { top: null, bottom: null },
        gameActive: false
      });
    }
    
    socket.emit('airhockey:state', airhockeyGames.get(groupId));
  });
  
  socket.on('airhockey:join', (side) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const game = airhockeyGames.get(groupId);
    if (!game) return;
    
    // Check if side is already taken
    if (game.players[side]) return;
    
    // Check if user is already in another side
    if (game.players.top === socket.id || game.players.bottom === socket.id) return;
    
    game.players[side] = socket.id;
    game.gameActive = game.players.top && game.players.bottom;
    
    // Start game with initial puck velocity when both players joined
    if (game.gameActive) {
      game.puck.x = 200;
      game.puck.y = 300;
      game.puck.vx = (Math.random() - 0.5) * 6;
      game.puck.vy = (Math.random() > 0.5 ? 1 : -1) * 4;
      
      // بدء حلقة الفيزياء
      startAirHockeyPhysics();
    }
    
    // Join socket to room if not already
    socket.join(groupId);
    
    // Send to current user
    socket.emit('airhockey:joined', { side, userId: socket.id, gameActive: game.gameActive });
    
    // Send to others only if game not full
    if (!game.gameActive) {
      socket.to(groupId).emit('airhockey:joined', { side, userId: socket.id, gameActive: false });
    } else {
      // Game is full, notify all to close any pending dialogs
      io.to(groupId).emit('airhockey:game-full');
    }
    
    io.to(groupId).emit('airhockey:state', game);
  });
  
  socket.on('airhockey:move', (data) => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const game = airhockeyGames.get(groupId);
    if (!game || !game.gameActive) return;
    
    const side = data.side;
    if (game.players[side] !== socket.id) return;
    
    const maxY = side === 'top' ? 280 : 570;
    const minY = side === 'top' ? 30 : 320;
    
    game.paddles[side].x = Math.max(30, Math.min(370, data.x));
    game.paddles[side].y = Math.max(minY, Math.min(maxY, data.y));
  });
  
  socket.on('airhockey:reset', () => {
    const groupId = userGroups.get(socket.id);
    if (!groupId) return;
    
    const game = airhockeyGames.get(groupId);
    if (!game) return;
    
    Object.assign(game, {
      puck: { x: 200, y: 300, vx: 0, vy: 0 },
      paddles: { top: { x: 200, y: 50 }, bottom: { x: 200, y: 550 } },
      score: { top: 0, bottom: 0 },
      players: { top: null, bottom: null },
      gameActive: false
    });
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('airhockey:reset', game);
      }
    });
  });

  // Handle disconnect
  socket.on('disconnect', async () => {
    const userProfile = userProfiles.get(socket.id);
    const groupId = userGroups.get(socket.id);

    
    // Remove from Tic-Tac-Toe game
    if (groupId && tictactoeGames.has(groupId)) {
      const game = tictactoeGames.get(groupId);
      const symbol = Object.keys(game.players).find(key => game.players[key] === socket.id);
      if (symbol) {
        game.players[symbol] = null;
        game.gameActive = false;
        io.sockets.sockets.forEach((s) => {
          if (userGroups.get(s.id) === groupId) {
            s.emit('tictactoe:player-left', { symbol });
          }
        });
      }
    }
    
    // Remove from Ludo game
    if (groupId && ludoGames.has(groupId)) {
      const game = ludoGames.get(groupId);
      const color = Object.keys(game.players).find(key => game.players[key] === socket.id);
      if (color) {
        game.players[color] = null;
        io.sockets.sockets.forEach((s) => {
          if (userGroups.get(s.id) === groupId) {
            s.emit('ludo:player-left', { color });
          }
        });
      }
    }
    
    // Clean up screen share connections
    if (activeScreenShares.has(socket.id)) {
      await handleScreenShareStop(socket.id, groupId);
    }
    
    // Notify all viewers if this user was viewing
    const disconnectViewerName = userProfile?.name || 'مستخدم';
    
    activeScreenShares.forEach((share, sharerId) => {
      if (share.groupId === groupId && share.viewers) {
        share.viewers.delete(disconnectViewerName);
        
        // Broadcast to all in group
        io.sockets.sockets.forEach((s) => {
          if (userGroups.get(s.id) === groupId) {
            s.emit('screenshare:viewer-left', {
              sharerId: sharerId,
              viewerName: disconnectViewerName
            });
          }
        });
      }
    });
    
    // Remove from Air Hockey game
    if (groupId && airhockeyGames.has(groupId)) {
      const game = airhockeyGames.get(groupId);
      const side = Object.keys(game.players).find(key => game.players[key] === socket.id);
      if (side) {
        game.players[side] = null;
        game.gameActive = false;
        io.sockets.sockets.forEach((s) => {
          if (userGroups.get(s.id) === groupId) {
            s.emit('airhockey:player-left', { side });
          }
        });
      }
    }
    
    // Remove from Excel sheet users
    if (groupId && excelSheets.has(groupId)) {
      const sheet = excelSheets.get(groupId);
      sheet.users.delete(socket.id);
      
      // Notify remaining users about updated count
      io.sockets.sockets.forEach((s) => {
        if (userGroups.get(s.id) === groupId) {
          s.emit('excel:users-count', sheet.users.size);
        }
      });
    }
    
    // Stop todo typing on disconnect
    if (userProfile) {
      io.sockets.sockets.forEach((s) => {
        if (userGroups.get(s.id) === groupId) {
          s.emit('todo:typing:stop', { userName: userProfile.name });
        }
      });
    }
    
    // إزالة المستخدم من القوائم
    cursors.delete(socket.id);
    connectedUsers.delete(socket.id);
    typingUsers.delete(socket.id);
    userProfiles.delete(socket.id);
    userGroups.delete(socket.id);
    
    const remainingGroupUsers = [];
    userProfiles.forEach((profile, id) => {
      if (userGroups.get(id) === groupId) {
        remainingGroupUsers.push(profile);
      }
    });
    
    io.sockets.sockets.forEach((s) => {
      if (userGroups.get(s.id) === groupId) {
        s.emit('cursor:removed', socket.id);
        s.emit('chat:user:left', { userId: socket.id });
        s.emit('chat:typing:stop', { userId: socket.id });
        s.emit('user:left', {
          userId: socket.id,
          userName: userProfile ? userProfile.name : null
        });
        s.emit('users:list', remainingGroupUsers);
      }
    });
  });
});

// Handle screen share stop
async function handleScreenShareStop(socketId, groupId) {
  const shareData = activeScreenShares.get(socketId);
  if (shareData?.sessionId) {
    const duration = Math.floor((Date.now() - shareData.startTime) / 1000);
    await supabase
      .from('screenshare_sessions')
      .update({
        ended_at: new Date().toISOString(),
        duration_seconds: duration
      })
      .eq('id', shareData.sessionId);
  }
  
  activeScreenShares.delete(socketId);
  
  io.sockets.sockets.forEach((s) => {
    if (userGroups.get(s.id) === groupId) {
      s.emit('screenshare:stopped', { userId: socketId });
    }
  });
}

// Generate random color for user cursor
function getRandomColor() {
  const colors = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', '#feca57', '#ff9ff3', '#54a0ff'];
  return colors[Math.floor(Math.random() * colors.length)];
}

// Get next Ludo player
function getNextPlayer(game, currentColor) {
  const colors = ['red', 'blue', 'green', 'yellow'];
  const activePlayers = colors.filter(c => game.players[c] !== null);
  const currentIndex = activePlayers.indexOf(currentColor);
  return activePlayers[(currentIndex + 1) % activePlayers.length];
}

// Check Tic-Tac-Toe winner
function checkWinner(board) {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];
  
  for (const line of lines) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  return null;
}

setInterval(() => {
  const now = Date.now();
  typingUsers.forEach((timestamp, userId) => {
    if (now - timestamp > 5000) {
      typingUsers.delete(userId);
      io.emit('chat:typing:stop', { userId });
    }
  });
}, 5000);

// Air Hockey physics loop (outside socket connection)
let airHockeyInterval = null;
let activeAirHockeyGames = 0;

function startAirHockeyPhysics() {
  if (airHockeyInterval) return;
  console.log('🏒 بدء حلقة Air Hockey Physics');
  airHockeyInterval = setInterval(() => {
    let hasActiveGames = false;
    airhockeyGames.forEach((game, groupId) => {
      if (!game.gameActive) return;
      hasActiveGames = true;
    
    game.puck.x += game.puck.vx;
    game.puck.y += game.puck.vy;
    game.puck.vx *= 0.99;
    game.puck.vy *= 0.99;
    
    // Check goals first (goal area: x=120-280)
    if (game.puck.y <= 15 && game.puck.x >= 120 && game.puck.x <= 280) {
      game.score.bottom++;
      game.puck = { x: 200, y: 300, vx: 0, vy: 0 };
      io.sockets.sockets.forEach((s) => {
        if (userGroups.get(s.id) === groupId) s.emit('airhockey:goal', { scorer: 'bottom', score: game.score });
      });
      if (game.score.bottom >= 5) {
        game.gameActive = false;
        io.sockets.sockets.forEach((s) => {
          if (userGroups.get(s.id) === groupId) s.emit('airhockey:game-over', { winner: 'bottom' });
        });
      }
      return;
    }
    
    if (game.puck.y >= 585 && game.puck.x >= 120 && game.puck.x <= 280) {
      game.score.top++;
      game.puck = { x: 200, y: 300, vx: 0, vy: 0 };
      io.sockets.sockets.forEach((s) => {
        if (userGroups.get(s.id) === groupId) s.emit('airhockey:goal', { scorer: 'top', score: game.score });
      });
      if (game.score.top >= 5) {
        game.gameActive = false;
        io.sockets.sockets.forEach((s) => {
          if (userGroups.get(s.id) === groupId) s.emit('airhockey:game-over', { winner: 'top' });
        });
      }
      return;
    }
    
    // Wall bounces (outside goal area)
    if (game.puck.x <= 15 || game.puck.x >= 385) {
      game.puck.vx *= -0.8;
      game.puck.x = game.puck.x <= 15 ? 15 : 385;
    }
    
    // Top/bottom walls (outside goal area)
    if (game.puck.y <= 15 && (game.puck.x < 120 || game.puck.x > 280)) {
      game.puck.vy *= -0.8;
      game.puck.y = 15;
    }
    if (game.puck.y >= 585 && (game.puck.x < 120 || game.puck.x > 280)) {
      game.puck.vy *= -0.8;
      game.puck.y = 585;
    }
    
    ['top', 'bottom'].forEach(side => {
      const paddle = game.paddles[side];
      const dx = game.puck.x - paddle.x;
      const dy = game.puck.y - paddle.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      
      if (dist < 45) {
        const angle = Math.atan2(dy, dx);
        game.puck.vx = Math.cos(angle) * 10;
        game.puck.vy = Math.sin(angle) * 10;
        game.puck.x = paddle.x + Math.cos(angle) * 45;
        game.puck.y = paddle.y + Math.sin(angle) * 45;
      }
    });
    
      io.sockets.sockets.forEach((s) => {
        if (userGroups.get(s.id) === groupId) s.emit('airhockey:update', game);
      });
    });
    
    // إيقاف الحلقة إذا لم تكن هناك ألعاب نشطة
    if (!hasActiveGames) {
      console.log('🏒 إيقاف حلقة Air Hockey Physics (لا توجد ألعاب نشطة)');
      clearInterval(airHockeyInterval);
      airHockeyInterval = null;
    }
  }, 1000 / 30); // تقليل من 60 إلى 30 FPS
}

function stopAirHockeyPhysics() {
  if (airHockeyInterval) {
    console.log('🏒 إيقاف حلقة Air Hockey Physics');
    clearInterval(airHockeyInterval);
    airHockeyInterval = null;
  }
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {



});
