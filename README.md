# FinChat Server

Node.js + Express + MongoDB backend for the FinChat chat-based ledger app, with Socket.IO for realtime messaging.

## Quick Start

```bash
cd server
cp .env.example .env   # edit .env with your values
npm install
npm run dev             # starts with nodemon
```

Requires **Node ≥ 18** and a running **MongoDB** instance.

## API Endpoints

All routes are prefixed with `/v1`.

### Auth
| Method | Path                  | Auth | Description                |
|--------|-----------------------|------|----------------------------|
| POST   | `/auth/login`         | No   | Login with Google ID token |
| POST   | `/auth/refresh`       | No   | Refresh JWT                |
| PUT    | `/auth/verify-phone`  | Yes  | Add/verify phone number    |
| GET    | `/auth/profile`       | Yes  | Get current user profile   |
| PUT    | `/auth/profile`       | Yes  | Update profile (name, avatar) |

### Chats
| Method | Path                         | Auth | Description              |
|--------|------------------------------|------|--------------------------|
| GET    | `/chats`                     | Yes  | List user's chats        |
| POST   | `/chats`                     | Yes  | Create/find chat by phone |
| GET    | `/chats/:chatId/messages`    | Yes  | Paginated messages       |
| POST   | `/chats/:chatId/messages`    | Yes  | Send a text message      |
| GET    | `/chats/:chatId/ledger`      | Yes  | Get chat ledger          |

### Transactions
| Method | Path                             | Auth | Description          |
|--------|----------------------------------|------|----------------------|
| POST   | `/transactions`                  | Yes  | Create transaction   |
| POST   | `/transactions/:id/accept`       | Yes  | Accept transaction   |
| POST   | `/transactions/:id/reject`       | Yes  | Reject transaction   |

### Users
| Method | Path                    | Auth | Description            |
|--------|-------------------------|------|------------------------|
| GET    | `/users/phone/:phone`   | Yes  | Find user by phone     |

### Devices
| Method | Path                | Auth | Description            |
|--------|---------------------|------|------------------------|
| POST   | `/devices/register` | Yes  | Register FCM token     |

## Socket.IO Events

Connect with `{ auth: { token: '<JWT>' } }`.

| Event (client → server)  | Payload                          |
|---------------------------|----------------------------------|
| `join_chat`               | `{ chat_id }`                    |
| `leave_chat`              | `{ chat_id }`                    |
| `typing`                  | `{ chat_id }`                    |
| `stop_typing`             | `{ chat_id }`                    |
| `message_seen`            | `{ chat_id, message_id }`        |

| Event (server → client)  | Payload                          |
|---------------------------|----------------------------------|
| `new_message`             | Message object                   |
| `typing`                  | `{ chat_id, user_id }`           |
| `stop_typing`             | `{ chat_id, user_id }`           |
| `transaction_update`      | Transaction object               |
| `user_online`             | `{ user_id }`                    |
| `user_offline`            | `{ user_id }`                    |
| `message_seen`            | `{ chat_id, message_id, seen_by }` |
