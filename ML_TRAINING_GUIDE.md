# ML Model Training Guide

## Overview

This guide explains how to train the component classification ML models using your student dataset and integrate them with the component scanner.

## Dataset Structure

Your student dataset is organized as follows:

```
dataset/student_dataset/
├── arduino_uno/           (1000+ images)
├── ardunio_nano/          (1000+ images)
├── arduino_mega/          (1000+ images)
├── esp32/                 (1000+ images)
├── bluetooth_module/      (images)
├── bo_motor/              (images)
├── breadboard/            (images)
├── ir_sensor/             (images)
├── jumper_wire/           (images)
├── led/                   (images)
├── motor_driver_l298/     (images)
├── pir_sensor/            (images)
├── relay_module/          (images)
├── soil_moisture_sensor/  (images)
└── ultrasonic_sensor/     (images)
```

Each component folder contains:
- `orig_*.jpg` - Original images
- `aug_*.jpg` - Augmented (rotated, shifted, zoomed) images

## Component Description Data

The component descriptions are in:
```
dataset/components_description.csv
```

Columns:
- `component` - Component name
- `description` - What it is
- `usage` - How it's used
- `working` - How it works
- `pin_configuration` - Pin details
- `power_requirements` - Power specs
- `common_uses_projects` - Project examples

## Prerequisites

Install required Python packages:

```bash
pip install tensorflow keras numpy scikit-learn pillow
```

Or using conda:
```bash
conda install tensorflow keras numpy scikit-learn pillow
```

## Step 1: Train the Model

### Quick Training (Recommended for First Time)

Run the training script from the project directory:

```bash
cd d:\inventory_management\inventory-system

# Using Python directly
python ml\train_student_classifier.py --base-path . --epochs 20

# Or with specific number of epochs
python ml\train_student_classifier.py --base-path . --epochs 50
```

### What the Script Does

1. **Loads Dataset**: Reads all images from `dataset/student_dataset/`
2. **Preprocessing**: Resizes images to 224x224, normalizes pixel values
3. **Transfer Learning**: Uses MobileNetV2 (pre-trained on ImageNet)
4. **Training**: 
   - Splits data: 70% train, 15% validation, 15% test
   - Trains for N epochs (default 20)
   - Uses data augmentation (rotation, flip, zoom)
   - Early stopping if validation loss stops improving
5. **Evaluation**: Tests on held-out test set
6. **Saving**: 
   - Saves model to `ml/models/components_classifier.keras`
   - Saves metadata to `ml/models/components_meta.json`

### Expected Output

```
Loading images from student_dataset...
Loading arduino_uno (1/15)...
  Found 1232 images
Loading arduino_mega (2/15)...
  Found 1456 images
...
Loaded 18234 images total
Train: 12764 | Val: 2735 | Test: 2735

Creating model with MobileNetV2...
Training model...
Epoch 1/20
... [training progress] ...
Epoch 20/20
... [training progress] ...

Test Accuracy: 0.9234
Test Loss: 0.2156

Classification Report:
              precision    recall  f1-score   support
   arduino_uno       0.94      0.93      0.93       250
   arduino_nano      0.91      0.92      0.92       240
   ...

✅ Training completed successfully!
```

### Training Parameters

Adjust these based on your needs:

```bash
# Faster training with fewer epochs (test first)
python ml\train_student_classifier.py --base-path . --epochs 5

# More thorough training
python ml\train_student_classifier.py --base-path . --epochs 50

# Custom batch size
python ml\train_student_classifier.py --base-path . --epochs 20 --batch-size 16
```

## Step 2: Verify Model Files

After training, check that files were created:

```bash
# List model files
dir ml\models\
```

You should see:
```
components_classifier.keras
components_meta.json
```

Check metadata:
```bash
type ml\models\components_meta.json
```

Should contain:
```json
{
  "version": "1.0",
  "model_type": "MobileNetV2 Transfer Learning",
  "input_shape": [224, 224, 3],
  "num_classes": 15,
  "classes": [
    "arduino_mega",
    "arduino_uno",
    "ardunio_nano",
    "bluetooth_module",
    ...
  ],
  "accuracy": 0.9234,
  "loss": 0.2156,
  "training_date": "2026-04-28T10:30:45.123Z"
}
```

## Step 3: Test Prediction Script

Test the prediction script with a sample image:

```bash
# Get a test image from the dataset
set TEST_IMAGE=dataset\student_dataset\arduino_uno\orig_0.jpg

# Run prediction
python ml\predict_student_classifier.py --image %TEST_IMAGE% --model-dir ml\models\ --json
```

Expected output:
```json
{
  "component_name": "arduino_uno",
  "confidence": 0.987654,
  "predicted_class_index": 1,
  "probabilities": {
    "arduino_mega": 0.001,
    "arduino_uno": 0.987654,
    "ardunio_nano": 0.005,
    "bluetooth_module": 0.002,
    ...
  },
  "all_classes": ["arduino_mega", "arduino_uno", ...]
}
```

## Step 4: Test Scanner Endpoint

With the server running, test the component scanner API:

```bash
# Test with a sample image
curl -X POST http://localhost:3000/api/components/identify \
  -H "Content-Type: application/json" \
  -d "{\"image_base64\": \"iVBORw0KGgoAAAANS...\"}"
```

Or use the web interface:
1. Go to `http://localhost:3000/studentdashboard.html`
2. Click "📱 Webcam Scanner"
3. Grant camera permissions
4. Point at a component
5. Click "📸 Capture & Scan Component"

## Step 5: Monitor Performance

### Check Training Progress

During training, monitor:
- **Accuracy**: Should increase each epoch
- **Loss**: Should decrease each epoch
- **Early Stopping**: Training stops if validation loss plateaus

### Evaluate Results

After training, the script shows:
- **Overall Accuracy**: % of correctly classified components
- **Per-Class Metrics**: Precision, recall, F1-score for each component
- **Confusion Matrix**: What classes are confused with each other

### Common Issues

**Issue**: Model accuracy is too low (< 0.85)
- **Solution**: 
  - Train longer: increase epochs to 50-100
  - Check dataset quality: ensure images are clear and properly labeled
  - Reduce learning rate: model may be training too fast

**Issue**: Training is very slow
- **Solution**:
  - Reduce batch size: `--batch-size 16` (default 32)
  - Use fewer epochs initially: `--epochs 5`
  - GPU acceleration: install tensorflow-gpu

**Issue**: Out of memory errors
- **Solution**:
  - Reduce batch size: `--batch-size 8`
  - Close other applications
  - Use Google Colab (free GPU): https://colab.research.google.com

## Advanced Training

### Use Pre-trained Weights

The training script automatically downloads pre-trained MobileNetV2 weights from ImageNet. First run may take longer.

### Fine-tune Transfer Learning

Edit `ml/train_student_classifier.py` to unfreeze base model layers:

```python
# In create_model() function, change:
base_model.trainable = True  # Allow fine-tuning

# And reduce learning rate:
optimizer=keras.optimizers.Adam(learning_rate=0.0001)
```

### Use Different Base Models

Replace `MobileNetV2` with other architectures:

```python
# EfficientNetB0
base_model = keras.applications.EfficientNetB0(...)

# ResNet50
base_model = keras.applications.ResNet50(...)

# InceptionV3
base_model = keras.applications.InceptionV3(...)
```

## Integration Summary

### How Scanner Uses Trained Model

1. **User captures image** via `component-scanner.html`
2. **POST to `/api/components/identify`** with base64 image
3. **Server runs** `ml/predict_student_classifier.py`
4. **Prediction script**:
   - Loads trained model: `ml/models/components_classifier.keras`
   - Preprocesses image (224x224, normalized)
   - Runs inference
   - Returns class probabilities
5. **Server looks up** component in `dataset/components_description.csv`
6. **Returns** component name + details (description, pins, power, uses)
7. **UI displays** on scanner page

### Files Involved

```
ml/
├── train_student_classifier.py    ← Training script
├── predict_student_classifier.py  ← Prediction script
└── models/
    ├── components_classifier.keras ← Trained model (created by training)
    └── components_meta.json       ← Metadata (created by training)

dataset/
├── student_dataset/              ← Training images
└── components_description.csv    ← Component specs

component-scanner.html             ← Web UI
server.js                          ← API endpoints
```

## Troubleshooting

### Script not found error
```
ERROR: Prediction script not found. Run training first.
```
**Solution**: Ensure `ml/predict_student_classifier.py` exists and has correct path

### Model not found error
```
ERROR: Model not found: ml/models/components_classifier.keras
```
**Solution**: Run training script first: `python ml/train_student_classifier.py`

### Import errors (TensorFlow/Keras)
```
ModuleNotFoundError: No module named 'tensorflow'
```
**Solution**: Install with pip:
```bash
pip install tensorflow keras numpy scikit-learn pillow
```

### Timeout errors during scanning
```
Identifier timed out. The model is loading.
```
**Solution**: First prediction loads model into memory (slow). Retry after a few seconds. Subsequent scans are faster.

## Performance Tips

1. **Train longer for better accuracy**
   - Default 20 epochs is quick baseline
   - 50-100 epochs gives best results
   - Use EarlyStopping to avoid overfitting

2. **Use GPU for faster training**
   - Install NVIDIA drivers
   - Install tensorflow-gpu
   - Training 10x faster on GPU

3. **Data quality matters**
   - Clear, well-lit images
   - Multiple angles per component
   - Balanced classes (similar number of images per component)

## Next Steps

1. Run `python ml/train_student_classifier.py`
2. Wait for training to complete (~5-30 min depending on data size)
3. Test at `http://localhost:3000/component-scanner.html`
4. Scan components with your webcam!

---

**Questions?** Check server.js `/api/components/identify` endpoint for details.
