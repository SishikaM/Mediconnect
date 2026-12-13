# MediConnect AI

**Tagline:** *"One Platform. Complete Healthcare. Smarter Medical Assistance."*

An intelligent integrated healthcare management and emergency assistance platform built on the MERN stack (MongoDB Atlas Cloud, Express.js, React.js + Vite + Tailwind CSS, Node.js) with Google Gemini AI and Socket.IO.

## Implemented Modules (13) & User Roles (7)

- **7 Independent Role Dashboards:** Patient, Doctor, Pharmacy, Hospital, Ambulance Service, Blood Donor, and Administrator — each with protected routes, dedicated navigation, profile management, and admin provider verification.
- **AI Medical Report Analyzer:** PDF upload (`Multer` + `pdf-parse`) + Google Gemini structured parameter extraction, range comparison without fabricating values, completeness detection, downloadable summaries, and medical disclaimers.
- **AI Healthcare Assistant:** Bilingual (English & Tamil) conversational education assistant with emergency symptom detection and safety guardrails.
- **Clinical & Ecosystem Workflows:** Transaction-safe appointment booking, patient consent management, Smart Pharmacy inventory/batch/expiry alerts, Hospital bed availability with timestamps, Emergency SOS with consented GPS & `$geoNear` geospatial queries, consent-protected Blood Donor matching, manual Patient Health Monitoring charts (Recharts), Socket.IO real-time notifications, MongoDB Atlas Change Streams, and Admin aggregation analytics.

## Quick Start

1. **Install dependencies:**
   ```bash
   cd backend && npm install
   cd ../frontend && npm install
   ```
2. **Configure environment variables:**
   - Copy `backend/.env.example` to `backend/.env` and set `MONGODB_URI`, `JWT_SECRET`, and `GEMINI_API_KEY`.
   - Optionally copy `frontend/.env.example` to `frontend/.env`.
3. **(Optional) Seed clearly marked DEMO DATA:**
   ```bash
   cd backend
   npm run seed:demo
   ```
   *(All seeded accounts use password `DemoUser@123` and are flagged `isDemo: true`.)*
4. **Run locally:**
   ```bash
   # Terminal 1 (Backend)
   cd backend && npm run dev

   # Terminal 2 (Frontend)
   cd frontend && npm run dev
   ```
5. **Run backend tests:**
   ```bash
   cd backend && npm test
   ```

## Documentation
- [Project Overview](./docs/project-overview.md)
- [Database Design (MongoDB Atlas)](./docs/database-design.md)
- [API Documentation](./docs/api-documentation.md)
- [Setup Guide](./docs/setup-guide.md)
- [Deployment Guide](./docs/deployment-guide.md)
