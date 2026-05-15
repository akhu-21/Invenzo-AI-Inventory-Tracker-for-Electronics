import argparse
import json
import random
import time
from pathlib import Path

import numpy as np
import tensorflow as tf


def parse_args():
    parser = argparse.ArgumentParser(description="Quickly fine-tune existing Keras originality models.")
    parser.add_argument("--minutes", type=float, default=5.0, help="Total time budget in minutes.")
    parser.add_argument("--epochs", type=int, default=1, help="Epochs per component.")
    parser.add_argument("--max-per-class", type=int, default=300, help="Max images to use per class.")
    parser.add_argument("--component", type=str, default="all", help="Component key to train (or 'all').")
    parser.add_argument("--lr", type=float, default=1e-4, help="Learning rate.")
    parser.add_argument("--batch-size", type=int, default=32, help="Batch size.")
    parser.add_argument("--patience", type=int, default=3, help="Early stopping patience.")
    parser.add_argument("--augment", action="store_true", help="Enable lightweight image augmentation.")
    parser.add_argument(
        "--auto-label-flip",
        action="store_true",
        help="Auto-detect if labels should be flipped for current model.",
    )
    return parser.parse_args()


def collect_paths(folder: Path, max_count: int):
    paths = []
    for ext in ("*.jpg", "*.jpeg", "*.png", "*.webp"):
        paths.extend(folder.rglob(ext))
    paths = sorted(paths)
    random.shuffle(paths)
    return paths[:max_count]


def make_dataset(paths, labels, image_size=(224, 224), batch_size=32, training=True, augment=False):
    path_ds = tf.data.Dataset.from_tensor_slices([str(p) for p in paths])
    label_ds = tf.data.Dataset.from_tensor_slices(labels)

    def _load(path, label):
        img = tf.io.read_file(path)
        img = tf.image.decode_image(img, channels=3, expand_animations=False)
        img = tf.image.resize(img, image_size)
        img = tf.cast(img, tf.float32) / 255.0
        return img, tf.cast(label, tf.float32)

    ds = tf.data.Dataset.zip((path_ds, label_ds)).map(_load, num_parallel_calls=tf.data.AUTOTUNE)

    if training and augment:
        def _augment(img, label):
            img = tf.image.random_flip_left_right(img)
            img = tf.image.random_brightness(img, max_delta=0.08)
            img = tf.image.random_contrast(img, lower=0.9, upper=1.1)
            img = tf.clip_by_value(img, 0.0, 1.0)
            return img, label

        ds = ds.map(_augment, num_parallel_calls=tf.data.AUTOTUNE)

    if training:
        ds = ds.shuffle(min(len(paths), 1000))
    ds = ds.batch(batch_size).prefetch(tf.data.AUTOTUNE)
    return ds


def split_data(clone_paths, orig_paths, train_ratio=0.8):
    clone_split = int(len(clone_paths) * train_ratio)
    orig_split = int(len(orig_paths) * train_ratio)

    train_paths = clone_paths[:clone_split] + orig_paths[:orig_split]
    train_labels = [0] * clone_split + [1] * orig_split

    val_paths = clone_paths[clone_split:] + orig_paths[orig_split:]
    val_labels = [0] * (len(clone_paths) - clone_split) + [1] * (len(orig_paths) - orig_split)

    return train_paths, train_labels, val_paths, val_labels


def shuffle_pairs(paths, labels):
    pairs = list(zip(paths, labels))
    random.shuffle(pairs)
    if not pairs:
        return [], []
    shuffled_paths, shuffled_labels = zip(*pairs)
    return list(shuffled_paths), list(shuffled_labels)


def maybe_flip_labels(labels, flip):
    if not flip:
        return labels
    return [1 - int(v) for v in labels]


def evaluate_mapping(model_file, val_paths, val_labels, output_dim, batch_size, flip=False):
    mapped_labels = maybe_flip_labels(val_labels, flip)
    val_ds = make_dataset(val_paths, mapped_labels, batch_size=batch_size, training=False)
    model = tf.keras.models.load_model(model_file, compile=False)

    if output_dim == 1:
        val_ds = val_ds.map(
            lambda x, y: (x, tf.expand_dims(tf.cast(y, tf.float32), axis=-1)),
            num_parallel_calls=tf.data.AUTOTUNE,
        )
        model.compile(loss=tf.keras.losses.BinaryCrossentropy(), metrics=[tf.keras.metrics.BinaryAccuracy(name="accuracy")])
    else:
        val_ds = val_ds.map(
            lambda x, y: (x, tf.one_hot(tf.cast(y, tf.int32), depth=output_dim)),
            num_parallel_calls=tf.data.AUTOTUNE,
        )
        model.compile(
            loss=tf.keras.losses.CategoricalCrossentropy(),
            metrics=[tf.keras.metrics.CategoricalAccuracy(name="accuracy")],
        )

    _, acc = model.evaluate(val_ds.prefetch(tf.data.AUTOTUNE), verbose=0)
    return float(acc)


def train_component(component_key, model_file, clone_dir, original_dir, args, deadline):
    if time.time() > deadline:
        return {"status": "skipped", "reason": "time budget exhausted"}

    clone_paths = collect_paths(clone_dir, args.max_per_class)
    orig_paths = collect_paths(original_dir, args.max_per_class)

    if len(clone_paths) < 20 or len(orig_paths) < 20:
        return {
            "status": "skipped",
            "reason": "insufficient images",
            "clone_images": len(clone_paths),
            "original_images": len(orig_paths),
        }

    train_paths, train_labels, val_paths, val_labels = split_data(clone_paths, orig_paths)
    train_paths, train_labels = shuffle_pairs(train_paths, train_labels)
    val_paths, val_labels = shuffle_pairs(val_paths, val_labels)

    model = tf.keras.models.load_model(model_file, compile=False)
    output_dim = model.output_shape[-1]

    label_flipped = False
    if args.auto_label_flip:
        normal_acc = evaluate_mapping(model_file, val_paths, val_labels, output_dim, args.batch_size, flip=False)
        flipped_acc = evaluate_mapping(model_file, val_paths, val_labels, output_dim, args.batch_size, flip=True)
        if flipped_acc > normal_acc:
            label_flipped = True

    train_labels = maybe_flip_labels(train_labels, label_flipped)
    val_labels = maybe_flip_labels(val_labels, label_flipped)

    train_ds = make_dataset(
        train_paths,
        train_labels,
        batch_size=args.batch_size,
        training=True,
        augment=args.augment,
    )
    val_ds = make_dataset(val_paths, val_labels, batch_size=args.batch_size, training=False)

    if output_dim == 1:
        train_ds = train_ds.map(
            lambda x, y: (x, tf.expand_dims(tf.cast(y, tf.float32), axis=-1)),
            num_parallel_calls=tf.data.AUTOTUNE,
        )
        val_ds = val_ds.map(
            lambda x, y: (x, tf.expand_dims(tf.cast(y, tf.float32), axis=-1)),
            num_parallel_calls=tf.data.AUTOTUNE,
        )
        train_loss = tf.keras.losses.BinaryCrossentropy()
        val_metric = tf.keras.metrics.BinaryAccuracy(name="accuracy")
    else:
        train_ds = train_ds.map(
            lambda x, y: (x, tf.one_hot(tf.cast(y, tf.int32), depth=output_dim)),
            num_parallel_calls=tf.data.AUTOTUNE,
        )
        val_ds = val_ds.map(
            lambda x, y: (x, tf.one_hot(tf.cast(y, tf.int32), depth=output_dim)),
            num_parallel_calls=tf.data.AUTOTUNE,
        )
        train_loss = tf.keras.losses.CategoricalCrossentropy()
        val_metric = tf.keras.metrics.CategoricalAccuracy(name="accuracy")

    train_ds = train_ds.prefetch(tf.data.AUTOTUNE)
    val_ds = val_ds.prefetch(tf.data.AUTOTUNE)

    model.compile(
        optimizer=tf.keras.optimizers.Adam(args.lr),
        loss=train_loss,
        metrics=[val_metric],
    )

    callbacks = [
        tf.keras.callbacks.EarlyStopping(monitor="val_loss", patience=args.patience, restore_best_weights=True),
        tf.keras.callbacks.ReduceLROnPlateau(monitor="val_loss", factor=0.5, patience=2, min_lr=1e-6),
    ]

    start = time.time()
    history = model.fit(train_ds, validation_data=val_ds, epochs=args.epochs, verbose=2, callbacks=callbacks)
    eval_loss, eval_acc = model.evaluate(val_ds, verbose=0)
    model.save(model_file)

    return {
        "status": "trained",
        "seconds": round(time.time() - start, 2),
        "val_accuracy": float(eval_acc),
        "val_loss": float(eval_loss),
        "trained_epochs": len(history.history.get("loss", [])),
        "label_flipped": label_flipped,
        "train_samples": len(train_paths),
        "val_samples": len(val_paths),
    }


def main():
    random.seed(42)
    np.random.seed(42)
    tf.random.set_seed(42)

    args = parse_args()
    repo_root = Path(__file__).resolve().parents[1]
    model_dir = repo_root / "ml" / "models"
    data_root = repo_root / "dataset" / "arduino_augmented"

    components = {
        "arduino_nano": {
            "model": model_dir / "arduino_nano_original_clone.keras",
            "clone": data_root / "arduino nano clone",
            "original": data_root / "arduino nano original",
        },
        "arduino_uno_r3": {
            "model": model_dir / "arduino_uno_r3_original_clone.keras",
            "clone": data_root / "ardiuno Uno R3 Duplicate",
            "original": data_root / "Ardiuno Uno R3 Original",
        },
        "esp32": {
            "model": model_dir / "esp32_original_clone.keras",
            "clone": data_root / "esp32_clone",
            "original": data_root / "esp32_original",
        },
    }

    deadline = time.time() + args.minutes * 60
    results = {
        "time_budget_minutes": args.minutes,
        "epochs": args.epochs,
        "max_per_class": args.max_per_class,
        "component": args.component,
        "components": {},
    }

    for key, cfg in components.items():
        if args.component != "all" and key != args.component:
            continue
        if not cfg["model"].exists():
            results["components"][key] = {"status": "skipped", "reason": "model file missing"}
            continue
        if not cfg["clone"].exists() or not cfg["original"].exists():
            results["components"][key] = {"status": "skipped", "reason": "dataset folder missing"}
            continue

        print(f"\n=== Retraining {key} ===")
        results["components"][key] = train_component(
            key,
            cfg["model"],
            cfg["clone"],
            cfg["original"],
            args,
            deadline,
        )

    print("\n=== Quick retrain summary ===")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
