# ✨ Lumen AI — Intelligent AI Chatbot

**Illuminate your curiosity.**

Lumen AI is a full-stack, multimodal AI chatbot powered by Google Gemini, designed to deliver intelligent conversations, real-time responses, document analysis, and image understanding through a modern and intuitive interface.

Built with Next.js, TypeScript, and Supabase, it combines generative AI capabilities with secure authentication, persistent conversations, and administrative usage management.

## 🚀 Live Demo

- 🔗 **Live Application:** https://lumen-ai-chatbot-zeta.vercel.app/
- 💻 **GitHub Repository:** https://github.com/Priyam-Patil/Lumen-AI-Chatbot

## 🌟 Key Features

### 🤖 Intelligent AI Conversations

- Google Gemini-powered AI responses
- Real-time response streaming
- Context-aware conversations
- Markdown-formatted responses
- Multimodal AI interactions

### 📎 Document & Image Analysis

- Upload and analyze documents and images
- Extract text and structured information
- Ask questions about uploaded files
- Secure server-side file processing
- Persistent document context within conversations

### 💬 Conversation Management

- Create and manage multiple conversations
- Persistent chat history
- Pin important conversations
- Bookmark messages
- Export conversations in Markdown format
- Delete and organize conversations

### 🔐 Authentication & Security

- Secure authentication using Supabase Auth
- Email-based OTP verification
- Password recovery and reset
- Password visibility controls
- Protected API endpoints
- Account-specific data isolation

### 📊 Admin Dashboard

- Role-based administrative access
- User management and usage monitoring
- Individual and application-wide usage limits
- Atomic quota enforcement

### 🎨 Modern User Experience

- Clean and intuitive chat interface
- Light and dark themes
- Responsive desktop and mobile layouts
- Smooth and accessible interactions

## 🛠️ Tech Stack

| Category | Technologies |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Styling | CSS |
| Backend | Next.js API Routes |
| Database | PostgreSQL, Supabase |
| Authentication | Supabase Auth |
| AI Integration | Google Gemini API |
| Testing | Vitest |
| Deployment | Vercel |
| Version Control | Git, GitHub |

## 📂 Supported File Formats

| Category | Formats |
|---|---|
| Documents | PDF, DOCX |
| Spreadsheets | XLSX, CSV |
| Text Files | TXT, Markdown |
| Images | PNG, JPG, JPEG, WebP |

**Attachment limits:**

- Up to 3 files per message
- Maximum 2 MB per file
- Maximum 3 MB combined size
- Maximum 20 pages per PDF

Original uploaded files are not permanently stored. Extracted document context is associated with account-specific conversations. OCR-based extraction from scanned PDFs is not currently supported.

## 🏗️ Application Architecture

```text
User
  │
  ▼
Next.js Frontend
  │
  ▼
Protected API Routes
  │
  ├── Google Gemini API
  ├── Supabase Authentication
  ├── PostgreSQL Database
  └── Document & Image Processing
```

Lumen AI uses a full-stack architecture with server-side AI integration, secure authentication, account-specific data storage, and controlled resource management.

## 📁 Project Structure

```text
Lumen-AI-Chatbot/
├── public/
├── src/
│   ├── app/
│   │   ├── api/
│   │   ├── auth/
│   │   ├── reset-password/
│   │   ├── admin-dashboard.tsx
│   │   ├── auth-gate.tsx
│   │   ├── globals.css
│   │   └── page.tsx
│   ├── lib/
│   │   └── supabase/
│   └── middleware.ts
├── supabase/
│   ├── migrations/
│   └── verify_account_schema.sql
├── .env.example
├── package.json
├── next.config.ts
├── vercel.json
├── SECURITY.md
└── README.md
```

## ⚙️ Installation & Setup

### 1. Clone the Repository

```bash
git clone https://github.com/Priyam-Patil/Lumen-AI-Chatbot.git
cd Lumen-AI-Chatbot
```

### 2. Install Dependencies

```bash
npm ci
```

### 3. Configure Environment Variables

Create a `.env.local` file in the root directory.

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
SUPABASE_SECRET_KEY=your_supabase_secret_key
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=your_supported_gemini_model
```

Use `.env.example` as a reference and keep all sensitive credentials private.

### 4. Configure Supabase

- Create a Supabase project.
- Apply the SQL migrations from `supabase/migrations/` in chronological order.
- Configure email authentication, OTP verification, SMTP, and password recovery.
- Set the appropriate site URL and authentication callback URLs.
- Use the provided schema verification script to inspect the database configuration.

### 5. Run the Application

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

## 🛡️ Security & Privacy

- Supabase Row Level Security (RLS)
- Account-scoped data access
- Role-based administrative authorization
- Protected server-side API routes
- Secure environment variable management
- File validation and processing limits
- Per-user and global usage quotas

For additional information, refer to [SECURITY.md](SECURITY.md).

## 🧪 Testing & Quality Assurance

The project includes automated tests for authentication, attachments, conversation synchronization, message storage, Gemini integration helpers, and administrative authorization.

| Verification | Result |
|---|---|
| Automated Tests | 40 Passed |
| TypeScript | Passed |
| ESLint | Passed |
| Production Build | Passed |
| Dependency Audit | 0 Reported Vulnerabilities |
| Account Isolation | Passed |
| Quota Enforcement | Passed |

Results reflect initial release verification.

Run tests and create a production build:

```bash
npx vitest run
npm run build
```

## 🌐 Deployment

Lumen AI is deployed on Vercel with Supabase providing authentication and database infrastructure.

Production deployment requires the configured environment variables, database migrations, email templates, and authentication redirect URLs.

**Live Application:** https://lumen-ai-chatbot-zeta.vercel.app/

AI availability and usage limits depend on the configured Gemini API account and hosting services.

## 👨‍💻 Developer

**Priyam Patil**

Passionate about Full-Stack Development, Artificial Intelligence, and building modern software applications.

- 💻 **GitHub:** https://github.com/Priyam-Patil

## 🙏 Acknowledgements

- Google Gemini — Generative AI capabilities
- Next.js & React — Full-stack application development
- Supabase — Authentication and database infrastructure
- Vercel — Cloud deployment

---

⭐ If you find this project interesting, consider giving the repository a star.

**Crafted by Priyam Patil | Powered by Google Gemini**

✨ **Lumen AI — Illuminate your curiosity.**
