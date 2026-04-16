# Master Data API — Sample Payloads

Base URL: `/api`
Auth: All endpoints require `Authorization: Bearer <accessToken>` header.
Roles: `SUPER_ADMIN` or `SCHOOL_ADMIN` only.

> **School scoping**
>
> - `SCHOOL_ADMIN` — `schoolId` is taken from the JWT automatically; supplying it in the body/query is ignored.
> - `SUPER_ADMIN` — must pass `schoolId` in the request body (writes) or `?schoolId=` query param (reads). Omitting it returns data across all schools.

---

## 1. Academic Years

### `POST /api/academic-years` — Create

**Request**

```json
{
  "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
  "name": "2024-2025",
  "startDate": "2024-09-01",
  "endDate": "2025-06-30",
  "isActive": true
}
```

**Response `201`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c10",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "name": "2024-2025",
    "startDate": "2024-09-01T00:00:00.000Z",
    "endDate": "2025-06-30T00:00:00.000Z",
    "isActive": true,
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-01T10:00:00.000Z"
  }
}
```

> When `isActive: true`, all other academic years for that school are automatically set to `isActive: false`.

---

### `GET /api/academic-years` — List

**Query params**

| Param      | Type    | Default | Description             |
| ---------- | ------- | ------- | ----------------------- |
| `schoolId` | string  | —       | SUPER_ADMIN only        |
| `search`   | string  | —       | Partial match on `name` |
| `isActive` | boolean | —       | Filter by active status |
| `page`     | number  | 1       |                         |
| `limit`    | number  | 20      |                         |

**Example** `GET /api/academic-years?isActive=true&page=1&limit=10`

**Response `200`**

```json
{
  "data": [
    {
      "_id": "665f1a2b3c4d5e6f7a8b9c10",
      "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
      "name": "2024-2025",
      "startDate": "2024-09-01T00:00:00.000Z",
      "endDate": "2025-06-30T00:00:00.000Z",
      "isActive": true,
      "createdAt": "2024-06-01T10:00:00.000Z",
      "updatedAt": "2024-06-01T10:00:00.000Z"
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 10,
  "pages": 1
}
```

---

### `GET /api/academic-years/:id` — Get One

**Response `200`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c10",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "name": "2024-2025",
    "startDate": "2024-09-01T00:00:00.000Z",
    "endDate": "2025-06-30T00:00:00.000Z",
    "isActive": true,
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-01T10:00:00.000Z"
  }
}
```

---

### `PATCH /api/academic-years/:id` — Update

Only `name`, `startDate`, `endDate`, `isActive` may be updated. `schoolId` is immutable.

**Request**

```json
{
  "endDate": "2025-07-15",
  "isActive": false
}
```

**Response `200`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c10",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "name": "2024-2025",
    "startDate": "2024-09-01T00:00:00.000Z",
    "endDate": "2025-07-15T00:00:00.000Z",
    "isActive": false,
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-03T08:22:00.000Z"
  }
}
```

---

### `DELETE /api/academic-years/:id` — Delete

Blocked if any Terms reference this academic year.

**Response `200`**

```json
{ "message": "Academic year deleted successfully" }
```

**Error `409`** — when terms exist

```json
{ "message": "Cannot delete academic year with existing terms" }
```

---

## 2. Terms

### `POST /api/terms` — Create

Term dates must fall within the parent academic year's date range.

**Request**

```json
{
  "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
  "academicYearId": "665f1a2b3c4d5e6f7a8b9c10",
  "name": "Term 1",
  "startDate": "2024-09-01",
  "endDate": "2024-12-20"
}
```

**Response `201`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c20",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "academicYearId": {
      "_id": "665f1a2b3c4d5e6f7a8b9c10",
      "name": "2024-2025"
    },
    "name": "Term 1",
    "startDate": "2024-09-01T00:00:00.000Z",
    "endDate": "2024-12-20T00:00:00.000Z",
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-01T10:00:00.000Z"
  }
}
```

---

### `GET /api/terms` — List

| Param            | Type   | Description             |
| ---------------- | ------ | ----------------------- |
| `schoolId`       | string | SUPER_ADMIN only        |
| `academicYearId` | string | Filter by parent year   |
| `search`         | string | Partial match on `name` |
| `page`           | number | Default 1               |
| `limit`          | number | Default 20              |

**Example** `GET /api/terms?academicYearId=665f1a2b3c4d5e6f7a8b9c10`

**Response `200`**

```json
{
  "data": [
    {
      "_id": "665f1a2b3c4d5e6f7a8b9c20",
      "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
      "academicYearId": {
        "_id": "665f1a2b3c4d5e6f7a8b9c10",
        "name": "2024-2025"
      },
      "name": "Term 1",
      "startDate": "2024-09-01T00:00:00.000Z",
      "endDate": "2024-12-20T00:00:00.000Z",
      "createdAt": "2024-06-01T10:00:00.000Z",
      "updatedAt": "2024-06-01T10:00:00.000Z"
    },
    {
      "_id": "665f1a2b3c4d5e6f7a8b9c21",
      "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
      "academicYearId": {
        "_id": "665f1a2b3c4d5e6f7a8b9c10",
        "name": "2024-2025"
      },
      "name": "Term 2",
      "startDate": "2025-01-06",
      "endDate": "2025-03-28T00:00:00.000Z",
      "createdAt": "2024-06-01T10:05:00.000Z",
      "updatedAt": "2024-06-01T10:05:00.000Z"
    }
  ],
  "total": 2,
  "page": 1,
  "limit": 20,
  "pages": 1
}
```

---

### `PATCH /api/terms/:id` — Update

Only `name`, `startDate`, `endDate` may be updated. `academicYearId` is immutable.

**Request**

```json
{
  "endDate": "2024-12-22"
}
```

**Response `200`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c20",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "academicYearId": {
      "_id": "665f1a2b3c4d5e6f7a8b9c10",
      "name": "2024-2025"
    },
    "name": "Term 1",
    "startDate": "2024-09-01T00:00:00.000Z",
    "endDate": "2024-12-22T00:00:00.000Z",
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-04T09:00:00.000Z"
  }
}
```

---

### `DELETE /api/terms/:id`

**Response `200`**

```json
{ "message": "Term deleted successfully" }
```

---

## 3. Classes

### `POST /api/classes` — Create

**Request**

```json
{
  "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
  "name": "Grade 1",
  "sortOrder": 1
}
```

**Response `201`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c30",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "name": "Grade 1",
    "sortOrder": 1,
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-01T10:00:00.000Z"
  }
}
```

---

### `GET /api/classes` — List

| Param      | Type   | Description             |
| ---------- | ------ | ----------------------- |
| `schoolId` | string | SUPER_ADMIN only        |
| `search`   | string | Partial match on `name` |
| `page`     | number | Default 1               |
| `limit`    | number | Default 20              |

**Response `200`**

```json
{
  "data": [
    {
      "_id": "665f1a2b3c4d5e6f7a8b9c30",
      "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
      "name": "Grade 1",
      "sortOrder": 1,
      "createdAt": "2024-06-01T10:00:00.000Z",
      "updatedAt": "2024-06-01T10:00:00.000Z"
    },
    {
      "_id": "665f1a2b3c4d5e6f7a8b9c31",
      "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
      "name": "Grade 2",
      "sortOrder": 2,
      "createdAt": "2024-06-01T10:01:00.000Z",
      "updatedAt": "2024-06-01T10:01:00.000Z"
    }
  ],
  "total": 2,
  "page": 1,
  "limit": 20,
  "pages": 1
}
```

---

### `PATCH /api/classes/:id` — Update

**Request**

```json
{
  "name": "Grade 1 (Primary)",
  "sortOrder": 10
}
```

**Response `200`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c30",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "name": "Grade 1 (Primary)",
    "sortOrder": 10,
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-04T11:00:00.000Z"
  }
}
```

---

### `DELETE /api/classes/:id`

Blocked if any Sections or Subjects reference this class.

**Response `200`**

```json
{ "message": "Class deleted successfully" }
```

**Error `409`** — when sections or subjects exist

```json
{ "message": "Cannot delete class with existing sections or subjects" }
```

---

## 4. Sections

### `POST /api/sections` — Create

**Request**

```json
{
  "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
  "classId": "665f1a2b3c4d5e6f7a8b9c30",
  "name": "A",
  "capacity": 35
}
```

**Response `201`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c40",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "classId": {
      "_id": "665f1a2b3c4d5e6f7a8b9c30",
      "name": "Grade 1"
    },
    "name": "A",
    "capacity": 35,
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-01T10:00:00.000Z"
  }
}
```

---

### `GET /api/sections` — List

| Param      | Type   | Description             |
| ---------- | ------ | ----------------------- |
| `schoolId` | string | SUPER_ADMIN only        |
| `classId`  | string | Filter by class         |
| `search`   | string | Partial match on `name` |
| `page`     | number | Default 1               |
| `limit`    | number | Default 20              |

**Example** `GET /api/sections?classId=665f1a2b3c4d5e6f7a8b9c30`

**Response `200`**

```json
{
  "data": [
    {
      "_id": "665f1a2b3c4d5e6f7a8b9c40",
      "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
      "classId": {
        "_id": "665f1a2b3c4d5e6f7a8b9c30",
        "name": "Grade 1"
      },
      "name": "A",
      "capacity": 35,
      "createdAt": "2024-06-01T10:00:00.000Z",
      "updatedAt": "2024-06-01T10:00:00.000Z"
    },
    {
      "_id": "665f1a2b3c4d5e6f7a8b9c41",
      "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
      "classId": {
        "_id": "665f1a2b3c4d5e6f7a8b9c30",
        "name": "Grade 1"
      },
      "name": "B",
      "capacity": 35,
      "createdAt": "2024-06-01T10:02:00.000Z",
      "updatedAt": "2024-06-01T10:02:00.000Z"
    }
  ],
  "total": 2,
  "page": 1,
  "limit": 20,
  "pages": 1
}
```

---

### `PATCH /api/sections/:id` — Update

Only `name` and `capacity` may be updated. `classId` is immutable.

**Request**

```json
{
  "capacity": 40
}
```

**Response `200`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c40",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "classId": {
      "_id": "665f1a2b3c4d5e6f7a8b9c30",
      "name": "Grade 1"
    },
    "name": "A",
    "capacity": 40,
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-04T12:00:00.000Z"
  }
}
```

---

### `DELETE /api/sections/:id`

**Response `200`**

```json
{ "message": "Section deleted successfully" }
```

---

## 5. Subjects

### `POST /api/subjects` — Create

`code` is stored uppercase automatically.

**Request**

```json
{
  "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
  "classId": "665f1a2b3c4d5e6f7a8b9c30",
  "name": "Mathematics",
  "code": "MATH",
  "isOptional": false
}
```

**Response `201`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c50",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "classId": {
      "_id": "665f1a2b3c4d5e6f7a8b9c30",
      "name": "Grade 1"
    },
    "name": "Mathematics",
    "code": "MATH",
    "isOptional": false,
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-01T10:00:00.000Z"
  }
}
```

---

### `GET /api/subjects` — List

| Param        | Type    | Description                       |
| ------------ | ------- | --------------------------------- |
| `schoolId`   | string  | SUPER_ADMIN only                  |
| `classId`    | string  | Filter by class                   |
| `search`     | string  | Partial match on `name` OR `code` |
| `isOptional` | boolean | Filter optional / core subjects   |
| `page`       | number  | Default 1                         |
| `limit`      | number  | Default 20                        |

**Example** `GET /api/subjects?classId=665f1a2b3c4d5e6f7a8b9c30&isOptional=false`

**Response `200`**

```json
{
  "data": [
    {
      "_id": "665f1a2b3c4d5e6f7a8b9c50",
      "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
      "classId": {
        "_id": "665f1a2b3c4d5e6f7a8b9c30",
        "name": "Grade 1"
      },
      "name": "Mathematics",
      "code": "MATH",
      "isOptional": false,
      "createdAt": "2024-06-01T10:00:00.000Z",
      "updatedAt": "2024-06-01T10:00:00.000Z"
    },
    {
      "_id": "665f1a2b3c4d5e6f7a8b9c51",
      "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
      "classId": {
        "_id": "665f1a2b3c4d5e6f7a8b9c30",
        "name": "Grade 1"
      },
      "name": "English Language",
      "code": "ENG",
      "isOptional": false,
      "createdAt": "2024-06-01T10:03:00.000Z",
      "updatedAt": "2024-06-01T10:03:00.000Z"
    }
  ],
  "total": 2,
  "page": 1,
  "limit": 20,
  "pages": 1
}
```

---

### `PATCH /api/subjects/:id` — Update

Only `name`, `code`, `isOptional` may be updated. `classId` is immutable.

**Request**

```json
{
  "isOptional": true,
  "code": "MATH1"
}
```

**Response `200`**

```json
{
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c50",
    "schoolId": "665f1a2b3c4d5e6f7a8b9c0d",
    "classId": {
      "_id": "665f1a2b3c4d5e6f7a8b9c30",
      "name": "Grade 1"
    },
    "name": "Mathematics",
    "code": "MATH1",
    "isOptional": true,
    "createdAt": "2024-06-01T10:00:00.000Z",
    "updatedAt": "2024-06-04T13:00:00.000Z"
  }
}
```

---

### `DELETE /api/subjects/:id`

**Response `200`**

```json
{ "message": "Subject deleted successfully" }
```

---

## Common Error Responses

### 400 — Validation error

```json
{
  "message": "Validation failed",
  "details": {
    "name": "Required",
    "startDate": "Invalid date"
  }
}
```

### 401 — Unauthenticated

```json
{ "message": "No token provided", "code": "TOKEN_MISSING" }
```

```json
{ "message": "Token expired", "code": "TOKEN_EXPIRED" }
```

### 403 — Insufficient role

```json
{ "message": "Forbidden", "code": "FORBIDDEN" }
```

### 404 — Not found

```json
{ "message": "Academic year not found" }
```

### 409 — Duplicate key

```json
{ "message": "Academic year name already exists for this school" }
```

### 405 — Method not allowed

```json
{ "message": "Method not allowed" }
```
