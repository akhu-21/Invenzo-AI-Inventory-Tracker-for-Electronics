# Inventory System - Login & User Management

## Overview
This inventory system provides a dual-role authentication system with:
- **Master Admin**: Can access all 9 centers and manage center users
- **Center Users**: Can access only their assigned center

## Login Credentials

### Master Admin
- **Username**: `admin`
- **Password**: `Admin@123`
- **Access**: All 9 centers + User management panel

### Default Center Users
All default center users have the password: `Center@123`

| Center | Username | Center Name |
|--------|----------|-------------|
| 1 | center1 | yelahanka |
| 2 | center2 | mysore road |
| 3 | center3 | JP nagar |
| 4 | center4 | manglore |
| 5 | center5 | mysore |
| 6 | center6 | belagavi |
| 7 | center7 | hubballi |
| 8 | center8 | kalaburgi |
| 9 | center9 | tumakur |

## Features

### Master Admin Panel (`admin.html`)
- **Add New Center Users**: Create new users for any of the 9 centers
- **View All Users**: See all center users in a table format
- **Edit Users**: Modify existing user credentials and center assignment
- **Delete Users**: Remove users from the system
- **User Management Rules**:
  - Username must be unique
  - Password must be at least 6 characters
  - Each user is assigned to one center

### Center User Dashboard (`centerdashboard.html`)
- View assigned center information
- Limited access to only their center
- Logout functionality

## How to Use

### Logging In

1. **Open the application** - Start with `index.html`
2. **Select Login Type**:
   - Click "Master Admin Login" for admin access
   - Click "Center User Login" for center access

### Master Admin Workflow

1. **Login** with username: `admin`, password: `Admin@123`
2. **Manage Users**:
   - Fill in Username, Password, and select Center
   - Click "Add User" to create new center user
   - Click "Edit" on any user row to modify their credentials
   - Click "Delete" to remove a user
3. **View Users**: All users are displayed in the table below the form

### Center User Workflow

1. **Login** with your assigned username and password
2. **View Dashboard**: See your center information
3. **Access Features**: (Coming soon - Inventory management, Reports, Settings)

## File Structure

```
inventory-system/
├── index.html           # Main login page
├── admin.html           # Master admin panel
├── centerdashboard.html # Center user dashboard
├── dashboard.html       # General dashboard
├── script.js           # All authentication & user management logic
├── style.css           # Styling for all pages
└── README.md           # This file
```

## Technical Details

### Algorithm
- **Algorithm Used**: Rule-based inventory operations + time-series baseline forecasting using Moving Average (window=3).
- **Core Logic**: Add, update, delete, and list inventory records by center; manage request approval states (`pending`, `approved`).
- **Barcode Logic**: Unique barcode generation and CSV event logging for traceability.
- **Forecast API**: `GET /api/analytics/forecast-accuracy`

### Programming Languages and Stack
- **JavaScript**: Frontend logic and backend API server (Node.js + Express).
- **HTML/CSS**: Page structure and UI styling.
- **SQL (SQLite)**: Persistent local database (`inventory.db`) for users, inventory items, requests, and barcode catalog.
- **CSV Dataset**: Event logs stored under `dataset/barcode_events.csv`.

### Accuracy Results
- **Current Status**: Implemented with backtesting metrics from historical monthly inventory quantities.
- **Metrics**: MAE, RMSE, and MAPE are returned by the forecast API.
- **Note**: Metrics return `null` when there is not enough historical data (for example, only one month of records).

### Storage
- User data is stored in browser's `localStorage`
- Key: `centerUsers` - Contains array of all center users
- Master credentials are hardcoded for security

### Component Authenticity (Original vs Clone)
- **Use Case**: During student item returns (Arduino Uno / Arduino Uno R3), run image-based authenticity check.
- **Training Script**: `ml/train_component_classifier.py`
- **Inference Script**: `ml/predict_component_classifier.py`
- **Model Artifacts**: Saved under `ml/models/`.
- **API Endpoint**: `POST /api/components/authenticate-return`

Expected dataset folders (already present in your project):
- `dataset/arduino_augmented/Ardiuno Uno R3 Original/`
- `dataset/arduino_augmented/ardiuno Uno R3 Duplicate/`
- `dataset/arduino_augmented/arduino uno original/`
- `dataset/arduino_augmented/arduino uno clone/`

The trainer auto-detects:
- Component type: `Arduino Uno` or `Arduino Uno R3`
- Label: `original` or `clone` (also treats `duplicate` as `clone`)

Training commands:

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r ml/requirements.txt
python ml/train_component_classifier.py --dataset dataset/arduino_augmented --output ml/models
```

After training, restart the Node server and use the **Return Item** section in `centerdashboard.html`:
1. Choose component type.
2. Upload return image.
3. Click **Check Original / Clone**.
4. Complete return. The prediction is stored in return history notes.

### Session Management
- User role stored in `localStorage` as `userRole`
- Current username stored as `username`
- Center ID and Name stored for center users
- Session is cleared on logout

### Security Features
- Password validation (minimum 6 characters)
- Unique username enforcement
- Session-based access control
- User role verification on protected pages

## Customization

### Adding More Centers
If you need more than 9 centers, update the `<select>` options in `admin.html`:

```html
<select id="centerNum" class="form-input">
  <option value="">Select Center</option>
  <option value="10">Center 10</option>
  <option value="11">Center 11</option>
  <!-- Add more as needed -->
</select>
```

### Changing Master Admin Password
Edit `script.js` and update:
```javascript
const MASTER_PASSWORD = "NewPassword@123";
```

### Customizing Password Requirements
Edit the validation in `admin.html` JavaScript section:
```javascript
if(password.length < 6){ // Change 6 to desired length
```

## Troubleshooting

**Q: I forgot my password as Master Admin**
- A: The master password is hardcoded as `Admin@123`. Contact your system administrator if you need to change it in `script.js`.

**Q: A center user is locked out**
- A: Log in as Master Admin and reset their password using the Edit feature.

**Q: Data is not saving**
- A: Ensure your browser allows localStorage. Check browser settings and clear cache if needed.

**Q: I can't login to a center account**
- A: Verify the username and password are correct (case-sensitive). Check the users list in Master Admin panel.

## Future Enhancements
- [ ] Inventory tracking per center
- [ ] Reporting dashboard
- [ ] Center settings management
- [ ] User activity logs
- [ ] Email notifications
- [ ] Database integration (replace localStorage)
- [ ] Multi-level user roles
- [ ] Two-factor authentication
- [ ] Add model retraining dashboard inside admin UI
