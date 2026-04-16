# School Management System

A Next.js (Pages Router) application for managing schools — students, teachers, classes, attendance, grades, fees, and more.

---

## Tech Stack

| Layer      | Technology                |
| ---------- | ------------------------- |
| Framework  | Next.js 14 (Pages Router) |
| Styling    | Tailwind CSS              |
| Database   | MongoDB + Mongoose        |
| Validation | Zod                       |
| Linting    | ESLint + Prettier         |

---

## Getting Started

### 1. Prerequisites

- Node.js ≥ 18
- MongoDB running locally **or** a MongoDB Atlas connection string

### 2. Clone & install

```bash
git clone <repo-url> school-management-system
cd school-management-system
npm install
```

### 3. Configure environment variables

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```
MONGODB_URI=mongodb://localhost:27017/school-management
NEXTAUTH_SECRET=replace-with-a-random-secret
NEXTAUTH_URL=http://localhost:3000
NEXT_PUBLIC_APP_NAME=School Management System
```

### 4. Run in development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 5. Health check

```bash
curl http://localhost:3000/api/health
# => { "ok": true }
```

---

## Folder Structure

```
school-management-system/
├── pages/
│   ├── _app.js              # Global layout wrapper
│   ├── _document.js         # Custom HTML document
│   ├── index.js             # Root redirect → /dashboard
│   ├── api/
│   │   └── health.js        # GET /api/health
│   ├── auth/
│   │   ├── login.js
│   │   ├── forgot.js
│   │   └── reset.js
│   └── dashboard/
│       ├── index.js         # Generic dashboard
│       ├── admin/index.js
│       ├── teacher/index.js
│       └── parent/index.js
│
├── components/
│   ├── layout/
│   │   ├── Layout.js        # Shell (sidebar + topbar)
│   │   ├── Sidebar.js
│   │   └── Topbar.js
│   ├── forms/
│   │   └── InputField.js    # Reusable labelled input
│   └── tables/
│       └── DataTable.js     # Generic sortable table
│
├── lib/
│   ├── db.js                # Mongoose connection (cached)
│   ├── auth.js              # Password hashing / tokens
│   └── helpers.js           # withErrorHandler, getPagination, …
│
├── models/
│   └── User.js              # Mongoose User schema
│
├── services/
│   └── userService.js       # User business logic
│
├── validators/
│   └── authValidator.js     # Zod schemas + validate()
│
├── middlewares/
│   ├── auth.js              # withAuth() HOF for API routes
│   └── rbac.js              # assertRole / assertAnyRole
│
├── utils/
│   └── index.js             # formatDate, titleCase, …
│
└── styles/
    └── globals.css          # Tailwind directives + utility classes
```

---

## Scripts

| Command          | Description                  |
| ---------------- | ---------------------------- |
| `npm run dev`    | Start dev server (port 3000) |
| `npm run build`  | Production build             |
| `npm start`      | Start production server      |
| `npm run lint`   | ESLint                       |
| `npm run format` | Prettier (write)             |

---

## Auth pages (no layout)

Auth pages (`/auth/login`, `/auth/forgot`, `/auth/reset`) render outside the main shell.
Mark any page with `PageComponent.noLayout = true` to skip the Layout wrapper.

---

## Adding a new page (example: Students)

1. Create `pages/students/index.js`
2. Add the nav entry to `components/layout/Sidebar.js` → `NAV_GROUPS`
3. Add the page title to `components/layout/Topbar.js` → `PAGE_TITLES`
4. Create `models/Student.js`, `services/studentService.js`, `pages/api/students/index.js`

---

## Next Steps

- [ ] Integrate session management (iron-session or next-auth)
- [ ] Implement `POST /api/auth/login` → issue session cookie
- [ ] Implement `POST /api/auth/forgot` and `POST /api/auth/reset`
- [ ] Build Students, Teachers, Classes CRUD pages
- [ ] Add Attendance and Grades modules
- [ ] Add Fee/Invoice management
- [ ] Role-based routing guard in `_app.js`
