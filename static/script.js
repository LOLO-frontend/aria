let currentTab = 'login';
let userName = '';
let userEmail = '';
let currentChatId = null;
let chatHistory = [];

function toggleSidebar() {
  const sidebar = document.querySelector('.sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  sidebar.classList.toggle('open');
  overlay.style.display = sidebar.classList.contains('open') ? 'block' : 'none';
}

// ── Auth ─────────────────────────────────────────────────────────────────────

function switchTab(tab) {
  currentTab = tab;
  document.getElementById('tab-login').classList.toggle('active', tab === 'login');
  document.getElementById('tab-register').classList.toggle('active', tab === 'register');
  document.getElementById('auth-error').textContent = '';
}

function submitAuth() {
  const email    = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value.trim();
  if (!email || !password) return;

  fetch(`/${currentTab}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  })
  .then(res => res.json())
  .then(data => {
    if (data.error) {
      document.getElementById('auth-error').textContent = data.error;
      return;
    }
    userEmail = email;
    document.getElementById('auth-screen').style.display = 'none';
    if (data.needs_name) {
      document.getElementById('name-screen').style.display = 'flex';
    } else {
      enterApp(data.name);
    }
  });
}

document.getElementById('auth-password').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitAuth();
});

// ── Name screen ───────────────────────────────────────────────────────────────

function submitName() {
  const name = document.getElementById('name-input').value.trim();
  if (!name) return;

  fetch('/save-name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  })
  .then(res => res.json())
  .then(data => {
    document.getElementById('name-screen').style.display = 'none';
    enterApp(data.name);
  });
}

document.getElementById('name-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitName();
});

// ── App init ──────────────────────────────────────────────────────────────────

function enterApp(name) {
  userName = name;
  document.getElementById('app').style.display = 'flex';
  document.getElementById('user-name').textContent = name;
  document.getElementById('user-avatar').textContent = name.charAt(0).toUpperCase();
  document.getElementById('chat-header-label').textContent = `Hello, ${name} 👋`;
  loadChats();
  appendMessage('assistant', `Hello ${name}! I'm ARIA, your RC planes and helicopters assistant. What are you building today?`);
}

function logout() {
  fetch('/logout', { method: 'POST' })
  .then(() => location.reload());
}

// ── Chat list ─────────────────────────────────────────────────────────────────

function loadChats() {
  fetch('/chats')
  .then(res => res.json())
  .then(chats => {
    const list = document.getElementById('chat-list');
    list.innerHTML = '';
    if (!Array.isArray(chats)) return;
    chats.forEach(chat => {
      const li = document.createElement('li');
      li.className = 'history-item';
      li.dataset.id = chat.id;
      li.innerHTML = `
      <span class="chat-title" onclick="loadChat(${chat.id})" ondblclick="renameChat(${chat.id}, this)">${chat.title}</span>
      <button class="delete-btn" onclick="deleteChat(${chat.id})">✕</button>
      `;
      if (chat.id === currentChatId) li.classList.add('active');
      list.appendChild(li);
    });
  });
}

function renameChat(id, el) {
  const oldTitle = el.textContent;
  el.contentEditable = true;
  el.focus();

  const range = document.createRange();
  range.selectNodeContents(el);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);

  el.addEventListener('keydown', function handler(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      el.contentEditable = false;
      el.removeEventListener('keydown', handler);
      const newTitle = el.textContent.trim() || oldTitle;
      el.textContent = newTitle;
      fetch(`/chats/${id}/rename`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle })
      });
    }
    if (e.key === 'Escape') {
      el.contentEditable = false;
      el.textContent = oldTitle;
      el.removeEventListener('keydown', handler);
    }
  });
}

function loadChat(id) {
  fetch(`/chats/${id}`)
  .then(res => res.json())
  .then(data => {
    currentChatId = data.id;
    chatHistory = data.messages;
    const msgs = document.getElementById('messages');
    msgs.innerHTML = '';
    data.messages.forEach(m => appendMessage(m.role, m.content));
    document.querySelectorAll('.history-item').forEach(li => {
      li.classList.toggle('active', parseInt(li.dataset.id) === id);
    });
  });
}

function deleteChat(id) {
  fetch(`/chats/${id}`, { method: 'DELETE' })
  .then(() => {
    if (currentChatId === id) {
      currentChatId = null;
      chatHistory = [];
      document.getElementById('messages').innerHTML = '';
    }
    loadChats();
  });
}

function newChat() {
  currentChatId = null;
  chatHistory = [];
  document.getElementById('messages').innerHTML = '';
  document.querySelectorAll('.history-item').forEach(li => li.classList.remove('active'));
  appendMessage('assistant', `What are you working on today, ${userName}?`);
}

// ── Messaging ─────────────────────────────────────────────────────────────────

const input   = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');

input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = input.scrollHeight + 'px';
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

function showTyping() {
  const msgs = document.getElementById('messages');
  const div = document.createElement('div');
  div.className = 'message ai typing-indicator';
  div.id = 'typing';
  div.innerHTML = `
    <div class="message-avatar ai-avatar"></div>
    <div class="message-body">
      <span class="dot"></span>
      <span class="dot"></span>
      <span class="dot"></span>
    </div>
  `;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

function hideTyping() {
  const el = document.getElementById('typing');
  if (el) el.remove();
}

sendBtn.addEventListener('click', sendMessage);

function sendMessage() {
  const text = input.value.trim();
  if (!text) return;

  appendMessage('user', text);
  input.value = '';
  input.style.height = 'auto';

  const payload = {
    message: text,
    chat_id: currentChatId,
    history: chatHistory
  };
showTyping();
  fetch('/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
  .then(res => res.json())
  .then(data => {
    if (data.error) return;
    hideTyping();
    appendMessage('assistant', data.reply);
    currentChatId = data.chat_id;
    chatHistory.push({ role: 'user', content: text });
    chatHistory.push({ role: 'assistant', content: data.reply });
    loadChats();
  });
}

function appendMessage(role, text) {
  const msgs = document.getElementById('messages');
  const div  = document.createElement('div');
  div.className = `message ${role === 'assistant' ? 'ai' : 'user'}`;

  const avatar = role === 'assistant'
    ? `<div class="message-avatar ai-avatar"></div>`
    : `<div class="message-avatar user-avatar">${userName.charAt(0).toUpperCase()}</div>`;

  const body = `<div class="message-body">${marked.parse(text)}</div>`;

  div.innerHTML = role === 'assistant' ? `${avatar}${body}` : `${body}${avatar}`;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}