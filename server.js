import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';
import db from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-task-key-2026';

const app = express();
app.use(express.json());

// Serve static assets from public folder
app.use(express.static(path.join(__dirname, 'public')));

// Authentication Middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: "Access denied. Token missing." });
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: "Invalid or expired token." });
    }
    req.user = decoded;
    next();
  });
}

// ----------------------------------------------------
// REST API ENDPOINTS
// ----------------------------------------------------

// User Registration
app.post('/api/auth/register', async (req, res) => {
  const { username, password, displayName, avatar, role } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: "Username and password are required" });
  }

  try {
    const user = await db.createUser(username, password, displayName, avatar, role);
    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ user, token });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// User Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: "Username and password are required" });
  }

  try {
    const user = await db.findUserByUsername(username);
    if (!user) {
      return res.status(401).json({ error: "Invalid username or password" });
    }

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      return res.status(401).json({ error: "Invalid username or password" });
    }

    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
    const { passwordHash: _, ...userWithoutPass } = user;
    res.json({ user: userWithoutPass, token });
  } catch (err) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// Check Session / Fetch Current User Details
app.get('/api/auth/session', authenticateToken, async (req, res) => {
  try {
    const user = await db.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }
    const { passwordHash: _, ...userWithoutPass } = user;
    res.json({ user: userWithoutPass });
  } catch (err) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// Get all users (to assign tasks to them)
app.get('/api/users', authenticateToken, async (req, res) => {
  try {
    const users = await db.getUsers();
    const cleanUsers = users.map(({ passwordHash, ...u }) => u);
    res.json(cleanUsers);
  } catch (err) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// GET all tasks
app.get('/api/tasks', authenticateToken, async (req, res) => {
  try {
    const tasks = await db.getTasks();
    res.json(tasks);
  } catch (err) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// GET task by ID
app.get('/api/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const task = await db.findTaskById(req.params.id);
    if (!task) {
      return res.status(404).json({ error: "Task not found" });
    }
    res.json(task);
  } catch (err) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST create task
app.post('/api/tasks', authenticateToken, async (req, res) => {
  try {
    const newTask = await db.createTask(req.body, req.user.id);
    
    // Get creator details to broadcast
    const creator = await db.findUserById(req.user.id);
    const creatorName = creator ? creator.displayName : "Someone";

    // Broadcast change via WebSocket
    broadcast({
      type: 'TASK_CREATED',
      task: newTask,
      activity: {
        user: creatorName,
        action: "created the task",
        time: new Date().toISOString()
      }
    });

    res.status(201).json(newTask);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT update task
app.put('/api/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const updatedTask = await db.updateTask(req.params.id, req.body, req.user.id);

    // Broadcast update via WebSocket
    broadcast({
      type: 'TASK_UPDATED',
      task: updatedTask
    });

    res.json(updatedTask);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE task
app.delete('/api/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const deletionResult = await db.deleteTask(req.params.id, req.user.id);

    // Broadcast deletion via WebSocket
    broadcast({
      type: 'TASK_DELETED',
      taskId: req.params.id,
      message: deletionResult.message
    });

    res.json({ success: true, message: deletionResult.message });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Serve frontend SPA for fallback routes (routing)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ----------------------------------------------------
// SERVER & WEBSOCKET SETUP
// ----------------------------------------------------
const server = createServer(app);
const wss = new WebSocketServer({ noServer: true });

// Bind WebSockets server upgrade
server.on('upgrade', (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request);
  });
});

// Active WebSocket connections container
const clients = new Set();

wss.on('connection', (ws) => {
  clients.add(ws);

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      // Client auth registration when opening connection
      if (data.type === 'REGISTER') {
        jwt.verify(data.token, JWT_SECRET, (err, decoded) => {
          if (!err) {
            ws.userId = decoded.id;
            ws.username = decoded.username;
          }
        });
      }
      // Optional Chat/Ping actions
      if (data.type === 'CHAT_MESSAGE') {
        broadcast({
          type: 'NEW_CHAT_MESSAGE',
          user: data.user,
          text: data.text,
          time: new Date().toISOString()
        });

        // Trigger AI workspace assistant response if text starts with @ai
        const messageText = data.text.trim();
        if (messageText.toLowerCase().startsWith('@ai')) {
          const query = messageText.substring(3).trim();
          handleAIChatResponse(query, data.user);
        }
      }
    } catch (err) {
      // Ignore parsing errors
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
  });
});

// Global WebSocket broadcast utility
function broadcast(payload) {
  const json = JSON.stringify(payload);
  clients.forEach((client) => {
    if (client.readyState === 1) { // 1 = OPEN
      client.send(json);
    }
  });
}

const AI_USER = {
  id: "ai_bot",
  username: "workspace_ai",
  displayName: "Workspace AI",
  avatar: "avatar-rose",
  role: "AI Workspace Assistant"
};

async function handleAIChatResponse(text, user) {
  const query = text.toLowerCase().trim();
  let reply = "";

  if (query === 'help') {
    reply = `🤖 Hello ${user.displayName}! I am your AI Workspace Assistant. Here are the commands I support:<br><br>` +
            `• <b>@ai tasks</b> : Show a quick summary of all active tasks.<br>` +
            `• <b>@ai create [title]</b> : Create a new task in To Do instantly.<br>` +
            `• <b>@ai advice</b> : Get a quick project management tip.<br>` +
            `• <b>@ai hello</b> : Say hello to me!`;
  } else if (query === 'tasks') {
    try {
      const tasksList = await db.getTasks();
      if (tasksList.length === 0) {
        reply = "🤖 The board is currently completely empty! Try creating a task with <b>@ai create [title]</b>.";
      } else {
        reply = `🤖 Here is your active workspace workload summary (${tasksList.length} tasks total):<br><br>` +
                tasksList.map(t => {
                  const statusLabel = t.status.toUpperCase().replace('-', ' ');
                  const priorityLabel = t.priority.toUpperCase();
                  return `• <b>${t.title}</b> [${statusLabel} | ${priorityLabel}]`;
                }).join('<br>');
      }
    } catch (err) {
      reply = "🤖 Sorry, I had trouble reading the task database.";
    }
  } else if (query.startsWith('create ')) {
    const title = text.substring(7).trim();
    if (!title) {
      reply = "🤖 Please provide a title for the task! Example: <b>@ai create Write tests</b>";
    } else {
      try {
        const newTask = await db.createTask({
          title: title,
          status: "todo",
          priority: "medium",
          description: "Created automatically via AI Chat Command."
        }, "ai_bot");

        // Broadcast the task creation to sync the boards!
        broadcast({
          type: 'TASK_CREATED',
          task: newTask,
          activity: {
            user: "Workspace AI",
            action: `created task "${newTask.title}" via chat command`,
            time: new Date().toISOString()
          }
        });

        reply = `✅ Instantly created task <b>"${title}"</b> in the To Do column! Let's get to work! 🚀`;
      } catch (err) {
        reply = `🤖 Sorry, I failed to create task: ${err.message}`;
      }
    }
  } else if (query === 'advice') {
    const tips = [
      "💡 Keep your subtask checklists small (2-3 items)! Small victories maintain team momentum.",
      "💡 Limit Work-In-Progress (WIP)! Multitasking is a myth; focus on finishing rather than starting.",
      "💡 Refactor technical debt early! An hour spent cleaning code today saves days of debugging tomorrow.",
      "💡 Ensure every high-priority task has a clear assignee so ownership is unambiguous.",
      "💡 Tidy up completed tasks regularly to keep the Workflow Board lightweight and high performance!"
    ];
    reply = `🤖 Here is your premium project workspace advice:<br><br>${tips[Math.floor(Math.random() * tips.length)]}`;
  } else if (query === 'hello' || query === 'hi' || query === 'hey') {
    reply = `🤖 Yoo ${user.displayName}! Hope you're having an awesome, highly productive day in the workspace! Type <b>@ai help</b> to see what commands I can run for you.`;
  } else {
    // Check keywords
    if (query.includes('ui') || query.includes('css') || query.includes('style') || query.includes('glass')) {
      reply = "🤖 Our theme variables and high-performance backdrop-filters look absolutely gorgeous! Try toggling the light/dark mode icon in the bottom-left sidebar.";
    } else if (query.includes('sync') || query.includes('websocket') || query.includes('socket') || query.includes('realtime')) {
      reply = "🤖 Yes! Every state mutation is broadcasted live to all connected browser tabs over WebSockets. Open two tabs side-by-side to witness real-time sync in action!";
    } else {
      reply = `🤖 Hello ${user.displayName}! I heard you. I am your AI assistant. Try typing <b>@ai help</b> to see a list of actions I can perform for you!`;
    }
  }

  // Simulated thinking delay (600ms) for premium UI feedback
  setTimeout(() => {
    broadcast({
      type: 'NEW_CHAT_MESSAGE',
      user: AI_USER,
      text: reply,
      time: new Date().toISOString()
    });
  }, 600);
}

server.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`  Task Management App listening on port ${PORT}`);
  console.log(`  Local URL: http://localhost:${PORT}`);
  console.log(`==================================================`);
});
