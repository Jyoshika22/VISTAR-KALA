VISTAR KALA — Heritage Commerce AI

Bridging Heritage Craftsmanship with Digital Commerce

VISTAR KALA is a student hackathon project focused on empowering traditional artisans through digital commerce and AI-assisted tools. It aims to help artisans showcase handcrafted products, connect with buyers and businesses, and explore smarter product catalog creation.

## Screenshots

### Home Page
<img width="1900" height="1023" alt="Screenshot 2026-12-31 073041" src="https://github.com/user-attachments/assets/6c689a5c-f7eb-4480-95fc-b4f2c81fb5c6" />


### Login Page ( Available in Telugu)
<img width="1901" height="1040" alt="Screenshot 2026-12-31 073434" src="https://github.com/user-attachments/assets/b0bbba74-959c-4204-be7f-5224cf80b05d" />


## My Contribution

I worked as a frontend developer in a team of 4. I built frontend
interfaces for buyer and artisan workflows using HTML and JavaScript.

## Hackathon

Qualified for Round 2 of the college-level hackathon for
Smart India Hackathon (SIH) 2026.

Project Objectives
- Help traditional artisans reach digital customers.
- Simplify product showcasing and catalog creation.
- Connect artisans, individual buyers, and business buyers.
- Explore AI-assisted tools for traditional craftsmanship.
- Integrate cybersecurity practices into an artisan marketplace.

Key Features

- Artisan Portal: Manage and showcase handcrafted products.
- Digital Marketplace: Connect artisans with potential buyers.
- AI-Assisted Catalog: Support product descriptions and catalog creation.
- B2B Portal: Support wholesale sourcing and bulk custom-order workflows.
- Order Management: Support marketplace order workflows.
- Auction and Reverse Bidding: Explore alternative ordering for selected handcrafted products.
- Multilingual Experience: Designed with language accessibility in mind.

Cybersecurity Features

Implemented / Present in Code

- JWT Authentication: Token-based authentication utilities.
- Role-Based Access Control (RBAC): Role checks for buyers, artisans, and administrators.
- Rate Limiting: Middleware to limit excessive requests.
- Security Headers: Helmet middleware for HTTP security headers.
- Token Revocation Support: Token blacklist utility.
- File Upload Handling: Multer-based upload handling with Cloudinary integration.

These features are present in the code, but their complete enforcement and security effectiveness still require testing.

Planned / Requires Further Implementation or Verification

- Suspicious Activity Monitor (SAM): Monitoring failed logins, repeated unauthorized-access attempts, request bursts, and unusual bidding activity.
- HMAC-Based Bid Integrity Ledger: Tamper-evident bid integrity protection.
- Enhanced File Validation: File-signature checks and safer media processing.
- Authorization Hardening: Verify product ownership, order permissions, and auction bidder access.
- Security Event Audit Logging: Record important security-related events.
- Production Security Improvements: Strengthen secret management and verify token revocation enforcement across protected routes.

Technology Stack

Frontend

- HTML
- JavaScript
- Tailwind CSS

Backend

- Node.js
- Express.js
- Sequelize ORM

Database

- SQLite for local development
- PostgreSQL support/configuration

Additional Technologies

- JSON Web Tokens (JWT)
- Socket.IO
- Multer
- Cloudinary integration

Project Structure

VISTAR-KALA/
├── vistar-kala-frontend/
│ ├── index.html
│ └── js/
└── vistar-kala-backend/
    ├── src/
    │ ├── config/
    │ ├── controllers/
    │ ├── middleware/
    │ ├── models/
    │ ├── routes/
    │ └── services/
    ├── uploads/
    ├── app.js
    ├── server.js
    └── package.json

Getting Started

Prerequisites

- Node.js and npm
- Git

Backend Setup

1. Open a terminal in "vistar-kala-backend/".

2. Install dependencies:
   
   npm install

3. Create a local ".env" file using ".env.example" as a reference.

4. Configure the required environment variables and a secure JWT secret.

5. Start the backend using the appropriate script defined in "package.json".

Frontend Setup

1. Open "vistar-kala-frontend/".
2. Serve the frontend using your preferred local development server.
3. Ensure the frontend API configuration points to the running backend.

The local API base URL is typically "http://localhost:4000/api", subject to the project's current configuration.

Security and Privacy

- Never commit ".env" files, passwords, API keys, private keys, or production secrets.
- Keep local databases and uploaded user files out of version control.
- Validate authentication, authorization, file uploads, and input handling before deployment.
- Do not treat the current prototype as production-ready without further testing and security review.

Project Status

VISTAR KALA is an academic hackathon project under active development. Features and security controls may change as implementation, testing, and improvements continue.

Disclaimer

This project explores the intersection of traditional craftsmanship, digital commerce, AI-assisted workflows, and cybersecurity. Feature descriptions indicate project scope and development status, not a guarantee of production readiness.
