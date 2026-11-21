// Determine API base URL (relative for same origin, fallback to localhost:3000)
const API_BASE = (() => {
  if (typeof window !== 'undefined' && window.location && window.location.protocol.startsWith('http')) {
    return window.location.origin;
  }
  return 'http://localhost:3000';
})();

let socket = null;
let token = localStorage.getItem('token');
let currentUsername = null;
let currentChatUser = null;
let registeredUsers = [];
let onlineUsersList = new Set();
const seenMessageIds = new Set();

// DOM Elements
const authDiv = document.getElementById('auth');
const registerDiv = document.getElementById('register');
const chatDiv = document.getElementById('chat');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const showRegisterLink = document.getElementById('showRegister');
const showLoginLink = document.getElementById('showLogin');

const loggedInUsernameEl = document.getElementById('loggedInUsername');
const myAvatarEl = document.getElementById('myAvatar');
const logoutBtn = document.getElementById('logoutBtn');

const userSearchInput = document.getElementById('userSearchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
const usersListEl = document.getElementById('UsersList');
const userCountBadge = document.getElementById('userCountBadge');
const noUsersNotice = document.getElementById('noUsersNotice');

const mainChat = document.getElementById('mainChat');
const emptyChatState = document.getElementById('emptyChatState');
const activeChatWindow = document.getElementById('activeChatWindow');
const backToUsersBtn = document.getElementById('backToUsersBtn');

const currentChannelEl = document.getElementById('currentChannel');
const chatUserAvatar = document.getElementById('chatUserAvatar');
const chatUserStatus = document.getElementById('chatUserStatus');
const chatUserOnlineDot = document.getElementById('chatUserOnlineDot');

const messagesDiv = document.getElementById('messages');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const emojiBtn = document.getElementById('emojiBtn');
const emojiPickerWrapper = document.getElementById('emojiPickerWrapper');
const emojiPicker = document.getElementById('emojiPicker');

// ==================== EVENT LISTENERS ====================

// Toggle Auth Forms
showRegisterLink?.addEventListener('click', (e) => {
  e.preventDefault();
  authDiv.classList.add('hidden');
  registerDiv.classList.remove('hidden');
});

showLoginLink?.addEventListener('click', (e) => {
  e.preventDefault();
  registerDiv.classList.add('hidden');
  authDiv.classList.remove('hidden');
});

// Form Submissions
loginForm?.addEventListener('submit', handleLogin);
registerForm?.addEventListener('submit', handleRegister);
logoutBtn?.addEventListener('click', handleLogout);

// Messaging
sendBtn?.addEventListener('click', sendMessage);
messageInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

// Search Contacts
userSearchInput?.addEventListener('input', handleSearch);
clearSearchBtn?.addEventListener('click', () => {
  if (userSearchInput) userSearchInput.value = '';
  clearSearchBtn?.classList.add('hidden');
  renderUsersList(registeredUsers);
});

// Mobile Back Button
backToUsersBtn?.addEventListener('click', () => {
  mainChat?.classList.remove('mobile-active');
});

// Emoji Picker
emojiBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  emojiPickerWrapper?.classList.toggle('hidden');
});

emojiPicker?.addEventListener('emoji-click', (e) => {
  if (messageInput) {
    messageInput.value += e.detail.unicode;
    messageInput.focus();
  }
});

document.addEventListener('click', (e) => {
  if (!emojiPickerWrapper?.contains(e.target) && e.target !== emojiBtn) {
    emojiPickerWrapper?.classList.add('hidden');
  }
});

// ==================== INITIALIZATION ====================
if (token) {
  currentUsername = extractUsernameFromToken(token);
  if (currentUsername) {
    showChat();
  } else {
    handleLogout();
  }
}

// ==================== AUTH HANDLERS ====================

async function handleLogin(e) {
  e.preventDefault();
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const username = usernameInput ? usernameInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value : '';

  if (!username || !password) {
    alert('Please enter both username and password.');
    return;
  }

  let loginData;
  try {
    const res = await fetch(`${API_BASE}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    loginData = await res.json();
    if (!res.ok) {
      alert(loginData.message || 'Login failed. Please check your credentials.');
      return;
    }
  } catch (networkErr) {
    console.error('Login network error:', networkErr);
    alert('Unable to connect to server. Please check your network or server status.');
    return;
  }

  // Once login API succeeds, initialize chat view safely
  try {
    token = loginData.token;
    localStorage.setItem('token', token);
    currentUsername = loginData.user?.username || extractUsernameFromToken(token);
    showChat();
  } catch (uiErr) {
    console.error('Error transitioning to chat interface:', uiErr);
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const usernameInput = document.getElementById('regUsername');
  const passwordInput = document.getElementById('regPassword');
  const username = usernameInput ? usernameInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value : '';

  if (!username || !password) {
    alert('Please choose a username and password.');
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    const data = await res.json();
    if (!res.ok) {
      alert(data.message || 'Registration failed.');
      return;
    }

    alert('Registration successful! You can now log in.');
    registerDiv.classList.add('hidden');
    authDiv.classList.remove('hidden');

    const loginUserField = document.getElementById('username');
    const loginPassField = document.getElementById('password');
    if (loginUserField) loginUserField.value = username;
    if (loginPassField) {
      loginPassField.value = '';
      loginPassField.focus();
    }
  } catch (err) {
    console.error('Registration network error:', err);
    alert('Unable to connect to server. Please check your network or server status.');
  }
}

function handleLogout() {
  localStorage.removeItem('token');
  token = null;
  currentUsername = null;
  currentChatUser = null;
  registeredUsers = [];
  onlineUsersList.clear();
  seenMessageIds.clear();

  if (socket) {
    try {
      socket.disconnect();
    } catch (e) {}
    socket = null;
  }

  chatDiv?.classList.add('hidden');
  registerDiv?.classList.add('hidden');
  authDiv?.classList.remove('hidden');
}

function showChat() {
  authDiv?.classList.add('hidden');
  registerDiv?.classList.add('hidden');
  chatDiv?.classList.remove('hidden');

  // Display Logged-in Username & Avatar
  if (loggedInUsernameEl) loggedInUsernameEl.textContent = currentUsername || 'User';
  if (myAvatarEl && currentUsername) {
    myAvatarEl.src = `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(currentUsername)}`;
  }

  // 1. ALWAYS load registered users immediately via REST API
  loadUsers();

  // 2. Initialize real-time Socket.IO connection independently
  initSocket();
}

// ==================== USER MANAGEMENT ====================

async function loadUsers() {
  if (!token) return;

  try {
    const res = await fetch(`${API_BASE}/api/users`, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (res.status === 401) {
      console.warn('Session expired or token invalid');
      handleLogout();
      return;
    }

    if (!res.ok) {
      console.error('Failed to load users: HTTP status', res.status);
      return;
    }

    const data = await res.json();
    if (!Array.isArray(data)) {
      console.error('Expected array from /api/users, received:', data);
      return;
    }

    const normalizedCurrent = (currentUsername || '').trim().toLowerCase();

    // Map strings or user objects and exclude currently logged-in user
    registeredUsers = data
      .map(u => typeof u === 'string' ? { username: u } : u)
      .filter(u => u && u.username && u.username.trim().toLowerCase() !== normalizedCurrent);

    // Apply presence status
    registeredUsers.forEach(u => {
      u.isOnline = onlineUsersList.has(u.username.toLowerCase()) || !!u.isOnline;
    });

    renderUsersList(registeredUsers);
  } catch (err) {
    console.error('Error fetching registered users:', err);
  }
}

function renderUsersList(usersToRender) {
  if (!usersListEl) return;
  usersListEl.innerHTML = '';

  const list = usersToRender || [];
  if (userCountBadge) userCountBadge.textContent = list.length;

  if (list.length === 0) {
    noUsersNotice?.classList.remove('hidden');
    return;
  }
  noUsersNotice?.classList.add('hidden');

  list.forEach(user => {
    const li = document.createElement('li');
    const isActive = currentChatUser && currentChatUser.toLowerCase() === user.username.toLowerCase();
    li.className = `user-item ${isActive ? 'active' : ''}`;
    li.dataset.username = user.username;

    const avatarUrl = user.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(user.username)}`;
    const isOnline = onlineUsersList.has(user.username.toLowerCase()) || !!user.isOnline;

    const lastMsg = user.lastMessage;
    const lastMsgText = lastMsg ? escapeHTML(lastMsg.content) : 'No messages yet';
    const lastMsgTime = lastMsg ? formatMessageTime(lastMsg.timestamp) : '';
    const unreadCount = user.unreadCount || 0;

    li.innerHTML = `
      <div class="user-avatar-wrapper">
        <img class="avatar" src="${avatarUrl}" alt="${escapeHTML(user.username)}" />
        <span class="status-dot ${isOnline ? 'online' : 'offline'}"></span>
      </div>
      <div class="user-meta">
        <div class="user-meta-top">
          <span class="user-name">${escapeHTML(user.username)}</span>
          <span class="last-msg-time">${lastMsgTime}</span>
        </div>
        <div class="user-meta-bottom">
          <span class="last-msg-preview">${lastMsgText}</span>
          ${unreadCount > 0 ? `<span class="unread-badge">${unreadCount}</span>` : ''}
        </div>
      </div>
    `;

    li.addEventListener('click', () => selectChat(user.username, avatarUrl));
    usersListEl.appendChild(li);
  });
}

function handleSearch(e) {
  const query = e.target.value.trim().toLowerCase();
  if (query) {
    clearSearchBtn?.classList.remove('hidden');
    const filtered = registeredUsers.filter(u => u.username.toLowerCase().includes(query));
    renderUsersList(filtered);
  } else {
    clearSearchBtn?.classList.add('hidden');
    renderUsersList(registeredUsers);
  }
}

// ==================== CHAT INTERACTION ====================

async function selectChat(username, avatarUrl) {
  if (!username) return;
  currentChatUser = username;

  // Highlight in sidebar
  document.querySelectorAll('.user-item').forEach(item => {
    item.classList.toggle('active', item.dataset.username?.toLowerCase() === username.toLowerCase());
  });

  // Switch UI from empty state to active chat
  emptyChatState?.classList.add('hidden');
  activeChatWindow?.classList.remove('hidden');
  mainChat?.classList.add('mobile-active');

  // Update header
  if (currentChannelEl) currentChannelEl.textContent = username;
  const avatar = avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(username)}`;
  if (chatUserAvatar) chatUserAvatar.src = avatar;

  updateChatHeaderStatus(username);

  // Clear messages container and reset seen IDs for active thread
  if (messagesDiv) messagesDiv.innerHTML = '';
  seenMessageIds.clear();

  // Clear unread badge in local list
  const userObj = registeredUsers.find(u => u.username.toLowerCase() === username.toLowerCase());
  if (userObj) {
    userObj.unreadCount = 0;
    renderUsersList(registeredUsers);
  }

  // Fetch conversation history from MongoDB
  try {
    const res = await fetch(`${API_BASE}/api/messages/${encodeURIComponent(username)}`, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (res.ok) {
      const msgs = await res.json();
      if (Array.isArray(msgs)) {
        msgs.forEach(appendMessage);
        scrollToBottom();
      }
    }
  } catch (err) {
    console.error('Error fetching chat history:', err);
  }

  // Notify server that messages from this user are read
  if (socket && socket.connected) {
    socket.emit('markAsRead', { sender: username });
  }

  messageInput?.focus();
}

function updateChatHeaderStatus(username) {
  if (!chatUserOnlineDot || !chatUserStatus) return;
  const isOnline = onlineUsersList.has(username.toLowerCase());
  chatUserOnlineDot.className = `status-dot ${isOnline ? 'online' : 'offline'}`;
  chatUserStatus.className = `user-status-text ${isOnline ? 'online' : ''}`;
  chatUserStatus.textContent = isOnline ? 'online' : 'offline';
}

// ==================== SEND & RECEIVE MESSAGES ====================

function sendMessage() {
  if (!currentChatUser) {
    alert('Please select a user to start chatting');
    return;
  }

  const content = messageInput?.value.trim();
  if (!content) return;

  if (messageInput) messageInput.value = '';

  const payload = {
    to: currentChatUser,
    content: content
  };

  // 1. Send via Socket.IO if connected
  if (socket && socket.connected) {
    socket.emit('privateMessage', payload, (res) => {
      if (res && res.error) {
        console.error('Socket send error:', res.error);
        alert(res.error);
      }
    });
  } else {
    // 2. Fallback to REST API if Socket.IO is offline
    fetch(`${API_BASE}/api/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    })
    .then(res => res.json())
    .then(msg => {
      if (msg._id) {
        appendMessage(msg);
        updateLatestMessage(currentChatUser, msg);
      }
    })
    .catch(err => {
      console.error('Failed to send message via API:', err);
      alert('Failed to send message. Please check your connection.');
    });
  }

  messageInput?.focus();
}

function appendMessage(msg) {
  if (!msg || !messagesDiv) return;

  // Deduplicate by message ID
  if (msg._id) {
    if (seenMessageIds.has(msg._id)) return;
    seenMessageIds.add(msg._id);
  }

  const isMe = msg.sender && currentUsername && msg.sender.toLowerCase() === currentUsername.toLowerCase();
  const div = document.createElement('div');
  div.className = `message ${isMe ? 'sent' : 'received'}`;

  const timeFormatted = formatMessageTime(msg.timestamp || new Date());
  const ticks = isMe ? `<span class="read-ticks ${msg.read ? '' : 'unread'}">✔✔</span>` : '';

  div.innerHTML = `
    <div class="message-content">${escapeHTML(msg.content || msg.message || '')}</div>
    <div class="message-meta">
      <span class="message-time">${timeFormatted}</span>
      ${ticks}
    </div>
  `;

  messagesDiv.appendChild(div);
  scrollToBottom();
}

function scrollToBottom() {
  if (messagesDiv) {
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  }
}

// Update the latest message preview and move conversation to top of list
function updateLatestMessage(partnerUsername, msg) {
  if (!partnerUsername || !msg) return;
  const userIndex = registeredUsers.findIndex(u => u.username.toLowerCase() === partnerUsername.toLowerCase());

  if (userIndex !== -1) {
    registeredUsers[userIndex].lastMessage = {
      content: msg.content || msg.message,
      sender: msg.sender,
      timestamp: msg.timestamp || new Date(),
      read: msg.read
    };

    // If message was received from another user while that chat was not open
    if (msg.sender.toLowerCase() === partnerUsername.toLowerCase() &&
        (!currentChatUser || currentChatUser.toLowerCase() !== partnerUsername.toLowerCase())) {
      registeredUsers[userIndex].unreadCount = (registeredUsers[userIndex].unreadCount || 0) + 1;
    }

    // Move to top of contacts list (WhatsApp style)
    const [targetUser] = registeredUsers.splice(userIndex, 1);
    registeredUsers.unshift(targetUser);

    renderUsersList(registeredUsers);
  }
}

// ==================== SOCKET.IO INTEGRATION ====================

function initSocket() {
  if (typeof io === 'undefined') {
    console.warn('Socket.IO library not detected. Running in standard HTTP mode.');
    return;
  }

  if (!token) return;

  try {
    if (socket) {
      socket.disconnect();
      socket = null;
    }

    socket = io(API_BASE, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000
    });

    socket.on('connect', () => {
      console.log('Socket.IO connected successfully for user:', currentUsername);
    });

    socket.on('connect_error', (err) => {
      console.warn('Socket.IO connection notice:', err.message);
      // Only logout if token is explicitly rejected as invalid
      if (err.message && err.message.toLowerCase().includes('token required')) {
        handleLogout();
      }
    });

    // Online users broadcast
    socket.on('onlineUsers', (users) => {
      if (Array.isArray(users)) {
        onlineUsersList = new Set(users.map(u => String(u).toLowerCase()));
        registeredUsers.forEach(u => {
          u.isOnline = onlineUsersList.has(u.username.toLowerCase());
        });
        renderUsersList(registeredUsers);

        if (currentChatUser) {
          updateChatHeaderStatus(currentChatUser);
        }
      }
    });

    // Individual user presence change
    socket.on('userStatus', ({ username, isOnline }) => {
      if (!username) return;
      const lower = username.toLowerCase();
      if (isOnline) {
        onlineUsersList.add(lower);
      } else {
        onlineUsersList.delete(lower);
      }

      const u = registeredUsers.find(user => user.username.toLowerCase() === lower);
      if (u) {
        u.isOnline = isOnline;
        renderUsersList(registeredUsers);
      }

      if (currentChatUser && currentChatUser.toLowerCase() === lower) {
        updateChatHeaderStatus(username);
      }
    });

    // Incoming private message
    socket.on('privateMessage', handleIncomingMessage);
    socket.on('receiveMessage', handleIncomingMessage);

    // Message sent acknowledgment
    socket.on('messageSent', (msg) => {
      if (currentChatUser && msg.receiver && msg.receiver.toLowerCase() === currentChatUser.toLowerCase()) {
        appendMessage(msg);
        updateLatestMessage(currentChatUser, msg);
      }
    });

    // Read receipts
    socket.on('messagesRead', ({ by }) => {
      if (currentChatUser && by && currentChatUser.toLowerCase() === by.toLowerCase()) {
        document.querySelectorAll('.read-ticks.unread').forEach(tick => {
          tick.classList.remove('unread');
        });
      }
    });
  } catch (err) {
    console.warn('Socket.IO initialization error:', err);
  }
}

function handleIncomingMessage(msg) {
  if (!msg) return;

  const senderLower = (msg.sender || '').toLowerCase();
  const receiverLower = (msg.receiver || '').toLowerCase();
  const currentLower = (currentUsername || '').toLowerCase();
  const chatLower = (currentChatUser || '').toLowerCase();

  const partner = senderLower === currentLower ? msg.receiver : msg.sender;

  // If message belongs to active chat thread
  if (senderLower === chatLower || (senderLower === currentLower && receiverLower === chatLower)) {
    appendMessage(msg);
    if (senderLower === chatLower && socket && socket.connected) {
      socket.emit('markAsRead', { sender: msg.sender });
    }
  }

  updateLatestMessage(partner, msg);
}

// ==================== UTILITY FUNCTIONS ====================

function extractUsernameFromToken(jwtToken) {
  try {
    const payload = JSON.parse(atob(jwtToken.split('.')[1]));
    return payload.username;
  } catch (e) {
    return null;
  }
}

function formatMessageTime(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
