# Component Scanner Feature - Quick Start Guide

## 🎯 Overview

The **Component Scanner** is a new webcam-based feature that allows students to:
- 📱 Scan electronic components through their webcam
- 🔍 Get real-time detection using ML models
- 📖 View detailed component information (specifications, pins, power requirements, uses)

## ✨ What's New

### 1. **Webcam Scanner UI** (`component-scanner.html`)
- Live video feed from student's camera
- One-tap capture & analysis
- Beautiful, responsive design
- Confidence scores for detections
- Mobile-friendly interface

### 2. **Component Database** (`dataset/components_database.csv`)
Contains detailed specs for 12 components:
- Arduino boards (Uno R3, Nano, Uno)
- ESP32 microcontroller
- Sensors (DHT11, HC-SR04)
- Motors (DC, Servo)
- Wireless modules (NRF24L01)
- Display/Input/Output devices

### 3. **Backend API** (`/api/components/identify`)
```
POST /api/components/identify
Request: { image_base64: "..." }
Response: {
  success: true,
  detection: {
    component_name: "Arduino Nano",
    confidence: 0.92,
    component_key: "arduino_nano"
  },
  component_info: {
    component_name: "Arduino Nano",
    component_type: "Microcontroller",
    description: "...",
    pin_configuration: "...",
    power_requirements: "...",
    common_uses: "...",
    specifications: "..."
  }
}
```

## 🚀 How to Use

### For Students:
1. Go to **Student Dashboard**
2. Click **"📱 Webcam Scanner"** button
3. Grant camera permissions
4. Point camera at component
5. Click **"📸 Capture & Scan Component"**
6. View complete component details

### For Developers:
To add more components to the database, edit `dataset/components_database.csv`:

```csv
component_name,component_type,description,pin_configuration,power_requirements,common_uses,specifications
Your Component,Type,"Description text","Pin info","Power info","Common uses","Specs text"
```

## 🔧 Technical Details

### ML Models Used
The scanner uses existing Keras models trained on:
- `arduino_nano_original_clone.keras`
- `arduino_uno_r3_original_clone.keras`
- `esp32_original_clone.keras`

The system tries all models and returns the highest-confidence match.

### How It Works
1. **Capture**: Student captures image from webcam
2. **Detection**: Image sent to ML models for classification
3. **Lookup**: Component name matched against CSV database
4. **Display**: All details shown to student

## 📊 Current Components Database

| Component | Type | Key Info |
|-----------|------|----------|
| Arduino Uno R3 | Microcontroller | 5V, 14 Digital, 6 Analog pins |
| Arduino Nano | Microcontroller | 5V, Compact version (45x18mm) |
| ESP32 | Microcontroller | 3.3V, WiFi/Bluetooth, 32 GPIO |
| DHT11 | Sensor | Temperature/Humidity, 5V |
| HC-SR04 | Sensor | Distance/Ultrasonic, 5V |
| DC Motor | Motor | Variable voltage (6-12V) |
| Servo Motor | Motor | 5-7.5V, Precision positioning |
| NRF24L01 | Wireless | 2.4GHz, 3.3V (critical!) |
| LCD 16x2 | Display | I2C, 5V, Character display |
| Buzzer | Audio | 5V, Active (on/off control) |
| Push Button | Input | Logic level, Pull-up required |
| LED | Output | 5V, Current limited (220Ω) |

## 🎓 Educational Benefits

Students can now:
- ✅ Learn by scanning physical components
- ✅ Quickly find specifications without googling
- ✅ Understand pin configurations visually
- ✅ See common project uses for inspiration
- ✅ Learn power requirements for safe circuits
- ✅ Get confidence scores for ML predictions

## 🐛 Troubleshooting

**Q: Camera permission denied**
- A: Check browser permissions, use HTTPS if available, or try Firefox

**Q: Component not recognized**
- A: Ensure good lighting, clear view of component, correct angle

**Q: "Classifier timed out"**
- A: Keep server running, first scan may take longer (ML model loading)

**Q: Missing component in database**
- A: Edit `dataset/components_database.csv` and add to the CSV

## 📝 Files Created/Modified

### New Files
- `component-scanner.html` - Webcam scanner UI
- `dataset/components_database.csv` - Component specifications

### Modified Files
- `server.js` - Added `/api/components/identify` endpoint and `loadComponentsDatabase()` function
- `studentdashboard.html` - Added "📱 Webcam Scanner" button

## 🔮 Future Enhancements

Possible improvements:
- [ ] Add more component types to database
- [ ] Component history/favorite tracking
- [ ] Search components by specifications
- [ ] Circuit simulation integration
- [ ] Multi-language support
- [ ] PDF datasheets integration

---

**Happy scanning! 📱🔍**
