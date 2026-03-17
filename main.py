from flask import Flask, render_template, request, jsonify, session
from flask_sqlalchemy import SQLAlchemy
from groq import Groq
import json

app = Flask(__name__)
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///aria.db'
app.config['SECRET_KEY'] = 'aria-secret-key-2024'
db = SQLAlchemy(app)


# ── Models ───────────────────────────────────────────────────────────────────

class User(db.Model):
    id       = db.Column(db.Integer, primary_key=True)
    email    = db.Column(db.String(120), unique=True, nullable=False)
    password = db.Column(db.String(200), nullable=False)
    name     = db.Column(db.String(80), nullable=True)
    chats    = db.relationship('Chat', backref='user', lazy=True)

class Chat(db.Model):
    id       = db.Column(db.Integer, primary_key=True)
    user_id  = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    title    = db.Column(db.String(100), nullable=False, default='New Chat')
    messages = db.Column(db.Text, nullable=False, default='[]')

with app.app_context():
    db.create_all()

client = Groq(api_key="YOUR_GROQ_API_KEY_HERE")

SYSTEM_PROMPT = """You are ARIA, an expert AI assistant specializing in RC planes and helicopters.
You help users with building, designing, troubleshooting, parts selection, tuning, and flying tips.
Keep responses concise and practical. Use bullet points for lists of steps or parts."""


# ── Auth routes ───────────────────────────────────────────────────────────────

@app.route("/")
def index():
    return render_template('index.html')

@app.route("/register", methods=["POST"])
def register():
    data     = request.json
    email    = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400
    if User.query.filter_by(email=email).first():
        return jsonify({"error": "An account with that email already exists"}), 400

    user = User(email=email, password=password)
    db.session.add(user)
    db.session.commit()
    session['user_id'] = user.id
    return jsonify({"message": "Account created", "needs_name": True})

@app.route("/login", methods=["POST"])
def login():
    data     = request.json
    email    = data.get("email", "").strip().lower()
    password = data.get("password", "")

    user = User.query.filter_by(email=email, password=password).first()
    if not user:
        return jsonify({"error": "Invalid email or password"}), 401

    session['user_id'] = user.id
    return jsonify({"message": "Logged in", "name": user.name, "needs_name": not user.name})

@app.route("/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"message": "Logged out"})

@app.route("/save-name", methods=["POST"])
def save_name():
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Not logged in"}), 401

    name = request.json.get("name", "").strip()
    if not name:
        return jsonify({"error": "Name is required"}), 400

    user = User.query.get(user_id)
    user.name = name
    db.session.commit()
    return jsonify({"message": "Name saved", "name": name})


# ── Chat routes ───────────────────────────────────────────────────────────────

@app.route("/chat", methods=["POST"])
def chat():
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Not logged in"}), 401

    data     = request.json
    user_msg = data.get("message", "")
    chat_id  = data.get("chat_id")
    history  = data.get("history", [])

    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for m in history:
        messages.append({"role": m["role"], "content": m["content"]})
    messages.append({"role": "user", "content": user_msg})

    response = client.chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=messages,
        max_tokens=600
    )
    reply = response.choices[0].message.content

    if chat_id:
        chat_obj = Chat.query.filter_by(id=chat_id, user_id=user_id).first()
        if chat_obj:
            msgs = json.loads(chat_obj.messages)
            msgs.append({"role": "user", "content": user_msg})
            msgs.append({"role": "assistant", "content": reply})
            chat_obj.messages = json.dumps(msgs)
            db.session.commit()
    else:
        msgs = [
            {"role": "user", "content": user_msg},
            {"role": "assistant", "content": reply}
        ]
        title = user_msg[:45] + ("..." if len(user_msg) > 45 else "")
        chat_obj = Chat(user_id=user_id, title=title, messages=json.dumps(msgs))
        db.session.add(chat_obj)
        db.session.commit()
        chat_id = chat_obj.id

    return jsonify({"reply": reply, "chat_id": chat_id})

@app.route("/chats", methods=["GET"])
def get_chats():
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Not logged in"}), 401

    chats = Chat.query.filter_by(user_id=user_id).order_by(Chat.id.desc()).all()
    return jsonify([{"id": c.id, "title": c.title} for c in chats])

@app.route("/chats/<int:chat_id>", methods=["GET"])
def get_chat(chat_id):
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Not logged in"}), 401

    chat = Chat.query.filter_by(id=chat_id, user_id=user_id).first()
    if not chat:
        return jsonify({"error": "Not found"}), 404

    return jsonify({"id": chat.id, "title": chat.title, "messages": json.loads(chat.messages)})

@app.route("/chats/<int:chat_id>", methods=["DELETE"])
def delete_chat(chat_id):
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Not logged in"}), 401

    chat = Chat.query.filter_by(id=chat_id, user_id=user_id).first()
    if not chat:
        return jsonify({"error": "Not found"}), 404

    db.session.delete(chat)
    db.session.commit()
    return jsonify({"message": "Deleted"})


if __name__ == "__main__":
    app.run(debug=True)