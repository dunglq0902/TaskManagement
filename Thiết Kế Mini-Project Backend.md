# **Thiết Kế Và Triển Khai Hệ Thống Task Management API Production-Ready**

## **1. Tổng Quan Kiến Trúc Dự Án Và Bộ Công Nghệ (Tech Stack)**

Một hệ thống backend hiện đại đạt tiêu chuẩn vận hành sản xuất (production-ready) không chỉ dừng lại ở việc xử lý các thao tác CRUD cơ bản mà còn phải giải quyết triệt để các thách thức về hiệu năng, khả năng mở rộng ngang, tính sẵn sàng và tính minh bạch trong vận hành. Dự án **Task Management API** được thiết kế nhằm mô phỏng một ứng dụng quản lý công việc (tương tự Trello hay Notion) với đầy đủ các thành phần hạ tầng và quy trình nghiệp vụ thực tế.

### **1.1 Lựa Chọn Bộ Công Nghệ (Tech Stack)**

| Thành phần hệ thống | Công nghệ lựa chọn | Lý do thiết kế & Vai trò |
| :---- | :---- | :---- |
| **Backend Framework** | Node.js (TypeScript) + Express.js | Kiến trúc mô-đun hóa linh hoạt, cộng đồng plugin phong phú, tối ưu xử lý I/O bất đồng bộ, hỗ trợ TypeScript giúp đảm bảo an toàn kiểu dữ liệu (type-safety). |
| **Primary Database** | PostgreSQL | Cơ sở dữ liệu quan hệ mạnh mẽ, đảm bảo tính toàn vẹn dữ liệu (ACID), hỗ trợ đánh chỉ mục (indexing) nâng cao cho truy vấn tìm kiếm. |
| **ORM Layer** | Prisma ORM | Tự động sinh mã TypeScript client, quản lý Schema Migration an toàn, loại bỏ rủi ro SQL Injection và truy vấn sai cấu trúc. |
| **Caching Layer** | Redis | Bộ nhớ lưu trữ dạng In-Memory độ trễ cực thấp (< 5ms), đóng vai trò bộ đệm Cache-Aside cho API và nơi lưu trữ trạng thái Refresh Token. |
| **Message Queue** | BullMQ (trên nền Redis) | Hàng đợi quản lý tác vụ ngầm bền vững (durable job queue), hỗ trợ cơ chế thử lại (retry), phân ưu tiên và lên lịch công việc định kỳ (Cron Jobs). |
| **Authentication** | JWT + bcrypt | Mã hóa mật khẩu bằng bcrypt (Salt rounds = 10); Xác thực vô trạng thái bằng cặp Access Token (15 phút) và Refresh Token xoay vòng (7 ngày). |
| **Input Validation** | Zod | Kiểm tra dữ liệu đầu vào tại tầng Middleware trước khi đi vào logic nghiệp vụ, tự động infer kiểu dữ liệu TypeScript, chặn dữ liệu rác từ client. |
| **Logging & Metrics** | Pino, Prometheus + Grafana | Structured Logging dưới dạng JSON hiệu năng cao; Thu thập chỉ số hệ thống (RPS, Latency, Error Rate) qua endpoint `/metrics` và hiển thị trên Grafana. |
| **Container & Orchestration** | Docker & Docker Compose | Đóng gói môi trường thực thi nhất quán giữa các môi trường (Dev/Staging/Prod); Quản lý đa dịch vụ với tệp `docker-compose.yml`. |
| **CI/CD Pipeline** | GitHub Actions | Tự động hóa kiểm thử (Unit/Integration Test), phân tích mã nguồn (Linting) và đóng gói Docker Image khi có thay đổi trên nhánh `main`. |

### **1.2 Luồng Xử Lý Dữ Liệu Trong Hệ Thống (Request Flow)**

Toàn bộ các thành phần trong hệ thống được phân tách trách nhiệm rõ ràng nhằm đảm bảo API Server giữ trạng thái vô trạng thái (stateless):

* **Tầng Tiếp Nhận (API Gateway / REST API):** Client gửi HTTP Request tới Express Server. Yêu cầu đi qua Middleware Logging (Pino) để ghi nhận nhật ký (Method, Path) và Middleware Validation (Zod) để kiểm tra dữ liệu đầu vào.
* **Tầng Xác Thực & Phân Quyền:** Middleware JWT kiểm tra chữ ký Access Token, trích xuất thông tin người dùng (`userId`, `role`) và gắn vào đối tượng yêu cầu (`req.user`).
* **Tầng Xử Lý Nghiệp Vụ (Task/User Service):**
  * **Thao tác đọc (GET /tasks):** Kiểm tra Redis Cache theo chiến lược Cache-Aside dựa trên `userId`, điều kiện lọc và trang phân trang. Nếu Cache Hit, trả về dữ liệu ngay lập tức. Nếu Cache Miss, truy vấn PostgreSQL qua Prisma ORM, lưu kết quả vào Redis với TTL = 60 giây và trả phản hồi cho client.
  * **Thao tác ghi (POST/PUT/DELETE /tasks):** Thực hiện cập nhật dữ liệu trong PostgreSQL, đồng thời hủy bỏ các khóa bộ nhớ đệm (Cache Invalidation) liên quan của user trong Redis.
  * **Thao tác bất đồng bộ (POST /auth/register):** Khi người dùng mới đăng ký thành công, thông tin người dùng được lưu vào Postgres. Hệ thống tạo một Job `send-welcome-email` đẩy vào BullMQ Queue và lập tức phản hồi HTTP 201 cho Client. Công nhân (BullMQ Worker) chạy ngầm sẽ rút Job từ Redis ra để xử lý việc gửi email qua SMTP Provider.
* **Tầng Giám Sát:** Khi có yêu cầu HTTP đi qua, Prometheus Exporter ghi nhận thông tin độ trễ, mã trạng thái và lưu trữ tại điểm cuối `/metrics` để Prometheus Server đến thu thập dữ liệu định kỳ.

---

## **2. Thiết Kế Cơ Sở Dữ Liệu PostgreSQL Với Prisma ORM**

### **2.1 Mô Hình Thực Thể Dữ Liệu (Database Schema)**

Cơ sở dữ liệu bao gồm các bảng chính: `users`, `tasks`, và `tasks_archive` phục vụ việc lưu trữ công việc quá hạn 30 ngày.

```prisma
// prisma/schema.prisma

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

enum Role {
  USER
  ADMIN
}

enum TaskStatus {
  TODO
  DOING
  DONE
}

model User {
  id            String        @id @default(uuid())
  email         String        @unique
  name          String?       @db.VarChar(100)
  passwordHash  String        @map("password_hash")
  role          Role          @default(USER)
  createdAt     DateTime      @default(now()) @map("created_at")
  updatedAt     DateTime      @updatedAt @map("updated_at")

  tasks         Task[]
  archivedTasks TaskArchive[]

  @@map("users")
}

model Task {
  id          String     @id @default(uuid())
  title       String     @db.VarChar(255)
  description String?    @db.Text
  status      TaskStatus @default(TODO)
  priority    Int        @default(1) // Giá trị từ 1 đến 5
  dueDate     DateTime?  @map("due_date")
  userId      String     @map("user_id")
  createdAt   DateTime   @default(now()) @map("created_at")
  updatedAt   DateTime   @updatedAt @map("updated_at")

  user        User       @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([status])
  @@index([createdAt])
  @@map("tasks")
}

model TaskArchive {
  id          String     @id @default(uuid())
  originalId  String     @map("original_id")
  title       String     @db.VarChar(255)
  description String?    @db.Text
  status      TaskStatus
  priority    Int
  userId      String     @map("user_id")
  archivedAt  DateTime   @default(now()) @map("archived_at")
  createdAt   DateTime   @map("created_at")
  updatedAt   DateTime   @map("updated_at")

  user        User       @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("tasks_archive")
}
```

### **2.2 Đánh Chỉ Mục (Indexing Strategy)**

* **B-Tree Index trên `user_id`**: Giúp tối ưu hóa tốc độ truy vấn danh sách công việc thuộc về một người dùng cụ thể (`WHERE user_id = ?`).
* **B-Tree Index trên `status`**: Tối ưu cho các truy vấn lọc công việc theo trạng thái (`WHERE status = 'DONE'`).
* **B-Tree Index trên `created_at`**: Hỗ trợ việc phân trang theo thời gian và giúp Cron Job truy vấn nhanh các công việc đã cập nhật/hoàn thành quá 30 ngày để đưa vào bảng `tasks_archive`.

---

## **3. Xác Thực, Phân Quyền Và Bảo Mật Dữ Liệu (Auth & Security)**

### **3.1 Mã Hóa Mật Khẩu Và Xử Lý Tokens Đa Thiết Bị (Multi-Device Auth)**

* **Mã Hóa Mật Khẩu:** Mật khẩu thô không bao giờ được lưu trực tiếp vào cơ sở dữ liệu. Hệ thống sử dụng thư viện `bcrypt` với giá trị độ phức tạp (salt rounds) bằng 10 để băm mật khẩu.
* **Cặp Token Xác Thực:**
  * **Access Token:** Chứa Payload (`userId`, `role`, `jti`), ký bằng thuật toán HS256 với bí mật `JWT_ACCESS_SECRET`, thời hạn 15 phút.
  * **Refresh Token:** Chứa `userId` và mã định danh phiên `jti` (JWT ID), ký bằng `JWT_REFRESH_SECRET`, thời hạn 7 ngày.
* **Xoay Vòng Refresh Token (Refresh Token Rotation) Hỗ Trợ Đa Thiết Bị:**
  * Khi đăng nhập thành công, hệ thống sinh ra một `jti` ngẫu nhiên cho phiên đăng nhập đó và lưu khóa trong Redis dưới dạng: `refresh_token:<userId>:<jti>` với thời gian sống TTL = 7 ngày. Cách làm này cho phép người dùng đăng nhập đồng thời trên nhiều thiết bị (Multi-device login) mà không làm hủy phiên của nhau.
  * Khi client gọi `POST /auth/refresh`, hệ thống đối chiếu token với khóa `refresh_token:<userId>:<jti>` trong Redis. Nếu hợp lệ, hệ thống xóa `jti` cũ, phát hành cặp Access/Refresh Token mới với `jti` mới và lưu lại vào Redis.
  * Khi client gọi `POST /auth/logout`, hệ thống xóa trực tiếp khóa `refresh_token:<userId>:<jti>` tương ứng của thiết bị đó.

### **3.2 Middleware Phân Quyền (Authorization Middleware)**

Middleware xác thực trích xuất token từ Header `Authorization: Bearer <token>`, kiểm tra tính hợp lệ và đính kèm `req.user` vào Controller. Hệ thống áp dụng hai mức phân quyền:

* **Mức Người Dùng (User Isolation):** Khi người dùng thực hiện thao tác xem chi tiết, sửa hoặc xóa task (`GET /tasks/:id`, `PUT /tasks/:id`, `DELETE /tasks/:id`), Controller kiểm tra xem `task.userId` có khớp với `req.user.id` hay không. Nếu không khớp, trả về mã lỗi `403 Forbidden`.
* **Mức Quản Trị Viên (Admin Level):** Sử dụng middleware phân quyền kiểm tra `req.user.role === 'ADMIN'`. Chỉ Admin mới có quyền thực thi thao tác xóa tài khoản người dùng `DELETE /users/:id`.

---

## **4. RESTful API CRUD, Response Format & Input Validation**

### **4.1 Danh Sách Endpoints Chuẩn RESTful**

| Dịch vụ | Phương thức | Đường dẫn API | Xác thực / Phân quyền | Mô tả chức năng |
| :---- | :---- | :---- | :---- | :---- |
| **System** | GET | /health | Public | Kiểm tra trạng thái sống của dịch vụ (Health check) |
| **Auth** | POST | /auth/register | Public | Đăng ký tài khoản người dùng mới |
| **Auth** | POST | /auth/login | Public | Đăng nhập, nhận Access Token & Refresh Token |
| **Auth** | POST | /auth/refresh | Public | Lấy Access Token mới bằng Refresh Token |
| **Auth** | POST | /auth/logout | Authenticated | Đăng xuất, vô hiệu hóa Refresh Token trong Redis |
| **User** | GET | /users/me | Authenticated | Lấy thông tin cá nhân người dùng hiện tại |
| **User** | PUT | /users/me | Authenticated | Cập nhật thông tin cá nhân (name, password) |
| **Admin** | DELETE | /users/:id | Admin Only | Xóa một tài khoản người dùng khỏi hệ thống |
| **Tasks** | GET | /tasks | Authenticated | Lấy danh sách công việc (Hỗ trợ phân trang `page`, `limit` & lọc `status`, `priority`) |
| **Tasks** | GET | /tasks/:id | Authenticated | Xem chi tiết một công việc theo ID |
| **Tasks** | POST | /tasks | Authenticated | Tạo mới một công việc |
| **Tasks** | PUT | /tasks/:id | Authenticated | Cập nhật thông tin công việc |
| **Tasks** | DELETE | /tasks/:id | Authenticated | Xóa một công việc |

### **4.2 Quy Chuẩn Định Dạng Phản Hồi (Standard API Response Format)**

Toàn bộ các API đều trả về kết quả tuân thủ cấu trúc JSON thống nhất:

```json
// Phản hồi thành công (Single Item / Action)
{
  "success": true,
  "data": {
    "id": "c7b3a9e2-1234-4567-89ab-cdef01234567",
    "title": "Hoàn thành tài liệu thiết kế",
    "status": "DOING",
    "priority": 2,
    "createdAt": "2026-07-28T10:00:00.000Z"
  }
}

// Phản hồi thành công có Phân trang (Paginated List)
{
  "success": true,
  "data": [ ... ],
  "meta": {
    "page": 1,
    "limit": 10,
    "totalCount": 45,
    "totalPages": 5
  }
}

// Phản hồi thất bại (Error Response)
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu đầu vào không hợp lệ",
    "details": [
      {
        "field": "title",
        "message": "Title maximum 255 chars"
      }
    ]
  }
}
```

### **4.3 Thao Tác Validation Với Zod Schema**

Tất cả dữ liệu đầu vào từ `req.body`, `req.query`, `req.params` đều được kiểm tra chặt chẽ qua Zod Middleware:

```typescript
// src/auth/dto/auth.dto.ts
import { z } from 'zod';

export const RegisterSchema = z.object({
  email: z.string().email("Email không hợp lệ"),
  password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự"),
  name: z.string().max(100, "Tên tối đa 100 ký tự").optional()
});

export const LoginSchema = z.object({
  email: z.string().email("Email không hợp lệ"),
  password: z.string().min(1, "Mật khẩu không được để trống")
});

// src/tasks/dto/task.dto.ts
import { z } from 'zod';

export const CreateTaskSchema = z.object({
  title: z.string().min(1, "Title is required").max(255, "Title maximum 255 chars"),
  description: z.string().optional(),
  status: z.enum(['TODO', 'DOING', 'DONE']).default('TODO'),
  priority: z.number().int().min(1, "Priority minimum 1").max(5, "Priority maximum 5").default(1),
  dueDate: z.string().datetime({ message: "dueDate phải theo định dạng ISO 8601" }).optional()
});

export const UpdateTaskSchema = CreateTaskSchema.partial();

export const QueryTaskSchema = z.object({
  page: z.string().optional().transform(val => (val ? parseInt(val, 10) : 1)),
  limit: z.string().optional().transform(val => (val ? parseInt(val, 10) : 10)),
  status: z.enum(['TODO', 'DOING', 'DONE']).optional(),
  priority: z.string().optional().transform(val => (val ? parseInt(val, 10) : undefined))
});
```

---

## **5. Chiến Lược Caching Với Redis (Cache-Aside Pattern)**

### **5.1 Luồng Xử Lý Cache-Aside Cho Danh Sách Task**

Hệ thống áp dụng mẫu thiết kế Cache-Aside nhằm giảm thiểu tải truy vấn đọc lên PostgreSQL.

* **Cấu trúc Cache Key chuẩn hóa:** `tasks:user:<userId>:page:<page>:limit:<limit>:status:<status>:priority:<priority>`
* **Thời gian sống (TTL):** 60 giây.

```typescript
// src/tasks/task.service.ts (Luồng Read-Aside có Phân trang)
async function getTasks(userId: string, query: { page: number; limit: number; status?: string; priority?: number }) {
  const { page, limit, status, priority } = query;
  const cacheKey = `tasks:user:${userId}:page:${page}:limit:${limit}:status:${status || 'ALL'}:priority:${priority || 'ALL'}`;
  
  // 1. Kiểm tra Cache trong Redis
  const cachedData = await redis.get(cacheKey);
  if (cachedData) {
    return JSON.parse(cachedData); // Cache Hit
  }

  // 2. Cache Miss: Truy vấn từ Database thông qua Prisma
  const skip = (page - 1) * limit;
  const whereClause = {
    userId,
    ...(status && { status: status as TaskStatus }),
    ...(priority && { priority })
  };

  const [tasks, totalCount] = await Promise.all([
    prisma.task.findMany({
      where: whereClause,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' }
    }),
    prisma.task.count({ where: whereClause })
  ]);

  const result = {
    tasks,
    meta: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit)
    }
  };

  // 3. Ghi kết quả vào Redis với TTL = 60s và lưu Key vào Set quản lý của user
  await redis.set(cacheKey, JSON.stringify(result), 'EX', 60);
  await redis.sadd(`user_cache_keys:${userId}`, cacheKey);

  return result;
}
```

### **5.2 Xóa Bộ Nhớ Đệm An Toàn (Cache Invalidation)**

Để tránh dùng lệnh `KEYS` gây nghẽn Single Thread của Redis trong môi trường Production, hệ thống lưu các cache keys của từng người dùng vào một **Redis Set** tên là `user_cache_keys:<userId>`.

Khi có thao tác ghi (`POST /tasks`, `PUT /tasks/:id`, `DELETE /tasks/:id`):
1. Hệ thống lấy toàn bộ keys thuộc `user_cache_keys:<userId>` bằng lệnh `SMEMBERS`.
2. Thực hiện xóa hàng loạt các khóa dữ liệu bằng lệnh `DEL`.
3. Xóa tập hợp `user_cache_keys:<userId>`.

```typescript
// src/cache/cache.helper.ts
export async function invalidateUserTaskCache(userId: string) {
  const setKey = `user_cache_keys:${userId}`;
  const keys = await redis.smembers(setKey);
  if (keys.length > 0) {
    await redis.del(...keys);
  }
  await redis.del(setKey);
}
```

---

## **6. Xử Lý Tác Vụ Ngầm Bất Đồng Bộ Với BullMQ & Cron Jobs**

### **6.1 Luồng Xử Lý Gửi Email Đăng Ký Bất Đồng Bộ**

Để giữ thời gian phản hồi API đăng ký ngắn nhất (< 100ms), thao tác gửi email chào mừng được tách ra khỏi luồng HTTP đồng bộ.

1. **Client** gọi `POST /auth/register`.
2. **API Server** lưu người dùng vào PostgreSQL.
3. **API Server** đẩy 1 Job chứa `{ email, name, userId }` vào BullMQ Queue `email-queue` và trả về HTTP 201 cho Client ngay lập tức.
4. **Worker Process** rút Job từ `email-queue` trong Redis và sử dụng Nodemailer (kết nối SMTP Provider) để gửi email.

```typescript
// src/jobs/email.worker.ts
import { Worker } from 'bullmq';
import { redisConfig } from '../config/redis';
import { sendEmail } from '../utils/email';

export const emailWorker = new Worker(
  'email-queue',
  async (job) => {
    if (job.name === 'send-welcome-email') {
      const { email, name } = job.data;
      await sendEmail({
        to: email,
        subject: 'Chào mừng bạn đến với Task Management System!',
        body: `Xin chào ${name || 'bạn'}, tài khoản của bạn đã được khởi tạo thành công.`
      });
      console.log(`[Worker] Sent welcome email to ${email}`);
    }
  },
  {
    connection: redisConfig,
    concurrency: 5 // Xử lý đồng thời 5 jobs
  }
);
```

### **6.2 Quản Lý Tác Vụ Lỗi Về Hàng Đợi Chết (Dead Letter Queue - DLQ)**

BullMQ được cấu hình cơ chế Thử Lại Lùi Lũy Thừa (Exponential Backoff):
* Nếu việc gửi email thất bại (do gián đoạn mạng SMTP), BullMQ sẽ tự động thử lại tối đa 3 lần với khoảng thời gian chờ tăng dần (`delay: 1000ms * 2^attempts`).
* Nếu quá 3 lần vẫn thất bại, Job chuyển sang trạng thái `Failed` (DLQ) để Admin kiểm tra log và kích hoạt xử lý lại qua dashboard.

### **6.3 Cron Job Lưu Trữ Công Việc Hoàn Thành (Archive Completed Tasks)**

Một tiến trình Cron Job được lập lịch chạy vào lúc `00:00` hàng đêm (`0 0 * * *`):
1. Truy vấn các công việc có `status = 'DONE'` và `updatedAt` quá 30 ngày so với hiện tại.
2. Thực thi một Transaction trong Prisma (`prisma.$transaction`):
   * Chép toàn bộ bản ghi đủ điều kiện sang bảng `tasks_archive`.
   * Xóa các bản ghi tương ứng khỏi bảng `tasks`.
3. Việc phân tách bảng này giúp giữ cho bảng `tasks` chính luôn gọn nhẹ, duy trì tốc độ đánh chỉ mục và truy vấn cao nhất.

---

## **7. Ghi Nhật Ký (Logging), Giám Sát & Xử Lý Lỗi (Error Handling)**

### **7.1 Structured Logging Với Pino**

Toàn bộ thông tin nhật ký HTTP được ghi lại dưới dạng JSON chuẩn hóa thông qua Pino Middleware:

```json
{
  "level": "info",
  "timestamp": "2026-07-28T10:30:00.123Z",
  "method": "GET",
  "path": "/tasks",
  "status": 200,
  "durationMs": 35,
  "userId": "usr_998231",
  "ip": "192.168.1.10"
}
```

### **7.2 Thu Thập Chỉ Số Với Prometheus Vấn Trực Quan Hóa Bằng Grafana**

API Server công khai điểm cuối `/metrics` sử dụng thư viện `prom-client`. Các chỉ số đo đạc bao gồm:
* `http_requests_total` (Counter): Tổng số lượng yêu cầu HTTP chia theo method, route, và status_code.
* `http_request_duration_seconds` (Histogram): Phân bố thời gian xử lý yêu cầu HTTP.
* `db_connection_pool_active` (Gauge): Số lượng kết nối đang hoạt động tới PostgreSQL.

### **7.3 Global Error Handling Middleware**

Mọi lỗi nảy sinh trong ứng dụng đều được tập trung xử lý tại Middleware toàn cục:

```typescript
// src/middleware/error.middleware.ts
import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';

export function globalErrorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  // 1. Lỗi Validation từ Zod
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đầu vào không hợp lệ',
        details: err.errors.map(e => ({ field: e.path.join('.'), message: e.message }))
      }
    });
  }

  // 2. Lỗi Unique Constraint từ Prisma (VD: Trùng Email)
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    return res.status(409).json({
      success: false,
      error: { code: 'CONFLICT', message: 'Dữ liệu bị trùng lặp trong hệ thống' }
    });
  }

  // 3. Lỗi JWT Authentication
  if (err.name === 'UnauthorizedError' || err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Token xác thực không hợp lệ hoặc đã hết hạn' }
    });
  }

  // 4. Lỗi Server Hệ Thống (Unhandled Error)
  console.error('[Unhandled Error]', err);
  return res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_SERVER_ERROR', message: 'Có lỗi xảy ra phía máy chủ' }
  });
}
```

---

## **8. Đóng Gói Container Với Docker, Compose & Cấu Hình Môi Trường**

### **8.1 Multi-Stage Dockerfile Cho API Server**

```dockerfile
# Stage 1: Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json prisma/ ./
RUN npm ci
COPY . .
RUN npm run build && npx prisma generate

# Stage 2: Runtime stage
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --only=production
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

EXPOSE 8000
CMD ["node", "dist/main.js"]
```

### **8.2 Docker Compose Tích Hợp Đa Dịch Vụ**

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:16-alpine
    container_name: task-postgres
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: secretpassword
      POSTGRES_DB: task_db
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    container_name: task-redis
    ports:
      - "6379:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 5s
      retries: 5

  api:
    build: .
    container_name: task-api
    ports:
      - "8000:8000"
    environment:
      PORT: 8000
      NODE_ENV: production
      DATABASE_URL: "postgresql://postgres:secretpassword@postgres:5432/task_db?schema=public"
      REDIS_HOST: "redis"
      REDIS_PORT: 6379
      JWT_ACCESS_SECRET: "super-secret-access-key"
      JWT_REFRESH_SECRET: "super-secret-refresh-key"
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy

  prometheus:
    image: prom/prometheus:v2.55.0
    container_name: task-prometheus
    volumes:
      - ./docker/prometheus/prometheus.yml:/etc/prometheus/prometheus.yml
    ports:
      - "9090:9090"

  grafana:
    image: grafana/grafana:latest
    container_name: task-grafana
    ports:
      - "3000:3000"
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=admin
    depends_on:
      - prometheus

volumes:
  pgdata:
```

### **8.3 Mẫu File Biến Môi Trường (`.env.example`)**

```env
# Application Config
PORT=8000
NODE_ENV=development

# Database Config
DATABASE_URL="postgresql://postgres:secretpassword@localhost:5432/task_db?schema=public"

# Redis Config
REDIS_HOST=localhost
REDIS_PORT=6379

# JWT Config
JWT_ACCESS_SECRET=your_jwt_access_secret_key_here
JWT_REFRESH_SECRET=your_jwt_refresh_secret_key_here
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# SMTP / Email Config
SMTP_HOST=smtp.mailtrap.io
SMTP_PORT=2525
SMTP_USER=your_smtp_user
SMTP_PASS=your_smtp_password
EMAIL_FROM="Task App <noreply@taskapp.com>"
```

---

## **9. Tự Động Hóa CI/CD Với GitHub Actions**

Kịch bản `.github/workflows/ci.yml` tự động chạy khi push hoặc tạo pull request vào nhánh `main`:

```yaml
name: CI/CD Pipeline

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]

jobs:
  build-and-test:
    runs-on: ubuntu-latest

    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_USER: postgres
          POSTGRES_PASSWORD: secretpassword
          POSTGRES_DB: task_test_db
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

      redis:
        image: redis:7-alpine
        ports:
          - 6379:6379
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'

      - name: Install Dependencies
        run: npm ci

      - name: Run Linter
        run: npm run lint

      - name: Run Database Migrations
        env:
          DATABASE_URL: "postgresql://postgres:secretpassword@localhost:5432/task_test_db?schema=public"
        run: npx prisma migrate dev --name init

      - name: Run Unit & Integration Tests
        env:
          DATABASE_URL: "postgresql://postgres:secretpassword@localhost:5432/task_test_db?schema=public"
          REDIS_HOST: "localhost"
          REDIS_PORT: 6379
          JWT_ACCESS_SECRET: "test-access-secret"
          JWT_REFRESH_SECRET: "test-refresh-secret"
        run: npm run test

      - name: Build Docker Image
        run: docker build -t task-management-api:${{ github.sha }} .
```

---

## **10. Kịch Bản Kiểm Thử (Testing Strategy)**

Hệ thống áp dụng phương pháp kiểm thử hai tầng sử dụng **Jest** và **Supertest**:

1. **Unit Test (Kiểm thử đơn vị):** Kiểm thử độc lập logic nghiệp vụ của các lớp Service (`TaskService`, `AuthService`) bằng cách giả lập (mock) các phụ thuộc như Prisma Client và Redis Client.
2. **Integration Test (Kiểm thử tích hợp):** Gửi yêu cầu HTTP giả lập tới các API Endpoints và đối chiếu trực tiếp dữ liệu trong PostgreSQL / Redis thử nghiệm.
   * *Case 1:* Gọi `POST /auth/login` đúng email/password -> Trả về HTTP 200 và cặp JWT tokens.
   * *Case 2:* Gọi `POST /auth/login` sai password -> Trả về HTTP 401 Unauthorized.
   * *Case 3:* Người dùng A gọi `DELETE /tasks/:id` đối với task thuộc về Người dùng B -> Trả về HTTP 403 Forbidden.
   * *Case 4:* Gọi `GET /tasks` lần 1 -> Cache Miss (truy vấn DB). Gọi lần 2 -> Cache Hit (lấy từ Redis).

---

## **11. Cấu Trúc Thư Mục Dự Án Chuẩn Sản Xuất (Project Structure)**

```text
task-api/
├── .github/
│   └── workflows/
│       └── ci.yml             # Quy trình CI/CD GitHub Actions
├── docker/
│   └── prometheus/
│       └── prometheus.yml     # Cấu hình Scrape Metrics cho Prometheus
├── prisma/
│   ├── schema.prisma          # Định nghĩa Database Models (User, Task, TaskArchive)
│   └── migrations/            # Lịch sử các bản Migration cơ sở dữ liệu
├── src/
│   ├── auth/                  # Controller, Service, DTO cho Register/Login/Tokens
│   ├── users/                 # Management người dùng & Admin authorization
│   ├── tasks/                 # CRUD Task, Xử lý Cache-Aside & Pagination
│   ├── jobs/                  # Cấu hình BullMQ Queue, Email Worker & Cron Jobs
│   ├── cache/                 # Redis Client Wrapper & Helper Cache Invalidation
│   ├── middleware/            # Auth, Zod Validation, Pino Logging & Global Error Handler
│   ├── config/                # Biến môi trường & cấu hình ứng dụng
│   ├── metrics/               # Prometheus Metrics Exporter Middleware
│   └── app.ts                 # Điểm khởi chạy chính của ứng dụng Express
├── tests/
│   ├── unit/                  # Unit Tests cho Services
│   └── integration/           # Integration Tests cho API Endpoints
├── .env.example               # Mẫu các biến môi trường
├── docker-compose.yml         # Orchestration (API, Postgres, Redis, Prometheus, Grafana)
├── Dockerfile                 # Multi-stage Docker Build file
├── package.json
├── tsconfig.json
└── README.md
```

---

## **12. Kết Luận**

Dự án **Task Management API** cung cấp một bộ khung hoàn chỉnh thể hiện đầy đủ năng lực kỹ thuật của một kỹ sư Backend chuyên nghiệp. Với việc làm rõ chi tiết chuẩn API Response, DTO validation bằng Zod, quản lý Refresh Token đa thiết bị, Cache Invalidation an toàn, phân tách bảng `TaskArchive`, cùng hệ thống giám sát và CI/CD hoàn chỉnh, tài liệu này đạt mức **Low-Level Design (LLD)** sẵn sàng để đội ngũ phát triển tiến hành cài đặt mã nguồn thành công.