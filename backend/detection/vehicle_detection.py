from ultralytics import YOLO
from pathlib import Path
import cv2

folder = Path(__file__).resolve().parent
model = YOLO(str(folder.parent / "yolov8n.pt"))


def detect_vehicles():
    image = cv2.imread(str(folder / "traffic.jpg"))

    if image is None:
        raise ValueError("Traffic image not found")

    results = model(image, classes=[2, 3, 5, 7])

    counts = {
        "car": 0,
        "motorcycle": 0,
        "bus": 0,
        "truck": 0
    }

    for result in results:
        for box in result.boxes:
            name = model.names[int(box.cls.item())]
            counts[name] += 1

        cv2.imwrite(
            str(folder / "detected_traffic.jpg"),
            result.plot()
        )

    return {
        "total": sum(counts.values()),
        "vehicles": counts
    }


if __name__ == "__main__":
    print(detect_vehicles())