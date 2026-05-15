# Inventory Management System - Setup & Usage Guide

## 📋 Features Added

### 1. **Inventory Request System**
All 9 center users can now send inventory requests to the Master Admin:
- **Center Users** can submit requests for inventory items they need
- **View request history** with current status (Pending, Approved, Rejected)
- **Master Admin** can view all pending requests from all centers
- **Approve or Reject** requests with one click
- All requests are stored and tracked with timestamps

### 2. **SQL Database Storage**
- **Node.js + Express backend** with SQLite database
- Stores all inventory data, user information, and requests in SQL
- RESTful APIs for data persistence
- Optional - Can run alongside localStorage (hybrid approach)

### 3. **Component Authenticity Check (Original vs Clone)**
- Used during **student return flow** in `centerdashboard.html`
- Supports: **Arduino Uno** and **Arduino Uno R3**
- Uses augmented image dataset in `dataset/arduino_augmented/`
- Training script: `ml/train_component_classifier.py`
- Prediction API: `POST /api/components/authenticate-return`

---

## 🚀 Installation & Setup

### Option 1: Frontend Only (LocalStorage - No Backend Required)
This is the simplest option and works immediately without any server setup.

**Steps:**
1. Open `index.html` in your web browser
2. Login and start using the system
3. All data is stored locally in your browser

**Credentials:**
- **Master Admin:** username: `admin`, password: `Admin@123`
- **Center Users (1-9):** username: `center1-center9`, password: `Center@123`

---

### Option 2: Full Database Setup (Node.js + SQLite)
For persistent SQL database storage, follow these steps:

#### Prerequisites:
- Node.js (v14 or higher) installed
- npm (comes with Node.js)

#### Setup Steps:

1. **Install Dependencies:**
```bash
cd c:\Users\madso\OneDrive\Desktop\inventory-system
npm install
```

This will install:
- `express` - Web server framework
- `sqlite3` - SQLite database
- `cors` - Cross-Origin Resource Sharing

2. **Start the Server:**
```bash
npm start
```

Or for development with auto-reload:
```bash
npm install -g nodemon
npm run dev
```

The server will run on `http://localhost:3000`

3. **Access the Application:**
- Open `http://localhost:3000` in your browser
- The frontend will connect to the backend API
- All data will be stored in `inventory.db` (SQLite file)

---

### Option 3: Train the Original/Clone Image Model (Python)

Use this once whenever you add new augmented images.

#### Prerequisites:
- Python 3.10+ installed
- Your augmented image folders present under `dataset/arduino_augmented/`

#### Training Steps:

1. **Create and activate virtual environment**
```bash
cd d:\inventory_management\inventory-system
python -m venv .venv
.venv\Scripts\activate
```

2. **Install Python dependencies**
```bash
pip install -r ml/requirements.txt
```

3. **Train models**
```bash
python ml/train_component_classifier.py --dataset dataset/arduino_augmented --output ml/models
```

4. **Restart backend server**
```bash
npm start
```

5. **Use in UI**
- Open `centerdashboard.html`
- Go to **Return Item** section in Project Library
- Select component type, upload image, click **Check Original / Clone**
- Then complete the return

#### Output Files:
- `ml/models/arduino_uno_original_clone.keras`
- `ml/models/arduino_uno_r3_original_clone.keras`
- `ml/models/components_meta.json`

---

## 📊 How to Use the New Features

### For Center Users:

1. **Login** with your center credentials (center1-center9)
2. Scroll down to **"Send Inventory Request to Master Admin"** section
3. Enter:
   - Item Name (what you need)
   - Quantity (how much you need)
4. Click **"Send Request"**
5. View your request status in **"My Request History"** below

**Request Status:** Pending → Approved/Rejected → Received approval/rejection from Master

### For Master Admin:

1. **Login** with admin credentials (admin/Admin@123)
2. Go to **"Inventory Requests from Centers"** section (near bottom)
3. View all pending requests from all 9 centers
4. For each request, you can:
   - ✓ **Approve** - Confirms you'll provide the items
   - ✗ **Reject** - Decline the request
5. Use the **Filter** dropdown to view specific status (Pending/Approved/Rejected)

**Default Status Filter:** "Pending" requests are shown first

---

## 📁 Project Files

```
inventory-system/
├── index.html              # Login page
├── centerdashboard.html    # Center user dashboard (with request feature)
├── masterdashboard.html    # Master admin dashboard (view requests)
├── admin.html              # Manage center users
├── dashboard.html          # Secondary dashboard
├── script.js               # Core JavaScript functions
├── style.css               # Styling
├── server.js              # Node.js/Express backend (optional)
├── package.json           # Node.js dependencies (optional)
├── inventory.db           # SQLite database (created after first npm start)
└── README.md              # This file
```

---

## 🗄️ Database Schema (SQL)

When using the Node.js backend, the following tables are created automatically:

### users
```sql
- id (integer, primary key)
- username (text, unique)
- password (text)
- role (text: "master" or "center")
- center_num (integer)
- center_name (text)
- created_at (timestamp)
```

### inventory_items
```sql
- id (integer, primary key)
- center_num (integer)
- item_name (text)
- category (text)
- quantity (integer)
- price (real)
- date_added (timestamp)
```

### inventory_requests
```sql
- id (integer, primary key)
- request_from_center (integer)
- request_from_user (text)
- item_name (text)
- quantity (integer)
- status (text: "pending" | "approved" | "rejected")
- request_date (timestamp)
- approved_by (text)
- approval_date (timestamp)
```

---

## 🔌 API Endpoints (When Using Node.js Backend)

### Inventory Endpoints
- `GET /api/inventory` - Get all items
- `GET /api/inventory/:centerNum` - Get items for specific center
- `POST /api/inventory` - Add new item
- `PUT /api/inventory/:id` - Update item
- `DELETE /api/inventory/:id` - Delete item

### Request Endpoints
- `GET /api/requests` - Get all requests
- `GET /api/requests/center/:centerNum` - Get requests for center
- `POST /api/requests` - Submit new request
- `PUT /api/requests/:id/approve` - Approve request
- `PUT /api/requests/:id/reject` - Reject request

### Component Authenticity Endpoint
- `POST /api/components/authenticate-return` - Predict `original` or `clone` from uploaded image (base64)

### User Endpoints
- `GET /api/users` - Get all users
- `POST /api/users` - Add new user
- `DELETE /api/users/:id` - Delete user

---

## 🔑 Default Credentials

### Master Admin
- Username: `admin`
- Password: `Admin@123`

### Center Users (9 Total)
- Username: `center1` to `center9`
- Password: `Center@123` (same for all)

---

## 💾 Data Persistence Options

### Option A: LocalStorage Only
- ✅ No backend required
- ✅ Works immediately
- ❌ Data deleted if browser cache is cleared
- ❌ Not suitable for production

### Option B: SQL Database (Recommended)
- ✅ Persistent data storage
- ✅ Professional database solution
- ✅ Can handle large data volumes
- ✅ Better security
- ❌ Requires Node.js setup

### Option C: Hybrid (Both)
- Requests and inventory in SQL database
- Also backed up in localStorage as cache
- Best of both worlds

---

## 🔧 Troubleshooting

### Port 3000 Already in Use
Change port in `server.js`:
```javascript
const PORT = 3001; // Change from 3000 to 3001
```

### npm install fails
```bash
npm cache clean --force
npm install
```

### Database file issues
Delete `inventory.db` and restart server to recreate:
```bash
rm inventory.db
npm start
```

### Cannot connect to server
1. Verify server is running: `npm start`
2. Check if port 3000 is open
3. Try accessing `http://localhost:3000`
4. Check browser console for errors

---

## 📝 Notes

- Requests are timestamped with exact date/time
- Master Admin username is recorded when approving/rejecting
- All 9 centers can submit unlimited requests
- Request status is visible in real-time to both center users and admin
- Perfect for tracking inventory movements between centers

---

## 🎯 Next Steps

1. Choose your setup option (LocalStorage or Full Database)
2. Login with credentials above
3. Create inventory items in your center
4. Send requests to Master Admin
5. Approve/Reject from Master Admin dashboard

---

**System Version:** 1.0.0  
**Last Updated:** March 2026
