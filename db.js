import fs from 'fs/promises';
import path from 'path';
import bcrypt from 'bcryptjs';

const DB_FILE = path.resolve(process.cwd(), 'data.json');

// Initial default state if data.json doesn't exist
const INITIAL_DATA = {
  users: [
    {
      id: "u1",
      username: "alex_pm",
      passwordHash: "", // Will hash a default "password" during DB load
      displayName: "Alex Carter",
      avatar: "avatar-indigo",
      role: "Project Manager"
    },
    {
      id: "u2",
      username: "sophie_dev",
      passwordHash: "", // Will hash a default "password"
      displayName: "Sophie Chen",
      avatar: "avatar-purple",
      role: "Lead Developer"
    },
    {
      id: "u3",
      username: "marcus_design",
      passwordHash: "", // Will hash a default "password"
      displayName: "Marcus Vance",
      avatar: "avatar-amber",
      role: "UI/UX Designer"
    }
  ],
  tasks: [
    {
      id: "t1",
      title: "Design Premium Design System",
      description: "Establish the HSL variables, fluid typography, dark/light theme definitions, and glassmorphism styling tokens.",
      status: "completed",
      priority: "high",
      dueDate: "2026-06-01",
      creatorId: "u1",
      assigneeId: "u3",
      tags: ["design", "tokens"],
      subtasks: [
        { id: "s1", title: "Select primary gradient accents", completed: true },
        { id: "s2", title: "Define custom backdrop-filters", completed: true },
        { id: "s3", title: "Create custom hover micro-animations", completed: true }
      ],
      activity: [
        { user: "Alex Carter", action: "created the task", time: "2026-05-27T10:00:00.000Z" },
        { user: "Marcus Vance", action: "completed all subtasks", time: "2026-05-27T16:30:00.000Z" },
        { user: "Alex Carter", action: "moved task to Completed", time: "2026-05-28T09:00:00.000Z" }
      ]
    },
    {
      id: "t2",
      title: "Implement Real-time Sync",
      description: "Hook up the WebSocket backend server using the ws package and build custom broadcast sync on frontend drag-and-drop.",
      status: "in-progress",
      priority: "high",
      dueDate: "2026-06-05",
      creatorId: "u1",
      assigneeId: "u2",
      tags: ["websocket", "backend"],
      subtasks: [
        { id: "s4", title: "Setup ws connection on Express server", completed: true },
        { id: "s5", title: "Program broadcast handler", completed: false },
        { id: "s6", title: "Bind drag and drop column states to socket", completed: false }
      ],
      activity: [
        { user: "Alex Carter", action: "created the task", time: "2026-05-28T08:15:00.000Z" },
        { user: "Sophie Chen", action: "started working on server websocket handlers", time: "2026-05-28T08:45:00.000Z" }
      ]
    },
    {
      id: "t3",
      title: "Optimize SVG Analytics Dashboard",
      description: "Build responsive pure SVG graphs and dynamic stats computation to visualize tasks completed vs total workload.",
      status: "todo",
      priority: "medium",
      dueDate: "2026-06-10",
      creatorId: "u1",
      assigneeId: "u3",
      tags: ["dashboard", "svg"],
      subtasks: [
        { id: "s7", title: "Create dynamic pie progress wheels", completed: false },
        { id: "s8", title: "Code priority count bar chart", completed: false }
      ],
      activity: [
        { user: "Alex Carter", action: "created the task", time: "2026-05-28T09:00:00.000Z" }
      ]
    },
    {
      id: "t4",
      title: "Refactor Session Auth",
      description: "Upgrade token verification to support HTTP-Only cookies or local bearer extraction safely, keeping it elegant.",
      status: "in-review",
      priority: "low",
      dueDate: "2026-06-12",
      creatorId: "u2",
      assigneeId: "u2",
      tags: ["security", "refactor"],
      subtasks: [
        { id: "s9", title: "Test password bcrypt comparisons", completed: true },
        { id: "s10", title: "Add JWT token expiration verification", completed: true }
      ],
      activity: [
        { user: "Sophie Chen", action: "created the task", time: "2026-05-28T07:30:00.000Z" },
        { user: "Sophie Chen", action: "completed validation tests and moved to In Review", time: "2026-05-28T08:50:00.000Z" }
      ]
    }
  ]
};

class JSONDatabase {
  constructor() {
    this.data = null;
    this.lockPromise = Promise.resolve();
  }

  // Ensure read/write operations don't collide
  async _acquireLock() {
    let release;
    const nextLock = new Promise(resolve => { release = resolve; });
    const currentLock = this.lockPromise;
    this.lockPromise = nextLock;
    await currentLock;
    return release;
  }

  async init() {
    const release = await this._acquireLock();
    try {
      try {
        const fileContent = await fs.readFile(DB_FILE, 'utf8');
        this.data = JSON.parse(fileContent);
      } catch (err) {
        // Hash passwords for initial mock users
        const defaultHash = await bcrypt.hash('password', 10);
        INITIAL_DATA.users.forEach(user => {
          if (!user.passwordHash) user.passwordHash = defaultHash;
        });

        this.data = INITIAL_DATA;
        await fs.writeFile(DB_FILE, JSON.stringify(this.data, null, 2), 'utf8');
      }
    } finally {
      release();
    }
  }

  async _save() {
    await fs.writeFile(DB_FILE, JSON.stringify(this.data, null, 2), 'utf8');
  }

  // USER CRUD
  async getUsers() {
    return this.data.users;
  }

  async findUserById(id) {
    return this.data.users.find(u => u.id === id) || null;
  }

  async findUserByUsername(username) {
    const name = username.toLowerCase().trim();
    return this.data.users.find(u => u.username.toLowerCase() === name) || null;
  }

  async createUser(username, password, displayName, avatar, role) {
    const release = await this._acquireLock();
    try {
      const existing = this.data.users.find(u => u.username.toLowerCase() === username.toLowerCase().trim());
      if (existing) {
        throw new Error("Username already taken");
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const newUser = {
        id: 'u_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 5),
        username: username.toLowerCase().trim(),
        passwordHash,
        displayName: displayName || username,
        avatar: avatar || 'avatar-indigo',
        role: role || 'Team Member'
      };

      this.data.users.push(newUser);
      await this._save();

      const { passwordHash: _, ...userWithoutPass } = newUser;
      return userWithoutPass;
    } finally {
      release();
    }
  }

  // TASK CRUD
  async getTasks() {
    return this.data.tasks;
  }

  async findTaskById(id) {
    return this.data.tasks.find(t => t.id === id) || null;
  }

  async createTask(taskData, creatorId) {
    const release = await this._acquireLock();
    try {
      const creator = this.data.users.find(u => u.id === creatorId);
      const creatorName = creator ? creator.displayName : "System";

      const newTask = {
        id: 't_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 5),
        title: taskData.title || "Untitled Task",
        description: taskData.description || "",
        status: taskData.status || "todo",
        priority: taskData.priority || "medium",
        dueDate: taskData.dueDate || new Date().toISOString().split('T')[0],
        creatorId,
        assigneeId: taskData.assigneeId || null,
        tags: Array.isArray(taskData.tags) ? taskData.tags : [],
        subtasks: Array.isArray(taskData.subtasks) ? taskData.subtasks : [],
        activity: [
          {
            user: creatorName,
            action: "created the task",
            time: new Date().toISOString()
          }
        ]
      };

      this.data.tasks.push(newTask);
      await this._save();
      return newTask;
    } finally {
      release();
    }
  }

  async updateTask(taskId, taskData, userId) {
    const release = await this._acquireLock();
    try {
      const taskIndex = this.data.tasks.findIndex(t => t.id === taskId);
      if (taskIndex === -1) {
        throw new Error("Task not found");
      }

      const original = this.data.tasks[taskIndex];
      const updater = this.data.users.find(u => u.id === userId);
      const updaterName = updater ? updater.displayName : "Someone";

      // Formulate detailed activity changes
      const changes = [];
      if (taskData.title && taskData.title !== original.title) {
        changes.push(`renamed task to "${taskData.title}"`);
      }
      if (taskData.status && taskData.status !== original.status) {
        changes.push(`moved task to ${taskData.status.toUpperCase()}`);
      }
      if (taskData.assigneeId !== undefined && taskData.assigneeId !== original.assigneeId) {
        const newAssignee = this.data.users.find(u => u.id === taskData.assigneeId);
        const name = newAssignee ? newAssignee.displayName : "Unassigned";
        changes.push(`assigned task to ${name}`);
      }
      if (taskData.priority && taskData.priority !== original.priority) {
        changes.push(`changed priority to ${taskData.priority}`);
      }

      // Merge and update
      const updatedTask = {
        ...original,
        title: taskData.title !== undefined ? taskData.title : original.title,
        description: taskData.description !== undefined ? taskData.description : original.description,
        status: taskData.status !== undefined ? taskData.status : original.status,
        priority: taskData.priority !== undefined ? taskData.priority : original.priority,
        dueDate: taskData.dueDate !== undefined ? taskData.dueDate : original.dueDate,
        assigneeId: taskData.assigneeId !== undefined ? taskData.assigneeId : original.assigneeId,
        tags: taskData.tags !== undefined ? taskData.tags : original.tags,
        subtasks: taskData.subtasks !== undefined ? taskData.subtasks : original.subtasks
      };

      // Add activities
      if (changes.length > 0) {
        changes.forEach(change => {
          updatedTask.activity.push({
            user: updaterName,
            action: change,
            time: new Date().toISOString()
          });
        });
      } else if (taskData.subtaskStatusUpdate) {
        // Special flag to note a subtask toggled
        updatedTask.activity.push({
          user: updaterName,
          action: taskData.subtaskStatusUpdate,
          time: new Date().toISOString()
        });
      } else if (JSON.stringify(original.subtasks) !== JSON.stringify(updatedTask.subtasks)) {
        updatedTask.activity.push({
          user: updaterName,
          action: "updated checklist subtasks",
          time: new Date().toISOString()
        });
      }

      this.data.tasks[taskIndex] = updatedTask;
      await this._save();
      return updatedTask;
    } finally {
      release();
    }
  }

  async deleteTask(taskId, userId) {
    const release = await this._acquireLock();
    try {
      const taskIndex = this.data.tasks.findIndex(t => t.id === taskId);
      if (taskIndex === -1) {
        throw new Error("Task not found");
      }

      const task = this.data.tasks[taskIndex];
      const deleter = this.data.users.find(u => u.id === userId);
      const deleterName = deleter ? deleter.displayName : "Someone";

      this.data.tasks.splice(taskIndex, 1);
      await this._save();

      // Return a log message for real-time announcements
      return {
        taskId,
        deletedTitle: task.title,
        message: `${deleterName} deleted the task "${task.title}"`
      };
    } finally {
      release();
    }
  }
}

const db = new JSONDatabase();
await db.init();

export default db;
