
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from threading import Lock
from pymongo import MongoClient
from datetime import datetime
import time
import random
import os

app = FastAPI()

origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173"
]

frontend_url = os.getenv("FRONTEND_URL")

if frontend_url:
    origins.append(frontend_url.rstrip("/"))

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["*"],
    allow_headers=["*"]
)

# MongoDB connection
client = MongoClient(
    os.getenv("MONGODB_URI", "mongodb://localhost:27017/"),
    serverSelectionTimeoutMS=10000
)

client.admin.command("ping")

db = client["smart_traffic"]
collection = db["system_state"]

print("MongoDB connected successfully!")

lanes = ["North", "East", "South", "West"]
lock = Lock()


def fresh():
    return dict(
        total=0,
        violations=[],
        emergencies=[],
        cycle=60,
        speed=1,
        elapsed=0,
        counts={x: 0 for x in lanes},
        history=[0] * 12,
        waiting=0
    )


# Load saved data
saved = collection.find_one({"_id": "traffic"})

s = fresh()

if saved:
    s.update(saved["data"])

last = time.monotonic()
carry = 0

emergency = next(
    (e for e in s["emergencies"]
     if e["status"] == "Active"),
    None
)


def save_data():
    collection.update_one(
        {"_id": "traffic"},
        {"$set": {"data": s}},
        upsert=True
    )


def active():
    if emergency:
        return [emergency["lane"]]

    half = s["cycle"] // 2
    p = s["elapsed"] % s["cycle"]

    if p % half >= half - 3:
        return []

    if p < half:
        return ["North", "South"]

    return ["East", "West"]


def signal_states():
    green = active()
    half = s["cycle"] // 2
    p = s["elapsed"] % half

    current = (
        ["North", "South"]
        if s["elapsed"] % s["cycle"] < half
        else ["East", "West"]
    )

    return {
        x: (
            "GREEN" if x in green
            else "YELLOW"
            if not emergency
            and p >= half - 3
            and x in current
            else "RED"
        )
        for x in lanes
    }


def tick():
    global last, carry, emergency

    now = time.monotonic()
    carry += (now - last) * s["speed"]
    last = now

    changed = False

    while carry >= 1:
        changed = True
        carry -= 1
        s["elapsed"] += 1

        if emergency and s["elapsed"] >= emergency["end"]:
            emergency["status"] = "Cleared"
            emergency = None

        green = active()

        for lane in lanes:
            if random.random() < 0.45:
                s["counts"][lane] += 1

            if lane in green and s["counts"][lane]:
                s["counts"][lane] -= 1
                s["total"] += 1

        s["waiting"] += sum(s["counts"].values())

        if random.random() < 0.08:
            lane = random.choice(lanes)

            kind = random.choice([
                "Red Light Jumping",
                "Overspeeding"
            ])

            if kind == "Red Light Jumping":
                red = [
                    x for x, color in signal_states().items()
                    if color == "RED"
                ]
                lane = random.choice(red)

            s["violations"].insert(0, dict(
                id=len(s["violations"]) + 1,
                vehicle=f"VH-{random.randint(1000, 9999)}",
                type=kind,
                time=datetime.now().strftime(
                    "%d/%m/%Y %H:%M:%S"
                ),
                lane=lane,
                status="Pending"
            ))

        if s["elapsed"] % 5 == 0:
            s["history"] = (
                s["history"] + [s["total"]]
            )[-12:]

    if changed:
        save_data()


def snapshot():
    green = active()
    half = s["cycle"] // 2
    p = s["elapsed"] % half

    return {
        **s,
        "signals": signal_states(),
        "remaining": (
            max(0, emergency["end"] - s["elapsed"])
            if emergency
            else half - p
        ),
        "average": round(
            s["waiting"] / max(1, s["total"])
        ),
        "active": len(green)
    }


@app.get("/")
def home():
    return {
        "status": "Online",
        "system": "Smart Traffic Management System"
    }


@app.get("/state")
def state():
    with lock:
        tick()
        return snapshot()


@app.post("/emergency")
def trigger():
    global emergency

    with lock:
        tick()

        if not emergency:
            emergency = dict(
                time=datetime.now().strftime(
                    "%d/%m/%Y %H:%M:%S"
                ),
                lane=random.choice(lanes),
                duration=12,
                status="Active",
                end=s["elapsed"] + 12
            )

            s["emergencies"].insert(0, emergency)
            save_data()

        return snapshot()


@app.post("/resolve/{id}")
def resolve(id: int):
    with lock:
        tick()

        for v in s["violations"]:
            if v["id"] == id:
                v["status"] = "Paid"

        save_data()
        return snapshot()


@app.post("/settings")
def settings(data: dict):
    with lock:
        tick()

        s["cycle"] = max(
            20, min(180, int(data.get("cycle", 60)))
        ) // 2 * 2

        s["speed"] = max(
            1, min(4, int(data.get("speed", 1)))
        )

        save_data()
        return snapshot()


@app.post("/reset")
def reset():
    global s, last, carry, emergency

    with lock:
        s = fresh()
        last = time.monotonic()
        carry = 0
        emergency = None

        save_data()
        return snapshot()


@app.get("/database")
def database_status():
    client.admin.command("ping")

    return {
        "status": "Connected",
        "database": "smart_traffic",
        "collection": "system_state"
    }


save_data()


@app.get("/detect")
def detection():
    from detection.vehicle_detection import detect_vehicles

    result = detect_vehicles()

    db["ai_detections"].insert_one({
        **result,
        "time": datetime.now()
    })

    return result
